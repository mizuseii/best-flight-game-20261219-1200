// flight.js — the aircraft, its physics, and the rescue contracts.
//
// A deliberately forgiving arcade flight model with real consequences:
// throttle against drag, pitch trading speed for altitude, banked turns,
// a stall that drops the nose, gear and flap drag, fuel that burns, a
// hull that remembers every firm arrival, and storm fronts that shove
// the airframe around. Contracts chain objectives (rings, landings,
// stops, feather touchdowns) against a clock and a par score.

import { PLANE, SCORE, RING_RADIUS, WORLD } from './config.js';
import { clamp, lerp, wrapAngle, angleDelta, deg } from './random.js';

export class Aircraft {
  constructor() {
    this.reset(0, 0, 300, 0, 0);
  }

  reset(x, y, z, heading, speed) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.heading = heading;
    this.pitch = 0;
    this.roll = 0;
    this.speed = speed;
    this.verticalSpeed = 0;
    this.throttle = speed > 0 ? 0.62 : 0;
    this.fuel = PLANE.fuelCapacity;
    this.hull = PLANE.hullMax;
    this.gearDown = true;
    this.flaps = 0; // 0 up, 1 takeoff, 2 landing
    this.onGround = speed === 0;
    this.groundStrip = null;
    this.stalled = false;
    this.crashed = false;
    this.inWater = false;
    this.propAngle = 0;
    this.stormFactor = 0;
    this.turbulence = 0;
    this.lastTouchdown = null;
    this.distanceFlown = 0;
  }

  get knots() {
    return this.speed * 1.94384;
  }

  get altitudeFt() {
    return this.z * 3.28084;
  }

  get stallSpeedNow() {
    return this.flaps === 2 ? PLANE.stallSpeedFlaps : PLANE.stallSpeed - this.flaps * 2;
  }

  forward() {
    return { x: Math.sin(this.heading), y: Math.cos(this.heading) };
  }
}

export class Flight {
  constructor(world, audio) {
    this.world = world;
    this.audio = audio;
    this.plane = new Aircraft();
    this.contract = null;
    this.objectiveIndex = 0;
    this.elapsed = 0;
    this.score = 0;
    this.scoreLog = [];
    this.state = 'menu'; // menu | flying | paused | complete | failed
    this.failReason = '';
    this.toasts = [];
    this.events = [];
    this.ringsThreaded = 0;
    this.landings = 0;
    this.bestTouchdownVs = null;
    this.passengerAboard = false;
    this.stopTimer = 0;
    this.landedObjectiveArmed = true;
    this.time = 0;
    this.shake = 0;
  }

  // -- contract setup --------------------------------------------------------

  startContract(contract) {
    this.contract = contract;
    this.objectiveIndex = 0;
    this.elapsed = 0;
    this.score = 0;
    this.scoreLog = [];
    this.toasts = [];
    this.events = [];
    this.ringsThreaded = 0;
    this.landings = 0;
    this.bestTouchdownVs = null;
    this.passengerAboard = false;
    this.stopTimer = 0;
    this.landedObjectiveArmed = true;
    this.world.resetRings();
    const start = contract.start;
    if (start.mode === 'strip') {
      const strip = this.world.stripById(start.strip);
      const back = strip.length / 2 - 90;
      const x = strip.x - Math.sin(strip.heading) * back;
      const y = strip.y - Math.cos(strip.heading) * back;
      this.plane.reset(x, y, strip.elev + 2.2, strip.heading, 0);
      this.plane.groundStrip = strip;
      this.plane.flaps = 1;
      this.toast(`Lined up on ${strip.name}. Throttle up (Shift) and rotate at 55 knots.`, 'info', 5);
    } else {
      this.plane.reset(start.x, start.y, start.z, start.heading, start.speed);
      this.plane.gearDown = false;
      this.plane.onGround = false;
      this.toast(`${contract.name} — ${contract.brief}`, 'info', 5);
    }
    this.state = 'flying';
  }

  currentObjective() {
    if (!this.contract) return null;
    return this.contract.objectives[this.objectiveIndex] || null;
  }

  /** World position the nav arrow and minimap should point at. */
  objectiveTarget() {
    const obj = this.currentObjective();
    if (!obj) return null;
    if (obj.type === 'ring') {
      const ring = this.world.ringById(obj.ring);
      return ring ? { x: ring.x, y: ring.y, z: ring.z, kind: 'ring', ring } : null;
    }
    const strip = this.world.stripById(obj.strip);
    return { x: strip.x, y: strip.y, z: strip.elev, kind: 'strip', strip };
  }

  toast(text, kind = 'info', seconds = 3.4) {
    this.toasts.push({ text, kind, until: this.time + seconds });
    if (this.toasts.length > 4) this.toasts.shift();
  }

  award(points, label) {
    this.score += points;
    this.scoreLog.push({ points, label });
    this.toast(`+${points} — ${label}`, 'score', 3);
  }

  // -- main update -----------------------------------------------------------

  update(dt, axes) {
    this.time += dt;
    this.toasts = this.toasts.filter((t) => t.until > this.time);
    if (this.state !== 'flying') return;
    this.elapsed += dt;
    const p = this.plane;
    const world = this.world;

    // Storms drift whether or not the pilot is watching them.
    world.updateStorms(dt);
    p.stormFactor = world.stormFactorAt(p.x, p.y, p.z);

    this.updateControls(dt, axes);
    if (p.onGround) this.updateGroundRoll(dt, axes);
    else this.updateAirborne(dt, axes);
    this.checkObjectives(dt);
    this.checkLimits(dt);

    p.propAngle += dt * (4 + p.throttle * 46);
    this.shake = Math.max(0, this.shake - dt * 2.2);
    if (this.audio) {
      this.audio.updateFlight(p.throttle, p.speed, p.stormFactor, !p.crashed);
      if (p.stalled && !p.onGround) this.audio.stallWarning();
    }
  }

  updateControls(dt, axes) {
    const p = this.plane;
    p.throttle = clamp(p.throttle + axes.throttleDelta * dt, 0, 1);
    if (p.fuel <= 0) p.throttle = 0;
    // Fuel burn: idle sips, full throttle drinks.
    if (!p.crashed) {
      p.fuel = Math.max(0, p.fuel - dt * (0.012 + p.throttle * PLANE.fuelBurnFull));
    }
    // Attitude: pitch and roll chase the stick, then relax toward level
    // when the stick is centred — a stable bush plane, not a fighter.
    const pitchTarget = axes.pitch * PLANE.maxPitch;
    const rollTarget = axes.roll * PLANE.maxRoll;
    p.pitch += clamp(pitchTarget - p.pitch, -PLANE.pitchRate * dt, PLANE.pitchRate * dt);
    p.roll += clamp(rollTarget - p.roll, -PLANE.rollRate * dt, PLANE.rollRate * dt);
    if (!p.onGround) {
      // Banked turn: heading rate grows with tan(roll), softened so a
      // full-bank turn is brisk but controllable.
      const turn = Math.tan(clamp(p.roll, -1.1, 1.1)) * deg(15.5);
      p.heading = wrapAngle(p.heading + turn * dt * clamp(p.speed / 42, 0.35, 1.25));
      p.heading = wrapAngle(p.heading + axes.yaw * PLANE.yawRate * dt);
    } else if (p.speed > 2) {
      // Nose-wheel steering on the roll.
      p.heading = wrapAngle(p.heading + axes.yaw * deg(9) * dt * clamp(p.speed / 18, 0, 1));
      p.heading = wrapAngle(p.heading + axes.roll * deg(4) * dt * clamp(p.speed / 22, 0, 1));
    }
  }

  updateAirborne(dt, axes) {
    const p = this.plane;
    const world = this.world;

    // Energy: thrust minus drag minus the gravity component along the
    // flight path. Climbing bleeds speed; diving buys it back.
    const dragK = PLANE.dragK * (1 + (p.gearDown ? PLANE.gearDrag : 0) + p.flaps * 0.13);
    const thrust = p.throttle * PLANE.maxThrottleAccel;
    const drag = dragK * p.speed * p.speed;
    const gravityAlongPath = PLANE.gravity * Math.sin(p.pitch) * 0.86;
    p.speed += (thrust - drag - gravityAlongPath) * dt;
    p.speed = clamp(p.speed, 0, PLANE.maxSpeed + 18);

    // Stall: below the wing's speed the nose drops and the plane mushes
    // downward until speed returns. Flaps lower the stall speed.
    p.stalled = p.speed < p.stallSpeedNow;
    let sink = 0;
    if (p.stalled) {
      p.pitch = lerp(p.pitch, deg(-13), dt * 1.6);
      sink = (p.stallSpeedNow - p.speed) * 0.55 + 2.2;
    }

    // Storm turbulence: layered sines plus a random walk shove, scaled
    // by how deep in the front the aircraft is.
    if (p.stormFactor > 0.03) {
      const t = this.time;
      const gust = Math.sin(t * 2.7) * 0.6 + Math.sin(t * 5.9 + 1.7) * 0.4;
      p.roll += gust * p.stormFactor * deg(21) * dt;
      p.pitch += Math.sin(t * 3.4 + 0.6) * p.stormFactor * deg(9) * dt;
      p.heading = wrapAngle(p.heading + Math.sin(t * 1.9) * p.stormFactor * deg(4) * dt);
      sink += Math.sin(t * 4.3) * p.stormFactor * 2.6;
      p.turbulence = p.stormFactor;
      this.shake = Math.max(this.shake, p.stormFactor * 0.55);
    } else {
      p.turbulence = Math.max(0, p.turbulence - dt);
    }

    const f = p.forward();
    const horizontal = p.speed * Math.cos(p.pitch);
    const prevX = p.x;
    const prevY = p.y;
    const prevZ = p.z;
    p.x += f.x * horizontal * dt;
    p.y += f.y * horizontal * dt;
    p.verticalSpeed = p.speed * Math.sin(p.pitch) - sink;
    // Flap lift and ground effect soften the last metres of an approach.
    const groundHere = world.heightAt(p.x, p.y);
    const agl = p.z - groundHere;
    if (agl < 26 && p.verticalSpeed < 0) {
      p.verticalSpeed *= 0.55 + 0.45 * clamp(agl / 26, 0, 1);
    }
    p.z += p.verticalSpeed * dt;
    p.distanceFlown += Math.hypot(p.x - prevX, p.y - prevY);
    p.z = Math.min(p.z, WORLD.ceiling);

    // Ring threading is checked against the segment just flown so a fast
    // pass cannot tunnel through the gate between frames.
    this.checkRingPass(prevX, prevY, prevZ);

    // Terrain contact.
    const ground = world.heightAt(p.x, p.y);
    const gearHeight = p.gearDown ? 2.2 : 1.1;
    if (p.z <= ground + gearHeight) {
      this.touchdown(ground, gearHeight);
    }
  }

  touchdown(ground, gearHeight) {
    const p = this.plane;
    const world = this.world;
    const vs = p.verticalSpeed;
    const strip = world.stripAt(p.x, p.y);
    const overWater = world.isWater(p.x, p.y) && ground < WORLD.waterLevel;
    p.z = ground + gearHeight;
    p.lastTouchdown = { vs, speed: p.speed, stripId: strip ? strip.id : null, time: this.time };
    if (this.bestTouchdownVs === null || vs > this.bestTouchdownVs) this.bestTouchdownVs = vs;
    this.landings++;

    if (overWater) {
      p.inWater = true;
      p.crashed = true;
      p.speed = 0;
      if (this.audio) this.audio.splash();
      this.fail('You ditched in a glacial lake. The rescue boat is on its way — the contract is not.');
      return;
    }

    // How bad was it? Sink rate, speed, bank, gear and surface all count.
    let damage = 0;
    if (!p.gearDown) damage += 34;
    if (vs < PLANE.safeTouchdownVs) damage += (PLANE.safeTouchdownVs - vs) * 11;
    if (p.speed > PLANE.safeTouchdownSpeed) damage += (p.speed - PLANE.safeTouchdownSpeed) * 1.1;
    if (Math.abs(p.roll) > deg(16)) damage += (Math.abs(p.roll) - deg(16)) * 90;
    if (!strip) damage += 16; // rough alpine ground
    if (vs < PLANE.hardTouchdownVs || damage >= 70) {
      p.hull = Math.max(0, p.hull - Math.max(damage, 72));
      p.crashed = true;
      p.speed = 0;
      this.shake = 1;
      if (this.audio) this.audio.crash();
      this.fail(vs < PLANE.hardTouchdownVs
        ? `Hard impact at ${Math.abs(vs).toFixed(1)} m/s sink. The R-9 is bent beyond flying.`
        : 'The airframe gave up on that arrival. Contract failed.');
      return;
    }
    if (damage > 0.5) {
      p.hull = Math.max(0, p.hull - damage);
      this.toast(`Firm arrival — hull ${Math.round(p.hull)}%.`, 'warn', 3);
    } else if (strip) {
      this.toast(`Smooth touchdown on ${strip.name} (${Math.abs(vs).toFixed(1)} m/s).`, 'good', 3);
    }
    if (this.audio) this.audio.touchdown(clamp(damage / 55, 0.05, 1));
    this.shake = Math.max(this.shake, clamp(damage / 60, 0.12, 0.8));
    p.onGround = true;
    p.groundStrip = strip;
    p.pitch = 0;
    p.roll = lerp(p.roll, 0, 0.8);
    p.verticalSpeed = 0;
    p.stalled = false;
    this.events.push({ type: 'touchdown', strip, vs, speed: p.speed, damage });
  }

  updateGroundRoll(dt, axes) {
    const p = this.plane;
    const world = this.world;
    const thrust = p.throttle * PLANE.maxThrottleAccel * 1.35;
    const drag = PLANE.dragK * p.speed * p.speed;
    let decel = PLANE.rollingFriction + drag;
    if (axes.brakes) decel += PLANE.brakeDecel;
    if (!p.groundStrip) decel += 2.4; // rough ground drags
    p.speed = Math.max(0, p.speed + (thrust - decel) * dt);
    const f = p.forward();
    p.x += f.x * p.speed * dt;
    p.y += f.y * p.speed * dt;
    p.distanceFlown += p.speed * dt;
    const ground = world.heightAt(p.x, p.y);
    p.z = ground + (p.gearDown ? 2.2 : 1.1);
    p.verticalSpeed = 0;
    p.groundStrip = world.stripAt(p.x, p.y);
    p.pitch = lerp(p.pitch, 0, dt * 4);
    p.roll = lerp(p.roll, 0, dt * 4);

    // Rotation: pull up past rotate speed and the wing takes over.
    if (p.speed >= PLANE.rotateSpeed && axes.pitch > 0.25) {
      p.onGround = false;
      p.pitch = deg(11);
      p.verticalSpeed = 2.4;
      p.z += 1.2;
      this.toast('Airborne. Gear up with G when clear.', 'info', 2.6);
      this.events.push({ type: 'takeoff' });
    } else if (p.speed >= PLANE.rotateSpeed + 16 && p.groundStrip === null) {
      // Ran off the end fast: the ground falls away or the plane hops.
      const ahead = world.heightAt(p.x + f.x * 60, p.y + f.y * 60);
      if (ahead < ground - 14) {
        p.onGround = false;
        p.verticalSpeed = -1;
        this.toast('Off the end — fly it away!', 'warn', 2.6);
      }
    }
    // Rolling into a hillside at speed is still a crash.
    const slopeAhead = world.heightAt(p.x + f.x * 26, p.y + f.y * 26) - ground;
    if (slopeAhead > 9 && p.speed > 17) {
      p.hull = Math.max(0, p.hull - 55);
      p.crashed = true;
      p.speed = 0;
      if (this.audio) this.audio.crash();
      this.fail('You rolled straight into the mountainside.');
    }
  }

  // -- objectives ------------------------------------------------------------

  checkRingPass(prevX, prevY, prevZ) {
    const p = this.plane;
    for (const ring of this.world.rings) {
      if (ring.passed) continue;
      const fx = Math.sin(ring.heading);
      const fy = Math.cos(ring.heading);
      const dPrev = (prevX - ring.x) * fx + (prevY - ring.y) * fy;
      const dNow = (p.x - ring.x) * fx + (p.y - ring.y) * fy;
      if (dPrev === 0 || Math.sign(dPrev) === Math.sign(dNow)) continue;
      // Crossing point of the flight segment with the ring plane.
      const t = Math.abs(dPrev) / (Math.abs(dPrev) + Math.abs(dNow));
      const cx = lerp(prevX, p.x, t);
      const cy = lerp(prevY, p.y, t);
      const cz = lerp(prevZ, p.z, t);
      const lateral = Math.hypot((cx - ring.x) * fy - (cy - ring.y) * fx, cz - ring.z);
      if (lateral <= RING_RADIUS) {
        ring.passed = true;
        this.ringsThreaded++;
        const centred = lateral <= RING_RADIUS * 0.42;
        const obj = this.currentObjective();
        if (obj && obj.type === 'ring' && obj.ring === ring.id) {
          this.award(SCORE.ring + (centred ? SCORE.ringCentredBonus : 0),
            centred ? `Ring ${ring.id} — dead centre!` : `Ring ${ring.id} threaded`);
          this.advanceObjective();
        } else {
          this.award(250, `Ring ${ring.id} threaded (off-contract)`);
        }
        if (this.audio) this.audio.ringChime(centred);
        this.events.push({ type: 'ring', ring, centred });
      }
    }
  }

  checkObjectives(dt) {
    const obj = this.currentObjective();
    if (!obj) return;
    const p = this.plane;
    // Landing objectives complete on the touchdown event; stop objectives
    // need the aircraft parked on the right strip for a breath.
    for (const ev of this.events) {
      if (ev.type !== 'touchdown' || !ev.strip) continue;
      if (obj.type === 'land' && ev.strip.id === obj.strip) {
        this.award(SCORE.landing, `Landed at ${ev.strip.name}`);
        this.advanceObjective();
      } else if (obj.type === 'soft' && ev.strip.id === obj.strip) {
        if (Math.abs(ev.vs) <= obj.maxSink && ev.speed <= obj.maxSpeed) {
          const softness = Math.round((1 - Math.abs(ev.vs) / obj.maxSink) * 900);
          this.award(SCORE.softLanding + softness,
            `Feather landing at ${ev.strip.name} (${Math.abs(ev.vs).toFixed(1)} m/s)`);
          this.advanceObjective();
        } else {
          this.toast(`Too firm for the contract (${Math.abs(ev.vs).toFixed(1)} m/s sink, ` +
            `${Math.round(ev.speed * 1.94)} kt). Take off and try again.`, 'warn', 4.5);
        }
      }
    }
    this.events = this.events.filter((e) => e.type !== 'touchdown');

    if (obj.type === 'stop') {
      const strip = this.world.stripById(obj.strip);
      const parked = p.onGround && p.speed < 0.6 && p.groundStrip && p.groundStrip.id === strip.id;
      if (parked) {
        this.stopTimer += dt;
        if (this.stopTimer > 1.1) {
          this.stopTimer = 0;
          if (this.contract.id === 'rescue-pickup' && !this.passengerAboard) {
            this.passengerAboard = true;
            if (this.audio) this.audio.pickup();
            this.award(SCORE.stop, 'Hiker aboard at Wolf Creek');
          } else {
            this.award(SCORE.stop, `Parked at ${strip.name}`);
          }
          this.advanceObjective();
        }
      } else {
        this.stopTimer = 0;
      }
    }
  }

  advanceObjective() {
    this.objectiveIndex++;
    if (this.audio) this.audio.objectiveDone();
    const next = this.currentObjective();
    if (next) {
      this.toast(`Next: ${next.label}`, 'info', 4);
    } else if (this.contract && this.contract.objectives.length > 0) {
      this.completeContract();
    }
  }

  completeContract() {
    const timeLeft = Math.max(0, this.contract.timeLimit - this.elapsed);
    const timeBonus = Math.round(timeLeft * SCORE.timeBonusPerSecond);
    const hullBonus = Math.round(this.plane.hull * SCORE.hullBonusPerPercent);
    const fuelBonus = Math.round(this.plane.fuel * SCORE.fuelBonusPerPercent);
    if (timeBonus > 0) this.scoreLog.push({ points: timeBonus, label: `Time bonus (${Math.round(timeLeft)}s to spare)` });
    this.scoreLog.push({ points: hullBonus, label: `Hull bonus (${Math.round(this.plane.hull)}% intact)` });
    this.scoreLog.push({ points: fuelBonus, label: `Fuel bonus (${Math.round(this.plane.fuel)}% remaining)` });
    this.score += timeBonus + hullBonus + fuelBonus;
    this.state = 'complete';
    if (this.audio) this.audio.contractComplete();
  }

  fail(reason) {
    if (this.state === 'failed' || this.state === 'complete') return;
    this.state = 'failed';
    this.failReason = reason;
    if (this.audio) {
      this.audio.updateFlight(0, 0, 0, false);
      this.audio.contractFailed();
    }
  }

  checkLimits(dt) {
    const p = this.plane;
    if (this.contract && this.contract.timeLimit > 0 && this.elapsed > this.contract.timeLimit) {
      this.fail('The light ran out. Contract timed out over the valley.');
      return;
    }
    if (p.hull <= 0 && !p.crashed) {
      p.crashed = true;
      this.fail('The hull could take no more. The R-9 is down.');
      return;
    }
    if (p.fuel <= 0 && p.onGround && p.speed < 0.5) {
      this.fail('Out of fuel and parked in the snow. The contract is over.');
      return;
    }
    // Soft world edge: warn, then turn the pilot gently home.
    const edge = Math.max(Math.abs(p.x), Math.abs(p.y));
    if (edge > WORLD.halfExtent * 0.94 && !p.onGround) {
      const home = Math.atan2(-p.x, -p.y);
      p.heading = wrapAngle(p.heading + angleDelta(p.heading, home) * dt * 0.35);
      if (Math.floor(this.time) !== Math.floor(this.time - dt)) {
        this.toast('Edge of the rescue area — turning you home.', 'warn', 2);
      }
    }
    // Terrain warning when low, fast and not lined up with a strip.
    if (!p.onGround && this.audio) {
      const ground = this.world.heightAt(p.x, p.y);
      const agl = p.z - ground;
      const nearStrip = this.world.nearestStrip(p.x, p.y).distance < 1400;
      if (agl < 85 && p.verticalSpeed < -4 && !nearStrip) this.audio.terrainWarning();
    }
  }

  // -- discrete controls ------------------------------------------------------

  toggleGear() {
    const p = this.plane;
    if (p.onGround && p.speed > 1) {
      this.toast('Gear stays down while rolling.', 'warn', 2);
      return;
    }
    p.gearDown = !p.gearDown;
    if (this.audio) this.audio.gearClunk(p.gearDown);
    this.toast(p.gearDown ? 'Gear down — three greens.' : 'Gear up.', 'info', 1.8);
  }

  cycleFlaps() {
    const p = this.plane;
    p.flaps = (p.flaps + 1) % 3;
    if (this.audio) this.audio.flapWhir();
    const names = ['Flaps up.', 'Flaps: takeoff.', 'Flaps: landing.'];
    this.toast(names[p.flaps], 'info', 1.8);
  }

  setThrottle(value) {
    this.plane.throttle = clamp(value, 0, 1);
  }

  /** Grade the finished contract against its par score. */
  grade() {
    if (!this.contract || this.contract.parScore === 0) return '—';
    const ratio = this.score / this.contract.parScore;
    if (ratio >= 1.45) return 'S — Rescue Ace';
    if (ratio >= 1.2) return 'A — Valley Veteran';
    if (ratio >= 1.0) return 'B — Solid Flying';
    if (ratio >= 0.75) return 'C — Contract Met';
    return 'D — Barely Home';
  }
}
