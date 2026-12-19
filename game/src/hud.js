// hud.js — glass-cockpit instruments, compass tape, minimap, objective
// banner, toasts and every menu screen of Glacier Wing Rescue.
//
// The panel is always lit: airspeed and altitude dials, an attitude
// indicator that banks with the aircraft, vertical-speed needle, fuel
// and hull bars, throttle, gear and flap lamps. Altitude, speed and
// heading — the three numbers a flight game must show — are readable at
// a glance even shrunk to thumbnail size.

import { PALETTE, CONTRACTS, FREE_FLIGHT, CONTROLS_HELP, WORLD } from './config.js';
import { clamp, lerp, formatHeading, formatClock, formatDistance, headingDeg, wrapAngle } from './random.js';
import { roundRect, drawRescueCross } from './plane.js';

const INK = PALETTE.hudInk;
const DIM = PALETTE.hudDim;
const ACCENT = PALETTE.hudAccent;
const GOOD = PALETTE.hudGood;
const BAD = PALETTE.hudBad;

export class Hud {
  constructor() {
    this.menuRects = [];
    this.time = 0;
  }

  // -- shared chrome ----------------------------------------------------------

  panel(ctx, x, y, w, h, r = 14) {
    ctx.save();
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, 'rgba(16,24,44,0.88)');
    grad.addColorStop(1, 'rgba(7,11,24,0.92)');
    ctx.fillStyle = grad;
    roundRect(ctx, x, y, w, h, r);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Glass sheen along the top edge.
    ctx.fillStyle = 'rgba(190,225,250,0.10)';
    roundRect(ctx, x + 3, y + 3, w - 6, Math.min(16, h * 0.3), r - 3);
    ctx.fill();
    ctx.restore();
  }

  label(ctx, text, x, y, size = 11, colour = DIM, align = 'center', weight = 700) {
    ctx.save();
    ctx.font = `${weight} ${size}px system-ui, sans-serif`;
    ctx.fillStyle = colour;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  // -- in-flight HUD ------------------------------------------------------------

  drawFlight(ctx, w, h, flight, world, view) {
    this.time += 1 / 60;
    const plane = flight.plane;
    this.drawCompassTape(ctx, w, plane);
    this.drawObjectiveBanner(ctx, w, flight);
    this.drawMinimap(ctx, w, flight, world);
    this.drawNavArrow(ctx, w, h, flight);
    this.drawInstrumentPanel(ctx, w, h, flight, world);
    this.drawToasts(ctx, w, h, flight);
    this.drawWarnings(ctx, w, h, flight, world);
    if (view === 'cockpit') {
      this.label(ctx, 'COCKPIT VIEW — C for chase', w / 2, h - 148, 12, DIM);
    }
  }

  drawCompassTape(ctx, w, plane) {
    const tapeW = Math.min(460, w * 0.4);
    const x0 = w / 2 - tapeW / 2;
    const y = 14;
    this.panel(ctx, x0, y, tapeW, 44, 12);
    const heading = headingDeg(plane.heading);
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, x0 + 4, y + 4, tapeW - 8, 36, 9);
    ctx.clip();
    const pxPerDeg = tapeW / 110;
    const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    for (let d = -70; d <= 70; d += 5) {
      const deg = ((Math.round(heading / 5) * 5 + d) % 360 + 360) % 360;
      const offset = wrapAngle(((deg - heading) * Math.PI) / 180) * 180 / Math.PI;
      const x = w / 2 + offset * pxPerDeg;
      if (x < x0 + 8 || x > x0 + tapeW - 8) continue;
      const major = deg % 45 === 0;
      ctx.strokeStyle = major ? INK : 'rgba(143,182,204,0.55)';
      ctx.lineWidth = major ? 2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y + 34);
      ctx.lineTo(x, y + (major ? 22 : 28));
      ctx.stroke();
      if (major) {
        this.label(ctx, cardinals[deg], x, y + 14, deg % 90 === 0 ? 17 : 13,
          deg === 0 ? ACCENT : INK);
      } else if (deg % 15 === 0) {
        this.label(ctx, String(Math.round(deg / 10)).padStart(2, '0'), x, y + 15, 11, DIM);
      }
    }
    ctx.restore();
    // Centre caret and digital heading.
    ctx.fillStyle = ACCENT;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 8, y + 44);
    ctx.lineTo(w / 2 + 8, y + 44);
    ctx.lineTo(w / 2, y + 34);
    ctx.closePath();
    ctx.fill();
    this.panel(ctx, w / 2 - 46, y + 46, 92, 30, 9);
    this.label(ctx, formatHeading(plane.heading), w / 2, y + 61, 19, INK, 'center', 800);
  }

  drawObjectiveBanner(ctx, w, flight) {
    const contract = flight.contract;
    if (!contract) return;
    const obj = flight.currentObjective();
    const x = 16;
    const y = 14;
    const bannerW = Math.min(398, w * 0.34);
    this.panel(ctx, x, y, bannerW, obj ? 92 : 66, 14);
    // Rescue cross badge.
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + 30, y + 30, 19, 0, Math.PI * 2);
    ctx.fillStyle = '#f6f1e7';
    ctx.fill();
    ctx.restore();
    drawRescueCross(ctx, x + 30, y + 30, 26);
    this.label(ctx, contract.name.toUpperCase(), x + 58, y + 22, 16, INK, 'left', 800);
    const total = contract.objectives.length;
    const done = Math.min(flight.objectiveIndex, total);
    this.label(ctx,
      total ? `Objective ${Math.min(done + 1, total)} of ${total} · Score ${flight.score.toLocaleString('en-US')}`
        : `Free flight · Score ${flight.score.toLocaleString('en-US')}`,
      x + 58, y + 43, 13, DIM, 'left', 600);
    if (obj) {
      ctx.save();
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.fillStyle = '#ffe1a0';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const text = obj.label;
      const maxW = bannerW - 28;
      let shown = text;
      while (ctx.measureText(shown).width > maxW && shown.length > 8) {
        shown = shown.slice(0, -2);
      }
      if (shown !== text) shown = shown.trimEnd() + '…';
      ctx.fillText('▸ ' + shown, x + 14, y + 72);
      ctx.restore();
      // Progress pips.
      for (let i = 0; i < total; i++) {
        ctx.beginPath();
        ctx.arc(x + bannerW - 18 - (total - 1 - i) * 17, y + 24, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = i < done ? GOOD : i === done ? ACCENT : 'rgba(143,182,204,0.4)';
        ctx.fill();
      }
    }
    // Timer and elapsed, under the banner.
    if (contract.timeLimit > 0) {
      const left = contract.timeLimit - flight.elapsed;
      const urgent = left < 45;
      this.panel(ctx, x, y + (obj ? 100 : 74), 168, 38, 11);
      this.label(ctx, `⏱ ${formatClock(left)}`, x + 48, y + (obj ? 119 : 93), 19,
        urgent && Math.sin(this.time * 6) > 0 ? BAD : INK, 'center', 800);
      this.label(ctx, 'LEFT', x + 128, y + (obj ? 119 : 93), 11, DIM);
    }
    void w;
  }

  drawMinimap(ctx, w, flight, world) {
    const size = Math.min(196, w * 0.17);
    const x = w - size - 16;
    const y = 14;
    this.panel(ctx, x, y, size, size + 30, 14);
    this.label(ctx, 'VALLEY MAP · N ↑', x + size / 2, y + 15, 11.5, DIM);
    const mapX = x + 8;
    const mapY = y + 26;
    const mapS = size - 16;
    const mapRange = 8200;
    const toMap = (wx, wy) => ({
      x: mapX + ((wx + mapRange) / (mapRange * 2)) * mapS,
      y: mapY + (1 - (wy + mapRange) / (mapRange * 2)) * mapS,
    });
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, mapX, mapY, mapS, mapS, 9);
    ctx.clip();
    const grad = ctx.createLinearGradient(0, mapY, 0, mapY + mapS);
    grad.addColorStop(0, '#27335e');
    grad.addColorStop(1, '#1c2748');
    ctx.fillStyle = grad;
    ctx.fillRect(mapX, mapY, mapS, mapS);
    // Storm fronts as swirling discs.
    for (const storm of world.storms) {
      const c = toMap(storm.x, storm.y);
      const r = (storm.radius / 16400) * mapS;
      const sg = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, r);
      sg.addColorStop(0, 'rgba(150,165,210,0.5)');
      sg.addColorStop(1, 'rgba(150,165,210,0.05)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(190,205,240,0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * 0.62, this.time * 0.4, this.time * 0.4 + 4.2);
      ctx.stroke();
    }
    // Lakes.
    ctx.fillStyle = 'rgba(43,147,164,0.75)';
    for (const lake of [{ x: -1500, y: -1500 }, { x: -3300, y: -500 }, { x: 2500, y: 1400 }, { x: 300, y: 4300 }, { x: -4600, y: 2900 }]) {
      const c = toMap(lake.x, lake.y);
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, mapS * 0.055, mapS * 0.038, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Rings.
    for (const ring of world.rings) {
      const c = toMap(ring.x, ring.y);
      ctx.beginPath();
      ctx.arc(c.x, c.y, ring.passed ? 2.4 : 3.4, 0, Math.PI * 2);
      ctx.fillStyle = ring.passed ? GOOD : ring.hue === 'cyan' ? PALETTE.ringCyan : PALETTE.ringAmber;
      ctx.fill();
    }
    // Strips as little runways.
    const target = flight.objectiveTarget();
    for (const strip of world.strips) {
      const c = toMap(strip.x, strip.y);
      const isTarget = target && target.kind === 'strip' && target.strip.id === strip.id;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(strip.heading);
      ctx.fillStyle = isTarget ? '#ffe1a0' : '#dfe9f5';
      ctx.fillRect(-2.2, -8, 4.4, 16);
      ctx.restore();
      if (isTarget) {
        ctx.strokeStyle = ACCENT;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 11 + Math.sin(this.time * 4) * 2.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // Objective ring pulse.
    if (target && target.kind === 'ring') {
      const c = toMap(target.x, target.y);
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 10 + Math.sin(this.time * 4) * 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    // The aircraft, a red arrow.
    const plane = flight.plane;
    const pc = toMap(plane.x, plane.y);
    ctx.save();
    ctx.translate(pc.x, pc.y);
    ctx.rotate(plane.heading);
    ctx.fillStyle = '#ff5040';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 3.4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.restore();
    ctx.strokeStyle = 'rgba(120,190,230,0.35)';
    ctx.lineWidth = 1.2;
    roundRect(ctx, mapX, mapY, mapS, mapS, 9);
    ctx.stroke();
  }

  drawNavArrow(ctx, w, h, flight) {
    const target = flight.objectiveTarget();
    if (!target) return;
    const plane = flight.plane;
    const bearing = Math.atan2(target.x - plane.x, target.y - plane.y);
    const rel = wrapAngle(bearing - plane.heading);
    const dist = Math.hypot(target.x - plane.x, target.y - plane.y);
    const cx = w / 2;
    const cy = h * 0.30;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rel);
    ctx.fillStyle = 'rgba(255,179,64,0.92)';
    ctx.strokeStyle = 'rgba(64,38,4,0.8)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.lineTo(10, 8);
    ctx.lineTo(0, 2);
    ctx.lineTo(-10, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    this.label(ctx, formatDistance(dist), cx, cy + 26, 14, '#ffe1a0', 'center', 800);
  }

  drawInstrumentPanel(ctx, w, h, flight, world) {
    const plane = flight.plane;
    const panelH = 138;
    const y = h - panelH - 10;
    const panelW = Math.min(1120, w - 28);
    const x = (w - panelW) / 2;
    this.panel(ctx, x, y, panelW, panelH, 18);
    const midY = y + panelH / 2 - 4;

    // Airspeed dial (knots) on the left.
    this.drawDial(ctx, x + 86, midY, 52, {
      value: plane.knots, min: 0, max: 200, label: 'KNOTS',
      ticks: [0, 40, 80, 120, 160, 200],
      danger: plane.knots < 52 && !plane.onGround,
      digital: String(Math.round(plane.knots)),
    });
    // Vertical speed mini-dial.
    this.drawDial(ctx, x + 196, midY + 8, 40, {
      value: plane.verticalSpeed * 196.85, min: -2000, max: 2000, label: 'VS FT/M',
      ticks: [-2000, -1000, 0, 1000, 2000],
      tickLabels: ['-2k', '-1k', '0', '1k', '2k'],
      digital: (plane.verticalSpeed >= 0 ? '+' : '') + Math.round(plane.verticalSpeed * 196.85),
      small: true,
    });
    // Attitude indicator in the centre.
    this.drawAttitude(ctx, w / 2, midY, 56, plane);
    // Altimeter dial on the right of centre.
    const groundZ = world.heightAt(plane.x, plane.y);
    const aglFt = Math.max(0, (plane.z - groundZ) * 3.28084);
    this.drawDial(ctx, x + panelW - 286, midY, 52, {
      value: plane.altitudeFt % 10000, min: 0, max: 10000, label: 'ALT FT',
      ticks: [0, 2000, 4000, 6000, 8000],
      tickLabels: ['0', '2k', '4k', '6k', '8k'],
      digital: Math.round(plane.altitudeFt).toLocaleString('en-US'),
    });
    this.label(ctx, `AGL ${Math.round(aglFt).toLocaleString('en-US')} ft`, x + 196, y + panelH - 14, 12.5,
      aglFt < 220 && !plane.onGround ? ACCENT : DIM);

    // Right-hand stack: throttle, fuel, hull bars and lamps.
    const barX = x + panelW - 196;
    const barW = 172;
    this.drawBar(ctx, barX, y + 26, barW, 'THROTTLE', plane.throttle, ACCENT,
      `${Math.round(plane.throttle * 100)}%`);
    this.drawBar(ctx, barX, y + 58, barW, 'FUEL', plane.fuel / 100,
      plane.fuel < 18 ? BAD : '#4fc3e8', `${Math.round(plane.fuel)}%`);
    this.drawBar(ctx, barX, y + 90, barW, 'HULL', plane.hull / 100,
      plane.hull < 35 ? BAD : GOOD, `${Math.round(plane.hull)}%`);
    // Gear and flap lamps.
    const lampY = y + 118;
    this.drawLamp(ctx, barX + 8, lampY, 'GEAR', plane.gearDown, GOOD);
    this.drawLamp(ctx, barX + 74, lampY, plane.flaps === 0 ? 'FLAP —' : plane.flaps === 1 ? 'FLAP T/O' : 'FLAP LDG',
      plane.flaps > 0, ACCENT);
    this.drawLamp(ctx, barX + 146, lampY, 'STALL', plane.stalled && !plane.onGround, BAD, true);

    // Left-hand readouts: speed/altitude words for a fast glance.
    this.label(ctx, plane.onGround ? 'ON GROUND' : 'AIRBORNE', x + 196, y + 22, 12,
      plane.onGround ? ACCENT : GOOD);
    if (flight.passengerAboard) {
      this.label(ctx, '✚ HIKER ABOARD', x + 196, y + panelH - 14, 12.5, GOOD);
    }
  }

  drawDial(ctx, cx, cy, r, opts) {
    ctx.save();
    const face = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
    face.addColorStop(0, '#1d2a4a');
    face.addColorStop(1, '#0a1122');
    ctx.fillStyle = face;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = opts.danger && Math.sin(this.time * 7) > 0 ? BAD : 'rgba(140,200,235,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    const startAngle = Math.PI * 0.75;
    const sweep = Math.PI * 1.5;
    const angleFor = (v) => startAngle + clamp((v - opts.min) / (opts.max - opts.min), 0, 1) * sweep;
    // Coloured arc: green band in the middle of the range.
    ctx.strokeStyle = 'rgba(95,224,138,0.65)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 6, angleFor(opts.min + (opts.max - opts.min) * 0.28),
      angleFor(opts.min + (opts.max - opts.min) * 0.78));
    ctx.stroke();
    opts.ticks.forEach((tick, i) => {
      const a = angleFor(tick);
      const x1 = cx + Math.cos(a) * (r - 11);
      const y1 = cy + Math.sin(a) * (r - 11);
      const x2 = cx + Math.cos(a) * (r - 4);
      const y2 = cy + Math.sin(a) * (r - 4);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      const labelText = opts.tickLabels ? opts.tickLabels[i] : String(tick);
      this.label(ctx, labelText, cx + Math.cos(a) * (r - 21), cy + Math.sin(a) * (r - 21),
        opts.small ? 9.5 : 11, DIM);
    });
    // Needle.
    const na = angleFor(opts.value);
    ctx.strokeStyle = '#ffb340';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(na) * r * 0.18, cy - Math.sin(na) * r * 0.18);
    ctx.lineTo(cx + Math.cos(na) * (r - 13), cy + Math.sin(na) * (r - 13));
    ctx.stroke();
    ctx.fillStyle = '#eaf6ff';
    ctx.beginPath();
    ctx.arc(cx, cy, 4.4, 0, Math.PI * 2);
    ctx.fill();
    this.label(ctx, opts.label, cx, cy + r * 0.34, opts.small ? 9.5 : 11, DIM);
    if (opts.digital) {
      ctx.fillStyle = 'rgba(4,10,20,0.85)';
      roundRect(ctx, cx - 30, cy + r * 0.62, 60, 19, 5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,190,230,0.4)';
      ctx.lineWidth = 1;
      ctx.stroke();
      this.label(ctx, opts.digital, cx, cy + r * 0.62 + 10, 13.5, '#aef2c0', 'center', 800);
    }
    ctx.restore();
  }

  drawAttitude(ctx, cx, cy, r, plane) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-plane.roll);
    const pitchPx = clamp(Math.sin(plane.pitch) * r * 1.5, -r, r);
    ctx.translate(0, pitchPx);
    // Sky and ground halves of the ball.
    const sky = ctx.createLinearGradient(0, -r * 2, 0, 0);
    sky.addColorStop(0, '#3d6ea8');
    sky.addColorStop(1, '#7fb2d9');
    ctx.fillStyle = sky;
    ctx.fillRect(-r * 2, -r * 2, r * 4, r * 2);
    const gnd = ctx.createLinearGradient(0, 0, 0, r * 2);
    gnd.addColorStop(0, '#8a6a44');
    gnd.addColorStop(1, '#4c3822');
    ctx.fillStyle = gnd;
    ctx.fillRect(-r * 2, 0, r * 4, r * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-r * 2, -1.4, r * 4, 2.8);
    // Pitch ladder.
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.6;
    for (const degStep of [-20, -10, 10, 20]) {
      const ly = -degStep * r * 0.026;
      const half = degStep % 20 === 0 ? r * 0.34 : r * 0.2;
      ctx.beginPath();
      ctx.moveTo(-half, ly);
      ctx.lineTo(half, ly);
      ctx.stroke();
    }
    ctx.restore();
    // Fixed aircraft symbol and bezel.
    ctx.save();
    ctx.strokeStyle = '#ffb340';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.62, cy);
    ctx.lineTo(cx - r * 0.2, cy);
    ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
    ctx.moveTo(cx + r * 0.62, cy);
    ctx.lineTo(cx + r * 0.2, cy);
    ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
    ctx.stroke();
    ctx.fillStyle = '#ffb340';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,200,235,0.6)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    // Bank pointer at the top.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(plane.roll);
    ctx.fillStyle = '#eaf6ff';
    ctx.beginPath();
    ctx.moveTo(0, -r + 3);
    ctx.lineTo(-6, -r + 15);
    ctx.lineTo(6, -r + 15);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    this.label(ctx, 'ATTITUDE', cx, cy + r + 13, 10.5, DIM);
    ctx.restore();
  }

  drawBar(ctx, x, y, w, labelText, fraction, colour, valueText) {
    this.label(ctx, labelText, x, y, 11, DIM, 'left');
    this.label(ctx, valueText, x + w, y, 12, INK, 'right', 800);
    ctx.save();
    ctx.fillStyle = 'rgba(20,30,54,0.95)';
    roundRect(ctx, x, y + 8, w, 10, 5);
    ctx.fill();
    const fillW = clamp(fraction, 0, 1) * (w - 4);
    if (fillW > 2) {
      const grad = ctx.createLinearGradient(x, 0, x + w, 0);
      grad.addColorStop(0, colour);
      grad.addColorStop(1, '#ffffff');
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = grad;
      roundRect(ctx, x + 2, y + 10, fillW, 6, 3);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = 'rgba(120,190,230,0.35)';
    ctx.lineWidth = 1;
    roundRect(ctx, x, y + 8, w, 10, 5);
    ctx.stroke();
    ctx.restore();
  }

  drawLamp(ctx, cx, cy, labelText, lit, colour, alarm = false) {
    ctx.save();
    const flash = alarm && lit && Math.sin(this.time * 8) > 0;
    ctx.fillStyle = lit ? (flash ? '#ffffff' : colour) : 'rgba(28,38,62,0.95)';
    roundRect(ctx, cx - 31, cy - 10, 62, 20, 6);
    ctx.fill();
    if (lit) {
      ctx.shadowColor = colour;
      ctx.shadowBlur = 12;
      roundRect(ctx, cx - 31, cy - 10, 62, 20, 6);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.strokeStyle = 'rgba(120,190,230,0.4)';
    ctx.lineWidth = 1;
    roundRect(ctx, cx - 31, cy - 10, 62, 20, 6);
    ctx.stroke();
    this.label(ctx, labelText, cx, cy + 0.5, 10.5, lit ? '#10182c' : DIM, 'center', 800);
    ctx.restore();
  }

  drawToasts(ctx, w, h, flight) {
    let y = h - 196;
    const toasts = [...flight.toasts].slice(-3).reverse();
    for (const toast of toasts) {
      ctx.save();
      ctx.font = '600 16px system-ui, sans-serif';
      const textW = Math.min(ctx.measureText(toast.text).width + 44, w - 80);
      const colours = {
        info: ['rgba(10,20,38,0.85)', 'rgba(120,190,230,0.55)', INK],
        good: ['rgba(8,34,22,0.88)', 'rgba(95,224,138,0.7)', '#c9f7d8'],
        warn: ['rgba(44,20,8,0.88)', 'rgba(255,179,64,0.75)', '#ffe1a0'],
        score: ['rgba(44,32,4,0.9)', 'rgba(255,211,106,0.9)', '#ffe9b8'],
      };
      const [bg, edge, ink] = colours[toast.kind] || colours.info;
      ctx.fillStyle = bg;
      roundRect(ctx, w / 2 - textW / 2, y - 18, textW, 36, 18);
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let shown = toast.text;
      while (ctx.measureText(shown).width > textW - 36 && shown.length > 10) {
        shown = shown.slice(0, -2);
      }
      if (shown !== toast.text) shown = shown.trimEnd() + '…';
      ctx.fillText(shown, w / 2, y + 1);
      ctx.restore();
      y -= 46;
    }
  }

  drawWarnings(ctx, w, h, flight, world) {
    const plane = flight.plane;
    const warnings = [];
    if (plane.stalled && !plane.onGround) warnings.push(['⚠ STALL — nose down, add power', BAD]);
    if (!plane.gearDown && !plane.onGround) {
      const agl = plane.z - world.heightAt(plane.x, plane.y);
      if (agl < 160 && plane.verticalSpeed < 0) warnings.push(['⚠ GEAR UP — press G', ACCENT]);
    }
    if (plane.fuel < 15 && plane.fuel > 0) warnings.push(['⚠ LOW FUEL', ACCENT]);
    if (plane.fuel <= 0 && !plane.onGround) warnings.push(['⚠ ENGINE OUT — glide to a strip', BAD]);
    if (plane.stormFactor > 0.45) warnings.push(['⛈ IN THE STORM FRONT — turbulence', '#bcd2ff']);
    let y = h * 0.2;
    for (const [text, colour] of warnings) {
      ctx.save();
      ctx.font = '800 19px system-ui, sans-serif';
      const textW = ctx.measureText(text).width + 40;
      ctx.fillStyle = 'rgba(24,10,14,0.82)';
      roundRect(ctx, w / 2 - textW / 2, y - 19, textW, 38, 12);
      ctx.fill();
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = colour;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, y + 1);
      ctx.restore();
      y += 48;
    }
  }

  // -- menus ----------------------------------------------------------------------

  drawTitle(ctx, w, h, selected, bestScores) {
    this.menuRects = [];
    // Title block, upper left over the live valley.
    const tx = 44;
    let ty = 52;
    ctx.save();
    ctx.beginPath();
    ctx.arc(tx + 34, ty + 34, 33, 0, Math.PI * 2);
    ctx.fillStyle = '#f6f1e7';
    ctx.fill();
    ctx.strokeStyle = 'rgba(216,53,42,0.8)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
    drawRescueCross(ctx, tx + 34, ty + 34, 46);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(4,6,18,0.85)';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 58px system-ui, sans-serif';
    ctx.fillText('GLACIER WING', tx + 84, ty + 24);
    ctx.fillStyle = '#ffb340';
    ctx.fillText('RESCUE', tx + 84, ty + 80);
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#d9ecf7';
    ctx.font = '700 19px system-ui, sans-serif';
    ctx.fillText('9 alpine strips · 18 beacon rings · 6 rescue contracts · 3 storm fronts', tx + 86, ty + 122);
    ctx.font = '500 15.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(217,236,247,0.88)';
    ctx.fillText('Dusk rescue flying over snow peaks, glacial lakes and lit villages.', tx + 86, ty + 148);
    ctx.restore();

    // Contract board.
    const boardW = Math.min(640, w * 0.54);
    const boardX = 44;
    const boardY = ty + 178;
    const rowH = 47;
    const entries = [...CONTRACTS, FREE_FLIGHT];
    const boardH = entries.length * rowH + 52;
    this.panel(ctx, boardX, boardY, boardW, boardH, 18);
    this.label(ctx, 'RESCUE CONTRACTS — ↑↓ choose · Enter fly · click a row', boardX + 20, boardY + 24, 13.5, DIM, 'left', 800);
    entries.forEach((contract, i) => {
      const ry = boardY + 44 + i * rowH;
      const isSel = i === selected;
      this.menuRects.push({ x: boardX + 10, y: ry, w: boardW - 20, h: rowH - 6, index: i });
      ctx.save();
      if (isSel) {
        const grad = ctx.createLinearGradient(boardX, ry, boardX + boardW, ry);
        grad.addColorStop(0, 'rgba(255,179,64,0.34)');
        grad.addColorStop(1, 'rgba(255,120,70,0.14)');
        ctx.fillStyle = grad;
        roundRect(ctx, boardX + 10, ry, boardW - 20, rowH - 6, 11);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,211,106,0.95)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
      // Tag chip.
      ctx.fillStyle = isSel ? '#ffb340' : 'rgba(70,110,150,0.55)';
      roundRect(ctx, boardX + 20, ry + 9, 92, 22, 11);
      ctx.fill();
      this.label(ctx, contract.tag, boardX + 66, ry + 20.5, 11, isSel ? '#2a1a04' : INK, 'center', 800);
      this.label(ctx, contract.name, boardX + 124, ry + 15, 17.5, isSel ? '#ffffff' : INK, 'left', 800);
      const meta = contract.timeLimit
        ? `${contract.objectives.length} objectives · ${formatClock(contract.timeLimit)} · par ${contract.parScore.toLocaleString('en-US')}`
        : 'no clock · whole valley';
      const best = bestScores[contract.id];
      this.label(ctx, meta + (best ? ` · best ${best.toLocaleString('en-US')}` : ''),
        boardX + 124, ry + 33, 12.5, DIM, 'left', 600);
      if (isSel) this.label(ctx, '▶', boardX + boardW - 30, ry + 20, 19, ACCENT);
      ctx.restore();
    });

    // Brief for the selected contract, right side.
    const contract = entries[selected];
    const briefW = Math.min(430, w * 0.34);
    const briefX = w - briefW - 40;
    const briefY = boardY;
    this.panel(ctx, briefX, briefY, briefW, 252, 18);
    this.label(ctx, 'CONTRACT BRIEF', briefX + 20, briefY + 26, 13, ACCENT, 'left', 800);
    this.label(ctx, contract.name, briefX + 20, briefY + 54, 21, INK, 'left', 800);
    const briefEnd = this.wrapText(ctx, contract.brief, briefX + 20, briefY + 86, briefW - 40, 21, 15.5, '#d9ecf7');
    const objText = contract.objectives.length
      ? contract.objectives.map((o, i) => `${i + 1}. ${o.label}`).join('   ')
      : 'Thread any of the 18 rings, land on any of the 9 strips, brave the 3 storm fronts.';
    this.wrapText(ctx, objText, briefX + 20, Math.max(briefY + 152, briefEnd + 12), briefW - 40, 19, 13, DIM);

    // Controls strip along the bottom.
    this.panel(ctx, 44, h - 64, w - 88, 48, 14);
    this.label(ctx,
      'W/S pitch · A/D bank · Q/E rudder · Shift/Ctrl throttle · G gear · F flaps · B brakes · C view · H help · M mute · drag mouse to fly',
      w / 2, h - 40, 15, INK, 'center', 600);
  }

  wrapText(ctx, text, x, y, maxW, lineH, size, colour) {
    ctx.save();
    ctx.font = `500 ${size}px system-ui, sans-serif`;
    ctx.fillStyle = colour;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const words = text.split(' ');
    let line = '';
    let ly = y;
    for (const word of words) {
      const trial = line ? line + ' ' + word : word;
      if (ctx.measureText(trial).width > maxW && line) {
        ctx.fillText(line, x, ly);
        ly += lineH;
        line = word;
      } else {
        line = trial;
      }
    }
    if (line) ctx.fillText(line, x, ly);
    ctx.restore();
    return ly + lineH;
  }

  drawHelp(ctx, w, h) {
    const boxW = Math.min(620, w - 80);
    const boxH = CONTROLS_HELP.length * 30 + 150;
    const x = (w - boxW) / 2;
    const y = (h - boxH) / 2;
    ctx.fillStyle = 'rgba(4,6,16,0.55)';
    ctx.fillRect(0, 0, w, h);
    this.panel(ctx, x, y, boxW, boxH, 20);
    this.label(ctx, 'HOW TO FLY THE R-9', w / 2, y + 38, 26, INK, 'center', 900);
    this.label(ctx, 'Take off from a lit strip, thread beacon rings, land soft, come home.', w / 2, y + 68, 14.5, DIM, 'center', 600);
    CONTROLS_HELP.forEach(([key, action], i) => {
      const ry = y + 102 + i * 30;
      ctx.fillStyle = 'rgba(70,110,150,0.4)';
      roundRect(ctx, x + 36, ry - 12, 168, 24, 7);
      ctx.fill();
      this.label(ctx, key, x + 120, ry + 0.5, 13.5, INK, 'center', 800);
      this.label(ctx, action, x + 222, ry + 0.5, 14.5, '#d9ecf7', 'left', 600);
    });
    this.label(ctx, 'Press H or Esc to return', w / 2, y + boxH - 26, 13.5, ACCENT, 'center', 700);
  }

  drawPause(ctx, w, h, flight) {
    ctx.fillStyle = 'rgba(4,6,16,0.5)';
    ctx.fillRect(0, 0, w, h);
    const boxW = 460;
    const boxH = 300;
    const x = (w - boxW) / 2;
    const y = (h - boxH) / 2;
    this.panel(ctx, x, y, boxW, boxH, 20);
    this.label(ctx, 'PAUSED', w / 2, y + 52, 38, INK, 'center', 900);
    this.label(ctx, flight.contract ? flight.contract.name : '', w / 2, y + 92, 16, DIM, 'center', 700);
    const lines = [
      ['P / Esc', 'Resume flying'],
      ['R', 'Restart contract'],
      ['H', 'Help and controls'],
      ['Q', 'Abandon to contract board'],
      ['M', 'Mute / unmute'],
    ];
    lines.forEach(([key, action], i) => {
      const ry = y + 136 + i * 32;
      this.label(ctx, key, x + 110, ry, 15, ACCENT, 'center', 800);
      this.label(ctx, action, x + 170, ry, 15, INK, 'left', 600);
    });
  }

  drawEndScreen(ctx, w, h, flight, completed) {
    ctx.fillStyle = completed ? 'rgba(6,18,14,0.45)' : 'rgba(20,6,10,0.5)';
    ctx.fillRect(0, 0, w, h);
    const boxW = Math.min(620, w - 80);
    const rows = Math.min(flight.scoreLog.length, 8);
    const boxH = 300 + rows * 27;
    const x = (w - boxW) / 2;
    const y = Math.max(30, (h - boxH) / 2);
    this.panel(ctx, x, y, boxW, boxH, 22);
    if (completed) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(w / 2, y + 58, 30, 0, Math.PI * 2);
      ctx.fillStyle = '#f6f1e7';
      ctx.fill();
      ctx.restore();
      drawRescueCross(ctx, w / 2, y + 58, 42);
      this.label(ctx, 'CONTRACT COMPLETE', w / 2, y + 118, 34, GOOD, 'center', 900);
      this.label(ctx, flight.contract.name, w / 2, y + 150, 17, INK, 'center', 700);
    } else {
      this.label(ctx, 'CONTRACT FAILED', w / 2, y + 62, 36, BAD, 'center', 900);
      this.wrapText(ctx, flight.failReason, x + 50, y + 96, boxW - 100, 23, 16, '#f3d9d9');
    }
    // Score breakdown.
    let ly = y + (completed ? 188 : 168);
    for (const entry of flight.scoreLog.slice(-8)) {
      this.label(ctx, entry.label, x + 48, ly, 15, '#d9ecf7', 'left', 600);
      this.label(ctx, `+${entry.points.toLocaleString('en-US')}`, x + boxW - 48, ly, 15, ACCENT, 'right', 800);
      ly += 27;
    }
    ctx.strokeStyle = 'rgba(120,190,230,0.4)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + 48, ly + 2);
    ctx.lineTo(x + boxW - 48, ly + 2);
    ctx.stroke();
    this.label(ctx, 'TOTAL SCORE', x + 48, ly + 28, 17, DIM, 'left', 800);
    this.label(ctx, flight.score.toLocaleString('en-US'), x + boxW - 48, ly + 28, 30, INK, 'right', 900);
    const stats = `Time ${formatClock(flight.elapsed)} · Rings ${flight.ringsThreaded} · Landings ${flight.landings}` +
      (flight.bestTouchdownVs !== null ? ` · Softest ${Math.abs(flight.bestTouchdownVs).toFixed(1)} m/s` : '');
    this.label(ctx, stats, w / 2, ly + 62, 14.5, DIM, 'center', 600);
    if (completed) {
      this.label(ctx, `Grade: ${flight.grade()}`, w / 2, ly + 90, 19, ACCENT, 'center', 800);
    }
    this.label(ctx, 'Enter — fly again · Esc — contract board', w / 2, y + boxH - 28, 15, INK, 'center', 700);
    void lerp;
  }
}
