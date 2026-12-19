// shots.js — deterministic screenshot staging.
//
// ?shot=cover|menu|landing|storm places the aircraft, contract, camera
// and weather in a composed moment of real gameplay, then holds it
// still while the renderer settles. Nothing is composited: every pixel
// is the game's own canvas, drawn by the same code a player sees.

import { CONTRACTS } from './config.js';
import { deg } from './random.js';

export const SHOT_NAMES = ['cover', 'menu', 'landing', 'storm'];

/**
 * Stage one named shot on the game object. Returns the screen to show.
 * The world seed comes from ?seed= (default 7) so the valley, forests
 * and villages are identical on every capture.
 */
export function stageShot(name, game) {
  const { flight, world, renderer } = game;
  const plane = flight.plane;
  game.shotMode = true;
  game.shotLightning = false;

  if (name === 'menu') {
    // Title over a live valley: the R-9 banks over Mirror Lake behind
    // the contract board, aurora overhead, villages lit below.
    flight.contract = null;
    flight.state = 'menu';
    game.selected = 1; // Rescue Pickup highlighted
    plane.reset(-1750, -2650, 690, deg(38), 58);
    plane.roll = deg(-21);
    plane.pitch = deg(2);
    plane.throttle = 0.62;
    plane.gearDown = false;
    plane.onGround = false;
    game.menuOrbit = { angle: 2.35, cx: -500, cy: -900, radius: 2350, z: 690 };
    renderer.snapCamera(plane, 'chase');
    return 'menu';
  }

  if (name === 'landing') {
    // Short final into Aurora Base at dusk: gear down, full flap, edge
    // lights and threshold keys ahead, village windows either side.
    const contract = CONTRACTS[0];
    flight.startContract(contract);
    flight.objectiveIndex = contract.objectives.length - 1;
    flight.score = 5250;
    flight.elapsed = 148;
    flight.ringsThreaded = 6;
    for (const ring of world.rings) if (ring.id <= 6) ring.passed = true;
    const strip = world.stripById('aurora');
    plane.reset(strip.x - 22, strip.y - 760, strip.elev + 58, strip.heading + deg(1), 36);
    plane.roll = deg(-6);
    plane.pitch = deg(-3.5);
    plane.throttle = 0.34;
    plane.gearDown = true;
    plane.flaps = 2;
    plane.onGround = false;
    plane.fuel = 71;
    plane.hull = 96;
    flight.toasts = [];
    flight.toast('Final approach — Aurora Base, gear down, flaps landing.', 'good', 30);
    renderer.snapCamera(plane, 'chase');
    return 'flying';
  }

  if (name === 'storm') {
    // Inside Front A, threading the cyan survey ring through the squall:
    // rain streaks, dark cloud wall, lightning, turbulence warning.
    const contract = CONTRACTS[3];
    flight.startContract(contract);
    flight.score = 1500;
    flight.elapsed = 96;
    const front = world.storms[0];
    front.x = -3950;
    front.y = -1050;
    const ring = world.ringById(13);
    plane.reset(ring.x + 483, ring.y - 375, ring.z - 22, ring.heading + deg(4), 61);
    plane.roll = deg(17);
    plane.pitch = deg(1);
    plane.throttle = 0.78;
    plane.gearDown = false;
    plane.flaps = 0;
    plane.onGround = false;
    plane.fuel = 63;
    plane.hull = 88;
    plane.stormFactor = 0.82;
    plane.turbulence = 0.8;
    flight.shake = 0.4;
    flight.toasts = [];
    flight.toast('Survey reading logged — thread cyan ring 13 in the squall.', 'warn', 30);
    game.shotLightning = true;
    renderer.lightning = 0.9;
    renderer.snapCamera(plane, 'chase');
    return 'flying';
  }

  // cover (default): banking over Mirror Lake toward amber ring 1 with
  // the lit Aurora Base runway beyond it, contract banner up, panel lit.
  const contract = CONTRACTS[0];
  flight.startContract(contract);
  flight.score = 0;
  flight.elapsed = 41;
  plane.reset(136, -1228, 488, deg(196), 52);
  plane.roll = deg(-17);
  plane.pitch = deg(-1.5);
  plane.throttle = 0.58;
  plane.gearDown = false;
  plane.flaps = 0;
  plane.onGround = false;
  plane.fuel = 84;
  plane.hull = 100;
  flight.toasts = [];
  flight.toast('Beacon Ring Run — thread ring 1 over the south shore.', 'info', 30);
  renderer.snapCamera(plane, 'chase');
  return 'flying';
}
