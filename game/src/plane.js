// plane.js — drawing the R-9 rescue bush plane.
//
// The chase camera sits behind and above the aircraft, so the plane is
// painted as a detailed rear three-quarter view: high wing with rescue
// crosses, glass canopy, tail fin with the service roundel, blurred
// propeller disc at the nose, ski-gear, strobes and nav lights. It banks
// and pitches with the flight model, so the screenshot always shows an
// aircraft that is plainly being flown, not pasted on.

import { clamp, lerp } from './random.js';

/** Rounded-rectangle path helper shared by plane and HUD drawing. */
export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** The red-cross rescue emblem, drawn at (x, y) with arm length s. */
export function drawRescueCross(ctx, x, y, s, colour = '#d8352a') {
  ctx.save();
  ctx.fillStyle = colour;
  const t = s * 0.34;
  ctx.fillRect(x - t / 2, y - s / 2, t, s);
  ctx.fillRect(x - s / 2, y - t / 2, s, t);
  ctx.restore();
}

/**
 * Draw the aircraft centred at (cx, cy). `scale` is pixels per metre of
 * wingspan reference (span drawn 15.2 m tip to tip). `state` carries
 * roll, pitch, gear, flaps, throttle, prop angle and time for strobes.
 */
export function drawPlane(ctx, cx, cy, scale, state) {
  const s = scale;
  const roll = state.roll || 0;
  const pitch = state.pitch || 0;
  const time = state.time || 0;
  ctx.save();
  ctx.translate(cx, cy + Math.sin(pitch) * 46 * s);
  ctx.rotate(roll * 0.86);
  ctx.scale(s, s * (1 - Math.abs(Math.sin(pitch)) * 0.16));

  const red = '#d8352a';
  const redDark = '#9c1f18';
  const redLit = '#f0563f';
  const white = '#f6f1e7';
  const cream = '#e8ddc9';
  const ink = '#23202c';

  // Landing-light beam thrown ahead of the nose when the gear is down.
  if (state.gearDown) {
    const beam = ctx.createLinearGradient(0, -120, 0, -430);
    beam.addColorStop(0, 'rgba(255,236,180,0.10)');
    beam.addColorStop(1, 'rgba(255,236,180,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(-16, -118);
    ctx.lineTo(16, -118);
    ctx.lineTo(120, -330);
    ctx.lineTo(-120, -330);
    ctx.closePath();
    ctx.fill();
  }

  // ---- tailplane (behind everything, nearest the camera) ----------------
  const tailGrad = ctx.createLinearGradient(-150, 0, 150, 0);
  tailGrad.addColorStop(0, redDark);
  tailGrad.addColorStop(0.5, red);
  tailGrad.addColorStop(1, redDark);
  ctx.fillStyle = tailGrad;
  ctx.beginPath();
  ctx.moveTo(-148, 96);
  ctx.lineTo(-30, 78);
  ctx.lineTo(30, 78);
  ctx.lineTo(148, 96);
  ctx.lineTo(138, 116);
  ctx.lineTo(26, 104);
  ctx.lineTo(-26, 104);
  ctx.lineTo(-138, 116);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,16,20,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Elevator hinge line and trim tab.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-132, 108);
  ctx.lineTo(132, 108);
  ctx.stroke();

  // ---- main wing ---------------------------------------------------------
  const span = 272; // half-span in local units
  const wingY = -26;
  const dihedral = 26;
  const flapDrop = (state.flaps || 0) * 7;
  for (const side of [-1, 1]) {
    const grad = ctx.createLinearGradient(0, wingY - 30, 0, wingY + 42);
    grad.addColorStop(0, redLit);
    grad.addColorStop(0.45, red);
    grad.addColorStop(1, redDark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(side * 24, wingY - 34);
    ctx.lineTo(side * (span - 34), wingY - dihedral - 16);
    ctx.quadraticCurveTo(side * span, wingY - dihedral - 8, side * span, wingY - dihedral + 12);
    ctx.lineTo(side * (span - 40), wingY - dihedral + 30 + flapDrop * 0.4);
    ctx.lineTo(side * 120, wingY + 26 + flapDrop);
    ctx.lineTo(side * 26, wingY + 34 + flapDrop);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,16,20,0.6)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // White tip band.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(side * (span - 62), wingY - dihedral - 13);
    ctx.lineTo(side * (span - 34), wingY - dihedral - 16);
    ctx.quadraticCurveTo(side * span, wingY - dihedral - 8, side * span, wingY - dihedral + 12);
    ctx.lineTo(side * (span - 40), wingY - dihedral + 30);
    ctx.lineTo(side * (span - 66), wingY - dihedral + 26);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = white;
    ctx.fillRect(side > 0 ? span - 70 : -span, wingY - 70, 74, 130);
    ctx.restore();
    // Aileron / flap hinge lines and panel seams.
    ctx.strokeStyle = 'rgba(60,10,10,0.5)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(side * 44, wingY + 16 + flapDrop);
    ctx.lineTo(side * (span - 48), wingY - dihedral + 20 + flapDrop * 0.4);
    ctx.stroke();
    for (const px of [110, 168, 218]) {
      ctx.beginPath();
      ctx.moveTo(side * px, wingY - 30 + (px / span) * -dihedral + 8);
      ctx.lineTo(side * px, wingY + 26 - (px / span) * dihedral);
      ctx.stroke();
    }
    // Rescue cross roundel on each wing.
    ctx.beginPath();
    ctx.arc(side * 208, wingY - 16, 25, 0, Math.PI * 2);
    ctx.fillStyle = white;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,16,20,0.45)';
    ctx.stroke();
    drawRescueCross(ctx, side * 208, wingY - 16, 35);
    // Wing strut down to the fuselage.
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(side * 118, wingY + 20);
    ctx.lineTo(side * 30, 44);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(side * 118, wingY + 18);
    ctx.lineTo(side * 30, 42);
    ctx.stroke();
  }
  // RESCUE lettering across the wing centre section.
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 128, wingY + 13);
    ctx.rotate(side * -0.085);
    ctx.fillText('RESCUE', 0, 0);
    ctx.restore();
  }
  ctx.restore();

  // ---- fuselage ----------------------------------------------------------
  const bodyGrad = ctx.createLinearGradient(-46, 0, 46, 0);
  bodyGrad.addColorStop(0, redDark);
  bodyGrad.addColorStop(0.32, redLit);
  bodyGrad.addColorStop(0.52, '#ff7a5c');
  bodyGrad.addColorStop(0.72, red);
  bodyGrad.addColorStop(1, redDark);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, -138); // nose
  ctx.quadraticCurveTo(34, -128, 42, -84);
  ctx.quadraticCurveTo(48, -30, 40, 30);
  ctx.quadraticCurveTo(34, 78, 17, 108);
  ctx.lineTo(-17, 108);
  ctx.quadraticCurveTo(-34, 78, -40, 30);
  ctx.quadraticCurveTo(-48, -30, -42, -84);
  ctx.quadraticCurveTo(-34, -128, 0, -138);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,16,20,0.6)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  // White cheatline sweeping along the spine.
  ctx.fillStyle = white;
  ctx.beginPath();
  ctx.moveTo(-13, -96);
  ctx.quadraticCurveTo(0, -104, 13, -96);
  ctx.quadraticCurveTo(17, -20, 11, 66);
  ctx.quadraticCurveTo(0, 78, -11, 66);
  ctx.quadraticCurveTo(-17, -20, -13, -96);
  ctx.closePath();
  ctx.globalAlpha = 0.92;
  ctx.fill();
  ctx.globalAlpha = 1;
  // Panel seams along the fuselage.
  ctx.strokeStyle = 'rgba(60,10,10,0.4)';
  ctx.lineWidth = 1.2;
  for (const py of [-58, 6, 52]) {
    ctx.beginPath();
    ctx.moveTo(-42, py);
    ctx.quadraticCurveTo(0, py + 9, 42, py);
    ctx.stroke();
  }

  // ---- canopy glass -------------------------------------------------------
  const glass = ctx.createLinearGradient(-30, -96, 30, -30);
  glass.addColorStop(0, '#bfe6f2');
  glass.addColorStop(0.45, '#3d7ea6');
  glass.addColorStop(1, '#173a56');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(0, -102);
  ctx.quadraticCurveTo(30, -96, 32, -64);
  ctx.quadraticCurveTo(30, -36, 0, -30);
  ctx.quadraticCurveTo(-30, -36, -32, -64);
  ctx.quadraticCurveTo(-30, -96, 0, -102);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // Canopy frames and a dusk-sky reflection streak.
  ctx.strokeStyle = 'rgba(20,24,36,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -102);
  ctx.lineTo(0, -31);
  ctx.moveTo(-31, -66);
  ctx.quadraticCurveTo(0, -58, 31, -66);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,190,140,0.5)';
  ctx.beginPath();
  ctx.ellipse(-13, -82, 7, 17, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(12, -52, 5, 11, -0.3, 0, Math.PI * 2);
  ctx.fill();
  // Pilot silhouette hinted through the glass.
  ctx.fillStyle = 'rgba(16,20,34,0.75)';
  ctx.beginPath();
  ctx.arc(-9, -62, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-9, -44, 11, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // ---- tail fin -----------------------------------------------------------
  const finGrad = ctx.createLinearGradient(0, -6, 0, 112);
  finGrad.addColorStop(0, redLit);
  finGrad.addColorStop(1, redDark);
  ctx.fillStyle = finGrad;
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.quadraticCurveTo(7, 44, 9, 104);
  ctx.lineTo(-9, 104);
  ctx.quadraticCurveTo(-7, 44, 0, 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,16,20,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Fin flash: white band and cross.
  ctx.fillStyle = cream;
  ctx.fillRect(-8.5, 34, 17, 15);
  drawRescueCross(ctx, 0, 41.5, 13);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('R-9', 0, 78);

  // ---- propeller ----------------------------------------------------------
  const propSpin = state.propAngle || 0;
  const blurAlpha = clamp(0.16 + (state.throttle || 0) * 0.3, 0, 0.46);
  ctx.save();
  ctx.translate(0, -140);
  // Translucent blur disc.
  const disc = ctx.createRadialGradient(0, 0, 6, 0, 0, 104);
  disc.addColorStop(0, `rgba(230,235,245,${blurAlpha * 0.5})`);
  disc.addColorStop(0.78, `rgba(210,218,232,${blurAlpha})`);
  disc.addColorStop(0.96, `rgba(240,244,250,${blurAlpha * 1.5})`);
  disc.addColorStop(1, 'rgba(240,244,250,0)');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.ellipse(0, 0, 104, 27, 0, 0, Math.PI * 2);
  ctx.fill();
  // Blade ghosts at three angles.
  ctx.strokeStyle = `rgba(28,28,40,${0.24 + (state.throttle || 0) * 0.2})`;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const a = propSpin + (i * Math.PI * 2) / 3;
    const bx = Math.cos(a) * 98;
    const by = Math.sin(a) * 25;
    ctx.beginPath();
    ctx.moveTo(-bx, -by);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  // Spinner.
  const spinner = ctx.createRadialGradient(-4, -4, 2, 0, 0, 15);
  spinner.addColorStop(0, '#ffe9d6');
  spinner.addColorStop(0.55, redLit);
  spinner.addColorStop(1, redDark);
  ctx.fillStyle = spinner;
  ctx.beginPath();
  ctx.ellipse(0, 0, 14, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // ---- landing gear / skis -------------------------------------------------
  if (state.gearDown) {
    for (const side of [-1, 1]) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(side * 30, 30);
      ctx.lineTo(side * 62, 96);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(side * 18, 58);
      ctx.lineTo(side * 62, 96);
      ctx.stroke();
      // Wheel with hubcap.
      ctx.fillStyle = '#191922';
      ctx.beginPath();
      ctx.ellipse(side * 64, 106, 13, 17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c8ccd6';
      ctx.beginPath();
      ctx.ellipse(side * 64, 106, 5.5, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Ski board under each wheel for snow strips.
      ctx.fillStyle = '#8a4a2c';
      roundRect(ctx, side * 64 - 26, 120, 52, 7, 3.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      roundRect(ctx, side * 64 - 26, 120, 52, 2.6, 1.3);
      ctx.fill();
    }
    // Tail wheel.
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 104);
    ctx.lineTo(0, 122);
    ctx.stroke();
    ctx.fillStyle = '#191922';
    ctx.beginPath();
    ctx.ellipse(0, 128, 6, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Gear doors shut: two subtle seams.
    ctx.strokeStyle = 'rgba(40,10,10,0.55)';
    ctx.lineWidth = 1.6;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 20, 26);
      ctx.lineTo(side * 34, 62);
      ctx.stroke();
    }
  }

  // ---- lights --------------------------------------------------------------
  // Wingtip nav lights: red port, green starboard.
  const navPulse = 0.75 + Math.sin(time * 6) * 0.25;
  for (const [side, colour] of [[-1, '#ff3b30'], [1, '#2ee66b']]) {
    const x = side * (span - 4);
    const y = wingY - dihedral + 2;
    const glow = ctx.createRadialGradient(x, y, 1, x, y, 26);
    glow.addColorStop(0, colour);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = navPulse;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Anti-collision beacon on the fin: a double flash each second.
  const phase = time % 1;
  const beacon = phase < 0.07 || (phase > 0.16 && phase < 0.23) ? 1 : 0.12;
  const beaconGlow = ctx.createRadialGradient(0, 14, 1, 0, 14, 42);
  beaconGlow.addColorStop(0, `rgba(255,64,48,${0.95 * beacon})`);
  beaconGlow.addColorStop(1, 'rgba(255,64,48,0)');
  ctx.fillStyle = beaconGlow;
  ctx.beginPath();
  ctx.arc(0, 14, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = beacon > 0.5 ? '#ffd9d2' : '#a02820';
  ctx.beginPath();
  ctx.arc(0, 14, 4, 0, Math.PI * 2);
  ctx.fill();
  // White tail strobe.
  const strobe = (time % 1.4) < 0.05 ? 1 : 0;
  if (strobe) {
    const sg = ctx.createRadialGradient(0, 112, 1, 0, 112, 36);
    sg.addColorStop(0, 'rgba(255,255,255,0.95)');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(0, 112, 36, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Cockpit frame for the C-key view: glareshield, pillars and a hint of
 * the nose and prop arc, so the instruments in hud.js sit inside a real
 * cockpit rather than floating over the valley.
 */
export function drawCockpitFrame(ctx, w, h, state) {
  const time = state.time || 0;
  ctx.save();
  // Nose cowl and prop arc ahead.
  const cowl = ctx.createLinearGradient(0, h * 0.62, 0, h);
  cowl.addColorStop(0, '#c22c20');
  cowl.addColorStop(1, '#6e150f');
  ctx.fillStyle = cowl;
  ctx.beginPath();
  ctx.moveTo(w * 0.36, h);
  ctx.quadraticCurveTo(w * 0.42, h * 0.66, w * 0.5, h * 0.63);
  ctx.quadraticCurveTo(w * 0.58, h * 0.66, w * 0.64, h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = `rgba(230,235,245,${0.1 + (state.throttle || 0) * 0.16})`;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.62, w * 0.13, h * 0.16, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  // Pillars and roof.
  ctx.fillStyle = '#141824';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w * 0.16, 0);
  ctx.lineTo(w * 0.075, h * 0.72);
  ctx.lineTo(0, h * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w, 0);
  ctx.lineTo(w * 0.84, 0);
  ctx.lineTo(w * 0.925, h * 0.72);
  ctx.lineTo(w, h * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(0, 0, w, h * 0.055);
  // Centre post and mirror.
  ctx.fillRect(w * 0.497, 0, w * 0.006, h * 0.2);
  ctx.fillStyle = '#1d2436';
  roundRect(ctx, w * 0.455, h * 0.06, w * 0.09, h * 0.045, 6);
  ctx.fill();
  const mirror = ctx.createLinearGradient(0, h * 0.06, 0, h * 0.105);
  mirror.addColorStop(0, '#7fb6cc');
  mirror.addColorStop(1, '#2c4a66');
  ctx.fillStyle = mirror;
  roundRect(ctx, w * 0.459, h * 0.064, w * 0.082, h * 0.037, 5);
  ctx.fill();
  // Compass ball on the glareshield.
  ctx.fillStyle = '#0e1422';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.735, h * 0.032, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,200,235,0.6)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#eaf6ff';
  ctx.font = `700 ${Math.round(h * 0.026)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const heading = state.headingDeg != null ? state.headingDeg : 0;
  const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  ctx.fillText(cardinals[Math.round(heading / 45) % 8], w * 0.5, h * 0.735);
  void time;
  ctx.restore();
}

/** Soft contact shadow ellipse projected on the ground below the plane. */
export function drawGroundShadow(ctx, x, y, radius, alpha) {
  if (alpha <= 0.01 || radius <= 1) return;
  ctx.save();
  const grad = ctx.createRadialGradient(x, y, 1, x, y, radius);
  grad.addColorStop(0, `rgba(8,10,24,${alpha})`);
  grad.addColorStop(0.7, `rgba(8,10,24,${alpha * 0.55})`);
  grad.addColorStop(1, 'rgba(8,10,24,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(x, y, radius, radius * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export { lerp };
