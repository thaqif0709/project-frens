// All sound is synthesised in the browser with the Web Audio API: no audio files.
//  - sound effects are rendered once into AudioBuffers (see SFX below)
//  - in-world sounds go through THREE.PositionalAudio so they come from where they happen
//  - music is a tiny step sequencer playing original tunes, with crossfades between tracks
import * as THREE from 'three';

const SR = 32000;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- synthesis helpers

function render(ctx, seconds, fill) {
  const n = Math.floor(seconds * SR);
  const buffer = ctx.createBuffer(1, n, SR);
  const d = buffer.getChannelData(0);
  fill(d, n);
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
  if (peak > 0) for (let i = 0; i < n; i++) d[i] *= 0.85 / peak;
  return buffer;
}

// state-variable filter: returns { lp, bp, hp } for one sample
function svf() {
  let low = 0, band = 0;
  return (x, freq, q) => {
    const f = 2 * Math.sin(Math.PI * Math.min(freq, SR * 0.22) / SR);
    low += f * band;
    const high = x - low - q * band;
    band += f * high;
    return { lp: low, bp: band, hp: high };
  };
}
const noise = () => Math.random() * 2 - 1;
const env = (t, attack, decay) => (t < attack ? t / attack : Math.exp(-(t - attack) / decay));

// make the two ends of a buffer meet so it can loop without a click
function loopable(d, n, fade) {
  const f = Math.floor(fade * SR);
  for (let i = 0; i < f; i++) {
    const k = i / f;
    d[i] = d[i] * k + d[n - f + i] * (1 - k);
  }
  return n - f;
}

const SFX = {
  step: (c) => render(c, 0.12, (d, n) => {
    const f = svf();
    for (let i = 0; i < n; i++) { const t = i / SR; d[i] = f(noise(), 900, 0.9).lp * env(t, 0.002, 0.018) * 0.7 + Math.sin(TAU * (150 - t * 500) * t) * env(t, 0.002, 0.03); }
  }),
  pickup: (c) => render(c, 0.12, (d, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * (480 + t * 5200) / SR; d[i] = Math.sin(ph) * env(t, 0.005, 0.035); } }),
  putdown: (c) => render(c, 0.14, (d, n) => {
    const f = svf();
    for (let i = 0; i < n; i++) { const t = i / SR; d[i] = Math.sin(TAU * (240 - t * 700) * t) * env(t, 0.002, 0.035) + f(noise(), 2500, 0.7).bp * env(t, 0.001, 0.008) * 0.5; }
  }),
  chop: (c) => render(c, 0.1, (d, n) => {
    const f = svf();
    for (let i = 0; i < n; i++) { const t = i / SR; d[i] = f(noise(), 4200, 0.5).hp * env(t, 0.0005, 0.006) + Math.sin(TAU * 330 * t) * env(t, 0.001, 0.02) * 0.8 + Math.sin(TAU * 520 * t) * env(t, 0.001, 0.012) * 0.4; }
  }),
  sizzle: (c) => {
    let len = 0;
    const b = render(c, 2.4, (d, n) => {
      const f = svf(), g = svf();
      let crack = 0;
      for (let i = 0; i < n; i++) {
        if (Math.random() < 0.0016) crack = 0.6 + Math.random() * 0.8;
        crack *= 0.9965;
        d[i] = f(noise(), 6200, 0.6).hp * (0.35 + crack * 0.5) + g(noise(), 2400, 0.4).bp * 0.12;
      }
      len = loopable(d, n, 0.3);
    });
    b.userData = len / SR;
    return b;
  },
  alarm: (c) => render(c, 0.62, (d, n) => {
    for (let i = 0; i < n; i++) { const t = i / SR; const on = (t % 0.2) < 0.13 ? 1 : 0; const fr = t % 0.4 < 0.2 ? 990 : 740; d[i] = (Math.sign(Math.sin(TAU * fr * t)) * 0.4 + Math.sin(TAU * fr * t) * 0.6) * on * Math.min(1, (0.62 - t) * 20); }
  }),
  ding: (c) => render(c, 1.1, (d, n) => {
    for (let i = 0; i < n; i++) { const t = i / SR; d[i] = (Math.sin(TAU * 1318.5 * t) + Math.sin(TAU * 1975.5 * t) * 0.5 + Math.sin(TAU * 2637 * t) * 0.3 + Math.sin(TAU * 3520 * t) * 0.12) * env(t, 0.002, 0.28); }
  }),
  coins: (c) => render(c, 1.0, (d, n) => {
    const notes = [[0, 1568], [0.07, 1976], [0.14, 2349], [0.23, 3136], [0.31, 2637], [0.36, 3136]];
    for (let i = 0; i < n; i++) {
      const t = i / SR; let s = 0;
      for (const [at, f] of notes) if (t >= at) { const u = t - at; s += (Math.sin(TAU * f * u) + Math.sin(TAU * f * 2.76 * u) * 0.35 + Math.sin(TAU * f * 5.4 * u) * 0.15) * env(u, 0.001, 0.09); }
      d[i] = s;
    }
  }),
  fail: (c) => render(c, 0.9, (d, n) => {
    const f = svf(); let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR; const note = t < 0.38 ? 311 : 233; const bend = t < 0.38 ? 1 : 1 - (t - 0.38) * 0.12;
      ph += (note * bend) / SR;
      const saw = (ph % 1) * 2 - 1;
      const a = t < 0.38 ? env(t, 0.01, 0.4) : env(t - 0.38, 0.01, 0.3);
      d[i] = f(saw, 700 + Math.sin(t * 30) * 250, 0.5).lp * a;
    }
  }),
  radio: (c) => render(c, 0.42, (d, n) => {
    const f = svf();
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      let s = f(noise(), 2200, 0.8).bp * (t < 0.07 ? 0.7 : 0.08);
      if (t > 0.08 && t < 0.2) s += Math.sin(TAU * 1250 * t) * 0.8;
      if (t > 0.24 && t < 0.38) s += Math.sin(TAU * 1660 * t) * 0.8;
      d[i] = s * Math.min(1, (0.42 - t) * 40);
    }
  }),
  creak: (c) => render(c, 0.9, (d, n) => {
    const f = svf(); let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR; const k = t / 0.9;
      ph += (55 + Math.sin(k * 7) * 18 + k * 30) / SR;
      const stick = ((ph % 1) < 0.18 ? 1 : -0.2) + noise() * 0.15;
      d[i] = f(stick, 520 + k * 420 + Math.sin(k * 11) * 90, 0.12).bp * Math.sin(Math.PI * k) * (0.6 + 0.4 * Math.sin(k * 23));
    }
  }),
  wave: (c) => render(c, 3.2, (d, n) => {
    const f = svf(), g = svf();
    for (let i = 0; i < n; i++) {
      const t = i / SR; const k = t / 3.2;
      const a = k < 0.28 ? Math.pow(k / 0.28, 2) : Math.exp(-(k - 0.28) * 4.2);
      d[i] = (f(noise(), 500 + a * 2600, 0.9).lp + g(noise(), 5200, 0.7).hp * 0.25 * a) * a;
    }
  }),
  splash: (c) => render(c, 0.9, (d, n) => {
    const f = svf();
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      let s = f(noise(), 3200 * Math.exp(-t * 3) + 500, 0.8).bp * env(t, 0.004, 0.2);
      for (let b = 0; b < 5; b++) { const at = 0.12 + b * 0.11; if (t > at) { const u = t - at; s += Math.sin(TAU * (500 + b * 170 + u * 2400) * u) * env(u, 0.003, 0.03) * 0.35; } }
      d[i] = s;
    }
  }),
  gull: (c) => render(c, 1.0, (d, n) => {
    const f = svf(); let ph = 0;
    const calls = [[0, 0.3], [0.34, 0.26], [0.63, 0.3]];
    for (let i = 0; i < n; i++) {
      const t = i / SR; let s = 0;
      for (const [at, len] of calls) if (t >= at && t < at + len) {
        const k = (t - at) / len;
        const fr = 1050 + Math.sin(k * Math.PI) * 650 - k * 250 + Math.sin(t * 190) * 40;
        ph += fr / SR;
        const pulse = (ph % 1) < 0.3 ? 1 : -0.4;
        s = f(pulse, 2300 + Math.sin(k * Math.PI) * 900, 0.35).bp * Math.pow(Math.sin(k * Math.PI), 0.6);
      }
      d[i] = s;
    }
  }),
  whoosh: (c) => render(c, 0.36, (d, n) => {
    const f = svf();
    for (let i = 0; i < n; i++) { const k = i / n; d[i] = f(noise(), 500 + Math.sin(k * Math.PI) * 3200, 0.45).bp * Math.pow(Math.sin(k * Math.PI), 1.5); }
  }),
  thwack: (c) => render(c, 0.22, (d, n) => {
    const f = svf();
    for (let i = 0; i < n; i++) { const t = i / SR; d[i] = f(noise(), 1700, 0.9).lp * env(t, 0.001, 0.02) + Math.sin(TAU * (190 - t * 500) * t) * env(t, 0.001, 0.05) * 0.9; }
  }),
  catch: (c) => render(c, 0.2, (d, n) => {
    const f = svf(); let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * (700 + t * 3000) / SR; d[i] = f(noise(), 1300, 0.9).lp * env(t, 0.001, 0.015) * 0.8 + (t > 0.04 ? Math.sin(ph) * env(t - 0.04, 0.004, 0.04) * 0.6 : 0); }
  }),
  thud: (c) => render(c, 1.3, (d, n) => {
    const f = svf(), g = svf();
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      d[i] = Math.sin(TAU * (75 * t - 22 * t * t)) * env(t, 0.004, 0.3) + f(noise(), 1500, 0.9).lp * env(t, 0.001, 0.05) * 0.9 + g(noise(), 180, 0.9).lp * env(t, 0.05, 0.4) * 1.5 + (t > 0.1 ? g(noise(), 900, 0.3).bp * env(t - 0.1, 0.02, 0.15) * 0.3 : 0);
    }
  }),
  horn: (c) => render(c, 1.9, (d, n) => {
    const f = svf(); let p1 = 0, p2 = 0, p3 = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      p1 += 110 / SR; p2 += 138.6 / SR; p3 += 55.3 / SR;
      const s = ((p1 % 1) * 2 - 1) + ((p2 % 1) * 2 - 1) * 0.8 + ((p3 % 1) * 2 - 1) * 0.6;
      const a = Math.min(1, t / 0.12) * Math.min(1, (1.9 - t) / 0.35);
      d[i] = f(s, 650 + a * 500, 0.7).lp * a;
    }
  }),
  click: (c) => render(c, 0.05, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR; d[i] = Math.sin(TAU * 950 * t) * env(t, 0.001, 0.008); } }),
  clang: (c) => render(c, 0.5, (d, n) => {
    const f = svf();
    for (let i = 0; i < n; i++) { const t = i / SR; d[i] = (Math.sin(TAU * 410 * t) + Math.sin(TAU * 1087 * t) * 0.6 + Math.sin(TAU * 1730 * t) * 0.4 + Math.sin(TAU * 2610 * t) * 0.2) * env(t, 0.001, 0.09) + f(noise(), 3000, 0.6).bp * env(t, 0.001, 0.02); }
  }),
  ocean: (c) => {
    let len = 0;
    const b = render(c, 9, (d, n) => {
      const f = svf(), g = svf();
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const surge = 0.55 + 0.3 * Math.sin(TAU * t / 4.25) + 0.15 * Math.sin(TAU * t / 2.83 + 1);
        d[i] = f(noise(), 380 + surge * 700, 0.9).lp * surge + g(noise(), 3600, 0.8).hp * 0.05 * surge * surge;
      }
      len = loopable(d, n, 0.5);
    });
    b.userData = len / SR;
    return b;
  },
  wind: (c) => {
    let len = 0;
    const b = render(c, 8, (d, n) => {
      const f = svf();
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const gust = 0.5 + 0.3 * Math.sin(TAU * t / 3.75) + 0.2 * Math.sin(TAU * t / 2.5 + 2);
        d[i] = f(noise(), 420 + gust * 520, 0.25).bp * gust;
      }
      len = loopable(d, n, 0.5);
    });
    b.userData = len / SR;
    return b;
  },
};

// ---------------------------------------------------------------- music

const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const hz = (name) => {
  const m = /^([A-G]#?)(\d)$/.exec(name);
  return 440 * Math.pow(2, (NOTE[m[1]] + (Number(m[2]) + 1) * 12 - 69) / 12);
};
const CHORDS = {
  Dm: ['D3', 'F3', 'A3'], Em: ['E3', 'G3', 'B3'], Am: ['A2', 'C3', 'E3'], G: ['G2', 'B2', 'D3'], C: ['C3', 'E3', 'G3'],
  D: ['D3', 'F#3', 'A3'], A: ['A2', 'C#3', 'E3'], Bm: ['B2', 'D3', 'F#3'],
};
// melodies are "note:length" in eighth notes, "-" is a rest; one chord per bar (8 eighths)
const TRACKS = {
  // jaunty stomp-clap shanty in D dorian for the open sea
  sail: {
    bpm: 132, style: 'shanty',
    melody: 'D4:2 F4:1 A4:1 A4:2 G4:1 F4:1 | E4:2 G4:1 B4:1 B4:2 A4:2 | D5:2 C5:1 A4:1 G4:2 F4:1 E4:1 | F4:2 E4:2 D4:4 | ' +
      'A4:2 A4:1 B4:1 C5:2 A4:2 | G4:2 G4:1 A4:1 B4:2 G4:2 | D5:2 C5:1 A4:1 G4:1 F4:1 E4:2 | D4:2 F4:2 D4:4 | ' +
      'F4:1 G4:1 A4:2 D5:2 A4:2 | G4:1 A4:1 B4:2 D5:2 B4:2 | C5:2 B4:1 A4:1 G4:2 E4:2 | A4:3 G4:1 F4:2 E4:2 | ' +
      'D4:2 F4:1 A4:1 D5:2 C5:1 A4:1 | B4:2 G4:2 E4:2 G4:2 | A4:1 G4:1 F4:1 E4:1 D4:2 E4:2 | D4:6 -:2',
    chords: ['Dm', 'Em', 'Dm', 'Dm', 'Am', 'G', 'Dm', 'Dm', 'Dm', 'G', 'C', 'Am', 'Dm', 'Em', 'Am', 'Dm'],
  },
  // sunny, easy-going version in D major while tied up at the dock
  dock: {
    bpm: 104, style: 'island',
    melody: 'F#4:2 A4:2 D5:3 A4:1 | B4:2 A4:2 F#4:4 | G4:2 B4:2 D5:2 B4:2 | A4:6 -:2 | ' +
      'F#4:2 A4:2 D5:3 E5:1 | F#5:2 E5:2 D5:4 | B4:2 D5:2 A4:2 F#4:2 | E4:2 F#4:2 D4:4',
    chords: ['D', 'Bm', 'G', 'A', 'D', 'D', 'G', 'D'],
  },
  // gentle plucked loop for the lobby
  lobby: {
    bpm: 92, style: 'lobby',
    melody: 'G4:2 B4:2 D5:2 B4:2 | E5:3 D5:1 B4:4 | C5:2 E5:2 G5:2 E5:2 | D5:3 B4:1 A4:4',
    chords: ['G', 'Em', 'C', 'D'],
  },
};

function parseMelody(str) {
  const steps = [];
  for (const tok of str.replace(/\|/g, ' ').split(/\s+/).filter(Boolean)) {
    const [n, len] = tok.split(':');
    steps.push({ note: n === '-' ? null : n, len: Number(len) });
    for (let i = 1; i < Number(len); i++) steps.push(null);
  }
  return steps;
}

// ---------------------------------------------------------------- the audio system

const DEFAULTS = { master: 0.8, music: 0.55, sfx: 0.85, muted: false };

export class AudioSys {
  constructor() {
    this.settings = Object.assign({}, DEFAULTS);
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem('shipAudio') || '{}')); } catch (e) { /* ignore */ }
    this.started = false;
    this.buffers = {};
    this.track = null; // name of the music track we want
    this.playing = {}; // name -> { gain, step, nextTime, def }
    this.loops = new Map(); // key -> positional loop
    this.pool = [];
    this.lastPlayed = {};
  }

  // Must be called from a user gesture (browsers block audio until then).
  start(camera, scene) {
    if (this.started) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    this.started = true;
    this.listener = new THREE.AudioListener();
    this.ctx = this.listener.context;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    camera.add(this.listener);
    this.scene = scene;
    const out = this.listener.getInput();
    this.sfxGain = this.ctx.createGain();
    this.musicGain = this.ctx.createGain();
    // gentle limiter so stacked effects never clip
    this.comp = this.ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.ratio.value = 6;
    this.sfxGain.connect(this.comp); this.musicGain.connect(this.comp); this.comp.connect(out);
    for (const name of Object.keys(SFX)) this.buffers[name] = SFX[name](this.ctx);
    for (const name of Object.keys(TRACKS)) TRACKS[name].steps = parseMelody(TRACKS[name].melody);
    this.apply();
    // ambient bed under everything
    this.ambOcean = this.loop2d('ocean', 0.0);
    this.ambWind = this.loop2d('wind', 0.0);
    this.timer = setInterval(() => this.schedule(), 90);
    if (this.track) { const tr = this.track; this.track = null; this.setMusic(tr); }
  }

  // ---- settings
  apply() {
    if (!this.started) return;
    const s = this.settings, now = this.ctx.currentTime;
    this.listener.gain.gain.setTargetAtTime(s.muted ? 0 : s.master, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(s.sfx, now, 0.03);
    this.musicGain.gain.setTargetAtTime(s.music * 0.6, now, 0.03);
  }
  set(key, value) {
    this.settings[key] = value;
    try { localStorage.setItem('shipAudio', JSON.stringify(this.settings)); } catch (e) { /* ignore */ }
    this.apply();
  }
  toggleMute() { this.set('muted', !this.settings.muted); return this.settings.muted; }

  // ---- one-shot effects
  vary(o) {
    o = o || {};
    return { volume: (o.volume === undefined ? 1 : o.volume) * (0.85 + Math.random() * 0.3), rate: (o.rate || 1) * (1 + (Math.random() - 0.5) * (o.spread === undefined ? 0.16 : o.spread)) };
  }
  // non-positional (UI, stingers)
  play(name, o) {
    if (!this.started || !this.buffers[name]) return;
    const v = this.vary(o);
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[name];
    src.playbackRate.value = v.rate;
    const g = this.ctx.createGain();
    g.gain.value = v.volume;
    src.connect(g); g.connect(this.sfxGain);
    src.start(this.ctx.currentTime + ((o && o.delay) || 0));
  }
  // positional: heard from a point in the world
  playAt(name, pos, o) {
    if (!this.started || !this.buffers[name]) return;
    // don't machine-gun the same sound
    const now = this.ctx.currentTime;
    if (o && o.gap && now - (this.lastPlayed[name] || 0) < o.gap) return;
    this.lastPlayed[name] = now;
    let a = this.pool.find((p) => !p.isPlaying);
    if (!a) {
      if (this.pool.length >= 20) return;
      a = new THREE.PositionalAudio(this.listener);
      a.gain.disconnect(); a.gain.connect(this.sfxGain);
      a.setRefDistance(3.5); a.setRolloffFactor(1.4); a.setDistanceModel('inverse');
      this.scene.add(a);
      this.pool.push(a);
    }
    const v = this.vary(o);
    a.position.copy(pos);
    a.updateMatrixWorld(true);
    a.setBuffer(this.buffers[name]);
    a.setPlaybackRate(v.rate);
    a.setVolume(v.volume);
    a.play();
  }
  loop2d(name, volume) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[name];
    src.loop = true; src.loopEnd = this.buffers[name].userData || src.buffer.duration;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(g); g.connect(this.sfxGain);
    src.start();
    return g;
  }
  // positional loop attached to an object (e.g. a sizzling grill); call every frame with on/off
  loopAt(key, name, object, on, volume) {
    if (!this.started) return;
    let l = this.loops.get(key);
    if (on && !l) {
      const a = new THREE.PositionalAudio(this.listener);
      a.gain.disconnect(); a.gain.connect(this.sfxGain);
      a.setRefDistance(2.5); a.setRolloffFactor(1.6);
      a.setBuffer(this.buffers[name]);
      a.setLoop(true); a.setLoopEnd(this.buffers[name].userData || 0);
      a.setVolume(volume);
      object.add(a);
      a.play();
      this.loops.set(key, { a, object });
    } else if (!on && l) {
      if (l.a.isPlaying) l.a.stop();
      l.object.remove(l.a);
      this.loops.delete(key);
    }
  }
  stopLoops() { for (const key of [...this.loops.keys()]) this.loopAt(key, null, null, false); }
  ambience(ocean, wind) {
    if (!this.started) return;
    const now = this.ctx.currentTime;
    this.ambOcean.gain.setTargetAtTime(ocean, now, 0.6);
    this.ambWind.gain.setTargetAtTime(wind, now, 0.6);
  }

  // ---- music
  setMusic(name) {
    if (this.track === name) return;
    this.track = name;
    if (!this.started) return;
    const now = this.ctx.currentTime;
    for (const [n, p] of Object.entries(this.playing)) {
      if (n !== name) { p.gain.gain.cancelScheduledValues(now); p.gain.gain.setTargetAtTime(0, now, 0.45); p.stopAt = now + 2; }
    }
    if (!name || !TRACKS[name]) return;
    let p = this.playing[name];
    if (!p) {
      p = this.playing[name] = { gain: this.ctx.createGain(), step: 0, nextTime: now + 0.15, def: TRACKS[name] };
      p.gain.gain.value = 0;
      p.gain.connect(this.musicGain);
    }
    p.stopAt = null;
    p.gain.gain.cancelScheduledValues(now);
    p.gain.gain.setTargetAtTime(1, now, 0.5);
  }

  schedule() {
    const now = this.ctx.currentTime;
    for (const [name, p] of Object.entries(this.playing)) {
      if (p.stopAt && now > p.stopAt) { p.gain.disconnect(); delete this.playing[name]; continue; }
      const eighth = 60 / p.def.bpm / 2;
      if (p.nextTime < now) p.nextTime = now + 0.05; // tab was asleep: catch up
      while (p.nextTime < now + 0.3) {
        this.playStep(p, p.step, p.nextTime, eighth);
        p.step = (p.step + 1) % p.def.steps.length;
        p.nextTime += eighth;
      }
    }
  }

  playStep(p, step, t, eighth) {
    const def = p.def, out = p.gain;
    const beat = step % 8; // position in the bar, in eighths
    const chord = CHORDS[def.chords[Math.floor(step / 8) % def.chords.length]];
    const m = def.steps[step];
    if (def.style === 'shanty') {
      if (m && m.note) this.reed(out, hz(m.note), t, m.len * eighth * 0.92, 0.2);
      if (beat % 2 === 0) this.bass(out, hz(chord[beat % 4 === 0 ? 0 : 2]) / 2, t, eighth * 1.6, 0.34);
      else for (const n of chord) this.pluck(out, hz(n) * 2, t, 0.16, 0.06);
      if (beat === 0 || beat === 4) this.kick(out, t, 0.5);
      if (beat === 2 || beat === 6) this.clap(out, t, 0.2);
      if (beat === 7 && Math.floor(step / 8) % 4 === 3) this.clap(out, t, 0.14);
    } else if (def.style === 'island') {
      if (m && m.note) this.pluck(out, hz(m.note), t, m.len * eighth * 1.2 + 0.2, 0.24, true);
      if (beat === 0 || beat === 3 || beat === 6) this.bass(out, hz(chord[beat === 3 ? 2 : 0]) / 2, t, eighth * 2, 0.26);
      if (beat === 2 || beat === 5 || beat === 7) for (const n of chord) this.pluck(out, hz(n) * 2, t + Math.random() * 0.012, 0.3, 0.05);
      if (beat % 2 === 1) this.shaker(out, t, 0.05);
      if (beat === 4) this.clap(out, t, 0.07);
    } else {
      if (m && m.note) this.pluck(out, hz(m.note), t, m.len * eighth * 1.3 + 0.3, 0.2, true);
      if (beat === 0) this.bass(out, hz(chord[0]) / 2, t, eighth * 6, 0.22);
      if (beat === 1 || beat === 3 || beat === 5) this.pluck(out, hz(chord[(beat - 1) / 2]) * 2, t, 0.5, 0.07);
    }
  }

  // instruments -------------------------------------------------
  reed(out, f, t, dur, vol) { // squeezebox-ish lead: two detuned pulses through a low-pass
    const c = this.ctx, g = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2300; lp.Q.value = 0.8;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.03);
    g.gain.setValueAtTime(vol * 0.85, t + Math.max(0.04, dur - 0.05));
    g.gain.linearRampToValueAtTime(0, t + dur + 0.03);
    for (const det of [-7, 7]) {
      const o = c.createOscillator();
      o.type = 'square'; o.frequency.value = f; o.detune.value = det;
      o.connect(lp); o.start(t); o.stop(t + dur + 0.06);
    }
    const o2 = c.createOscillator();
    o2.type = 'sawtooth'; o2.frequency.value = f * 2; const g2 = c.createGain(); g2.gain.value = 0.25;
    o2.connect(g2); g2.connect(lp); o2.start(t); o2.stop(t + dur + 0.06);
    lp.connect(g); g.connect(out);
  }
  pluck(out, f, t, dur, vol, bright) { // ukulele / banjo-ish
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
    o.type = bright ? 'triangle' : 'sawtooth'; o.frequency.value = f;
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(bright ? 5000 : 3200, t); lp.frequency.exponentialRampToValueAtTime(700, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(lp); lp.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
    if (bright) { const h = c.createOscillator(), hg = c.createGain(); h.type = 'sine'; h.frequency.value = f * 2; hg.gain.setValueAtTime(vol * 0.3, t); hg.gain.exponentialRampToValueAtTime(0.0008, t + dur * 0.6); h.connect(hg); hg.connect(out); h.start(t); h.stop(t + dur); }
  }
  bass(out, f, t, dur, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  kick(out, t, vol) { // foot stomp on the deck
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.22);
  }
  noiseHit(out, t, vol, dur, freq, type) {
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
    if (!this.noiseBuf) { this.noiseBuf = c.createBuffer(1, SR / 2, SR); const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = noise(); }
    src.buffer = this.noiseBuf;
    f.type = type; f.frequency.value = freq; f.Q.value = 0.9;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(out); src.start(t, Math.random() * 0.3); src.stop(t + dur + 0.02);
  }
  clap(out, t, vol) { this.noiseHit(out, t, vol, 0.09, 1500, 'bandpass'); this.noiseHit(out, t + 0.012, vol * 0.7, 0.07, 1900, 'bandpass'); }
  shaker(out, t, vol) { this.noiseHit(out, t, vol, 0.05, 6000, 'highpass'); }

  // short fanfare for the results screen
  jingle() {
    if (!this.started) return;
    const t0 = this.ctx.currentTime + 0.25, out = this.musicGain;
    const seq = [['D4', 0], ['F#4', 0.14], ['A4', 0.28], ['D5', 0.42], ['B4', 0.7], ['D5', 0.84], ['F#5', 1.0]];
    for (const [n, at] of seq) this.reed(out, hz(n), t0 + at, n === 'F#5' ? 1.1 : 0.16, 0.22);
    for (const n of ['D3', 'A3', 'D4', 'F#4']) this.pluck(out, hz(n), t0 + 1.0, 1.6, 0.14, true);
    this.kick(out, t0, 0.5); this.kick(out, t0 + 0.42, 0.5); this.kick(out, t0 + 1.0, 0.6);
    this.clap(out, t0 + 0.7, 0.2); this.clap(out, t0 + 1.0, 0.25);
  }

  // what tests (and curious people) can look at
  debug() {
    return {
      started: this.started, state: this.started ? this.ctx.state : 'none', buffers: Object.keys(this.buffers).length,
      track: this.track, playing: Object.keys(this.playing), loops: [...this.loops.keys()], settings: Object.assign({}, this.settings),
      masterGain: this.started ? this.listener.gain.gain.value : null,
      sfxGain: this.started ? this.sfxGain.gain.value : null, musicGain: this.started ? this.musicGain.gain.value : null,
    };
  }
}
