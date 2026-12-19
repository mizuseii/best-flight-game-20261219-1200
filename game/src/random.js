// random.js — deterministic seeded randomness for Glacier Wing Rescue.
// Every scattered tree, village house, cloud and snowflake in the alpine
// valley comes from these generators, so a given seed always builds the
// same world. Screenshot staging relies on that: ?shot=cover&seed=7 must
// render the identical valley on every machine, every run.

/** Mulberry32: a tiny fast 32-bit PRNG with good avalanche behaviour. */
export function makeRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return function rng() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash a pair of integers to a stable float in [0, 1). Used for value noise. */
export function hash2(ix, iy, seed) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 974634211);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smoothstep interpolation curve, 0 at 0 and 1 at 1 with flat ends. */
export function smoothstep(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** Linear interpolation between a and b. */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Clamp v into [lo, hi]. */
export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Fractal value noise in 2D. `scale` is the lattice spacing in world
 * metres for the first octave; each extra octave halves the spacing and
 * the amplitude. Returns roughly [-1, 1].
 */
export function fbm2(x, y, scale, octaves, seed) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let s = scale;
  for (let o = 0; o < octaves; o++) {
    const gx = x / s;
    const gy = y / s;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = smoothstep(gx - ix);
    const fy = smoothstep(gy - iy);
    const a = hash2(ix, iy, seed + o * 131);
    const b = hash2(ix + 1, iy, seed + o * 131);
    const c = hash2(ix, iy + 1, seed + o * 131);
    const d = hash2(ix + 1, iy + 1, seed + o * 131);
    const v = lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
    sum += (v * 2 - 1) * amp;
    norm += amp;
    amp *= 0.5;
    s *= 0.5;
  }
  return sum / norm;
}

/** Pick a float in [lo, hi) from an rng stream. */
export function range(rng, lo, hi) {
  return lo + rng() * (hi - lo);
}

/** Pick an integer in [lo, hi] inclusive from an rng stream. */
export function intRange(rng, lo, hi) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

/** Pick one element of an array from an rng stream. */
export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

/** Wrap an angle in radians to [-PI, PI]. */
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Shortest signed turn from angle a to angle b, in radians. */
export function angleDelta(a, b) {
  return wrapAngle(b - a);
}

/** Degrees to radians. */
export function deg(d) {
  return (d * Math.PI) / 180;
}

/** Radians to degrees, normalised to [0, 360). */
export function headingDeg(rad) {
  const d = (rad * 180) / Math.PI;
  return ((d % 360) + 360) % 360;
}

/** Format a heading as a three-digit compass string, e.g. "047°". */
export function formatHeading(rad) {
  const d = Math.round(headingDeg(rad)) % 360;
  return String(d).padStart(3, '0') + '°';
}

/** Format seconds as m:ss for contract timers. */
export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m + ':' + String(r).padStart(2, '0');
}

/** Format a distance in metres as "1.24 km" or "640 m". */
export function formatDistance(metres) {
  if (metres >= 1000) return (metres / 1000).toFixed(2) + ' km';
  return Math.round(metres) + ' m';
}
