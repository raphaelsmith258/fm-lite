// Auto-tunes FM-Lite's CONFIG match knobs against real-football benchmarks.
const fs = require('fs');
const { GameCore: G } = require('./core.cjs');
const { realism } = require('./test_real_engine');
const KEYS = ['BASE_CHANCE', 'HOME_CHANCE', 'HOME_ADVANTAGE', 'LATE_CHANCE', 'CORNER_RATE', 'FOUL_RATE', 'YELLOW_SHARE', 'RED_SHARE'];
const T = { goals: 2.75, homeWin: 0.45, draw: 0.26, shots: 25, yellows: 3.8, reds: 0.12, corners: 10, lateShare: 0.22, nilNil: 0.075 };
const SC = { goals: 0.1, homeWin: 0.02, draw: 0.02, shots: 1.5, yellows: 0.25, reds: 0.03, corners: 0.8, lateShare: 0.025, nilNil: 0.015 };
const loss = r => Object.keys(T).reduce((l, k) => l + ((r[k] - T[k]) / SC[k]) ** 2, 0);
const apply = v => KEYS.forEach(k => { G.CONFIG[k] = v[k]; });
const ck = require('path').join(__dirname, 'tune_real_state.json');
let st = fs.existsSync(ck) ? JSON.parse(fs.readFileSync(ck)) : null;
if (!st) {
  // informed first guess from the baseline numbers
  // start from the game's current settings
  const v = Object.fromEntries(KEYS.map((k) => [k, G.CONFIG[k]]));
  apply(v); const r = realism(1500, 41);
  st = { best: v, bl: loss(r), iter: 0, last: r };
}
let a = (st.iter * 2654435761) >>> 0;
const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const iters = +(process.argv[2] || 40);
for (let i = 0; i < iters; i++) {
  const c = { ...st.best };
  const n = 1 + Math.floor(rnd() * 2);
  for (let j = 0; j < n; j++) { const k = KEYS[Math.floor(rnd() * KEYS.length)]; c[k] = k === 'LATE_CHANCE' ? Math.max(0, c[k] + (rnd() - 0.5) * 0.2) : c[k] * (1 + (rnd() - 0.5) * 0.25); }
  apply(c); const r = realism(1500, 41);
  const l = loss(r);
  st.iter++;
  if (l < st.bl) { st.best = c; st.bl = l; st.last = r; }
  fs.writeFileSync(ck, JSON.stringify(st));
  console.log(`iter ${st.iter} loss ${l.toFixed(2)} best ${st.bl.toFixed(2)}`);
}
console.log(JSON.stringify(st.best));
