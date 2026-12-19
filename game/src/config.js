// config.js — the authored alpine valley of Glacier Wing Rescue.
//
// Nine named alpine strips, eighteen beacon rings, six rescue contracts
// and three drifting storm fronts are declared here as data. The title
// screen promises exactly those numbers, so this file is the truth the
// rest of the game is built against: world.js carves terrain around the
// strips, flight.js flies the contracts, render.js draws the rings and
// storm fronts where this file puts them.
//
// Coordinates are metres in a top-down world: +x is east, +y is north,
// +z is altitude above sea level. Headings are radians clockwise from
// north, the way a compass reads.

import { deg } from './random.js';

export const WORLD = {
  // The playable valley is a 26 km square centred on the origin. Peaks
  // ring the edges so a pilot who flies too far meets a wall of rock
  // long before the heightmap runs out.
  halfExtent: 13000,
  heightmapCells: 288,
  waterLevel: 118,
  ceiling: 3400,
  seedDefault: 7,
};

export const PLANE = {
  name: 'Pilatus-style rescue bush plane "R-9"',
  maxSpeed: 92, // m/s, about 179 knots flat out in a dive
  cruiseSpeed: 58,
  stallSpeed: 24,
  stallSpeedFlaps: 19,
  rotateSpeed: 27,
  maxThrottleAccel: 7.5,
  dragK: 0.00092,
  gravity: 9.81,
  maxPitch: deg(38),
  maxRoll: deg(72),
  pitchRate: deg(46),
  rollRate: deg(95),
  yawRate: deg(16),
  turnRateAtFullBank: deg(26),
  fuelCapacity: 100,
  fuelBurnFull: 0.42, // percent per second at full throttle
  hullMax: 100,
  gearDrag: 0.16,
  flapLift: 0.22,
  brakeDecel: 6.5,
  rollingFriction: 1.1,
  safeTouchdownVs: -3.4, // m/s; firmer than this bends the airframe
  hardTouchdownVs: -6.5,
  safeTouchdownSpeed: 46,
};

// ---------------------------------------------------------------------------
// The nine alpine strips. Each has a name a rescue pilot would radio, a
// heading, an elevation the terrain is flattened to, and a village whose
// windows light the valley floor at dusk. `length` is the usable strip.
// ---------------------------------------------------------------------------
export const STRIPS = [
  { id: 'aurora', name: 'Aurora Base', x: 0, y: -3400, heading: deg(4), elev: 210, length: 980, village: 'Aurora Village', home: true },
  { id: 'tealwater', name: 'Tealwater Shore', x: -2600, y: 300, heading: deg(38), elev: 164, length: 860, village: 'Tealwater' },
  { id: 'pinegate', name: 'Pinegate', x: 2900, y: -1500, heading: deg(318), elev: 388, length: 820, village: 'Pinegate Hamlet' },
  { id: 'glacier', name: 'Glacier Tongue', x: -1200, y: 4200, heading: deg(168), elev: 742, length: 900, village: 'Icefall Camp' },
  { id: 'ember', name: 'Ember Hollow', x: 3600, y: 2400, heading: deg(262), elev: 512, length: 780, village: 'Ember Hollow' },
  { id: 'sister', name: 'Sister Peaks Saddle', x: -4600, y: -2600, heading: deg(96), elev: 905, length: 760, village: 'Saddle Refuge' },
  { id: 'lantern', name: 'Lantern Field', x: 1500, y: 5600, heading: deg(196), elev: 468, length: 880, village: 'Lantern Town' },
  { id: 'wolf', name: 'Wolf Creek', x: -5600, y: 1800, heading: deg(52), elev: 356, length: 800, village: 'Wolf Creek' },
  { id: 'summit', name: 'Summit Mercy', x: 5200, y: -4600, heading: deg(288), elev: 1088, length: 720, village: 'Mercy Hut' },
];

// ---------------------------------------------------------------------------
// The eighteen beacon rings. Amber rings are the rescue service's marked
// training gates; cyan rings are storm-survey gates. Contracts chain a
// subset of them into a course. `heading` is the direction you should be
// flying as you thread the ring.
// ---------------------------------------------------------------------------
export const RINGS = [
  { id: 1, x: 120, y: -1900, z: 470, heading: deg(4), hue: 'amber' },
  { id: 2, x: -700, y: -700, z: 560, heading: deg(338), hue: 'amber' },
  { id: 3, x: -1900, y: 250, z: 520, heading: deg(300), hue: 'amber' },
  { id: 4, x: -3100, y: 1300, z: 640, heading: deg(322), hue: 'amber' },
  { id: 5, x: -2400, y: 2700, z: 820, heading: deg(24), hue: 'amber' },
  { id: 6, x: -900, y: 3500, z: 980, heading: deg(84), hue: 'amber' },
  { id: 7, x: 700, y: 3300, z: 900, heading: deg(110), hue: 'amber' },
  { id: 8, x: 2200, y: 2100, z: 760, heading: deg(140), hue: 'amber' },
  { id: 9, x: 3100, y: 500, z: 700, heading: deg(176), hue: 'amber' },
  { id: 10, x: 2900, y: -900, z: 640, heading: deg(196), hue: 'amber' },
  { id: 11, x: 1600, y: -2400, z: 540, heading: deg(232), hue: 'amber' },
  { id: 12, x: -1500, y: -2700, z: 620, heading: deg(282), hue: 'amber' },
  { id: 13, x: -3800, y: -1400, z: 980, heading: deg(306), hue: 'cyan' },
  { id: 14, x: -4800, y: 600, z: 760, heading: deg(18), hue: 'cyan' },
  { id: 15, x: 800, y: 4900, z: 860, heading: deg(64), hue: 'cyan' },
  { id: 16, x: 4400, y: 3300, z: 980, heading: deg(118), hue: 'cyan' },
  { id: 17, x: 4600, y: -3200, z: 1240, heading: deg(214), hue: 'cyan' },
  { id: 18, x: -300, y: 900, z: 1180, heading: deg(44), hue: 'cyan' },
];

export const RING_RADIUS = 46;

// ---------------------------------------------------------------------------
// The three storm fronts. They drift slowly across the valley on fixed
// headings, wrap around the edges, and carry turbulence, snow squalls
// and lightning with them. Storm Threading sends you through the cyan
// survey rings that sit in their usual haunts.
// ---------------------------------------------------------------------------
export const STORMS = [
  { id: 'front-a', name: 'Front A — Sister Squall', x: -4200, y: -600, radius: 2100, driftHeading: deg(64), driftSpeed: 5.2, intensity: 0.85 },
  { id: 'front-b', name: 'Front B — Lantern Whiteout', x: 900, y: 5200, radius: 1900, driftHeading: deg(118), driftSpeed: 4.4, intensity: 0.7 },
  { id: 'front-c', name: 'Front C — Mercy Blow', x: 4700, y: -3000, radius: 2300, driftHeading: deg(238), driftSpeed: 6.0, intensity: 1.0 },
];

// Glacial lakes: flat teal mirrors in the valley floors. The terrain
// builder depresses the heightmap inside each ellipse to the waterline.
export const LAKES = [
  { name: 'Mirror Lake', x: -1500, y: -1500, rx: 1500, ry: 950, rot: deg(24) },
  { name: 'Tealwater Lake', x: -3300, y: -500, rx: 1200, ry: 800, rot: deg(-18) },
  { name: 'Ember Tarn', x: 2500, y: 1400, rx: 950, ry: 640, rot: deg(40) },
  { name: 'Lanternmere', x: 300, y: 4300, rx: 1100, ry: 700, rot: deg(-30) },
  { name: 'Wolfmere', x: -4600, y: 2900, rx: 900, ry: 620, rot: deg(12) },
];

// Authored hero peaks that frame the valley: [x, y, height, radius].
// The heightmap adds seeded noise peaks on top of these so the skyline
// is never a bare ring of cones.
export const PEAKS = [
  [-6800, -5200, 2350, 3000], [-7200, -800, 2600, 3300], [-6600, 3600, 2450, 3100],
  [-4200, 6800, 2700, 3400], [-400, 7600, 2950, 3600], [3800, 7000, 2550, 3200],
  [7200, 4200, 2650, 3300], [7600, -200, 2400, 3100], [7000, -4800, 2750, 3400],
  [3200, -7200, 2500, 3200], [-800, -7600, 2300, 3000], [-4800, -7000, 2450, 3100],
  // Interior massifs that make the flying interesting.
  [-3400, -3800, 1650, 1900], [4200, -800, 1750, 2000], [-1800, 5800, 1850, 2100],
  [5600, 1200, 1600, 1800], [-6200, 900, 1700, 1900], [900, -5600, 1500, 1700],
  [-900, 1500, 1050, 1300], [2100, 4200, 1250, 1500],
];

// ---------------------------------------------------------------------------
// The six rescue contracts. Each is a chain of objectives:
//   ring  — thread the numbered beacon ring
//   land  — touch down on the named strip (any speed, then keep rolling)
//   stop  — come to a full stop on the named strip (pickup / delivery)
//   soft  — touch down gently: sink rate and speed inside the limits
// `start` places the aircraft: on a strip ready to roll, or airborne.
// ---------------------------------------------------------------------------
export const CONTRACTS = [
  {
    id: 'ring-run',
    name: 'Beacon Ring Run',
    tag: 'TRAINING',
    brief: 'Thread six amber beacon rings up the Mirror Lake valley and bring the R-9 home to Aurora Base.',
    timeLimit: 300,
    parScore: 6000,
    start: { mode: 'air', x: 240, y: -3050, z: 470, heading: deg(2), speed: 56 },
    objectives: [
      { type: 'ring', ring: 1, label: 'Thread ring 1 over the south shore' },
      { type: 'ring', ring: 2, label: 'Thread ring 2 above Mirror Lake' },
      { type: 'ring', ring: 3, label: 'Thread ring 3 toward Tealwater' },
      { type: 'ring', ring: 4, label: 'Thread ring 4 on the west wall' },
      { type: 'ring', ring: 5, label: 'Thread ring 5 climbing north' },
      { type: 'ring', ring: 6, label: 'Thread ring 6 below Glacier Tongue' },
      { type: 'land', strip: 'aurora', label: 'Land back at Aurora Base' },
    ],
  },
  {
    id: 'rescue-pickup',
    name: 'Rescue Pickup — Wolf Creek',
    tag: 'RESCUE',
    brief: 'A stranded hiker waits at Wolf Creek. Land, stop to take them aboard, then deliver them to Aurora Base.',
    timeLimit: 420,
    parScore: 7500,
    start: { mode: 'strip', strip: 'aurora' },
    objectives: [
      { type: 'stop', strip: 'wolf', label: 'Land and stop at Wolf Creek — take the hiker aboard' },
      { type: 'stop', strip: 'aurora', label: 'Deliver the hiker: land and stop at Aurora Base' },
    ],
  },
  {
    id: 'soft-landing',
    name: 'Feather Landing — Summit Mercy',
    tag: 'PRECISION',
    brief: 'Medical supplies for the Mercy Hut. Touch down on the high Summit Mercy strip softer than 2.2 m/s.',
    timeLimit: 360,
    parScore: 7000,
    start: { mode: 'air', x: 2500, y: -2400, z: 1500, heading: deg(128), speed: 58 },
    objectives: [
      { type: 'ring', ring: 17, label: 'Thread ring 17 on the Mercy approach' },
      { type: 'soft', strip: 'summit', maxSink: 2.2, maxSpeed: 40, label: 'Feather it onto Summit Mercy (sink < 2.2 m/s)' },
    ],
  },
  {
    id: 'storm-threading',
    name: 'Storm Threading',
    tag: 'SURVEY',
    brief: 'The survey service wants readings inside all three storm fronts. Thread the cyan rings in the squalls.',
    timeLimit: 420,
    parScore: 9000,
    start: { mode: 'air', x: -2400, y: -3200, z: 1050, heading: deg(318), speed: 60 },
    objectives: [
      { type: 'ring', ring: 13, label: 'Thread cyan ring 13 in Front A' },
      { type: 'ring', ring: 14, label: 'Thread cyan ring 14 in the squall' },
      { type: 'ring', ring: 15, label: 'Thread cyan ring 15 in Front B' },
      { type: 'ring', ring: 16, label: 'Thread cyan ring 16 toward Ember' },
      { type: 'land', strip: 'ember', label: 'Put down at Ember Hollow' },
    ],
  },
  {
    id: 'speed-trial',
    name: 'Dusk Speed Trial',
    tag: 'TIME TRIAL',
    brief: 'Eight rings, one lap of the valley, fading light. Beat the clock and keep the hull in one piece.',
    timeLimit: 240,
    parScore: 9500,
    start: { mode: 'air', x: 240, y: -3050, z: 470, heading: deg(2), speed: 66 },
    objectives: [
      { type: 'ring', ring: 1, label: 'Ring 1 — south shore' },
      { type: 'ring', ring: 2, label: 'Ring 2 — Mirror Lake' },
      { type: 'ring', ring: 18, label: 'Ring 18 — the high gate' },
      { type: 'ring', ring: 7, label: 'Ring 7 — Lanternmere east' },
      { type: 'ring', ring: 8, label: 'Ring 8 — Ember Tarn' },
      { type: 'ring', ring: 9, label: 'Ring 9 — Pinegate north' },
      { type: 'ring', ring: 10, label: 'Ring 10 — Pinegate' },
      { type: 'ring', ring: 11, label: 'Ring 11 — home straight' },
    ],
  },
  {
    id: 'night-lights',
    name: 'Night Lights Run',
    tag: 'NIGHT',
    brief: 'Three lit strips after dark: Pinegate, Ember Hollow, then home. Touch down on each in turn.',
    timeLimit: 480,
    parScore: 8000,
    start: { mode: 'strip', strip: 'aurora' },
    objectives: [
      { type: 'land', strip: 'pinegate', label: 'Touch down at Pinegate' },
      { type: 'land', strip: 'ember', label: 'Touch down at Ember Hollow' },
      { type: 'stop', strip: 'aurora', label: 'Home: land and stop at Aurora Base' },
    ],
  },
];

export const FREE_FLIGHT = {
  id: 'free',
  name: 'Free Flight — Whole Valley',
  tag: 'SANDBOX',
  brief: 'No clock, no contract. Nine strips, eighteen rings and three storm fronts, all yours until the fuel runs dry.',
  timeLimit: 0,
  parScore: 0,
  start: { mode: 'strip', strip: 'aurora' },
  objectives: [],
};

// Scoring weights, shared by flight.js (awards) and hud.js (breakdown).
export const SCORE = {
  ring: 1000,
  ringCentredBonus: 500,
  landing: 1500,
  softLanding: 2500,
  stop: 1800,
  timeBonusPerSecond: 12,
  hullBonusPerPercent: 18,
  fuelBonusPerPercent: 6,
};

// Dusk palette. The whole valley is lit by a sun that has just set
// behind the western peaks: indigo zenith, ember horizon, teal lakes,
// and an aurora that is only just switching on.
export const PALETTE = {
  zenith: '#141c3f',
  skyMid: '#2c3568',
  skyLow: '#6a4a7a',
  horizon: '#e8805a',
  horizonGlow: '#ffb37a',
  fog: '#5d5a86',
  snowLit: '#f4e9f2',
  snowShadow: '#a9b4d8',
  rock: '#4c4666',
  rockDark: '#37324e',
  pine: '#1d3a38',
  pineLit: '#2c5a50',
  meadow: '#3d5c4a',
  shore: '#8a7a68',
  lake: '#14606e',
  lakeLit: '#2b93a4',
  runway: '#2a2c38',
  runwayEdge: '#ffd98a',
  ringAmber: '#ffb340',
  ringCyan: '#4fe3d0',
  rescueRed: '#d8352a',
  rescueWhite: '#f6f1e7',
  hudInk: '#eaf6ff',
  hudDim: '#8fb6cc',
  hudAccent: '#ffb340',
  hudGood: '#5fe08a',
  hudBad: '#ff5a4e',
  panel: 'rgba(10,16,30,0.82)',
  panelEdge: 'rgba(120,190,230,0.35)',
};

export const CONTROLS_HELP = [
  ['W / S or ↑ / ↓', 'Pitch down / up (mouse drag also flies)'],
  ['A / D or ← / →', 'Bank left / right'],
  ['Q / E', 'Rudder yaw left / right'],
  ['Shift / Ctrl', 'Throttle up / down (or mouse wheel)'],
  ['1–9, 0', 'Set throttle directly'],
  ['G', 'Landing gear up / down'],
  ['F', 'Flaps cycle (up → takeoff → landing)'],
  ['B or Space', 'Wheel brakes'],
  ['C', 'Chase view / cockpit view'],
  ['M', 'Mute / unmute sound'],
  ['P or Esc', 'Pause'],
  ['H', 'Help overlay'],
  ['Enter', 'Start selected contract'],
];
