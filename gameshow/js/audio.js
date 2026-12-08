// Sound effects and music, all made in the browser with the Web Audio API,
// so there are no sound files to download.
import { loadSound, saveSound } from './store.js';

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
const _ = null;

// Each song is two bars of sixteenth notes (32 steps). Numbers are MIDI notes.
const SONGS = {
  lobby: {
    bpm: 112,
    bass: [36, _, _, 36, _, _, 43, _, 36, _, _, 36, _, 43, _, _, 41, _, _, 41, _, _, 48, _, 43, _, _, 43, _, 47, _, _],
    lead: [72, _, 76, _, 79, _, 76, _, 72, _, _, 74, 76, _, _, _, 77, _, 81, _, 84, _, 81, _, 79, _, _, 77, 74, _, _, _],
    stab: { 4: [60, 64, 67], 12: [60, 64, 67], 20: [65, 69, 72], 28: [67, 71, 74] },
    kick: [0, 8, 16, 24], snare: [4, 12, 20, 28], hat: [2, 6, 10, 14, 18, 22, 26, 30],
  },
  think: {
    bpm: 100,
    bass: [45, _, _, _, _, _, _, _, 45, _, _, _, _, _, _, _, 43, _, _, _, _, _, _, _, 43, _, _, _, _, _, 47, _],
    lead: [69, _, 72, _, 76, _, 72, _, 69, _, 72, _, 77, _, 72, _, 67, _, 71, _, 74, _, 71, _, 67, _, 71, _, 76, _, 71, _],
    stab: {}, kick: [], snare: [], hat: [0, 4, 8, 12, 16, 20, 24, 28],
  },
  rush: {
    bpm: 138,
    bass: [38, 38, _, 38, 38, _, 38, 41, 38, 38, _, 38, 43, _, 41, _, 36, 36, _, 36, 36, _, 36, 40, 36, 36, _, 36, 43, _, 45, _],
    lead: [74, _, _, 77, _, _, 81, _, 79, _, 77, _, 74, _, _, _, 72, _, _, 76, _, _, 79, _, 81, _, 79, _, 76, _, _, _],
    stab: {}, kick: [0, 4, 8, 12, 16, 20, 24, 28], snare: [4, 12, 20, 28], hat: [2, 6, 10, 14, 18, 22, 26, 30],
  },
  boss: {
    bpm: 150,
    bass: [28, _, 28, 28, _, 28, 29, _, 28, _, 28, 28, _, 31, 29, _, 28, _, 28, 28, _, 28, 29, _, 28, _, 28, 33, _, 31, 29, _],
    lead: [64, _, _, _, 65, _, _, _, 64, _, _, _, 71, _, 70, _, 64, _, _, _, 65, _, _, _, 67, _, 65, _, 64, _, _, _],
    stab: {}, kick: [0, 3, 6, 8, 11, 14, 16, 19, 22, 24, 27, 30], snare: [4, 12, 20, 28], hat: [],
  },
  final: {
    bpm: 92,
    bass: [33, _, _, _, 33, _, _, _, 33, _, _, _, 33, _, _, _, 29, _, _, _, 29, _, _, _, 31, _, _, _, 31, _, 31, _],
    lead: [_, _, 69, _, _, _, 72, _, _, _, 76, _, _, _, 72, _, _, _, 65, _, _, _, 69, _, _, _, 71, _, _, _, 74, _],
    stab: { 0: [57, 60, 64], 16: [53, 57, 60], 24: [55, 59, 62] }, kick: [0, 8, 16, 24], snare: [], hat: [],
  },
};

class AudioEngine {
  constructor(ctx) {
    this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = 0.36; this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = 1.5; this.sfxBus.connect(this.master);
    this.noiseBuf = this._noise();
    this.song = null; this.step = 0; this.nextTime = 0; this.timer = null; this.urgent = false;
  }
  _noise() {
    const len = this.ctx.sampleRate * 1.5;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  tone({ type = 'triangle', f = 440, f2 = null, t = 0, d = 0.15, g = 0.3, a = 0.005, bus = this.sfxBus, lp = 0 }) {
    const c = this.ctx; const t0 = c.currentTime + t;
    const o = c.createOscillator(); const gn = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + d);
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.linearRampToValueAtTime(g, t0 + a);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    let node = o;
    if (lp) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); node = fl; }
    node.connect(gn); gn.connect(bus);
    o.start(t0); o.stop(t0 + d + 0.05);
  }
  noise({ t = 0, d = 0.2, g = 0.3, hp = 0, lp = 0, bus = this.sfxBus, sweep = 0 }) {
    const c = this.ctx; const t0 = c.currentTime + t;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const gn = c.createGain();
    gn.gain.setValueAtTime(g, t0); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    let node = s;
    if (hp) { const fl = c.createBiquadFilter(); fl.type = 'highpass'; fl.frequency.value = hp; node.connect(fl); node = fl; }
    if (lp) {
      const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(lp, t0);
      if (sweep) fl.frequency.exponentialRampToValueAtTime(sweep, t0 + d);
      node.connect(fl); node = fl;
    }
    node.connect(gn); gn.connect(bus);
    s.start(t0); s.stop(t0 + d + 0.05);
  }
  arp(notes, { type = 'triangle', gap = 0.07, d = 0.16, g = 0.28, t = 0 } = {}) {
    notes.forEach((n, i) => this.tone({ type, f: midi(n), t: t + i * gap, d, g }));
  }

  sfx(name) {
    switch (name) {
      case 'tick': this.tone({ type: 'square', f: 880, d: 0.05, g: 0.2 }); break;
      case 'tock': this.tone({ type: 'square', f: 1175, d: 0.09, g: 0.24 }); break;
      case 'join': this.arp([72, 79], { gap: 0.08, d: 0.14, g: 0.22 }); break;
      case 'pop': this.tone({ type: 'sine', f: 520, f2: 900, d: 0.1, g: 0.4 }); break;
      case 'lock': this.tone({ type: 'sine', f: 440, f2: 700, d: 0.09, g: 0.3 }); break;
      case 'click': this.tone({ type: 'square', f: 1400, d: 0.03, g: 0.18 }); break;
      case 'whoosh': this.noise({ d: 0.45, g: 0.7, lp: 400, sweep: 6000 }); break;
      case 'round': this.noise({ d: 0.5, g: 0.2, lp: 300, sweep: 5000 }); this.arp([60, 67, 72, 76], { type: 'sawtooth', gap: 0.09, d: 0.3, g: 0.16, t: 0.15 }); break;
      case 'ask': this.arp([67, 72], { gap: 0.1, d: 0.2, g: 0.2 }); break;
      case 'timeup': this.arp([72, 67, 60], { type: 'square', gap: 0.12, d: 0.18, g: 0.12 }); break;
      case 'correct': this.arp([72, 76, 79, 84], { gap: 0.07, d: 0.2, g: 0.25 }); break;
      case 'wrong': this.tone({ type: 'sawtooth', f: 196, f2: 130, d: 0.4, g: 0.45, lp: 900 }); break;
      case 'reveal': this.noise({ d: 0.3, g: 0.14, hp: 3000 }); this.arp([60, 64, 67, 72], { gap: 0.02, d: 0.5, g: 0.16 }); break;
      case 'coin': this.tone({ type: 'square', f: 988, d: 0.07, g: 0.16 }); this.tone({ type: 'square', f: 1319, t: 0.07, d: 0.25, g: 0.16 }); break;
      case 'chest': this.noise({ d: 0.09, g: 0.3, lp: 700 }); this.tone({ type: 'triangle', f: 300, f2: 900, t: 0.06, d: 0.25, g: 0.18 }); break;
      case 'jackpot': this.arp([72, 76, 79, 84, 88, 91, 96], { gap: 0.06, d: 0.25, g: 0.22 }); this.noise({ t: 0.3, d: 0.6, g: 0.1, hp: 6000 }); break;
      case 'bandit': this.arp([67, 63, 58], { type: 'sawtooth', gap: 0.12, d: 0.22, g: 0.14 }); break;
      case 'steal': this.tone({ type: 'sine', f: 400, f2: 1400, d: 0.3, g: 0.2 }); this.tone({ type: 'square', f: 1319, t: 0.3, d: 0.15, g: 0.1 }); break;
      case 'shield': this.tone({ type: 'sine', f: 1200, d: 0.5, g: 0.16 }); this.tone({ type: 'sine', f: 1810, d: 0.5, g: 0.1 }); break;
      case 'powerup': this.arp([64, 68, 71, 76, 80], { type: 'square', gap: 0.05, d: 0.12, g: 0.12 }); break;
      case 'hit': this.noise({ d: 0.12, g: 0.3, lp: 2500 }); this.tone({ type: 'sine', f: 140, f2: 50, d: 0.18, g: 0.4 }); break;
      case 'bighit': this.noise({ d: 0.25, g: 0.4, lp: 1800 }); this.tone({ type: 'sine', f: 110, f2: 35, d: 0.35, g: 0.5 }); break;
      case 'roar': this.tone({ type: 'sawtooth', f: 90, f2: 55, d: 0.8, g: 0.3, lp: 500 }); this.noise({ d: 0.8, g: 0.15, lp: 600 }); break;
      case 'bossdown':
        this.noise({ d: 1.4, g: 0.45, lp: 3000, sweep: 100 }); this.tone({ type: 'sawtooth', f: 220, f2: 30, d: 1.2, g: 0.3, lp: 1200 });
        this.arp([60, 64, 67, 72, 76, 79, 84], { type: 'sawtooth', gap: 0.1, d: 0.4, g: 0.16, t: 1.2 }); break;
      case 'spintick': this.tone({ type: 'square', f: 1500, d: 0.03, g: 0.3 }); break;
      case 'wheelstop': this.arp([67, 72, 76, 79], { gap: 0.02, d: 0.7, g: 0.2 }); break;
      case 'drumroll': for (let i = 0; i < 44; i++) this.noise({ t: i * 0.055, d: 0.05, g: 0.06 + i * 0.006, hp: 900, lp: 5000 }); break;
      case 'fanfare':
        this.arp([60, 60, 60, 64, 67, 72], { type: 'sawtooth', gap: 0.14, d: 0.3, g: 0.2 });
        [60, 64, 67, 72].forEach((n) => this.tone({ type: 'sawtooth', f: midi(n), t: 0.84, d: 1.2, g: 0.14, lp: 2500 }));
        this.noise({ t: 0.84, d: 0.8, g: 0.12, hp: 5000 }); break;
      case 'launch': this.noise({ d: 0.5, g: 0.5, lp: 500, sweep: 4000 }); this.tone({ type: 'sawtooth', f: 120, f2: 700, d: 0.5, g: 0.25, lp: 2000 }); break;
      case 'turbo': this.noise({ d: 0.7, g: 0.3, lp: 600, sweep: 8000 }); this.tone({ type: 'sawtooth', f: 150, f2: 1400, d: 0.7, g: 0.16, lp: 3000 }); break;
      case 'stall': [0, 0.12, 0.24].forEach((t, i) => this.tone({ type: 'sawtooth', f: 160 - i * 30, d: 0.1, g: 0.16, t, lp: 800 })); break;
      case 'landed': this.arp([67, 72, 76, 79, 84], { gap: 0.09, d: 0.3, g: 0.22 }); break;
      case 'suspense': for (let i = 0; i < 22; i++) this.noise({ t: i * 0.06, d: 0.05, g: 0.08 + i * 0.012, hp: 900, lp: 5000 }); break;
      case 'fall': this.tone({ type: 'sine', f: 900, f2: 90, d: 0.7, g: 0.3 }); this.noise({ t: 0.65, d: 0.3, g: 0.4, lp: 900 }); this.tone({ type: 'sine', f: 110, f2: 40, t: 0.65, d: 0.35, g: 0.5 }); break;
      case 'safe': this.arp([67, 72, 76], { gap: 0.08, d: 0.25, g: 0.25 }); break;
      case 'charge': this.tone({ type: 'square', f: 300, f2: 420, d: 0.06, g: 0.2 }); break;
      case 'allin': this.tone({ type: 'sawtooth', f: 110, d: 0.6, g: 0.2, lp: 700 }); this.arp([57, 60, 64], { type: 'square', gap: 0.15, d: 0.2, g: 0.1 }); break;
      default: break;
    }
  }

  // ----- music -----
  _stepDur() { return 60 / (this.song.bpm * (this.urgent ? 1.28 : 1)) / 4; }
  _schedule(step, time) {
    const s = this.song; const t = time - this.ctx.currentTime; const sd = this._stepDur();
    const bus = this.musicBus;
    const b = s.bass[step]; if (b) this.tone({ type: 'triangle', f: midi(b), t, d: sd * 1.8, g: 0.5, bus });
    const l = s.lead[step]; if (l) this.tone({ type: 'square', f: midi(l), t, d: sd * 1.6, g: 0.13, bus, lp: 2600 });
    const st = s.stab[step]; if (st) st.forEach((n) => this.tone({ type: 'sawtooth', f: midi(n), t, d: sd * 2.5, g: 0.06, bus, lp: 1800 }));
    if (s.kick.includes(step)) this.tone({ type: 'sine', f: 150, f2: 45, t, d: 0.14, g: 0.6, bus });
    if (s.snare.includes(step)) this.noise({ t, d: 0.1, g: 0.18, hp: 1500, bus });
    if (s.hat.includes(step) || (this.urgent && step % 2 === 0)) this.noise({ t, d: 0.03, g: 0.07, hp: 7000, bus });
  }
  play(name) {
    if (this.songName === name && this.timer) return;
    this.stop();
    if (!SONGS[name]) return;
    this.song = SONGS[name]; this.songName = name; this.step = 0; this.nextTime = this.ctx.currentTime + 0.08; this.urgent = false;
    this.timer = setInterval(() => {
      while (this.nextTime < this.ctx.currentTime + 0.14) {
        this._schedule(this.step, this.nextTime);
        this.nextTime += this._stepDur();
        this.step = (this.step + 1) % 32;
      }
    }, 30);
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; this.songName = null; }
  /** For tests: lay down a few bars without the real-time clock. */
  render(name, bars = 2) {
    this.song = SONGS[name]; let time = 0.05;
    for (let i = 0; i < 16 * bars; i++) { this._schedule(i % 32, time + this.ctx.currentTime); time += this._stepDur(); }
    return time;
  }
}

let engine = null;
let prefs = null;
const getPrefs = () => (prefs || (prefs = loadSound()));
let wantSong = null;

/** Call from a click or tap: browsers only allow sound after the user does something. */
export function unlockAudio() {
  try {
    if (!engine) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      engine = new AudioEngine(new AC());
    }
    if (engine.ctx.state === 'suspended') engine.ctx.resume();
    if (wantSong && getPrefs().music) engine.play(wantSong);
    return true;
  } catch (e) { return false; }
}
export const audioReady = () => !!engine && engine.ctx.state === 'running';

export function sfx(name) {
  if (!engine || !getPrefs().sfx || engine.ctx.state !== 'running') return;
  try { engine.sfx(name); } catch (e) { /* sound is never essential */ }
}
export function music(name) {
  wantSong = name;
  if (!engine) return;
  try { if (name && getPrefs().music) engine.play(name); else engine.stop(); } catch (e) { /* ignore */ }
}
export function musicUrgent(on) { if (engine) engine.urgent = !!on; }
export function soundPrefs() { return { ...getPrefs() }; }
export function setSoundPrefs(p) {
  prefs = { ...getPrefs(), ...p }; saveSound(prefs);
  if (engine) { if (prefs.music && wantSong) engine.play(wantSong); else engine.stop(); }
}

/** Optional robot announcer, using the browser's built-in speech. */
export function say(text) {
  if (!getPrefs().voice || !('speechSynthesis' in window)) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05; u.pitch = 1.1; u.volume = 1;
    const v = speechSynthesis.getVoices().find((x) => /en[-_]GB/i.test(x.lang));
    if (v) u.voice = v;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch (e) { /* ignore */ }
}

export { AudioEngine, SONGS };
