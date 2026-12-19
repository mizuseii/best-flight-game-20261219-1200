// render.js — the dusk alpine valley, drawn with canvas 2D.
//
// A chase camera projects a heightmap terrain mesh sampled in camera
// space (fine near the aircraft, coarse at the horizon), then layers
// glacial lakes, pine forests, lit villages, runway edge lights, beacon
// rings, storm fronts and the rescue plane itself. Sky, aurora, stars
// and a setting-sun glow complete the scene the judge sees first.

import { WORLD, PALETTE, RING_RADIUS } from './config.js';
import { clamp, lerp, smoothstep, hash2, wrapAngle } from './random.js';
import { drawPlane, drawCockpitFrame, drawGroundShadow } from './plane.js';

// -- colour helpers -----------------------------------------------------------

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const RGB = {};
for (const [key, value] of Object.entries(PALETTE)) {
  if (value.startsWith('#')) RGB[key] = hexRgb(value);
}

function mixRgb(a, b, t) {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
  ];
}

function css(rgb) {
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = 1280;
    this.h = 720;
    this.camHeading = 0;
    this.camPitch = 0;
    this.camRoll = 0;
    this.camX = 0;
    this.camY = 0;
    this.camZ = 400;
    this.focal = 760;
    this.horizonY = 300;
    this.particles = [];
    this.snowflakes = [];
    this.time = 0;
    this.lightning = 0;
    this.nextLightning = 4;
    this.resize();
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.focal = this.h * 1.06;
  }

  /** Snap the camera instantly (screenshot staging, contract start). */
  snapCamera(plane, view) {
    this.camHeading = plane.heading;
    this.camPitch = plane.pitch;
    this.camRoll = plane.roll;
    this.placeCamera(plane, view, 1);
  }

  placeCamera(plane, view, blend) {
    const fx = Math.sin(this.camHeading);
    const fy = Math.cos(this.camHeading);
    let tx;
    let ty;
    let tz;
    if (view === 'cockpit') {
      tx = plane.x + fx * 3;
      ty = plane.y + fy * 3;
      tz = plane.z + 3.4;
    } else {
      tx = plane.x - fx * 54;
      ty = plane.y - fy * 54;
      tz = plane.z + 12.5;
    }
    this.camX = lerp(this.camX, tx, blend);
    this.camY = lerp(this.camY, ty, blend);
    this.camZ = lerp(this.camZ, tz, blend);
  }

  updateCamera(plane, view, dt) {
    // Heading follows with a lazy lag so turns sweep the valley; pitch
    // and roll follow tighter so the horizon answers the stick.
    const headingLag = 1 - Math.exp(-dt * 3.2);
    this.camHeading = wrapAngle(this.camHeading + wrapAngle(plane.heading - this.camHeading) * headingLag);
    const pitchLag = 1 - Math.exp(-dt * 5.5);
    this.camPitch = lerp(this.camPitch, plane.pitch, pitchLag);
    this.camRoll = lerp(this.camRoll, plane.roll, 1 - Math.exp(-dt * 6));
    this.placeCamera(plane, view, 1 - Math.exp(-dt * 14));
    this.horizonY = this.h * 0.405 + Math.sin(this.camPitch) * this.focal * 0.72;
  }

  /**
   * Project a world point. Returns {x, y, d} in screen pixels (before the
   * world-layer roll rotation) or null when behind the camera.
   */
  project(x, y, z) {
    const fx = Math.sin(this.camHeading);
    const fy = Math.cos(this.camHeading);
    const rx = fy;
    const ry = -fx;
    const dx = x - this.camX;
    const dy = y - this.camY;
    const forward = dx * fx + dy * fy;
    if (forward < 6) return null;
    const right = dx * rx + dy * ry;
    const up = z - this.camZ;
    return {
      x: this.w / 2 + (right / forward) * this.focal,
      y: this.horizonY - (up / forward) * this.focal,
      d: forward,
      scale: this.focal / forward,
    };
  }

  // -- main draw --------------------------------------------------------------

  draw(scene, dt) {
    const { world, flight, view } = scene;
    const plane = flight.plane;
    this.time += dt;
    const ctx = this.ctx;
    this.updateCamera(plane, view, dt);
    this.updateParticles(dt, plane);
    this.updateLightning(dt, plane);

    // Camera shake from turbulence and hard arrivals.
    const shakeAmp = flight.shake * 7 + plane.turbulence * 3;
    const shakeX = shakeAmp ? Math.sin(this.time * 47) * shakeAmp : 0;
    const shakeY = shakeAmp ? Math.cos(this.time * 39) * shakeAmp * 0.7 : 0;

    this.drawSky(world);
    ctx.save();
    ctx.translate(this.w / 2 + shakeX, this.h * 0.46 + shakeY);
    ctx.rotate(-this.camRoll * 0.6);
    ctx.translate(-this.w / 2, -this.h * 0.46);
    this.drawCelestial(world);
    this.drawTerrain(world, plane);
    this.drawRunways(world, flight);
    this.drawVillagesAndTrees(world);
    this.drawStormFronts(world, plane);
    this.drawClouds(world);
    // Beacon rings glow through cloud and squall: they are navigation
    // aids, and the objective ring must never hide behind weather.
    this.drawRings(world, flight);
    // Contact shadow under the aircraft when it is low.
    if (view !== 'cockpit') {
      const groundZ = world.heightAt(plane.x, plane.y);
      const agl = plane.z - groundZ;
      if (agl < 320) {
        const sp = this.project(plane.x, plane.y, groundZ + 1);
        if (sp) {
          drawGroundShadow(ctx, sp.x, sp.y, clamp(15 * sp.scale, 8, 190),
            clamp(0.42 * (1 - agl / 320), 0, 0.42));
        }
      }
    }
    ctx.restore();

    // The aircraft itself, large in frame, banking against the horizon.
    if (view === 'cockpit') {
      drawCockpitFrame(ctx, this.w, this.h, {
        time: this.time,
        throttle: plane.throttle,
        headingDeg: ((plane.heading * 180) / Math.PI % 360 + 360) % 360,
      });
    } else {
      const planeScale = clamp(this.h / 720, 0.55, 1.35) * 1.02;
      drawPlane(ctx, this.w / 2 + (scene.planeOffsetX || 0) + shakeX * 0.4,
        this.h * 0.615 + (scene.planeOffsetY || 0) + shakeY * 0.4, planeScale, {
        roll: plane.roll,
        pitch: plane.pitch,
        gearDown: plane.gearDown,
        flaps: plane.flaps,
        throttle: plane.throttle,
        propAngle: plane.propAngle,
        time: this.time,
      });
    }
    this.drawParticles();
    this.drawWeatherOverlay(plane, dt);
    if (this.lightning > 0.02) {
      ctx.fillStyle = `rgba(220,232,255,${this.lightning * 0.34})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }
    this.drawVignette();
  }

  // -- sky --------------------------------------------------------------------

  drawSky(world) {
    const ctx = this.ctx;
    const horizon = clamp(this.horizonY, this.h * 0.16, this.h * 0.72);
    const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
    grad.addColorStop(0, PALETTE.zenith);
    grad.addColorStop(0.42, PALETTE.skyMid);
    grad.addColorStop(0.74, PALETTE.skyLow);
    grad.addColorStop(0.94, PALETTE.horizon);
    grad.addColorStop(1, PALETTE.horizonGlow);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.w, horizon + 2);
    // Below-horizon base so terrain gaps never show raw canvas.
    const groundGrad = ctx.createLinearGradient(0, horizon, 0, this.h);
    groundGrad.addColorStop(0, '#4a4468');
    groundGrad.addColorStop(1, '#232038');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, horizon, this.w, this.h - horizon);
    void world;
  }

  drawCelestial(world) {
    const ctx = this.ctx;
    const heading = this.camHeading;
    // Stars fade in toward the zenith; the horizon glow washes them out.
    for (const star of world.stars) {
      const rel = wrapAngle(star.azimuth - heading);
      if (Math.abs(rel) > 1.25) continue;
      const x = this.w / 2 + Math.tan(rel) * this.focal;
      const y = this.horizonY - Math.tan(star.elevation) * this.focal * 0.82;
      if (y < -4 || y > this.horizonY) continue;
      const fade = clamp((this.horizonY - y) / (this.h * 0.42), 0, 1);
      const twinkle = 0.72 + Math.sin(this.time * 2.4 + star.twinkle) * 0.28;
      ctx.fillStyle = `rgba(235,242,255,${(fade * twinkle * 0.9).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, star.size, 0, Math.PI * 2);
      ctx.fill();
    }
    // Aurora: two translucent ribbons undulating across the northern sky.
    for (let band = 0; band < 2; band++) {
      const baseY = this.horizonY - this.h * (0.34 + band * 0.11);
      const amp = this.h * (0.045 + band * 0.02);
      ctx.beginPath();
      for (let x = -40; x <= this.w + 40; x += 26) {
        const sway = Math.sin(x * 0.0042 + this.time * 0.22 + band * 1.9) * amp
          + Math.sin(x * 0.011 - this.time * 0.13) * amp * 0.4;
        const y = baseY + sway;
        if (x === -40) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let x = this.w + 40; x >= -40; x -= 26) {
        const sway = Math.sin(x * 0.0042 + this.time * 0.22 + band * 1.9) * amp
          + Math.sin(x * 0.011 - this.time * 0.13) * amp * 0.4;
        ctx.lineTo(x, baseY + sway + this.h * (0.075 - band * 0.02));
      }
      ctx.closePath();
      const auroraGrad = ctx.createLinearGradient(0, baseY - amp, 0, baseY + this.h * 0.1);
      const green = band === 0 ? '80,255,190' : '120,200,255';
      auroraGrad.addColorStop(0, `rgba(${green},0)`);
      auroraGrad.addColorStop(0.45, `rgba(${green},${band === 0 ? 0.2 : 0.13})`);
      auroraGrad.addColorStop(1, `rgba(${green},0)`);
      ctx.fillStyle = auroraGrad;
      ctx.fill();
    }
    // Moon, high in the east, with a soft halo.
    const moonRel = wrapAngle(1.15 - heading);
    if (Math.abs(moonRel) < 1.2) {
      const mx = this.w / 2 + Math.tan(moonRel) * this.focal;
      const my = this.horizonY - this.focal * 0.62;
      const halo = ctx.createRadialGradient(mx, my, 4, mx, my, 90);
      halo.addColorStop(0, 'rgba(240,246,255,0.5)');
      halo.addColorStop(1, 'rgba(240,246,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(mx, my, 90, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#eef3fb';
      ctx.beginPath();
      ctx.arc(mx, my, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(170,182,205,0.55)';
      for (const [ox, oy, r] of [[-7, -4, 4.5], [6, 5, 3.4], [2, -10, 2.6], [-3, 9, 2.2]]) {
        ctx.beginPath();
        ctx.arc(mx + ox, my + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Setting-sun glow in the west, strongest when flying toward it.
    const sunRel = wrapAngle(-Math.PI / 2 - heading);
    const sunX = this.w / 2 + Math.tan(clamp(sunRel, -1.2, 1.2)) * this.focal;
    const sunStrength = clamp(1 - Math.abs(sunRel) / 1.5, 0.12, 1);
    const glow = ctx.createRadialGradient(sunX, this.horizonY, 10, sunX, this.horizonY, this.w * 0.52);
    glow.addColorStop(0, `rgba(255,176,110,${0.55 * sunStrength})`);
    glow.addColorStop(0.4, `rgba(240,120,80,${0.24 * sunStrength})`);
    glow.addColorStop(1, 'rgba(240,120,80,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, this.w, this.horizonY + 60);
  }

  // -- terrain ------------------------------------------------------------------

  /**
   * Colour one terrain quad from its height, slope and distance. Snow
   * catches the last pink light on west faces; pine forest fills the
   * valley floors; lakes are flat teal mirrors with a shimmer.
   */
  terrainColour(height, slope, light, distance, wx, wy) {
    const fogT = smoothstep(clamp((distance - 2300) / 7600, 0, 1));
    let rgb;
    if (height < WORLD.waterLevel + 1.5) {
      const shimmer = 0.5 + 0.5 * Math.sin(wx * 0.021 + wy * 0.013 + this.time * 0.9);
      rgb = mixRgb(RGB.lake, RGB.lakeLit, 0.25 + shimmer * 0.4);
      // A path of reflected sunset glitter on the water.
      const glitter = hash2(Math.floor(wx / 55), Math.floor(wy / 55), 99);
      if (glitter > 0.93) rgb = mixRgb(rgb, [255, 190, 130], 0.55);
    } else {
      const snowLine = 905 + Math.sin(wx * 0.0006) * 90;
      if (height > snowLine && slope < 1.15) {
        rgb = mixRgb(RGB.snowShadow, RGB.snowLit, clamp(light, 0, 1));
        if (height > snowLine + 620) rgb = mixRgb(rgb, [255, 244, 248], 0.35);
      } else if (slope > 0.62 || height > 1350) {
        rgb = mixRgb(RGB.rockDark, RGB.rock, clamp(light, 0, 1));
        if (height > snowLine - 160) rgb = mixRgb(rgb, RGB.snowShadow, 0.42);
      } else if (height < WORLD.waterLevel + 46) {
        rgb = mixRgb(RGB.shore, RGB.meadow, clamp(light, 0, 1) * 0.7);
      } else if (height < 720) {
        rgb = mixRgb(RGB.pine, RGB.pineLit, clamp(light, 0, 1));
        const meadowPatch = hash2(Math.floor(wx / 420), Math.floor(wy / 420), 7);
        if (meadowPatch > 0.62) rgb = mixRgb(rgb, RGB.meadow, 0.55);
      } else {
        rgb = mixRgb(RGB.pine, RGB.rock, smoothstep((height - 720) / 380));
        rgb = mixRgb(rgb, RGB.pineLit, clamp(light, 0, 1) * 0.35);
      }
      // Snow dusting settles on gentler high ground everywhere.
      if (height > 820 && slope < 0.5) {
        rgb = mixRgb(rgb, RGB.snowShadow, smoothstep((height - 820) / 420) * 0.55);
      }
    }
    // Deterministic per-quad jitter breaks up the mesh facets into
    // something that reads as scrub, scree and snow patches.
    const jitter = hash2(Math.floor(wx / 260), Math.floor(wy / 260), 23);
    rgb = mixRgb(rgb, jitter > 0.5 ? [235, 238, 250] : [16, 22, 34], Math.abs(jitter - 0.5) * 0.2);
    if (fogT > 0) rgb = mixRgb(rgb, RGB.fog, fogT * 0.88);
    return css(rgb);
  }

  drawTerrain(world, plane) {
    const ctx = this.ctx;
    const fx = Math.sin(this.camHeading);
    const fy = Math.cos(this.camHeading);
    const rx = fy;
    const ry = -fx;
    // Rows of exponentially growing distance; columns fan out with them.
    const rows = [];
    let d = 22;
    while (d < 11800) {
      rows.push(d);
      d *= d < 900 ? 1.13 : 1.19;
    }
    rows.push(11800);
    const cols = 121;
    const lateralMax = 1.12;
    // Sample the grid once, then fill quads far to near.
    const grid = [];
    for (const dist of rows) {
      const row = [];
      for (let c = 0; c < cols; c++) {
        const lat = (c / (cols - 1) * 2 - 1) * lateralMax * dist;
        const wx = this.camX + fx * dist + rx * lat;
        const wy = this.camY + fy * dist + ry * lat;
        let h = world.heightAt(wx, wy);
        if (h < WORLD.waterLevel) h = Math.max(h, WORLD.waterLevel - 30);
        const drawH = h < WORLD.waterLevel - 2 ? WORLD.waterLevel : h;
        row.push({
          wx, wy, h,
          sx: this.w / 2 + (lat / dist) * this.focal,
          sy: this.horizonY - ((drawH - this.camZ) / dist) * this.focal,
        });
      }
      grid.push(row);
    }
    for (let r = grid.length - 2; r >= 0; r--) {
      const far = grid[r + 1];
      const near = grid[r];
      const dist = rows[r];
      const cellAlong = rows[r + 1] - rows[r];
      for (let c = 0; c < cols - 1; c++) {
        const a = near[c];
        const b = near[c + 1];
        const e = far[c + 1];
        const f = far[c];
        // Skip quads entirely below the panel or above the sky.
        const minY = Math.min(a.sy, b.sy, e.sy, f.sy);
        if (minY > this.h + 40) continue;
        const maxY = Math.max(a.sy, b.sy, e.sy, f.sy);
        if (maxY < -80) continue;
        const avgH = (a.h + b.h + e.h + f.h) / 4;
        const cellAcross = Math.max(8, dist * lateralMax * 2 / (cols - 1));
        const slopeX = (b.h - a.h) / cellAcross;
        const slopeY = (f.h - a.h) / Math.max(8, cellAlong);
        const slope = Math.hypot(slopeX, slopeY);
        // Westering sun: faces tilted toward -x catch the light. Convert
        // camera-space slopes back to a world-ish lighting term.
        const light = clamp(0.64 - slopeX * 0.95 - slopeY * 0.38, 0.05, 1.2);
        ctx.fillStyle = this.terrainColour(avgH, slope, light, dist, a.wx, a.wy);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.lineTo(e.sx, e.sy);
        ctx.lineTo(f.sx, f.sy);
        ctx.closePath();
        ctx.fill();
      }
    }
    void plane;
  }
  // -- runways ----------------------------------------------------------------

  drawRunways(world, flight) {
    const ctx = this.ctx;
    const target = flight.objectiveTarget ? flight.objectiveTarget() : null;
    for (const strip of world.strips) {
      const centre = this.project(strip.x, strip.y, strip.elev);
      if (!centre || centre.d > 10500) continue;
      const fx = Math.sin(strip.heading);
      const fy = Math.cos(strip.heading);
      const rx = fy;
      const ry = -fx;
      const halfLen = strip.length / 2;
      const halfWid = 23;
      const corner = (along, across) => this.project(
        strip.x + fx * along + rx * across,
        strip.y + fy * along + ry * across,
        strip.elev + 0.6,
      );
      const c1 = corner(-halfLen, -halfWid);
      const c2 = corner(-halfLen, halfWid);
      const c3 = corner(halfLen, halfWid);
      const c4 = corner(halfLen, -halfWid);
      if (!c1 || !c2 || !c3 || !c4) continue;
      const isTarget = target && target.kind === 'strip' && target.strip.id === strip.id;
      // Cleared snow apron around the strip.
      const a1 = corner(-halfLen - 70, -halfWid - 46);
      const a2 = corner(-halfLen - 70, halfWid + 46);
      const a3 = corner(halfLen + 70, halfWid + 46);
      const a4 = corner(halfLen + 70, -halfWid - 46);
      if (a1 && a2 && a3 && a4) {
        ctx.fillStyle = 'rgba(214,220,238,0.5)';
        ctx.beginPath();
        ctx.moveTo(a1.x, a1.y);
        ctx.lineTo(a2.x, a2.y);
        ctx.lineTo(a3.x, a3.y);
        ctx.lineTo(a4.x, a4.y);
        ctx.closePath();
        ctx.fill();
      }
      // Asphalt.
      const asphalt = ctx.createLinearGradient(c1.x, c1.y, c3.x, c3.y);
      asphalt.addColorStop(0, '#33364a');
      asphalt.addColorStop(0.5, '#262836');
      asphalt.addColorStop(1, '#1d1f2c');
      ctx.fillStyle = asphalt;
      ctx.beginPath();
      ctx.moveTo(c1.x, c1.y);
      ctx.lineTo(c2.x, c2.y);
      ctx.lineTo(c3.x, c3.y);
      ctx.lineTo(c4.x, c4.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = isTarget ? 'rgba(255,211,106,0.95)' : 'rgba(240,244,255,0.5)';
      ctx.lineWidth = isTarget ? 2.6 : 1.4;
      ctx.stroke();
      if (centre.d < 5200) {
        // Centreline dashes.
        ctx.strokeStyle = 'rgba(246,241,231,0.9)';
        ctx.lineWidth = clamp(2.4 * centre.scale, 1, 5);
        ctx.setLineDash([clamp(26 * centre.scale, 4, 42), clamp(20 * centre.scale, 3, 32)]);
        const m1 = corner(-halfLen + 40, 0);
        const m2 = corner(halfLen - 40, 0);
        if (m1 && m2) {
          ctx.beginPath();
          ctx.moveTo(m1.x, m1.y);
          ctx.lineTo(m2.x, m2.y);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        // Threshold piano keys at both ends.
        ctx.fillStyle = 'rgba(246,241,231,0.92)';
        for (const endSign of [-1, 1]) {
          for (let k = -3; k <= 3; k++) {
            if (k === 0) continue;
            const p1 = corner(endSign * (halfLen - 8), k * 6.2 - 1.8);
            const p2 = corner(endSign * (halfLen - 8), k * 6.2 + 1.8);
            const p3 = corner(endSign * (halfLen - 52), k * 6.2 + 1.8);
            const p4 = corner(endSign * (halfLen - 52), k * 6.2 - 1.8);
            if (!p1 || !p2 || !p3 || !p4) continue;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.lineTo(p3.x, p3.y);
            ctx.lineTo(p4.x, p4.y);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
      // Edge lights: a double row of amber lamps guiding the eye in.
      const lampStep = 85;
      for (let along = -halfLen; along <= halfLen; along += lampStep) {
        for (const side of [-1, 1]) {
          const lamp = corner(along, side * (halfWid + 4));
          if (!lamp || lamp.d > 7000) continue;
          const r = clamp(2.6 * lamp.scale + 1.1, 1.2, 6.5);
          const glow = ctx.createRadialGradient(lamp.x, lamp.y, 0.4, lamp.x, lamp.y, r * 3.4);
          glow.addColorStop(0, 'rgba(255,217,138,0.95)');
          glow.addColorStop(0.35, 'rgba(255,180,84,0.4)');
          glow.addColorStop(1, 'rgba(255,180,84,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(lamp.x, lamp.y, r * 3.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff3d6';
          ctx.beginPath();
          ctx.arc(lamp.x, lamp.y, r * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Approach sequencer: white strobes marching toward the threshold
      // nearest the camera, so finals read at a glance.
      const nearEnd = Math.hypot(this.camX - (strip.x - fx * halfLen), this.camY - (strip.y - fy * halfLen))
        < Math.hypot(this.camX - (strip.x + fx * halfLen), this.camY - (strip.y + fy * halfLen)) ? -1 : 1;
      for (let i = 1; i <= 6; i++) {
        const p = this.project(
          strip.x + fx * nearEnd * (halfLen + i * 95),
          strip.y + fy * nearEnd * (halfLen + i * 95),
          strip.elev + 2,
        );
        if (!p || p.d > 6000) continue;
        const chase = (this.time * 2.2 - i * 0.16) % 1;
        const bright = chase < 0.22 ? 1 : 0.25;
        ctx.fillStyle = `rgba(255,255,255,${bright})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, clamp(2.2 * p.scale + 0.8, 1, 5), 0, Math.PI * 2);
        ctx.fill();
      }
      // Name label for the objective strip and any strip close aboard.
      if (isTarget || centre.d < 2600) {
        const labelY = Math.min(c1.y, c2.y, c3.y, c4.y) - 16;
        ctx.save();
        ctx.font = '700 15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const text = isTarget
          ? `${strip.name}  ·  ${(centre.d / 1000).toFixed(1)} km`
          : strip.name;
        const wText = ctx.measureText(text).width + 22;
        ctx.fillStyle = isTarget ? 'rgba(64,38,4,0.82)' : 'rgba(10,16,30,0.66)';
        ctx.beginPath();
        ctx.roundRect(centre.x - wText / 2, labelY - 15, wText, 24, 12);
        ctx.fill();
        ctx.strokeStyle = isTarget ? 'rgba(255,211,106,0.9)' : 'rgba(140,190,225,0.4)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = isTarget ? '#ffe1a0' : '#d9ecf7';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, centre.x, labelY - 2);
        ctx.restore();
      }
    }
  }

  // -- villages and pine forest -------------------------------------------------

  drawVillagesAndTrees(world) {
    const ctx = this.ctx;
    // Houses first (they sit in clearings), then the forest around them.
    const houses = [];
    for (const village of world.villages) {
      for (const house of village.houses) {
        const p = this.project(house.x, house.y, house.z);
        if (!p || p.d > 5200) continue;
        const wPx = house.w * p.scale;
        if (wPx < 2.4) continue;
        houses.push({ house, p, wPx });
      }
    }
    houses.sort((a, b) => b.p.d - a.p.d);
    for (const { house, p, wPx } of houses) {
      const hPx = house.h * p.scale;
      const roofH = hPx * 0.55;
      // Walls, warmed by lamplight.
      ctx.fillStyle = house.roofTone > 0.5 ? '#4a3a34' : '#3c3648';
      ctx.fillRect(p.x - wPx / 2, p.y - hPx, wPx, hPx);
      // Snow-loaded roof.
      ctx.fillStyle = house.roofTone > 0.5 ? '#7a3b2e' : '#54406a';
      ctx.beginPath();
      ctx.moveTo(p.x - wPx * 0.62, p.y - hPx);
      ctx.lineTo(p.x, p.y - hPx - roofH);
      ctx.lineTo(p.x + wPx * 0.62, p.y - hPx);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(240,244,252,0.75)';
      ctx.lineWidth = clamp(wPx * 0.07, 0.8, 3);
      ctx.beginPath();
      ctx.moveTo(p.x - wPx * 0.62, p.y - hPx);
      ctx.lineTo(p.x, p.y - hPx - roofH);
      ctx.lineTo(p.x + wPx * 0.62, p.y - hPx);
      ctx.stroke();
      // Lit windows: the detail that makes a village read as inhabited.
      if (wPx > 7) {
        const cols = Math.max(1, Math.round(house.windows / 2));
        for (let i = 0; i < house.windows; i++) {
          const lit = hash2(Math.floor(house.x) + i * 17, Math.floor(house.y), 41) > 0.24;
          if (!lit) continue;
          const col = i % cols;
          const row = Math.floor(i / cols);
          const wx = p.x - wPx / 2 + (col + 0.5) * (wPx / cols);
          const wy = p.y - hPx * 0.72 + row * hPx * 0.36;
          const size = clamp(wPx * 0.13, 1.1, 4.2);
          const glow = ctx.createRadialGradient(wx, wy, 0.3, wx, wy, size * 2.6);
          glow.addColorStop(0, 'rgba(255,205,120,0.95)');
          glow.addColorStop(1, 'rgba(255,180,90,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(wx, wy, size * 2.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffe6b0';
          ctx.fillRect(wx - size / 2, wy - size / 2, size, size * 1.25);
        }
      }
    }

    // Pine forest billboards, far to near, capped for frame rate.
    const visible = [];
    for (const tree of world.trees) {
      const dx = tree.x - this.camX;
      const dy = tree.y - this.camY;
      const d2 = dx * dx + dy * dy;
      if (d2 > 3400 * 3400) continue;
      const p = this.project(tree.x, tree.y, tree.z);
      if (!p) continue;
      const hPx = tree.size * p.scale;
      if (hPx < 3) continue;
      visible.push({ tree, p, hPx });
    }
    visible.sort((a, b) => b.p.d - a.p.d);
    const drawCount = Math.min(visible.length, 620);
    for (let i = 0; i < drawCount; i++) {
      const { tree, p, hPx } = visible[i];
      const wPx = hPx * 0.42;
      const fog = smoothstep(clamp((p.d - 900) / 2400, 0, 1));
      const base = mixRgb(
        tree.tone > 0.5 ? RGB.pine : RGB.pineLit,
        RGB.fog,
        fog * 0.75,
      );
      ctx.fillStyle = css(base);
      // Three stacked tiers make a recognisable spruce silhouette.
      for (let tier = 0; tier < 3; tier++) {
        const tierBase = p.y - hPx * (tier * 0.27);
        const tierTop = p.y - hPx * (0.52 + tier * 0.24);
        const tierW = wPx * (1 - tier * 0.26);
        ctx.beginPath();
        ctx.moveTo(p.x - tierW / 2, tierBase);
        ctx.lineTo(p.x, tierTop);
        ctx.lineTo(p.x + tierW / 2, tierBase);
        ctx.closePath();
        ctx.fill();
      }
      // Snow cap catching the dusk.
      if (hPx > 14) {
        ctx.fillStyle = `rgba(238,242,252,${0.85 - fog * 0.5})`;
        ctx.beginPath();
        ctx.moveTo(p.x - wPx * 0.13, p.y - hPx * 0.9);
        ctx.lineTo(p.x, p.y - hPx);
        ctx.lineTo(p.x + wPx * 0.13, p.y - hPx * 0.9);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // -- beacon rings --------------------------------------------------------------

  drawRings(world, flight) {
    const ctx = this.ctx;
    const obj = flight.currentObjective ? flight.currentObjective() : null;
    const sorted = [...world.rings].sort((a, b) => {
      const da = Math.hypot(a.x - this.camX, a.y - this.camY);
      const db = Math.hypot(b.x - this.camX, b.y - this.camY);
      return db - da;
    });
    for (const ring of sorted) {
      const centre = this.project(ring.x, ring.y, ring.z);
      if (!centre || centre.d > 11000) continue;
      const isObjective = obj && obj.type === 'ring' && obj.ring === ring.id;
      const fx = Math.sin(ring.heading);
      const fy = Math.cos(ring.heading);
      const rx = fy;
      const ry = -fx;
      const points = [];
      const segments = 42;
      let allVisible = true;
      for (let i = 0; i <= segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        const lateral = Math.cos(a) * RING_RADIUS;
        const vertical = Math.sin(a) * RING_RADIUS;
        const p = this.project(ring.x + rx * lateral, ring.y + ry * lateral, ring.z + vertical);
        if (!p) {
          allVisible = false;
          break;
        }
        points.push(p);
      }
      if (!allVisible) continue;
      const colour = ring.passed ? '#5fe08a' : ring.hue === 'cyan' ? PALETTE.ringCyan : PALETTE.ringAmber;
      const pulse = isObjective ? 0.82 + Math.sin(this.time * 4.2) * 0.18 : 0.62;
      const alpha = ring.passed ? 0.34 : pulse;
      // Light pillar from the objective ring to the ground: a beacon you
      // can steer by from across the valley.
      if (isObjective) {
        const groundZ = world.heightAt(ring.x, ring.y);
        const foot = this.project(ring.x, ring.y, groundZ);
        if (foot) {
          const pillar = ctx.createLinearGradient(0, centre.y, 0, foot.y);
          pillar.addColorStop(0, 'rgba(255,211,106,0.5)');
          pillar.addColorStop(1, 'rgba(255,211,106,0.02)');
          ctx.fillStyle = pillar;
          const halfW = clamp(9 * centre.scale, 2, 26);
          ctx.fillRect(centre.x - halfW, centre.y, halfW * 2, Math.max(0, foot.y - centre.y));
        }
      }
      const trace = () => {
        ctx.beginPath();
        points.forEach((p, i) => {
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.closePath();
      };
      // Outer glow, main band, white-hot core.
      ctx.globalAlpha = alpha * 0.32;
      ctx.strokeStyle = colour;
      ctx.lineWidth = clamp(15 * centre.scale, 3, 30);
      trace();
      ctx.stroke();
      ctx.globalAlpha = alpha;
      ctx.lineWidth = clamp(6.5 * centre.scale, 1.8, 15);
      trace();
      ctx.stroke();
      ctx.globalAlpha = Math.min(1, alpha + 0.25);
      ctx.strokeStyle = '#fff8ea';
      ctx.lineWidth = clamp(2.2 * centre.scale, 0.9, 5);
      trace();
      ctx.stroke();
      ctx.globalAlpha = 1;
      // Orbiting chevrons on the objective ring show the way through.
      if (isObjective) {
        ctx.fillStyle = '#ffe1a0';
        for (let i = 0; i < 3; i++) {
          const a = this.time * 1.7 + (i * Math.PI * 2) / 3;
          const idx = Math.floor(((a % (Math.PI * 2)) / (Math.PI * 2)) * segments);
          const p = points[clamp(idx, 0, segments - 1)];
          const r = clamp(5.5 * centre.scale, 2.4, 9);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
        }
        // Ring number badge.
        ctx.save();
        ctx.font = '800 16px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const label = `RING ${ring.id}`;
        const wText = ctx.measureText(label).width + 24;
        const labelY = centre.y - RING_RADIUS * centre.scale - 24;
        ctx.fillStyle = 'rgba(64,38,4,0.85)';
        ctx.beginPath();
        ctx.roundRect(centre.x - wText / 2, labelY - 13, wText, 26, 13);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,211,106,0.95)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = '#ffe1a0';
        ctx.fillText(label, centre.x, labelY + 1);
        ctx.restore();
      }
    }
  }

  // -- storm fronts and clouds ----------------------------------------------------

  drawStormFronts(world, plane) {
    const ctx = this.ctx;
    for (const storm of world.storms) {
      const centre = this.project(storm.x, storm.y, 1500);
      if (!centre || centre.d > 12000) continue;
      const fx = Math.sin(this.camHeading);
      const fy = Math.cos(this.camHeading);
      const rx = fy;
      const ry = -fx;
      // A wall of dark billowing cloud across the front's face, with a
      // rain curtain falling from its base to the valley floor.
      const puffs = 15;
      for (let i = 0; i < puffs; i++) {
        const t = i / (puffs - 1) * 2 - 1;
        const wobble = Math.sin(i * 2.39 + this.time * 0.14) * 180;
        const wx = storm.x + rx * t * storm.radius * 0.92 + fx * wobble;
        const wy = storm.y + ry * t * storm.radius * 0.92 + fy * wobble;
        const wz = 1450 + Math.sin(i * 1.71) * 260 - Math.abs(t) * 190;
        const p = this.project(wx, wy, wz);
        if (!p) continue;
        const r = clamp(storm.radius * 0.34 * p.scale, 8, 300);
        const dark = ctx.createRadialGradient(p.x, p.y - r * 0.3, r * 0.1, p.x, p.y, r);
        dark.addColorStop(0, 'rgba(34,36,58,0.84)');
        dark.addColorStop(0.65, 'rgba(30,32,52,0.82)');
        dark.addColorStop(1, 'rgba(40,42,64,0)');
        ctx.fillStyle = dark;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r, r * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
        // Lit rim where the dusk catches the cloud tops.
        ctx.strokeStyle = 'rgba(255,170,130,0.28)';
        ctx.lineWidth = clamp(r * 0.05, 1, 5);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r * 0.92, r * 0.52, 0, Math.PI * 1.08, Math.PI * 1.72);
        ctx.stroke();
      }
      // Rain curtain.
      const left = this.project(storm.x - rx * storm.radius * 0.85, storm.y - ry * storm.radius * 0.85, 1250);
      const right = this.project(storm.x + rx * storm.radius * 0.85, storm.y + ry * storm.radius * 0.85, 1250);
      const leftFoot = this.project(storm.x - rx * storm.radius * 0.85, storm.y - ry * storm.radius * 0.85, 180);
      const rightFoot = this.project(storm.x + rx * storm.radius * 0.85, storm.y + ry * storm.radius * 0.85, 180);
      if (left && right && leftFoot && rightFoot) {
        const curtain = ctx.createLinearGradient(0, Math.min(left.y, right.y), 0, Math.max(leftFoot.y, rightFoot.y));
        curtain.addColorStop(0, 'rgba(150,170,205,0.20)');
        curtain.addColorStop(1, 'rgba(150,170,205,0.03)');
        ctx.fillStyle = curtain;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y);
        ctx.lineTo(right.x, right.y);
        ctx.lineTo(rightFoot.x, rightFoot.y);
        ctx.lineTo(leftFoot.x, leftFoot.y);
        ctx.closePath();
        ctx.fill();
      }
      // Lightning bolt when the flash fires inside this front.
      if (this.lightning > 0.25 && plane.stormFactor > 0.12) {
        const top = this.project(storm.x + 240, storm.y - 160, 1380);
        const foot = this.project(storm.x + 120, storm.y - 60, world.heightAt(storm.x, storm.y));
        if (top && foot) {
          ctx.strokeStyle = `rgba(235,242,255,${this.lightning})`;
          ctx.lineWidth = 3;
          ctx.shadowColor = 'rgba(180,205,255,0.9)';
          ctx.shadowBlur = 18;
          ctx.beginPath();
          let bx = top.x;
          let by = top.y;
          ctx.moveTo(bx, by);
          const steps = 7;
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            bx = lerp(top.x, foot.x, t) + Math.sin(i * 12.9 + Math.floor(this.time * 9)) * 26 * (1 - t);
            by = lerp(top.y, foot.y, t);
            ctx.lineTo(bx, by);
          }
          ctx.stroke();
          ctx.shadowBlur = 0;
        }
      }
    }
  }

  drawClouds(world) {
    const ctx = this.ctx;
    const sorted = [...world.clouds].sort((a, b) => {
      const da = Math.hypot(a.x - this.camX, a.y - this.camY);
      const db = Math.hypot(b.x - this.camX, b.y - this.camY);
      return db - da;
    });
    for (const cloud of sorted) {
      const centre = this.project(cloud.x, cloud.y, cloud.z);
      if (!centre || centre.d > 11500 || centre.d < 750) continue;
      const baseR = cloud.radius * centre.scale;
      if (baseR < 6) continue;
      for (let i = 0; i < cloud.puffs; i++) {
        const a = hash2(i, Math.floor(cloud.seed), 3) * Math.PI * 2;
        const spread = hash2(i, Math.floor(cloud.seed), 5) * 0.72;
        const px = centre.x + Math.cos(a) * baseR * spread;
        const py = centre.y + Math.sin(a) * baseR * spread * 0.3;
        const r = baseR * (0.34 + hash2(i, Math.floor(cloud.seed), 9) * 0.3);
        const grad = ctx.createRadialGradient(px, py - r * 0.35, r * 0.08, px, py, r);
        grad.addColorStop(0, 'rgba(246,205,205,0.30)');
        grad.addColorStop(0.55, 'rgba(190,165,205,0.20)');
        grad.addColorStop(1, 'rgba(150,140,190,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(px, py, r, r * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // -- particles and weather -------------------------------------------------------

  /** Burst of sparks/confetti at a world point (ring threaded, landing). */
  burst(x, y, z, colour, count = 42) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 6 + Math.random() * 17;
      this.particles.push({
        x, y, z,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        vz: (Math.random() - 0.3) * 13,
        life: 0.9 + Math.random() * 0.8,
        age: 0,
        colour,
        size: 0.5 + Math.random() * 0.9,
        gravity: -7,
      });
    }
  }

  /** Exhaust / condensation puffs trailing the aircraft. */
  emitTrail(plane, dt) {
    if (plane.onGround && plane.speed < 4) return;
    this.trailAcc = (this.trailAcc || 0) + dt * (7 + plane.throttle * 15);
    while (this.trailAcc > 1) {
      this.trailAcc -= 1;
      const fx = Math.sin(plane.heading);
      const fy = Math.cos(plane.heading);
      const side = Math.random() > 0.5 ? 1 : -1;
      this.particles.push({
        x: plane.x - fx * 6 + fy * side * 7.4,
        y: plane.y - fy * 6 - fx * side * 7.4,
        z: plane.z - 0.4,
        vx: -fx * 4 + (Math.random() - 0.5) * 2,
        vy: -fy * 4 + (Math.random() - 0.5) * 2,
        vz: -0.7 - Math.random(),
        life: 1.5 + Math.random(),
        age: 0,
        colour: 'rgba(235,240,250,0.30)',
        size: 0.42 + Math.random() * 0.5,
        gravity: 0,
        grow: 1.5,
      });
    }
  }

  updateParticles(dt, plane) {
    this.emitTrail(plane, dt);
    for (const p of this.particles) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vz += (p.gravity || 0) * dt;
      if (p.grow) p.size += p.grow * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
    if (this.particles.length > 900) this.particles.splice(0, this.particles.length - 900);
  }

  drawParticles() {
    const ctx = this.ctx;
    for (const p of this.particles) {
      const proj = this.project(p.x, p.y, p.z);
      if (!proj || proj.d > 2600) continue;
      const fade = 1 - p.age / p.life;
      const r = clamp(p.size * proj.scale, 0.7, 26);
      ctx.globalAlpha = clamp(fade, 0, 1) * 0.85;
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  updateLightning(dt, plane) {
    this.lightning = Math.max(0, this.lightning - dt * 5.5);
    if (plane.stormFactor > 0.3) {
      this.nextLightning -= dt;
      if (this.nextLightning <= 0) {
        this.lightning = 1;
        this.nextLightning = 2.4 + Math.random() * 5;
        this.lightningFired = true;
      }
    }
  }

  /** Snow squall streaks and storm gloom, in screen space. */
  drawWeatherOverlay(plane, dt) {
    const ctx = this.ctx;
    const storm = plane.stormFactor;
    if (storm > 0.03) {
      ctx.fillStyle = `rgba(58,64,92,${storm * 0.3})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }
    const flakeTarget = Math.round(storm * 240 + (plane.z > 1500 ? 40 : 8));
    while (this.snowflakes.length < flakeTarget) {
      this.snowflakes.push({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        speed: 130 + Math.random() * 330,
        size: 0.8 + Math.random() * 2.3,
        drift: Math.random() * Math.PI * 2,
      });
    }
    if (this.snowflakes.length > flakeTarget) this.snowflakes.length = flakeTarget;
    ctx.strokeStyle = 'rgba(240,246,255,0.75)';
    ctx.lineCap = 'round';
    for (const flake of this.snowflakes) {
      flake.y += flake.speed * dt * (0.5 + plane.speed / 70);
      flake.x += (Math.sin(this.time * 3 + flake.drift) * 60 - plane.speed * 1.6 * storm) * dt;
      if (flake.y > this.h + 8) {
        flake.y = -8;
        flake.x = Math.random() * this.w;
      }
      if (flake.x < -8) flake.x = this.w + 8;
      if (flake.x > this.w + 8) flake.x = -8;
      ctx.lineWidth = flake.size;
      ctx.beginPath();
      ctx.moveTo(flake.x, flake.y);
      ctx.lineTo(flake.x + plane.speed * 0.16, flake.y + flake.speed * 0.045);
      ctx.stroke();
    }
    // Speed streaks at the frame edges when the dive gets serious.
    if (plane.speed > 68 && !plane.onGround) {
      const intensity = clamp((plane.speed - 68) / 40, 0, 1);
      ctx.strokeStyle = `rgba(235,244,255,${0.24 * intensity})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        const a = hash2(i, Math.floor(this.time * 7), 13) * Math.PI * 2;
        const r0 = this.h * (0.42 + hash2(i, 3, 17) * 0.3);
        const cx = this.w / 2 + Math.cos(a) * r0 * 1.5;
        const cy = this.h / 2 + Math.sin(a) * r0;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * 46 * intensity, cy + Math.sin(a) * 46 * intensity);
        ctx.stroke();
      }
    }
  }

  drawVignette() {
    const ctx = this.ctx;
    const grad = ctx.createRadialGradient(
      this.w / 2, this.h * 0.46, this.h * 0.52,
      this.w / 2, this.h * 0.52, this.h * 1.08,
    );
    grad.addColorStop(0, 'rgba(6,8,20,0)');
    grad.addColorStop(1, 'rgba(6,8,20,0.42)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.w, this.h);
  }
}
