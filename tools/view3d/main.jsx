// Dev-only check page for the 3D match view: a real new game, a real match, the 3D view mounted directly.
// npm run view3d  (then open the printed address)
//   ?view=2D   ?speed=2   ?tick=300 (ms per match minute, live mode)   ?play=0 (stay at kick-off)   ?club=20
//   ?film=1    controlled clock for recording video: nothing moves until window.__step(ms) is called, which
//              advances time by exactly that much and draws one frame (the match clock runs like the live screen).
//   ?seed=123  makes Math.random repeatable (with film=1, the whole match is then the same every time).
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import { useRef } from 'react';
import { createNewGame } from '../../src/game/factories.js';
import { beginPeriod, createMatch, stepMatchMinute } from '../../src/game/engine/match.js';
import { CONFIG, applySeasonCalendar } from '../../src/game/config.js';
import Pitch3D from '../../src/ui/match/Pitch3D.jsx';
import { matchVenue } from '../../src/ui/match/venue.js';
import { PitchCanvas } from '../../src/ui/match/PitchCanvas.jsx';

const q = new URLSearchParams(location.search);
window.FM3D_CAPTURE = true; // let headless screenshots see the WebGL image
const film = q.get('film') === '1';
document.getElementById('root').style.width = `${+(q.get('w') || 900)}px`;

if (q.get('seed')) {
  // mulberry32
  let a = +q.get('seed') >>> 0;
  Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

if (film) {
  // A manual clock: requestAnimationFrame callbacks only run inside __step.
  let now = 1000;
  let queue = [];
  let id = 0;
  performance.now = () => now;
  window.requestAnimationFrame = (cb) => { id += 1; queue.push({ id, cb }); return id; };
  window.cancelAnimationFrame = (x) => { queue = queue.filter((e) => e.id !== x); };
  window.__step = (ms) => {
    now += ms;
    const run = queue;
    queue = [];
    run.forEach((e) => e.cb(now));
    return now;
  };
}

const state = createNewGame(+(q.get('club') || 20), null, { world: 'classic' });
applySeasonCalendar(state);
const fx = state.fixtures.find((f) => f.homeId === state.userClubId || f.awayId === state.userClubId);
const m = createMatch(state, fx);
// ?cap=40000 ?att=30000 ?eve=1 ?wx=rain|snow|cloudy|clear override the venue (sizes, time and weather).
const venue = matchVenue(state, fx);
if (q.get('cap')) { venue.capacity = +q.get('cap'); venue.attendance = Math.min(venue.capacity, +(q.get('att') || venue.capacity * 0.85)); }
if (q.get('eve')) venue.evening = q.get('eve') === '1';
if (q.get('wx')) venue.weather = q.get('wx');
window.__venue = venue;

function Host() {
  const matchRef = useRef(m);
  const speedRef = useRef(+(q.get('speed') || 1));
  const pausedRef = useRef(false);
  const directorRef = useRef({ highlight: false });
  const visualRef = useRef(null);
  window.__fm = { matchRef, visualRef, directorRef, pausedRef, speedRef };
  const View = q.get('view') === '2D' ? PitchCanvas : Pitch3D;
  return <View matchRef={matchRef} speedRef={speedRef} pausedRef={pausedRef} directorRef={directorRef} onReveal={() => {}} visualRef={visualRef} onFail={(e) => { document.title = `FAIL ${e}`; }} venue={venue} />;
}
createRoot(document.getElementById('root')).render(<Host />);

if (film) {
  // The match clock, as on the live match screen (slows to 12% during highlights); half-time lasts 2 s.
  let last = performance.now();
  let acc = 0;
  let htWait = 0;
  const loop = (now) => {
    const dt = Math.min(250, now - last);
    last = now;
    const fm = window.__fm;
    if (fm) {
      const cur = fm.matchRef.current;
      if (cur.phase === 'pre') fm.matchRef.current = beginPeriod(cur);
      else if (cur.phase === 'first' || cur.phase === 'second') {
        acc += dt * fm.speedRef.current * (fm.directorRef.current.highlight ? CONFIG.HIGHLIGHT_CLOCK_FACTOR : 1);
        if (acc >= CONFIG.MS_PER_MINUTE) { acc = 0; fm.matchRef.current = stepMatchMinute(cur); }
      } else if (cur.phase === 'ht') {
        htWait += dt;
        if (htWait > 2000) { htWait = 0; fm.matchRef.current = beginPeriod(cur); }
      }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
} else if (q.get('play') !== '0') {
  // Live mode: kick off, then one minute every `tick` ms (faster than real to see events).
  setTimeout(() => {
    const ref = window.__fm.matchRef;
    ref.current = beginPeriod(ref.current);
    setInterval(() => {
      const cur = ref.current;
      if (cur.phase === 'first' || cur.phase === 'second') ref.current = stepMatchMinute(cur);
    }, +(q.get('tick') || 700));
  }, 300);
}
