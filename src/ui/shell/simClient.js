// FM-Lite · ui/shell/simClient.js
// Sends slow actions to the background worker (game/simWorker.js). If a worker can't be started (very old browser,
// unusual security settings), the action simply runs here instead, exactly as before.
import { gameReducer } from '../../game/reducer.js';

/** Actions that simulate the world. Everything else is instant and stays on the screen thread. */
export const BACKGROUND_ACTIONS = new Set(['ADVANCE_DAY', 'ADVANCE_UNTIL_MATCH', 'ADVANCE_UNTIL', 'QUICK_SIM_MATCH', 'COMMIT_MATCH', 'START_NEW_SEASON']);

let worker = null;
let failed = false;
let nextId = 1;
const pending = new Map();

function getWorker() {
  if (worker || failed) return worker;
  try {
    worker = new Worker(new URL('../../game/simWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const job = pending.get(e.data.id);
      if (!job) return;
      pending.delete(e.data.id);
      if (e.data.ok) job.resolve(e.data.state);
      else job.reject(new Error(e.data.error));
    };
    worker.onerror = (e) => {
      // The worker couldn't load: finish waiting jobs here and stop using it.
      if (e && e.preventDefault) e.preventDefault();
      failed = true;
      try { worker.terminate(); } catch (err) { /* already gone */ }
      worker = null;
      pending.forEach((job) => job.fallback());
      pending.clear();
    };
  } catch (err) {
    failed = true;
    worker = null;
  }
  return worker;
}

/** True once the background worker has been turned off because it failed. */
export const workerAvailable = () => !failed;

/** Runs an action in the background. Resolves with the new state. */
export function runInBackground(state, action) {
  const local = () => gameReducer(state, action);
  const w = getWorker();
  if (!w) return Promise.resolve().then(local);
  return new Promise((resolve, reject) => {
    const id = nextId;
    nextId += 1;
    pending.set(id, { resolve, reject, fallback: () => { try { resolve(local()); } catch (err) { reject(err); } } });
    try {
      w.postMessage({ id, state, action });
    } catch (err) {
      pending.delete(id);
      try { resolve(local()); } catch (e2) { reject(e2); }
    }
  });
}
