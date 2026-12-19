// audio.js — every sound in Glacier Wing Rescue is synthesised live with
// WebAudio: the turboprop's growl, slipstream wind, ring chimes, stall
// and gear warnings, touchdown thumps and the contract-complete fanfare.
// No audio files, no network — the valley hums from oscillators alone.

export class RescueAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.windSource = null;
    this.windGain = null;
    this.windFilter = null;
    this.alarmUntil = 0;
  }

  /** Create the context on first user gesture (browser autoplay rules). */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      this.ctx = new AC();
    } catch {
      return false;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.buildEngine();
    this.buildWind();
    return true;
  }

  buildEngine() {
    const ctx = this.ctx;
    // Two detuned saws through a lowpass read as a small turboprop; a
    // square sub-oscillator adds the exhaust thump.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 27.5;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineFilter.Q.value = 2.2;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.55;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(subGain);
    subGain.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();
  }

  buildWind() {
    const ctx = this.ctx;
    // Looping filtered noise is the slipstream; its bandpass centre and
    // gain follow airspeed, so a dive literally howls.
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28; // pinkish tilt
      data[i] = last * 2.4;
    }
    this.windSource = ctx.createBufferSource();
    this.windSource.buffer = buffer;
    this.windSource.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 600;
    this.windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    this.windSource.start();
  }

  /**
   * Continuous flight sound, called every frame with the aircraft state.
   * throttle 0..1, speed m/s, storm 0..1 turbulence factor.
   */
  updateFlight(throttle, speed, storm, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = running ? 0.32 + throttle * 0.68 : 0;
    const freq = 42 + rpm * 88;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.09);
    this.engineOsc2.frequency.setTargetAtTime(freq * 0.5, t, 0.09);
    this.engineFilter.frequency.setTargetAtTime(300 + rpm * 900, t, 0.12);
    this.engineGain.gain.setTargetAtTime(running ? 0.028 + throttle * 0.075 : 0, t, 0.15);
    const windLevel = Math.min(0.16, Math.pow(speed / 92, 2) * 0.15) + storm * 0.05;
    this.windGain.gain.setTargetAtTime(running ? windLevel : 0, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(420 + speed * 13 + storm * 300, t, 0.25);
  }

  /** A short pitched blip with an exponential decay envelope. */
  blip(freq, duration, type = 'sine', volume = 0.16, delay = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  /** Filtered noise burst: thumps, scrapes, splashes, crashes. */
  noiseBurst(duration, filterFreq, volume = 0.3, type = 'lowpass', delay = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(start);
  }

  ringChime(centred) {
    // A centred ring earns the brighter two-note chime.
    this.blip(880, 0.34, 'sine', 0.18);
    this.blip(1318, 0.42, 'sine', 0.14, 0.07);
    if (centred) this.blip(1760, 0.5, 'triangle', 0.12, 0.15);
  }

  objectiveDone() {
    this.blip(659, 0.22, 'triangle', 0.16);
    this.blip(988, 0.34, 'triangle', 0.16, 0.11);
  }

  contractComplete() {
    const notes = [523, 659, 784, 1047, 1319];
    notes.forEach((f, i) => this.blip(f, 0.55, 'triangle', 0.17, i * 0.13));
    this.noiseBurst(0.8, 5200, 0.05, 'highpass', 0.1);
  }

  contractFailed() {
    this.blip(392, 0.5, 'sawtooth', 0.08, 0, 311);
    this.blip(311, 0.8, 'sawtooth', 0.08, 0.32, 233);
  }

  touchdown(hardness) {
    // hardness 0 (feather) .. 1 (bent airframe)
    this.noiseBurst(0.22 + hardness * 0.3, 320 + hardness * 500, 0.16 + hardness * 0.3);
    this.blip(74, 0.3, 'sine', 0.2 + hardness * 0.2, 0, 48);
    if (hardness > 0.55) this.noiseBurst(0.5, 2400, 0.14, 'bandpass', 0.05);
  }

  gearClunk(down) {
    this.noiseBurst(0.14, 700, 0.16);
    this.blip(down ? 220 : 196, 0.18, 'square', 0.05, 0.03);
    this.noiseBurst(0.1, 500, 0.12, 'lowpass', 0.34);
  }

  flapWhir() {
    this.noiseBurst(0.4, 1100, 0.05, 'bandpass');
  }

  stallWarning() {
    const now = performance.now();
    if (now < this.alarmUntil) return;
    this.alarmUntil = now + 620;
    this.blip(1175, 0.16, 'square', 0.045);
    this.blip(1175, 0.16, 'square', 0.045, 0.22);
  }

  terrainWarning() {
    const now = performance.now();
    if (now < this.alarmUntil) return;
    this.alarmUntil = now + 900;
    this.blip(740, 0.2, 'square', 0.05);
    this.blip(554, 0.26, 'square', 0.05, 0.24);
  }

  crash() {
    this.noiseBurst(1.1, 900, 0.5);
    this.noiseBurst(0.7, 2600, 0.25, 'bandpass', 0.06);
    this.blip(58, 1.0, 'sine', 0.4, 0, 34);
  }

  splash() {
    this.noiseBurst(0.9, 1600, 0.32, 'bandpass');
    this.noiseBurst(0.6, 700, 0.2, 'lowpass', 0.08);
  }

  thunder() {
    this.noiseBurst(1.6, 180, 0.22);
    this.noiseBurst(0.9, 90, 0.3, 'lowpass', 0.18);
  }

  uiMove() {
    this.blip(620, 0.07, 'triangle', 0.07);
  }

  uiSelect() {
    this.blip(784, 0.12, 'triangle', 0.1);
    this.blip(1047, 0.16, 'triangle', 0.09, 0.06);
  }

  pickup() {
    // The hiker climbs aboard: door clunk, then a relieved two notes.
    this.noiseBurst(0.12, 600, 0.18);
    this.blip(587, 0.2, 'triangle', 0.13, 0.18);
    this.blip(880, 0.34, 'triangle', 0.13, 0.34);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }
}
