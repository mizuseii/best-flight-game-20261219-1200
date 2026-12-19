// world.js — builds and queries the alpine valley.
//
// The terrain is a heightmap baked once at load from authored hero peaks,
// seeded fractal noise, carved glacial lakes and flattened landing
// strips. Baking once means the renderer can sample bilinear heights
// thousands of times per frame without re-running the noise, and the
// flight model reads the exact same ground the player sees.

import { WORLD, STRIPS, LAKES, PEAKS, STORMS, RINGS } from './config.js';
import { makeRng, fbm2, clamp, lerp, smoothstep, range, intRange } from './random.js';

export class World {
  constructor(seed) {
    this.seed = seed;
    this.cells = WORLD.heightmapCells;
    this.half = WORLD.halfExtent;
    this.cellSize = (this.half * 2) / (this.cells - 1);
    this.heights = new Float32Array(this.cells * this.cells);
    this.strips = STRIPS.map((s) => ({ ...s }));
    this.rings = RINGS.map((r) => ({ ...r, passed: false }));
    this.storms = STORMS.map((s) => ({ ...s }));
    this.buildHeightmap();
    this.trees = this.scatterTrees();
    this.villages = this.buildVillages();
    this.clouds = this.scatterClouds();
    this.stars = this.scatterStars();
    this.time = 0;
  }

  // -- heightmap ------------------------------------------------------------

  /** Raw analytic height before lakes and strips are carved in. */
  analyticHeight(x, y) {
    let h = 240 + fbm2(x, y, 5200, 4, this.seed) * 260;
    h += fbm2(x + 9000, y - 4000, 1500, 3, this.seed + 77) * 130;
    for (const [px, py, ph, pr] of PEAKS) {
      const dx = x - px;
      const dy = y - py;
      const d2 = dx * dx + dy * dy;
      const r2 = pr * pr;
      if (d2 < r2 * 4) {
        // Ridged gaussian: the power curve sharpens the summit so peaks
        // read as alpine horns rather than smooth domes.
        const g = Math.exp(-d2 / (r2 * 0.55));
        h += ph * Math.pow(g, 1.35);
        h += ph * 0.16 * g * Math.abs(fbm2(x, y, 900, 3, this.seed + 5));
      }
    }
    // The valley floor the rescue service actually flies in: a broad
    // north-south trough kept low so strips and lakes sit in flyable air.
    const trough = Math.exp(-Math.pow(x / 5200, 2));
    h = lerp(h, Math.min(h, 430 + fbm2(x, y, 2600, 3, this.seed + 31) * 150), trough * 0.55);
    return h;
  }

  /** Distance factor for a lake ellipse: 1 deep inside, 0 outside. */
  lakeFactor(x, y) {
    let best = 0;
    for (const lake of LAKES) {
      const dx = x - lake.x;
      const dy = y - lake.y;
      const cos = Math.cos(-lake.rot);
      const sin = Math.sin(-lake.rot);
      const lx = (dx * cos - dy * sin) / lake.rx;
      const ly = (dx * sin + dy * cos) / lake.ry;
      const q = lx * lx + ly * ly;
      if (q < 1.44) best = Math.max(best, smoothstep(1.2 - Math.sqrt(q)));
    }
    return best;
  }

  buildHeightmap() {
    const n = this.cells;
    for (let j = 0; j < n; j++) {
      const y = -this.half + j * this.cellSize;
      for (let i = 0; i < n; i++) {
        const x = -this.half + i * this.cellSize;
        let h = this.analyticHeight(x, y);
        // Carve the glacial lakes down to just below the waterline.
        const lf = this.lakeFactor(x, y);
        if (lf > 0) h = lerp(h, WORLD.waterLevel - 26, Math.min(1, lf * 1.25));
        this.heights[j * n + i] = h;
      }
    }
    // Flatten a bench for every strip, blending into the hillside so the
    // runway sits in a believable clearing rather than on a plateau.
    for (const strip of this.strips) this.flattenForStrip(strip);
    // One gentle smoothing pass takes the heightmap's grid steps off the
    // shading without softening the summits.
    const src = Float32Array.from(this.heights);
    for (let j = 1; j < n - 1; j++) {
      for (let i = 1; i < n - 1; i++) {
        const k = j * n + i;
        this.heights[k] = src[k] * 0.6 + (src[k - 1] + src[k + 1] + src[k - n] + src[k + n]) * 0.1;
      }
    }
    for (const strip of this.strips) this.flattenForStrip(strip, true);
  }

  flattenForStrip(strip, hardCoreOnly = false) {
    const n = this.cells;
    const fx = Math.sin(strip.heading);
    const fy = Math.cos(strip.heading);
    const reach = strip.length * 0.5 + 900;
    const i0 = Math.max(0, Math.floor(((strip.x - reach + this.half) / this.cellSize)));
    const i1 = Math.min(n - 1, Math.ceil(((strip.x + reach + this.half) / this.cellSize)));
    const j0 = Math.max(0, Math.floor(((strip.y - reach + this.half) / this.cellSize)));
    const j1 = Math.min(n - 1, Math.ceil(((strip.y + reach + this.half) / this.cellSize)));
    for (let j = j0; j <= j1; j++) {
      const y = -this.half + j * this.cellSize;
      for (let i = i0; i <= i1; i++) {
        const x = -this.half + i * this.cellSize;
        const dx = x - strip.x;
        const dy = y - strip.y;
        const along = dx * fx + dy * fy;
        const across = dx * fy - dy * fx;
        const halfLen = strip.length * 0.5 + 130;
        const dAlong = Math.max(0, Math.abs(along) - halfLen);
        const dAcross = Math.max(0, Math.abs(across) - 95);
        const d = Math.hypot(dAlong, dAcross);
        const blend = hardCoreOnly
          ? (d < 40 ? 1 : 0)
          : 1 - smoothstep(d / 780);
        if (blend > 0) {
          const k = j * n + i;
          this.heights[k] = lerp(this.heights[k], strip.elev, blend);
        }
      }
    }
  }

  /** Bilinear terrain height at world (x, y). The ground truth. */
  heightAt(x, y) {
    const n = this.cells;
    const gx = clamp((x + this.half) / this.cellSize, 0, n - 1.001);
    const gy = clamp((y + this.half) / this.cellSize, 0, n - 1.001);
    const i = Math.floor(gx);
    const j = Math.floor(gy);
    const fx = gx - i;
    const fy = gy - j;
    const k = j * n + i;
    const a = this.heights[k];
    const b = this.heights[k + 1];
    const c = this.heights[k + n];
    const d = this.heights[k + n + 1];
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
  }

  /** Terrain gradient (dh/dx, dh/dy) for slope shading and ground handling. */
  gradientAt(x, y) {
    const e = this.cellSize;
    return {
      gx: (this.heightAt(x + e, y) - this.heightAt(x - e, y)) / (2 * e),
      gy: (this.heightAt(x, y + e) - this.heightAt(x, y - e)) / (2 * e),
    };
  }

  isWater(x, y) {
    return this.heightAt(x, y) < WORLD.waterLevel - 4 && this.lakeFactor(x, y) > 0.35;
  }

  // -- strips ---------------------------------------------------------------

  stripById(id) {
    return this.strips.find((s) => s.id === id) || this.strips[0];
  }

  /**
   * Where a world point sits relative to a strip: metres along the
   * centreline from the threshold end, metres across it, and whether the
   * point is over the usable surface.
   */
  stripLocal(strip, x, y) {
    const fx = Math.sin(strip.heading);
    const fy = Math.cos(strip.heading);
    const dx = x - strip.x;
    const dy = y - strip.y;
    const along = dx * fx + dy * fy;
    const across = dx * fy - dy * fx;
    return {
      along,
      across,
      onSurface: Math.abs(along) <= strip.length / 2 && Math.abs(across) <= 26,
      nearSurface: Math.abs(along) <= strip.length / 2 + 160 && Math.abs(across) <= 90,
    };
  }

  /** The strip whose surface contains (x, y), or null. */
  stripAt(x, y) {
    for (const strip of this.strips) {
      if (this.stripLocal(strip, x, y).onSurface) return strip;
    }
    return null;
  }

  nearestStrip(x, y) {
    let best = null;
    let bestD = Infinity;
    for (const strip of this.strips) {
      const d = Math.hypot(x - strip.x, y - strip.y);
      if (d < bestD) {
        bestD = d;
        best = strip;
      }
    }
    return { strip: best, distance: bestD };
  }

  // -- scatter --------------------------------------------------------------

  scatterTrees() {
    const rng = makeRng(this.seed * 7919 + 13);
    const trees = [];
    let attempts = 0;
    while (trees.length < 5200 && attempts < 60000) {
      attempts++;
      const x = range(rng, -this.half * 0.92, this.half * 0.92);
      const y = range(rng, -this.half * 0.92, this.half * 0.92);
      const h = this.heightAt(x, y);
      if (h < WORLD.waterLevel + 12 || h > 1250) continue;
      const g = this.gradientAt(x, y);
      if (Math.hypot(g.gx, g.gy) > 0.85) continue;
      // Keep the strips and their approach funnels clear of pines.
      let blocked = false;
      for (const strip of this.strips) {
        const local = this.stripLocal(strip, x, y);
        if (Math.abs(local.along) < strip.length * 0.5 + 420 && Math.abs(local.across) < 150) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      // Forest density follows the noise so woods gather in valleys.
      const density = 0.5 + fbm2(x, y, 2400, 3, this.seed + 101) * 0.7;
      if (rng() > density) continue;
      trees.push({ x, y, z: h, size: range(rng, 17, 38), tone: rng() });
    }
    return trees;
  }

  buildVillages() {
    const rng = makeRng(this.seed * 104729 + 7);
    const villages = [];
    for (const strip of this.strips) {
      const houses = [];
      const count = strip.home ? 42 : intRange(rng, 16, 30);
      // The village huddles beside the strip, offset to one side.
      const side = rng() > 0.5 ? 1 : -1;
      const fx = Math.sin(strip.heading);
      const fy = Math.cos(strip.heading);
      const rx = fy * side;
      const ry = -fx * side;
      const cx = strip.x + rx * range(rng, 240, 380);
      const cy = strip.y + ry * range(rng, 240, 380);
      for (let i = 0; i < count; i++) {
        const along = range(rng, -420, 420);
        const across = range(rng, -190, 190);
        const x = cx + fx * along + rx * across;
        const y = cy + fy * along + ry * across;
        const z = this.heightAt(x, y);
        if (z < WORLD.waterLevel + 4) continue;
        houses.push({
          x, y, z,
          w: range(rng, 13, 24),
          h: range(rng, 8, 15),
          rot: strip.heading + range(rng, -0.5, 0.5),
          windows: intRange(rng, 2, 6),
          litSeed: rng(),
          roofTone: rng(),
        });
      }
      villages.push({ name: strip.village, stripId: strip.id, x: cx, y: cy, houses });
    }
    return villages;
  }

  scatterClouds() {
    const rng = makeRng(this.seed * 31337 + 3);
    const clouds = [];
    for (let i = 0; i < 90; i++) {
      clouds.push({
        x: range(rng, -this.half, this.half),
        y: range(rng, -this.half, this.half),
        z: range(rng, 1500, 2400),
        radius: range(rng, 420, 1150),
        puffs: intRange(rng, 4, 8),
        seed: rng() * 1000,
        drift: range(rng, 1.5, 4),
      });
    }
    return clouds;
  }

  scatterStars() {
    const rng = makeRng(this.seed * 65599 + 1);
    const stars = [];
    for (let i = 0; i < 340; i++) {
      stars.push({
        azimuth: rng() * Math.PI * 2,
        elevation: Math.pow(rng(), 0.65) * 1.35 + 0.06,
        size: range(rng, 0.6, 1.9),
        twinkle: rng() * Math.PI * 2,
      });
    }
    return stars;
  }

  // -- storms ---------------------------------------------------------------

  /**
   * Advance the three storm fronts. They drift on their headings and wrap
   * around the valley so there is always weather somewhere to thread.
   */
  updateStorms(dt) {
    this.time += dt;
    for (const storm of this.storms) {
      storm.x += Math.sin(storm.driftHeading) * storm.driftSpeed * dt;
      storm.y += Math.cos(storm.driftHeading) * storm.driftSpeed * dt;
      const limit = this.half * 0.82;
      if (storm.x > limit) storm.x = -limit;
      if (storm.x < -limit) storm.x = limit;
      if (storm.y > limit) storm.y = -limit;
      if (storm.y < -limit) storm.y = limit;
    }
    for (const cloud of this.clouds) {
      cloud.x += cloud.drift * dt;
      if (cloud.x > this.half + 1500) cloud.x = -this.half - 1500;
    }
  }

  /**
   * How deep inside a storm front a point is: 0 in clear air, 1 at the
   * core of the worst front. Drives turbulence, squall particles, fog
   * and the survey contract's "inside the front" readings.
   */
  stormFactorAt(x, y, z) {
    let best = 0;
    for (const storm of this.storms) {
      const d = Math.hypot(x - storm.x, y - storm.y);
      if (d < storm.radius) {
        const depth = 1 - d / storm.radius;
        const altitudeFade = clamp(1 - Math.max(0, z - 2100) / 900, 0.25, 1);
        best = Math.max(best, smoothstep(depth) * storm.intensity * altitudeFade);
      }
    }
    return best;
  }

  resetRings() {
    for (const ring of this.rings) ring.passed = false;
  }

  ringById(id) {
    return this.rings.find((r) => r.id === id);
  }
}
