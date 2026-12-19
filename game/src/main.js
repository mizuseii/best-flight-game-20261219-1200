// main.js — Glacier Wing Rescue: boot, screens, loop and wiring.
//
// Nine alpine strips, eighteen beacon rings, six rescue contracts and
// three storm fronts, flown at dusk in a red rescue bush plane. This
// file owns the screen state machine (title board, flying, pause, help,
// contract complete/failed), feeds keyboard and mouse input into the
// flight model, and keeps renderer, HUD and audio in step.

import { CONTRACTS, FREE_FLIGHT, WORLD } from './config.js';
import { World } from './world.js';
import { Flight } from './flight.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { RescueAudio } from './audio.js';
import { stageShot, SHOT_NAMES } from './shots.js';
import { deg, clamp } from './random.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get('seed') || '', 10) || WORLD.seedDefault;
const shotName = params.get('shot');

const world = new World(seed);
const audio = new RescueAudio();
const flight = new Flight(world, audio);
const renderer = new Renderer(canvas);
const hud = new Hud();
const input = new Input(canvas);

const game = {
  world,
  flight,
  renderer,
  hud,
  screen: 'menu',
  selected: 0,
  view: 'chase',
  shotMode: false,
  shotLightning: false,
  menuOrbit: { angle: 0.6, cx: -500, cy: -900, radius: 2350, z: 690 },
  bestScores: loadBestScores(),
  helpReturn: 'menu',
  framesRendered: 0,
};

function loadBestScores() {
  try {
    return JSON.parse(window.localStorage.getItem('glacier-wing-best') || '{}');
  } catch {
    return {};
  }
}

function saveBestScore(contractId, score) {
  if (!game.bestScores[contractId] || score > game.bestScores[contractId]) {
    game.bestScores[contractId] = score;
    try {
      window.localStorage.setItem('glacier-wing-best', JSON.stringify(game.bestScores));
    } catch {
      // Private browsing and friends: best scores simply do not persist.
    }
  }
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

/** Park the aircraft in its menu orbit over Mirror Lake. */
function stageMenuBackdrop() {
  const plane = flight.plane;
  flight.contract = null;
  flight.state = 'menu';
  plane.reset(-1750, -2650, 690, deg(38), 58);
  plane.roll = deg(-19);
  plane.pitch = deg(2);
  plane.throttle = 0.62;
  plane.gearDown = false;
  plane.onGround = false;
  renderer.snapCamera(plane, 'chase');
}

function updateMenuBackdrop(dt) {
  const orbit = game.menuOrbit;
  orbit.angle += dt * 0.024;
  const plane = flight.plane;
  plane.x = orbit.cx + Math.cos(orbit.angle) * orbit.radius;
  plane.y = orbit.cy + Math.sin(orbit.angle) * orbit.radius;
  plane.z = orbit.z + Math.sin(orbit.angle * 3) * 42;
  plane.heading = Math.atan2(-Math.sin(orbit.angle), Math.cos(orbit.angle)) + Math.PI;
  plane.roll = deg(-19) + Math.sin(orbit.angle * 2) * deg(4);
  plane.pitch = deg(1.5);
  plane.speed = 58;
  plane.propAngle += dt * 34;
  world.updateStorms(dt);
}

function startSelected() {
  const entries = [...CONTRACTS, FREE_FLIGHT];
  const contract = entries[game.selected];
  audio.ensure();
  audio.uiSelect();
  flight.startContract(contract);
  game.view = 'chase';
  game.screen = 'flying';
  renderer.snapCamera(flight.plane, game.view);
  announce(`${contract.name}. ${contract.brief}`);
}

function toMenu() {
  game.screen = 'menu';
  stageMenuBackdrop();
  announce('Glacier Wing Rescue contract board.');
}

function handleMenuKey(code) {
  const entries = [...CONTRACTS, FREE_FLIGHT];
  if (code === 'ArrowUp' || code === 'KeyW') {
    game.selected = (game.selected + entries.length - 1) % entries.length;
    audio.ensure();
    audio.uiMove();
  } else if (code === 'ArrowDown' || code === 'KeyS') {
    game.selected = (game.selected + 1) % entries.length;
    audio.ensure();
    audio.uiMove();
  } else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
    startSelected();
  } else if (code === 'KeyH') {
    game.helpReturn = 'menu';
    game.screen = 'help';
  } else if (code === 'KeyM') {
    audio.ensure();
    const muted = audio.toggleMute();
    announce(muted ? 'Sound muted.' : 'Sound on.');
  } else if (/^Digit[1-7]$/.test(code)) {
    game.selected = Number(code.slice(5)) - 1;
    startSelected();
  }
}

function handleFlightKey(code) {
  const plane = flight.plane;
  if (code === 'KeyG') flight.toggleGear();
  else if (code === 'KeyF') flight.cycleFlaps();
  else if (code === 'KeyC') {
    game.view = game.view === 'chase' ? 'cockpit' : 'chase';
    renderer.snapCamera(plane, game.view);
    flight.toast(game.view === 'cockpit' ? 'Cockpit view.' : 'Chase view.', 'info', 1.6);
  } else if (code === 'KeyM') {
    const muted = audio.toggleMute();
    flight.toast(muted ? 'Sound muted.' : 'Sound on.', 'info', 1.6);
  } else if (code === 'KeyP' || code === 'Escape') {
    game.screen = 'paused';
    audio.updateFlight(0, 0, 0, false);
  } else if (code === 'KeyH') {
    game.helpReturn = 'flying';
    game.screen = 'help';
  } else if (code === 'KeyR') {
    if (flight.contract) {
      flight.startContract(flight.contract);
      renderer.snapCamera(plane, game.view);
    }
  } else if (/^Digit[0-9]$/.test(code)) {
    const digit = Number(code.slice(5));
    flight.setThrottle(digit === 0 ? 1 : digit / 10);
  }
}

function handlePauseKey(code) {
  if (code === 'KeyP' || code === 'Escape' || code === 'Enter') {
    game.screen = 'flying';
  } else if (code === 'KeyR') {
    if (flight.contract) flight.startContract(flight.contract);
    game.screen = 'flying';
    renderer.snapCamera(flight.plane, game.view);
  } else if (code === 'KeyH') {
    game.helpReturn = 'paused';
    game.screen = 'help';
  } else if (code === 'KeyQ') {
    toMenu();
  } else if (code === 'KeyM') {
    audio.toggleMute();
  }
}

function handleEndKey(code) {
  if (code === 'Enter' || code === 'NumpadEnter') {
    if (flight.contract) {
      flight.startContract(flight.contract);
      game.screen = 'flying';
      renderer.snapCamera(flight.plane, game.view);
    }
  } else if (code === 'Escape' || code === 'KeyQ') {
    toMenu();
  }
}

function handleEvents() {
  const events = input.drainEvents();
  for (const event of events) {
    if (event.type === 'pointerdown') audio.ensure();
    if (event.type === 'key') {
      audio.ensure();
      if (game.screen === 'menu') handleMenuKey(event.code);
      else if (game.screen === 'flying') handleFlightKey(event.code);
      else if (game.screen === 'paused') handlePauseKey(event.code);
      else if (game.screen === 'help') {
        if (event.code === 'KeyH' || event.code === 'Escape' || event.code === 'Enter') {
          game.screen = game.helpReturn;
        }
      } else if (game.screen === 'complete' || game.screen === 'failed') {
        handleEndKey(event.code);
      }
    } else if (event.type === 'click' && game.screen === 'menu') {
      for (const rect of hud.menuRects) {
        if (event.x >= rect.x && event.x <= rect.x + rect.w
          && event.y >= rect.y && event.y <= rect.y + rect.h) {
          if (game.selected === rect.index) startSelected();
          else {
            game.selected = rect.index;
            audio.uiMove();
          }
          break;
        }
      }
    }
  }
  const wheel = input.drainWheel();
  if (wheel !== 0 && game.screen === 'flying') {
    flight.setThrottle(flight.plane.throttle + wheel * 0.07);
  }
}

/** Turn flight-model events into particles and announcements. */
function drainFlightEvents() {
  for (const event of flight.events) {
    if (event.type === 'ring') {
      renderer.burst(event.ring.x, event.ring.y, event.ring.z,
        event.centred ? '#ffe9b8' : '#ffb340', event.centred ? 64 : 42);
      announce(`Ring ${event.ring.id} threaded.`);
    } else if (event.type === 'takeoff') {
      announce('Airborne.');
    }
  }
  flight.events = [];
}

let lastTimestamp = performance.now();
let wasOnGround = true;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = now;
  handleEvents();

  if (game.shotMode) {
    // Hold the staged moment: advance only renderer time (strobes,
    // aurora, ring pulse) and a breath of prop blur.
    flight.plane.propAngle += dt * 30;
    if (game.shotLightning) renderer.lightning = Math.max(renderer.lightning, 0.85);
    renderer.draw({ world, flight, view: game.view,
      planeOffsetX: game.screen === 'menu' ? 150 : 0,
      planeOffsetY: game.screen === 'menu' ? 82 : 0 }, dt);
    const ctx = renderer.ctx;
    if (game.screen === 'menu') hud.drawTitle(ctx, renderer.w, renderer.h, game.selected, game.bestScores);
    else hud.drawFlight(ctx, renderer.w, renderer.h, flight, world, game.view);
    game.framesRendered++;
    if (game.framesRendered >= 14) window.__shotReady = true;
    return;
  }

  if (game.screen === 'menu') {
    updateMenuBackdrop(dt);
    renderer.draw({ world, flight, view: 'chase', planeOffsetX: 150, planeOffsetY: 82 }, dt);
    hud.drawTitle(renderer.ctx, renderer.w, renderer.h, game.selected, game.bestScores);
  } else if (game.screen === 'help') {
    if (game.helpReturn === 'menu') updateMenuBackdrop(dt);
    renderer.draw({ world, flight, view: game.view }, 0);
    if (game.helpReturn === 'menu') {
      hud.drawTitle(renderer.ctx, renderer.w, renderer.h, game.selected, game.bestScores);
    } else {
      hud.drawFlight(renderer.ctx, renderer.w, renderer.h, flight, world, game.view);
    }
    hud.drawHelp(renderer.ctx, renderer.w, renderer.h);
  } else if (game.screen === 'paused') {
    renderer.draw({ world, flight, view: game.view }, 0);
    hud.drawFlight(renderer.ctx, renderer.w, renderer.h, flight, world, game.view);
    hud.drawPause(renderer.ctx, renderer.w, renderer.h, flight);
  } else if (game.screen === 'flying') {
    const axes = input.axes();
    flight.update(dt, axes);
    drainFlightEvents();
    // Touchdown dust when the wheels meet the strip.
    if (flight.plane.onGround && !wasOnGround && flight.plane.speed > 6) {
      renderer.burst(flight.plane.x, flight.plane.y, flight.plane.z - 1, 'rgba(230,235,245,0.8)', 26);
    }
    wasOnGround = flight.plane.onGround;
    renderer.draw({ world, flight, view: game.view }, dt);
    hud.drawFlight(renderer.ctx, renderer.w, renderer.h, flight, world, game.view);
    if (flight.state === 'complete') {
      game.screen = 'complete';
      if (flight.contract) saveBestScore(flight.contract.id, flight.score);
      announce(`Contract complete. Score ${flight.score}.`);
    } else if (flight.state === 'failed') {
      game.screen = 'failed';
      announce(`Contract failed. ${flight.failReason}`);
    }
  } else if (game.screen === 'complete' || game.screen === 'failed') {
    // Let the valley drift behind the results board.
    world.updateStorms(dt);
    flight.plane.propAngle += dt * 6;
    renderer.draw({ world, flight, view: game.view }, dt);
    hud.drawFlight(renderer.ctx, renderer.w, renderer.h, flight, world, game.view);
    hud.drawEndScreen(renderer.ctx, renderer.w, renderer.h, flight, game.screen === 'complete');
  }
  game.framesRendered++;
}

// Boot: staged screenshot or the title board over the valley.
if (shotName && SHOT_NAMES.includes(shotName)) {
  game.screen = stageShot(shotName, game);
} else {
  stageMenuBackdrop();
}
window.addEventListener('resize', () => renderer.resize());

// A small read-only handle for play-testing and screenshot tooling.
window.__glacier = {
  get state() {
    const plane = flight.plane;
    const obj = flight.currentObjective();
    return {
      screen: game.screen,
      contract: flight.contract ? flight.contract.id : null,
      objective: obj ? obj.label : null,
      objectiveIndex: flight.objectiveIndex,
      score: flight.score,
      elapsed: Math.round(flight.elapsed * 10) / 10,
      x: Math.round(plane.x),
      y: Math.round(plane.y),
      z: Math.round(plane.z),
      headingDeg: Math.round(((plane.heading * 180) / Math.PI % 360 + 360) % 360),
      knots: Math.round(plane.knots),
      throttle: Math.round(plane.throttle * 100) / 100,
      gearDown: plane.gearDown,
      flaps: plane.flaps,
      onGround: plane.onGround,
      fuel: Math.round(plane.fuel),
      hull: Math.round(plane.hull),
      ringsThreaded: flight.ringsThreaded,
      view: game.view,
      strips: world.strips.length,
      rings: world.rings.length,
      contracts: CONTRACTS.length,
      storms: world.storms.length,
    };
  },
};

announce('Glacier Wing Rescue. Choose a rescue contract and press Enter to fly.');
requestAnimationFrame(frame);
