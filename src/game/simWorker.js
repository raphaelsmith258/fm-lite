// FM-Lite · game/simWorker.js
// Runs the slow actions (Continue, quick-sim, new season) away from the screen, so the game never freezes while
// the world is being simulated. It runs the same reducer as the screen, so results are identical.
import { gameReducer } from './reducer.js';
import { setProduceInPlace } from './utils.js';

// Each message brings a fresh copy of the state, so actions can change it directly instead of copying it again.
setProduceInPlace(true);

self.onmessage = (e) => {
  const { id, state, action } = e.data;
  try {
    const t = Date.now();
    const next = gameReducer(state, action);
    self.postMessage({ id, ok: true, state: next, ms: Date.now() - t });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.stack) || err) });
  }
};
