// Dev-only check page for the 3D match view: a real new game, a real match, the 3D view mounted directly.
// npx vite tools/view3d  (then open the printed address)   ?speed=4&t=seconds-to-run&view=2D
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import { useRef } from 'react';
import { createNewGame } from '../../src/game/factories.js';
import { beginPeriod, createMatch, stepMatchMinute } from '../../src/game/engine/match.js';
import { applySeasonCalendar } from '../../src/game/config.js';
import Pitch3D from '../../src/ui/match/Pitch3D.jsx';
import { PitchCanvas } from '../../src/ui/match/PitchCanvas.jsx';

const q = new URLSearchParams(location.search);
window.FM3D_CAPTURE = true;
const state = createNewGame(+(q.get('club') || 20), null, { world: 'classic' });
applySeasonCalendar(state);
const fx = state.fixtures.find((f) => f.homeId === state.userClubId || f.awayId === state.userClubId);
let m = createMatch(state, fx);

function Host() {
  const matchRef = useRef(m);
  const speedRef = useRef(+(q.get('speed') || 1));
  const pausedRef = useRef(false);
  const directorRef = useRef({ highlight: false });
  const visualRef = useRef(null);
  window.__fm = { matchRef, visualRef, directorRef, pausedRef };
  const View = q.get('view') === '2D' ? PitchCanvas : Pitch3D;
  return <View matchRef={matchRef} speedRef={speedRef} pausedRef={pausedRef} directorRef={directorRef} onReveal={() => {}} visualRef={visualRef} onFail={(e) => { document.title = `FAIL ${e}`; }} />;
}
createRoot(document.getElementById('root')).render(<Host />);

// Drive the match like the live screen: kick off, then one minute every `tick` ms (faster than real to see events).
if (q.get('play') !== '0') {
  setTimeout(() => {
    const ref = window.__fm.matchRef;
    ref.current = beginPeriod(ref.current);
    setInterval(() => {
      const cur = ref.current;
      if (cur.phase === 'first' || cur.phase === 'second') ref.current = stepMatchMinute(cur);
    }, +(q.get('tick') || 700));
  }, 300);
}
