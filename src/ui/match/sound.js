// FM-Lite · ui/match/sound.js — matchday sound (2.49). See ARCHITECTURE.md.
// Everything is synthesised with Web Audio (no recordings): crowd ambience that swells with the play, roars for
// goals, groans for near misses, whistles, and boos for red cards. Volumes are saved per computer.

const KEY = 'fmlite.sound';
const DEFAULTS = { master: 0.7, crowd: 0.8, effects: 0.8, voice: false, muted: false };

export function loadSoundSettings() {
  try { return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return { ...DEFAULTS }; }
}
export function saveSoundSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage off: this match only */ }
}

/** One noise buffer (a few seconds of pinkish noise), shared by every sound. */
function makeNoise(ctx, seconds = 4) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const d = buf.getChannelData(ch);
    let b0 = 0; let b1 = 0; let b2 = 0;
    for (let i = 0; i < len; i += 1) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12;
    }
  }
  return buf;
}

export class MatchAudio {
  constructor(settings) {
    this.settings = { ...DEFAULTS, ...settings };
    this.ctx = null;
    this.level = 0.25; // crowd intensity 0..1
  }

  /** Must be called from a click (browsers only allow sound after the user does something). */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return false;
    const ctx = new AC();
    this.ctx = ctx;
    this.noise = makeNoise(ctx);
    this.master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor(); // keeps big roars from distorting
    limiter.threshold.value = -10; limiter.knee.value = 6; limiter.ratio.value = 8; limiter.attack.value = 0.005; limiter.release.value = 0.25;
    this.master.connect(limiter);
    limiter.connect(ctx.destination);
    this.crowdBus = ctx.createGain();
    this.fxBus = ctx.createGain();
    this.crowdBus.connect(this.master);
    this.fxBus.connect(this.master);
    // Ambience: two bands of noise ("murmur" and "chatter") with a slow wobble, like a stadium breathing.
    this.amb = ctx.createGain();
    this.amb.gain.value = 0;
    this.amb.connect(this.crowdBus);
    [[420, 0.6, 1], [1400, 0.9, 0.35]].forEach(([f, q, g]) => {
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true; src.loopStart = Math.random();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const gg = ctx.createGain(); gg.gain.value = g;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07 + Math.random() * 0.08;
      const lfoG = ctx.createGain(); lfoG.gain.value = g * 0.35;
      lfo.connect(lfoG); lfoG.connect(gg.gain);
      src.connect(bp); bp.connect(gg); gg.connect(this.amb);
      src.start(); lfo.start();
    });
    this.apply();
    return true;
  }

  apply() {
    if (!this.ctx) return;
    const s = this.settings;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : s.master, t, 0.05);
    this.crowdBus.gain.setTargetAtTime(s.crowd, t, 0.05);
    this.fxBus.gain.setTargetAtTime(s.effects, t, 0.05);
  }

  set(settings) { this.settings = { ...this.settings, ...settings }; this.apply(); }

  /** Crowd bed volume: 0 (silent, e.g. paused) to 1 (a big chance). Changes smoothly. */
  setLevel(level) {
    this.level = level;
    if (!this.ctx) return;
    this.amb.gain.setTargetAtTime(0.25 + level * 1.1, this.ctx.currentTime, level > 0.5 ? 0.25 : 0.9);
  }

  pause(on) { if (this.ctx) { if (on) this.ctx.suspend(); else this.ctx.resume(); } }

  stop() {
    if (this.ctx) { try { this.ctx.close(); } catch { /* already closed */ } }
    this.ctx = null;
    if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
  }

  /** A burst of filtered noise with an envelope: the building block for roars, groans and boos. */
  burst({ freq, q = 0.8, from, to, attack, hold = 0, decay, gain, bus = 'crowd', sweepTo }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true; src.loopStart = Math.random() * 2;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q; bp.frequency.setValueAtTime(from || freq, t);
    if (sweepTo) bp.frequency.exponentialRampToValueAtTime(sweepTo, t + attack + hold + decay * 0.7);
    else if (to) bp.frequency.exponentialRampToValueAtTime(to, t + attack);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + decay);
    src.connect(bp); bp.connect(g); g.connect(bus === 'fx' ? this.fxBus : this.crowdBus);
    src.start(t);
    src.stop(t + attack + hold + decay + 0.1);
  }

  /** Goal roar. `home` = the home end erupts; otherwise a smaller away-end cheer under a groan. */
  roar(homeGoal = true) {
    if (homeGoal) {
      this.burst({ freq: 700, q: 0.5, from: 500, to: 900, attack: 0.35, hold: 2.2, decay: 4.5, gain: 2.6 });
      this.burst({ freq: 2200, q: 0.7, attack: 0.25, hold: 1.6, decay: 3.5, gain: 0.9 });
      this.burst({ freq: 250, q: 0.6, attack: 0.5, hold: 2.5, decay: 4, gain: 1.4 });
    } else {
      this.groan(0.8);
      this.burst({ freq: 1100, q: 0.9, attack: 0.3, hold: 1.4, decay: 2.5, gain: 0.7 });
    }
  }

  /** "Ooooh" — a falling band of noise. */
  groan(size = 1) {
    this.burst({ freq: 650, q: 2.2, from: 750, sweepTo: 330, attack: 0.18, hold: 0.5, decay: 1.4, gain: 1.6 * size });
    this.burst({ freq: 300, q: 1.2, attack: 0.2, hold: 0.4, decay: 1.2, gain: 0.8 * size });
  }

  /** Applause for a good save or a sub coming off. */
  applause(size = 1) { this.burst({ freq: 3000, q: 0.4, attack: 0.15, hold: 1.2 * size, decay: 1.6, gain: 0.7 * size }); }

  /** Low, rumbling boos. */
  boo() { this.burst({ freq: 180, q: 3, from: 220, sweepTo: 150, attack: 0.4, hold: 1.6, decay: 1.8, gain: 1.6 }); }

  /** A pea whistle: a high tone with a fast trill. `pattern` is a list of blast lengths in seconds. */
  whistle(pattern = [0.25]) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    let t = ctx.currentTime + 0.02;
    pattern.forEach((len) => {
      const osc = ctx.createOscillator(); osc.type = 'triangle'; osc.frequency.value = 2850;
      const trill = ctx.createOscillator(); trill.frequency.value = 32;
      const trillG = ctx.createGain(); trillG.gain.value = 110;
      trill.connect(trillG); trillG.connect(osc.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
      g.gain.setValueAtTime(0.22, t + len - 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      osc.connect(g); g.connect(this.fxBus);
      osc.start(t); trill.start(t); osc.stop(t + len + 0.02); trill.stop(t + len + 0.02);
      t += len + 0.18;
    });
  }

  /** Read a line aloud with the computer's built-in voice (if voice commentary is on). */
  speak(text, who = 'pbp') {
    const s = this.settings;
    if (!s.voice || s.muted || typeof window === 'undefined' || !window.speechSynthesis) return;
    const synth = window.speechSynthesis;
    if (synth.pending && synth.speaking) synth.cancel(); // keep up with the play rather than falling behind
    const u = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices().filter((v) => /^en/i.test(v.lang));
    const gb = voices.filter((v) => /GB|UK/i.test(v.lang + v.name));
    const pool = gb.length ? gb : voices;
    if (pool.length) u.voice = pool[who === 'co' && pool.length > 1 ? 1 : 0];
    u.rate = who === 'pbp' ? 1.08 : 1;
    u.pitch = who === 'pbp' ? 1 : 0.9;
    u.volume = Math.min(1, s.master * 1.2);
    synth.speak(u);
  }
}
