/**
 * GREYLINE — fully procedural Web Audio soundscape.
 * No audio files: every gunshot, impact, footstep and ambient bed is synthesized.
 */
import { clamp, rand, pick } from './utils.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.volume = 0.8;
    this.paused = false;
    this.noise = {};
    this._lastFoot = 0;
  }

  init() {
    if (this.ctx) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.knee.value = 18;
    this.comp.ratio.value = 7;
    this.comp.attack.value = 0.002;
    this.comp.release.value = 0.22;
    this.master.connect(this.comp);
    this.comp.connect(ctx.destination);

    // Reverb bus (warehouse tail)
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._makeImpulse(2.6, 2.4);
    this.reverbGain = ctx.createGain();
    this.reverbGain.gain.value = 0.55;
    this.reverb.connect(this.reverbGain);
    this.reverbGain.connect(this.master);

    this.ambientBus = ctx.createGain();
    this.ambientBus.gain.value = 0;
    this.ambientBus.connect(this.master);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 1.0;
    this.sfxBus.connect(this.master);

    this._buildNoise();
    this.ready = true;
    this.resume();
    this._startAmbience();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setVolume(v) {
    this.volume = clamp(v, 0, 1);
    if (this.master) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
  }

  setPaused(p) {
    this.paused = p;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfxBus.gain.setTargetAtTime(p ? 0.25 : 1.0, t, 0.08);
    this.ambientBus.gain.setTargetAtTime(p ? 0.35 : 0.8, t, 0.15);
  }

  _makeImpulse(duration, decay) {
    const ctx = this.ctx;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * duration);
    const buf = ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // sparse early reflections + diffuse tail
        const early = (i < rate * 0.12 && Math.random() < 0.004) ? (Math.random() * 2 - 1) * 2.5 : 0;
        d[i] = ((Math.random() * 2 - 1) + early) * Math.pow(1 - t, decay);
      }
    }
    return buf;
  }

  _noiseBuffer(seconds = 2, type = 'white') {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    if (type === 'white') {
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } else if (type === 'pink') {
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.0990460;
        b1 = 0.96300 * b1 + w * 0.2965164;
        b2 = 0.57000 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.25;
      }
    } else { // brown
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      }
    }
    return buf;
  }

  _buildNoise() {
    this.noise.white = this._noiseBuffer(2, 'white');
    this.noise.pink = this._noiseBuffer(2, 'pink');
    this.noise.brown = this._noiseBuffer(3, 'brown');
  }

  _startAmbience() {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // Deep room tone
    const room = ctx.createBufferSource(); room.buffer = this.noise.brown; room.loop = true;
    const roomLP = ctx.createBiquadFilter(); roomLP.type = 'lowpass'; roomLP.frequency.value = 150;
    const roomG = ctx.createGain(); roomG.gain.value = 0.22;
    room.connect(roomLP); roomLP.connect(roomG); roomG.connect(this.ambientBus); room.start(t);

    // Rain on the roof / outside the windows
    const rain = ctx.createBufferSource(); rain.buffer = this.noise.white; rain.loop = true;
    const rainBP = ctx.createBiquadFilter(); rainBP.type = 'bandpass'; rainBP.frequency.value = 1700; rainBP.Q.value = 0.35;
    const rainG = ctx.createGain(); rainG.gain.value = 0.055;
    const rainLFO = ctx.createOscillator(); rainLFO.frequency.value = 0.09;
    const rainLFOG = ctx.createGain(); rainLFOG.gain.value = 0.018;
    rainLFO.connect(rainLFOG); rainLFOG.connect(rainG.gain); rainLFO.start(t);
    rain.connect(rainBP); rainBP.connect(rainG); rainG.connect(this.ambientBus); rain.start(t);

    const rain2 = ctx.createBufferSource(); rain2.buffer = this.noise.pink; rain2.loop = true;
    const rainHP = ctx.createBiquadFilter(); rainHP.type = 'highpass'; rainHP.frequency.value = 3800;
    const rain2G = ctx.createGain(); rain2G.gain.value = 0.018;
    rain2.connect(rainHP); rainHP.connect(rain2G); rain2G.connect(this.ambientBus); rain2.start(t);

    // Mains hum from the lamps
    const humG = ctx.createGain(); humG.gain.value = 0.016;
    const o1 = ctx.createOscillator(); o1.frequency.value = 50; o1.type = 'sine'; o1.connect(humG);
    const o2 = ctx.createOscillator(); o2.frequency.value = 100; o2.type = 'sine';
    const o2g = ctx.createGain(); o2g.gain.value = 0.45; o2.connect(o2g); o2g.connect(humG);
    const o3 = ctx.createOscillator(); o3.frequency.value = 150; o3.type = 'sine';
    const o3g = ctx.createGain(); o3g.gain.value = 0.2; o3.connect(o3g); o3g.connect(humG);
    humG.connect(this.ambientBus); o1.start(t); o2.start(t); o3.start(t);

    this.ambientBus.gain.setValueAtTime(0, t);
    this.ambientBus.gain.linearRampToValueAtTime(0.8, t + 2.5);
  }

  // ---------- low level helpers ----------
  _out(pan = 0, reverb = 0) {
    const ctx = this.ctx;
    let node = this.sfxBus;
    if (Math.abs(pan) > 0.02 && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      p.connect(this.sfxBus);
      node = p;
    }
    const dest = node;
    const send = (src, gainNode) => {
      gainNode.connect(dest);
      if (reverb > 0) {
        const rg = ctx.createGain(); rg.gain.value = reverb;
        gainNode.connect(rg); rg.connect(this.reverb);
      }
    };
    return send;
  }

  _noiseHit({ duration = 0.12, type = 'white', filter = 'bandpass', freq = 1000, q = 0.8, gain = 0.3, pan = 0, delay = 0, attack = 0.002, reverb = 0, freqEnd = null, curve = 'exp' }) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise[type] || this.noise.white;
    src.loopStart = 0; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filter; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + attack);
    if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    else g.gain.linearRampToValueAtTime(0.0001, t0 + duration);
    src.connect(f); f.connect(g);
    const send = this._out(pan, reverb);
    send(src, g);
    src.start(t0, rand(0, 1.5)); src.stop(t0 + duration + 0.05);
  }

  _tone({ freq = 440, freqEnd = null, type = 'sine', duration = 0.15, gain = 0.2, pan = 0, delay = 0, attack = 0.003, reverb = 0 }) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(10, freqEnd), t0 + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    o.connect(g);
    const send = this._out(pan, reverb);
    send(o, g);
    o.start(t0); o.stop(t0 + duration + 0.05);
  }

  // ---------- weapons ----------
  gunshot(kind = 'rifle', { pan = 0, gain = 1, distance = 0 } = {}) {
    if (!this.ready) return;
    const d = Math.max(0, distance);
    const att = d > 0 ? 1 / (1 + d * 0.11) : 1;
    const muffle = clamp(d / 45, 0, 0.85);
    const g = gain * att;
    const rv = 0.55 + muffle * 0.4;
    if (kind === 'rifle') {
      // supersonic crack
      this._noiseHit({ duration: 0.075, type: 'white', filter: 'highpass', freq: 2600 - muffle * 1900, q: 0.5, gain: 0.55 * g, pan, reverb: 0.25 });
      // body
      this._noiseHit({ duration: 0.2 + muffle * 0.12, type: 'white', filter: 'lowpass', freq: 5200 - muffle * 3900, freqEnd: 900 - muffle * 500, q: 0.7, gain: 0.85 * g, pan, reverb: rv, attack: 0.001 });
      // chest thump
      this._tone({ freq: 168, freqEnd: 46, type: 'sine', duration: 0.17, gain: 0.85 * g, pan, attack: 0.001 });
      // low end
      this._noiseHit({ duration: 0.34, type: 'brown', filter: 'lowpass', freq: 420, q: 0.5, gain: 0.55 * g, pan, reverb: rv * 0.7 });
      // action
      this._noiseHit({ duration: 0.025, type: 'white', filter: 'bandpass', freq: 2900, q: 2.5, gain: 0.12 * g, pan, delay: 0.028 });
    } else if (kind === 'pistol') {
      this._noiseHit({ duration: 0.055, type: 'white', filter: 'highpass', freq: 2200 - muffle * 1500, q: 0.6, gain: 0.42 * g, pan, reverb: 0.2 });
      this._noiseHit({ duration: 0.14, type: 'white', filter: 'lowpass', freq: 4200 - muffle * 2900, freqEnd: 800, q: 0.7, gain: 0.6 * g, pan, reverb: rv * 0.8, attack: 0.001 });
      this._tone({ freq: 195, freqEnd: 62, type: 'sine', duration: 0.11, gain: 0.5 * g, pan, attack: 0.001 });
      this._noiseHit({ duration: 0.2, type: 'brown', filter: 'lowpass', freq: 500, q: 0.5, gain: 0.32 * g, pan, reverb: rv * 0.6 });
      this._noiseHit({ duration: 0.022, type: 'white', filter: 'bandpass', freq: 3300, q: 3, gain: 0.1 * g, pan, delay: 0.022 });
    } else if (kind === 'enemy') {
      // hostile rifle, distance-attenuated, a little more low-mid
      this._noiseHit({ duration: 0.065, type: 'white', filter: 'bandpass', freq: 1700 - muffle * 900, q: 0.6, gain: 0.45 * g, pan, reverb: 0.25 });
      this._noiseHit({ duration: 0.22 + muffle * 0.1, type: 'white', filter: 'lowpass', freq: 3600 - muffle * 2800, freqEnd: 650, q: 0.7, gain: 0.7 * g, pan, reverb: rv * 1.2, attack: 0.001 });
      this._tone({ freq: 140, freqEnd: 44, type: 'sine', duration: 0.15, gain: 0.55 * g, pan, attack: 0.001 });
      this._noiseHit({ duration: 0.3, type: 'brown', filter: 'lowpass', freq: 360, q: 0.5, gain: 0.42 * g, pan, reverb: rv });
    }
  }

  dryFire() { this._noiseHit({ duration: 0.025, type: 'white', filter: 'bandpass', freq: 3200, q: 3, gain: 0.16, reverb: 0.15 }); }

  // ---------- weapon handling foley ----------
  magOut() {
    this._noiseHit({ duration: 0.05, type: 'white', filter: 'bandpass', freq: 1900, q: 2, gain: 0.16, reverb: 0.1 });
    this._noiseHit({ duration: 0.18, type: 'pink', filter: 'bandpass', freq: 800, q: 1.2, gain: 0.12, delay: 0.04, freqEnd: 480 });
  }
  magIn() {
    this._noiseHit({ duration: 0.055, type: 'white', filter: 'bandpass', freq: 1400, q: 1.5, gain: 0.24, reverb: 0.15 });
    this._tone({ freq: 190, freqEnd: 100, type: 'sine', duration: 0.07, gain: 0.22 });
    this._noiseHit({ duration: 0.03, type: 'white', filter: 'bandpass', freq: 2600, q: 2.5, gain: 0.14, delay: 0.055, reverb: 0.1 });
  }
  bolt() {
    this._noiseHit({ duration: 0.04, type: 'white', filter: 'bandpass', freq: 2300, q: 2.2, gain: 0.22, reverb: 0.15 });
    this._noiseHit({ duration: 0.055, type: 'white', filter: 'bandpass', freq: 1500, q: 1.8, gain: 0.26, delay: 0.085, reverb: 0.2 });
    this._tone({ freq: 300, freqEnd: 160, type: 'square', duration: 0.03, gain: 0.05, delay: 0.085 });
  }
  cloth() { this._noiseHit({ duration: 0.16, type: 'pink', filter: 'bandpass', freq: 520, q: 0.6, gain: 0.08, freqEnd: 280 }); }
  weaponSwitch() {
    this._noiseHit({ duration: 0.09, type: 'pink', filter: 'bandpass', freq: 900, q: 0.8, gain: 0.11, freqEnd: 450 });
    this._noiseHit({ duration: 0.04, type: 'white', filter: 'bandpass', freq: 2100, q: 2, gain: 0.14, delay: 0.12, reverb: 0.12 });
  }

  footstep(gain = 1, pan = 0, sprint = false) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    if (now - this._lastFoot < 0.08) return;
    this._lastFoot = now;
    const pitch = rand(0.85, 1.15);
    this._noiseHit({ duration: sprint ? 0.11 : 0.085, type: 'pink', filter: 'bandpass', freq: 620 * pitch, q: 1.0, gain: 0.15 * gain, pan, reverb: 0.12, freqEnd: 260 });
    this._tone({ freq: 95 * pitch, freqEnd: 52, type: 'sine', duration: 0.07, gain: 0.12 * gain, pan });
    this._noiseHit({ duration: 0.035, type: 'white', filter: 'highpass', freq: 3200, q: 0.7, gain: 0.028 * gain, pan, delay: 0.012 });
  }

  // ---------- impacts / feedback ----------
  impact(surface = 'concrete', pan = 0, gain = 1) {
    if (!this.ready) return;
    const g = gain;
    if (surface === 'metal' || surface === 'container') {
      this._noiseHit({ duration: 0.035, type: 'white', filter: 'highpass', freq: 2800, q: 0.8, gain: 0.2 * g, pan, reverb: 0.25 });
      const f = rand(1700, 3300);
      this._tone({ freq: f, freqEnd: f * rand(0.55, 0.8), type: 'sine', duration: rand(0.18, 0.38), gain: 0.075 * g, pan, reverb: 0.45 });
      this._tone({ freq: f * 1.52, freqEnd: f * 0.9, type: 'triangle', duration: 0.12, gain: 0.035 * g, pan });
    } else if (surface === 'wood') {
      this._noiseHit({ duration: 0.07, type: 'pink', filter: 'bandpass', freq: 560, q: 1.1, gain: 0.24 * g, pan, freqEnd: 300, reverb: 0.1 });
      this._tone({ freq: 150, freqEnd: 80, type: 'sine', duration: 0.075, gain: 0.15 * g, pan });
    } else {
      this._noiseHit({ duration: 0.085, type: 'white', filter: 'bandpass', freq: 1300, q: 0.8, gain: 0.22 * g, pan, freqEnd: 500, reverb: 0.18 });
      this._noiseHit({ duration: 0.05, type: 'white', filter: 'highpass', freq: 4200, q: 0.7, gain: 0.08 * g, pan });
      this._tone({ freq: 130, freqEnd: 64, type: 'sine', duration: 0.07, gain: 0.11 * g, pan });
    }
  }

  flesh(pan = 0, gain = 1) {
    this._noiseHit({ duration: 0.08, type: 'pink', filter: 'lowpass', freq: 900, q: 0.8, gain: 0.28 * gain, pan, freqEnd: 280, reverb: 0.08 });
    this._tone({ freq: 95, freqEnd: 55, type: 'sine', duration: 0.07, gain: 0.16 * gain, pan });
  }

  hitmark(kind = 'body') {
    if (!this.ready) return;
    const base = kind === 'kill' ? 760 : kind === 'head' ? 1750 : 1250;
    this._tone({ freq: base, freqEnd: base * (kind === 'kill' ? 0.72 : 1), type: 'triangle', duration: kind === 'kill' ? 0.12 : 0.045, gain: 0.11, attack: 0.001 });
    if (kind === 'kill') {
      this._tone({ freq: base * 1.45, freqEnd: base, type: 'sine', duration: 0.16, gain: 0.07, delay: 0.055 });
      this._tone({ freq: 70, freqEnd: 42, type: 'sine', duration: 0.14, gain: 0.22 });
    } else if (kind === 'head') {
      this._tone({ freq: base * 1.6, type: 'sine', duration: 0.06, gain: 0.06 });
    }
  }

  heal() {
    if (!this.ready) return;
    this._noiseHit({ duration: 0.45, type: 'white', filter: 'bandpass', freq: 1700, q: 0.6, gain: 0.08, freqEnd: 800, attack: 0.05 });
    this._noiseHit({ duration: 0.1, type: 'white', filter: 'bandpass', freq: 2400, q: 1.5, gain: 0.13, delay: 0.5 });
    this._tone({ freq: 520, freqEnd: 780, type: 'sine', duration: 0.2, gain: 0.05, delay: 0.62 });
  }

  heartbeat(gain = 1) {
    if (!this.ready) return;
    this._tone({ freq: 58, freqEnd: 40, type: 'sine', duration: 0.11, gain: 0.3 * gain, attack: 0.008 });
    this._tone({ freq: 50, freqEnd: 36, type: 'sine', duration: 0.13, gain: 0.2 * gain, delay: 0.16, attack: 0.008 });
  }

  uiClick() {
    if (!this.ready) return;
    this._tone({ freq: 880, freqEnd: 660, type: 'triangle', duration: 0.045, gain: 0.06, attack: 0.001 });
    this._noiseHit({ duration: 0.025, type: 'white', filter: 'highpass', freq: 3000, gain: 0.04 });
  }
  uiHover() { this._tone({ freq: 1300, type: 'sine', duration: 0.02, gain: 0.02 }); }

  radio() {
    if (!this.ready) return;
    this._noiseHit({ duration: 0.14, type: 'white', filter: 'bandpass', freq: 2100, q: 1.4, gain: 0.055, attack: 0.01, reverb: 0.1 });
    this._tone({ freq: 1080, freqEnd: 920, type: 'sine', duration: 0.06, gain: 0.035, delay: 0.02 });
  }

  thunder(delay = 0) {
    if (!this.ready) return;
    this._noiseHit({ duration: 2.8, type: 'brown', filter: 'lowpass', freq: 130, q: 0.4, gain: 0.65, delay, attack: 0.25, reverb: 0.35, curve: 'exp' });
    this._noiseHit({ duration: 0.5, type: 'brown', filter: 'lowpass', freq: 300, q: 0.5, gain: 0.5, delay, attack: 0.015, reverb: 0.4 });
    this._noiseHit({ duration: 3.8, type: 'brown', filter: 'lowpass', freq: 70, q: 0.4, gain: 0.35, delay: delay + 0.3, attack: 0.8 });
  }

  /** Play a random short plink for brass hitting concrete */
  casing(pan = 0.2) {
    if (!this.ready) return;
    const f = rand(2800, 4400);
    this._tone({ freq: f, freqEnd: f * 0.82, type: 'sine', duration: 0.09, gain: 0.025, pan, delay: rand(0.42, 0.7) });
  }
}
