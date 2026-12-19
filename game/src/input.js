// input.js — keyboard and mouse flight controls.
//
// Held keys feed the flight model as smooth axes (pitch, roll, yaw,
// throttle trim); discrete presses (gear, flaps, pause, view, mute) are
// queued as events the main loop drains each frame. Dragging the mouse
// on the canvas also flies the plane, and the wheel works the throttle,
// so the game is fully playable with either hand on either device.

import { clamp } from './random.js';

const PREVENT = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
]);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.events = [];
    this.mouse = { down: false, x: 0, y: 0, startX: 0, startY: 0, dx: 0, dy: 0, moved: false };
    this.wheelDelta = 0;
    this.clicks = [];
    this.attach();
  }

  attach() {
    window.addEventListener('keydown', (e) => {
      if (PREVENT.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.events.push({ type: 'key', code: e.code });
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.down = false;
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.mouse.down = true;
      this.mouse.moved = false;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.startX = e.clientX;
      this.mouse.startY = e.clientY;
      this.mouse.dx = 0;
      this.mouse.dy = 0;
      this.canvas.setPointerCapture?.(e.pointerId);
      this.events.push({ type: 'pointerdown', x: e.clientX, y: e.clientY });
    });
    this.canvas.addEventListener('pointermove', (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      if (this.mouse.down) {
        this.mouse.dx = e.clientX - this.mouse.startX;
        this.mouse.dy = e.clientY - this.mouse.startY;
        if (Math.hypot(this.mouse.dx, this.mouse.dy) > 6) this.mouse.moved = true;
      }
    });
    const release = (e) => {
      if (!this.mouse.down) return;
      this.mouse.down = false;
      if (!this.mouse.moved) {
        this.clicks.push({ x: e.clientX, y: e.clientY });
        this.events.push({ type: 'click', x: e.clientX, y: e.clientY });
      }
      this.mouse.dx = 0;
      this.mouse.dy = 0;
    };
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheelDelta += -Math.sign(e.deltaY);
    }, { passive: false });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  held(...codes) {
    return codes.some((c) => this.keys.has(c));
  }

  /**
   * Flight axes for this frame. pitch +1 = nose up, roll +1 = bank right,
   * yaw +1 = nose right, throttleDelta is a rate in units per second.
   * Mouse drag blends with the keys: drag right to bank right, drag up
   * (negative dy) to climb, like pulling a stick toward you.
   */
  axes() {
    let pitch = 0;
    let roll = 0;
    let yaw = 0;
    if (this.held('KeyW', 'ArrowUp')) pitch -= 1; // W pushes the nose down
    if (this.held('KeyS', 'ArrowDown')) pitch += 1; // S pulls up, stick-style
    if (this.held('KeyA', 'ArrowLeft')) roll -= 1;
    if (this.held('KeyD', 'ArrowRight')) roll += 1;
    if (this.held('KeyQ')) yaw -= 1;
    if (this.held('KeyE')) yaw += 1;
    if (this.mouse.down && this.mouse.moved) {
      roll += clamp(this.mouse.dx / 170, -1, 1);
      pitch += clamp(-this.mouse.dy / 150, -1, 1);
    }
    let throttleDelta = 0;
    if (this.held('ShiftLeft', 'ShiftRight')) throttleDelta += 0.55;
    if (this.held('ControlLeft', 'ControlRight')) throttleDelta -= 0.55;
    return {
      pitch: clamp(pitch, -1, 1),
      roll: clamp(roll, -1, 1),
      yaw: clamp(yaw, -1, 1),
      throttleDelta,
      brakes: this.held('KeyB', 'Space'),
    };
  }

  /** Drain queued discrete events (key presses and clicks). */
  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Drain accumulated mouse-wheel steps (+1 per notch up). */
  drainWheel() {
    const w = this.wheelDelta;
    this.wheelDelta = 0;
    return w;
  }

  /** True once per press of any of the given codes since last drain. */
  static pressed(events, ...codes) {
    return events.some((e) => e.type === 'key' && codes.includes(e.code));
  }
}
