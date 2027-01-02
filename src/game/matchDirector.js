// FM-Lite · game/matchDirector.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { FORMATIONS, MENTALITY, PRESSING, ROLE_X_BOUNDS } from './config.js';
import { SIDES, clamp, other, pick, rand, randInt, weightedPick } from './utils.js';



/* =============================================================================
   9. MATCH DIRECTOR + PITCH RENDERER (HTML5 canvas)
   -----------------------------------------------------------------------------
   The director owns a private "visual" object and READS match snapshots; it
   never mutates the match, so the engine still runs headless (AI matches,
   quick sim) with identical results.

   Two visual modes:
   - QUIET PLAY: clock runs at full speed; dots keep a compact shape, the ball
     is circulated around midfield and a status pill describes the flow.
   - KEY HIGHLIGHT: triggered by goal / save / miss / red-card events (penalties
     and counter-attacks are tagged by the engine). The director builds a
     choreographed script (passes → carry → shot → outcome) and plays it with
     ~2.5x movement speed. While a highlight runs it reports `highlight: true`
     back to the match screen, which slows the clock.

   Events are "revealed" (commentary, scoreboard, stats) only when the director
   has played them, so a goal never appears on the scoreboard before the ball
   hits the net. `visual.cursor` = number of revealed events.
   ========================================================================== */

export const PITCH = { W: 840, H: 560, M: 26, LEN: 105, WID: 68 };
export const VIS = {
  RUN: 5.5, CHASE: 6.5, CARRY: 4.5, PASS: 14, LOOSE: 11, // quiet-play speeds, metres per second
  HIGHLIGHT_BOOST: 2.5, // multiplier on runs and passes during a key highlight
  SHOT: 46,
  LEAVE: 3,
  MAX_HIGHLIGHT_SECONDS: 12,
  SKIP_BACKLOG: 25, // more unplayed events than this (e.g. "Sim to end") = skip straight to the present
};
export const KEY_EVENT_TYPES = new Set(['goal', 'save', 'miss', 'red', 'shootout']);
export const GOAL_HALF = 3.66 / PITCH.WID;
export const GK_KITS = { home: { primary: '#facc15', secondary: '#0f172a' }, away: { primary: '#22d3ee', secondary: '#0f172a' } };

// 3.0.1: teams change ends at half-time (and again for the second period of extra time). ENDS_SWAPPED follows the
// minute of the event being shown; every "which way is this side attacking" question goes through atRight().
let ENDS_SWAPPED = false;
const swappedAt = (minute) => (minute >= 46 && minute <= 90) || minute > 105;
const atRight = (side) => (side === 'home') !== ENDS_SWAPPED;
/** +1 if `side` is attacking the right-hand goal (x → 1) right now, -1 if the left. */
export const attackDir = (side) => (atRight(side) ? 1 : -1);
export const ownX = (side, x) => (atRight(side) ? x : 1 - x);
export const toWorld = (side, ox, oy) => (atRight(side) ? { x: ox, y: oy } : { x: 1 - ox, y: 1 - oy });
export const metersBetween = (ax, ay, bx, by) => Math.hypot((ax - bx) * PITCH.LEN, (ay - by) * PITCH.WID);

export function anchorFor(m, side, i, kickoff) {
  const slot = FORMATIONS[m.lineups[side].formation][i];
  let x = slot.x;
  if (kickoff) x = slot.role === 'GK' ? 0.04 : Math.min(slot.x * 0.7, 0.46);
  return toWorld(side, x, slot.y);
}

export function findSlotKey(m, side, pid) {
  const idx = m.lineups[side].slots.indexOf(pid);
  return idx >= 0 ? `${side}:${idx}` : null;
}

export const activeVis = (v, side) => Object.values(v.players).filter((p) => p.side === side && !p.leaving);
export const goalkeeperKey = (v, side) => activeVis(v, side).find((p) => p.role === 'GK')?.key || null;
export const distToBall = (v, p) => metersBetween(p.x, p.y, v.ball.x, v.ball.y);

export function nearestPlayer(v, side, x, y, outfieldOnly = false) {
  let best = null;
  let bd = Infinity;
  activeVis(v, side).forEach((p) => {
    if (outfieldOnly && p.role === 'GK') return;
    const dd = metersBetween(p.x, p.y, x, y);
    if (dd < bd) { bd = dd; best = p; }
  });
  return best;
}

export function resolveKey(v, m, side, pid, fallbackRoles = ['FWD', 'MID', 'DEF']) {
  const k = pid ? findSlotKey(m, side, pid) : null;
  if (k && v.players[k] && !v.players[k].leaving) return k;
  for (const role of fallbackRoles) {
    const p = activeVis(v, side).find((q) => q.role === role);
    if (p) return p.key;
  }
  return null;
}

/* ---------- roster sync & kickoff ---------- */

export function syncVisualPlayers(v, m, kickoff) {
  const live = new Set();
  SIDES.forEach((side) => {
    const lu = m.lineups[side];
    lu.slots.forEach((pid, i) => {
      if (!pid) return;
      const key = `${side}:${i}`;
      live.add(key);
      const role = FORMATIONS[lu.formation][i].role;
      const existing = v.players[key];
      if (!existing) {
        const a = anchorFor(m, side, i, kickoff);
        v.players[key] = { key, side, i, pid, role, x: a.x, y: a.y, tx: a.x, ty: a.y, seed: Math.random() * 10, chasing: false, leaving: false, holdExit: false, leaveT: 0 };
      } else {
        existing.role = role;
        existing.leaving = false;
        if (existing.pid !== pid) {
          existing.pid = pid;
          existing.y = side === 'home' ? -0.03 : 1.03; // substitute jogs on from the touchline
        }
      }
    });
  });
  Object.values(v.players).forEach((p) => {
    if (live.has(p.key) || p.leaving) return;
    p.leaving = true; // sent off / injured with no subs left: walks off instead of vanishing
    p.leaveT = 0;
    if (v.carrier === p.key) v.carrier = null;
  });
}

export function setKickoff(v, m, side) {
  Object.values(v.players).forEach((p) => {
    if (p.leaving) { delete v.players[p.key]; return; }
    const a = anchorFor(m, p.side, p.i, true);
    p.x = a.x; p.y = a.y; p.tx = a.x; p.ty = a.y;
  });
  v.ball = { x: 0.5, y: 0.5 };
  v.flight = null;
  v.trail = [];
  v.passTimer = 0.9;
  v.territory = 0.45;
  const taker = activeVis(v, side).filter((p) => p.role !== 'GK').sort((a, b) => ownX(side, b.x) - ownX(side, a.x))[0];
  if (taker) {
    taker.x = atRight(side) ? 0.495 : 0.505;
    taker.y = 0.5;
    v.carrier = taker.key;
  } else {
    v.carrier = null;
  }
}

export function createPitchVisual(m) {
  const v = {
    players: {}, ball: { x: 0.5, y: 0.5 }, carrier: null, flight: null, trail: [],
    cursor: m.events.length, hl: null, script: [], passTimer: 1, territory: 0.45,
    status: '', statusTimer: 0, statusPoss: null, banner: null, flash: null, time: 0,
    swapped: swappedAt(m.minute || 0), // opened in the second half: the teams have already changed ends
  };
  ENDS_SWAPPED = v.swapped;
  syncVisualPlayers(v, m, true);
  setKickoff(v, m, m.possession);
  return v;
}

/* ---------- ball flights ---------- */

export function startFlight(v, { toKey = null, x = 0, y = 0, speed, kind = 'pass', outcome = null }) {
  v.flight = { toKey, x, y, speed, kind, outcome }; // kind/outcome only shape how the 3D view draws the ball
  v.carrier = null;
}
export const ballSpeed = (v, kind) => (kind === 'loose' ? VIS.LOOSE : VIS.PASS) * (v.hl ? VIS.HIGHLIGHT_BOOST : 1);

export function updateBall(v, dt) {
  const f = v.flight;
  if (f) {
    if (f.toKey && (!v.players[f.toKey] || v.players[f.toKey].leaving)) { v.flight = null; return; }
    const tgt = f.toKey ? v.players[f.toKey] : f;
    const dist = metersBetween(v.ball.x, v.ball.y, tgt.x, tgt.y);
    const step = f.speed * dt;
    v.trail.push({ x: v.ball.x, y: v.ball.y });
    if (v.trail.length > 10) v.trail.shift();
    if (dist <= step || dist < 0.4) {
      v.ball = { x: tgt.x, y: tgt.y };
      v.flight = null;
      if (f.toKey) { v.carrier = f.toKey; v.passTimer = rand(0.9, 1.8); }
    } else {
      const k = step / dist;
      v.ball = { x: v.ball.x + (tgt.x - v.ball.x) * k, y: v.ball.y + (tgt.y - v.ball.y) * k };
    }
    return;
  }
  if (v.trail.length) v.trail.shift();
  const c = v.carrier ? v.players[v.carrier] : null;
  if (c) {
    const dir = attackDir(c.side);
    v.ball = { x: c.x + dir * 0.007, y: c.y + 0.006 };
  }
}

/* ---------- quiet play ---------- */

export function quietStatusText(m) {
  const side = m.possession;
  const opp = other(side);
  const t = m.names[side];
  const o = m.names[opp];
  const opts = ['Midfield battle…', `${t} keeping possession…`, `${t} probing for an opening…`, `${t} building from the back…`];
  if (m.lineups[opp].pressing === 'High') opts.push(`${o} pressing high…`);
  if (m.lineups[opp].mentality === 'Defensive') opts.push(`${o} sitting deep…`);
  if (m.lineups[side].mentality === 'Attacking') opts.push(`${t} pushing bodies forward…`);
  return pick(opts);
}

export function updateStatus(v, m, realDt) {
  v.statusTimer -= realDt;
  if (v.statusTimer > 0 && v.statusPoss === m.possession) return;
  v.statusPoss = m.possession;
  v.statusTimer = 4;
  v.status = quietStatusText(m);
}

export function chooseQuietReceiver(v, c) {
  const mates = activeVis(v, c.side).filter((p) => p.key !== c.key);
  if (!mates.length) return null;
  return weightedPick(mates, (p) => {
    const dist = metersBetween(p.x, p.y, c.x, c.y);
    if (dist < 5 || dist > 35) return 0.03;
    return Math.exp(-Math.abs(ownX(p.side, p.x) - v.territory) * 6) * (p.role === 'GK' ? 0.1 : 1);
  });
}

export function updateQuiet(v, m, dt) {
  const live = m.phase === 'first' || m.phase === 'second';
  if (!live || v.flight) return;
  const holder = v.carrier ? v.players[v.carrier] : null;
  if (!holder || holder.leaving || holder.side !== m.possession) {
    const taker = nearestPlayer(v, m.possession, v.ball.x, v.ball.y, !!holder);
    if (taker) startFlight(v, { toKey: taker.key, speed: ballSpeed(v, 'loose'), kind: 'loose' });
    return;
  }
  v.passTimer -= dt;
  if (v.passTimer > 0) return;
  v.territory = clamp(v.territory + rand(-0.08, 0.08), 0.3, 0.62);
  const r = chooseQuietReceiver(v, holder);
  if (r) startFlight(v, { toKey: r.key, speed: ballSpeed(v, 'pass') });
  v.passTimer = rand(0.9, 1.8);
}

/* ---------- highlight scripts ---------- */

export function shotSteps(v, m, e, shooterKey) {
  const att = e.side;
  const def = other(att);
  const gkKey = goalkeeperKey(v, def);
  const goalX = atRight(att) ? 1 : 0;
  const dir = attackDir(att);
  const lineX = goalX - dir * 0.012;
  const corner = Math.random() < 0.5 ? -1 : 1;
  const steps = [];
  // 2.9: labels for the 3D view (how the ball travels and how the shot ends). Labels only: no random draws.
  const kind = e.penalty || e.shootout ? 'pen' : e.shot && e.shot.k === 'header' ? 'header' : e.shot && e.shot.k === 'fk' ? 'curler' : 'shot';
  if (e.type === 'goal') {
    const aimY = 0.5 + corner * rand(0.35, 0.85) * GOAL_HALF;
    if (gkKey) steps.push({ t: 'dive', key: gkKey, x: lineX, y: 0.5 - corner * rand(0, 0.6) * GOAL_HALF });
    if (e.shootout) {
      steps.push({ t: 'shot', x: goalX + dir * 0.014, y: aimY, kind, outcome: 'goal' }, { t: 'reveal' }, { t: 'flash', text: 'SCORED!', color: '#34d399' }, { t: 'wait', dur: 0.9 });
    } else {
      steps.push(
        { t: 'shot', x: goalX + dir * 0.014, y: aimY, kind, outcome: 'goal' },
        { t: 'reveal' },
        { t: 'celebrate', key: shooterKey, scorer: m.playerInfo[e.playerId]?.short || '' },
      );
    }
  } else if (e.type === 'save') {
    const aimY = 0.5 + corner * rand(0.1, 0.8) * GOAL_HALF;
    if (gkKey) steps.push({ t: 'dive', key: gkKey, x: lineX, y: aimY });
    steps.push({ t: 'shot', x: lineX, y: aimY, kind, outcome: 'save' }, { t: 'reveal' }, { t: 'flash', text: e.penalty ? 'PENALTY SAVED!' : 'SAVED!', color: '#38bdf8' });
    if (gkKey && Math.random() < 0.55) {
      steps.push({ t: 'collect', key: gkKey }, { t: 'wait', dur: 0.9 });
    } else {
      steps.push(
        { t: 'ballTo', x: goalX + dir * 0.01, y: 0.5 + corner * rand(2.2, 3.2) * GOAL_HALF, speed: 18 },
        { t: 'wait', dur: 0.7 },
        { t: 'restart', side: def },
      );
    }
  } else {
    // 3.2.3: real football sees ~0.65 woodwork hits a game; the engine makes ~18 misses, so 6% of big chances and 2.5% of the rest (was 35% of every miss)
    const post = !e.penalty && Math.random() < (e.bigChance || (e.shot && e.shot.xg >= 0.3) ? 0.06 : 0.025);
    if (gkKey) steps.push({ t: 'dive', key: gkKey, x: lineX, y: 0.5 + corner * rand(0.2, 0.7) * GOAL_HALF });
    if (post) {
      steps.push(
        { t: 'shot', x: goalX - dir * 0.003, y: 0.5 + corner * GOAL_HALF, kind, outcome: 'post' },
        { t: 'reveal' },
        { t: 'flash', text: 'OFF THE POST!', color: '#f59e0b' },
        { t: 'ballTo', x: goalX - dir * rand(0.08, 0.14), y: rand(0.32, 0.68), speed: 22 },
        { t: 'scramble', side: def },
        { t: 'wait', dur: 0.6 },
      );
    } else {
      steps.push(
        { t: 'shot', x: goalX + dir * 0.02, y: 0.5 + corner * rand(1.4, 2.6) * GOAL_HALF, kind, outcome: 'miss' },
        { t: 'reveal' },
        { t: 'flash', text: e.penalty ? 'PENALTY MISSED!' : 'WIDE!', color: '#94a3b8' },
        { t: 'wait', dur: 0.7 },
        { t: 'restart', side: def },
      );
    }
  }
  return steps;
}

export function buildAttackScript(v, m, e) {
  const hl = v.hl;
  const att = e.side;
  const def = other(att);
  const counter = e.buildUp === 'counter';
  hl.shape = counter ? 'counter' : 'attack';
  hl.label = e.setPiece === 'corner' ? `CORNER · ${m.names[att]}` : e.setPiece === 'fk' ? `FREE KICK · ${m.names[att]}` : counter ? `COUNTER-ATTACK · ${m.names[att]}` : `ATTACK · ${m.names[att]}`;
  const shooterKey = resolveKey(v, m, att, e.playerId);
  if (!shooterKey) { v.script = [{ t: 'reveal' }, { t: 'wait', dur: 0.5 }]; return; }
  const assistSlot = e.assistId ? findSlotKey(m, att, e.assistId) : null;
  const assistKey = assistSlot && v.players[assistSlot] && !v.players[assistSlot].leaving && assistSlot !== shooterKey ? assistSlot : null;
  const outfield = activeVis(v, att).filter((p) => p.role !== 'GK' && p.key !== shooterKey);
  const byDistanceTo = (pt) => (a, b) => metersBetween(a.x, a.y, pt.x, pt.y) - metersBetween(b.x, b.y, pt.x, pt.y);
  const steps = [];
  let start = null;

  if (counter) {
    // The opponents are on the attack, lose the ball, and get caught upfield.
    const raider = activeVis(v, def).filter((p) => p.role !== 'GK').sort((a, b) => ownX(def, b.x) - ownX(def, a.x))[0];
    if (raider) steps.push({ t: 'loose', to: raider.key }, { t: 'carry', dur: 0.45 });
    const from = raider || v.ball;
    start = outfield.filter((p) => p.role !== 'FWD' && p.key !== assistKey).sort(byDistanceTo(from))[0] || outfield[0] || null;
    if (start) steps.push({ t: 'loose', to: start.key }, { t: 'flash', text: 'BALL WON — COUNTER!', color: '#f59e0b' });
  } else {
    const holder = v.carrier ? v.players[v.carrier] : null;
    start = holder && holder.side === att && holder.role !== 'GK' && holder.key !== shooterKey && holder.key !== assistKey
      ? holder
      : outfield.filter((p) => p.role !== 'FWD' && p.key !== assistKey).sort(byDistanceTo(v.ball))[0] || null;
    if (start && v.carrier !== start.key) steps.push({ t: 'loose', to: start.key });
  }

  const chain = start ? [start] : [];
  const pool = outfield.filter((p) => p !== start && p.key !== assistKey && p.role !== 'DEF');
  const extra = counter ? 1 : randInt(1, 2);
  for (let i = 0; i < extra && pool.length; i += 1) chain.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  if (assistKey) chain.push(v.players[assistKey]);
  chain.push(v.players[shooterKey]);

  const n = chain.length;
  chain.forEach((p, idx) => {
    if (idx === 0) return;
    const isShooter = idx === n - 1;
    const t = idx / Math.max(1, n - 1);
    const ownY = atRight(p.side) ? p.y : 1 - p.y;
    const ox = isShooter ? rand(0.83, 0.88) : (counter ? 0.5 : 0.6) + t * 0.22;
    const oy = isShooter ? rand(0.36, 0.64) : clamp(ownY + rand(-0.1, 0.1), 0.1, 0.9);
    hl.overrides[p.key] = toWorld(att, ox, oy);
  });
  // 2.9: the ball to a header comes in as a cross (a label for the 3D view).
  const crossIn = (e.shot && e.shot.k === 'header') || e.setPiece === 'corner';
  for (let idx = 1; idx < n; idx += 1) {
    steps.push({ t: 'carry', dur: idx === 1 ? 0.35 : 0.22 }, { t: 'pass', to: chain[idx].key, ...(crossIn && idx === n - 1 ? { kind: 'cross' } : {}) });
  }
  steps.push({ t: 'carry', dur: 0.3 }, ...shotSteps(v, m, e, shooterKey));
  v.script = steps;
}

export function buildPenaltyScript(v, m, e) {
  const hl = v.hl;
  const att = e.side;
  const def = other(att);
  hl.shape = 'freeze';
  hl.label = e.shootout ? `SHOOTOUT · ${m.names[att]}` : `PENALTY · ${m.names[att]}`;
  const shooterKey = resolveKey(v, m, att, e.playerId);
  if (!shooterKey) { v.script = [{ t: 'reveal' }, { t: 'wait', dur: 0.5 }]; return; }
  const gkKey = goalkeeperKey(v, def);
  hl.overrides[shooterKey] = toWorld(att, 1 - 11 / PITCH.LEN - 0.012, 0.5);
  if (gkKey) hl.overrides[gkKey] = toWorld(att, 0.988, 0.5);
  Object.values(v.players)
    .filter((p) => !p.leaving && p.key !== shooterKey && p.role !== 'GK')
    .forEach((p, k) => {
      const oy = clamp(0.22 + (k % 9) * 0.07, 0.15, 0.85);
      hl.overrides[p.key] = toWorld(att, 0.79 - Math.floor(k / 9) * 0.05, oy);
    });
  v.script = e.shootout
    ? [{ t: 'loose', to: shooterKey }, { t: 'wait', dur: 0.7 }, { t: 'snap' }, { t: 'wait', dur: 0.5 }, ...shotSteps(v, m, e, shooterKey)]
    : [
      { t: 'flash', text: 'PENALTY!', color: '#f59e0b' },
      { t: 'loose', to: shooterKey },
      { t: 'wait', dur: 1.4 },
      { t: 'snap' },
      { t: 'wait', dur: 0.8 },
      ...shotSteps(v, m, e, shooterKey),
    ];
}

export function buildRedCardScript(v, m, e) {
  const hl = v.hl;
  hl.shape = 'freeze';
  hl.label = `RED CARD · ${m.names[e.side]}`;
  const offender = Object.values(v.players).find((p) => p.pid === e.playerId);
  if (offender) {
    offender.holdExit = true;
    Object.values(v.players)
      .filter((p) => p !== offender && !p.leaving && p.role !== 'GK')
      .sort((a, b) => metersBetween(a.x, a.y, offender.x, offender.y) - metersBetween(b.x, b.y, offender.x, offender.y))
      .slice(0, 4)
      .forEach((p, k) => {
        const ang = (k * Math.PI) / 2 + 0.6;
        hl.overrides[p.key] = { x: clamp(offender.x + Math.cos(ang) * 0.025, 0.01, 0.99), y: clamp(offender.y + Math.sin(ang) * 0.04, 0.01, 0.99) };
      });
  }
  v.script = [
    { t: 'wait', dur: 1.0 },
    { t: 'reveal' },
    { t: 'flash', text: 'RED CARD', sub: m.playerInfo[e.playerId]?.short || '', color: '#ef4444' },
    { t: 'release', pid: e.playerId },
    { t: 'wait', dur: 2.2 },
  ];
}

export function startHighlight(v, m, e) {
  v.hl = { event: e, side: e.side, elapsed: 0, revealed: false, overrides: {}, shape: 'attack', label: '', phase: 'play', waitTimer: 0, carryTimer: 0, timer: 0, celebrateKey: null, corner: 0.06 };
  v.flight = null;
  v.script = [];
  if (e.type === 'red') buildRedCardScript(v, m, e);
  else if (e.type === 'shootout') {
    const asShot = { ...e, type: e.outcome === 'scored' ? 'goal' : e.outcome === 'saved' ? 'save' : 'miss' };
    v.hl.event = asShot;
    buildPenaltyScript(v, m, asShot);
  } else if (e.penalty) buildPenaltyScript(v, m, e);
  else buildAttackScript(v, m, e);
}

export function revealHighlight(v) {
  if (v.hl && !v.hl.revealed) {
    v.hl.revealed = true;
    v.cursor += 1;
  }
}

export function endHighlight(v) {
  revealHighlight(v);
  v.hl = null;
  v.script = [];
  v.passTimer = 1.2;
  v.statusTimer = 0;
}

export function applyStep(v, m, s) {
  const hl = v.hl;
  switch (s.t) {
    case 'loose':
    case 'pass': {
      const p = v.players[s.to];
      if (p && !p.leaving && v.carrier !== s.to) startFlight(v, { toKey: s.to, speed: ballSpeed(v, s.t), kind: s.kind || s.t });
      break;
    }
    case 'carry':
      if (v.carrier) { hl.carryTimer = s.dur; hl.waitTimer = s.dur; }
      break;
    case 'wait':
      hl.waitTimer = s.dur;
      break;
    case 'dive':
      hl.overrides[s.key] = { x: s.x, y: s.y, dive: true };
      break;
    case 'shot':
      startFlight(v, { x: s.x, y: s.y, speed: VIS.SHOT, kind: s.kind || 'shot', outcome: s.outcome || null });
      break;
    case 'ballTo':
      startFlight(v, { x: s.x, y: s.y, speed: s.speed, kind: 'loose' });
      break;
    case 'reveal':
      revealHighlight(v);
      break;
    case 'flash':
      v.flash = { text: s.text, sub: s.sub || '', color: s.color, timer: 1.4 };
      break;
    case 'collect': {
      const p = v.players[s.key];
      if (p) { v.carrier = s.key; v.ball = { x: p.x, y: p.y }; }
      break;
    }
    case 'restart': {
      const key = goalkeeperKey(v, s.side) || nearestPlayer(v, s.side, v.ball.x, v.ball.y)?.key;
      if (key) { const p = v.players[key]; v.ball = { x: p.x, y: p.y }; v.carrier = key; }
      hl.overrides = {};
      break;
    }
    case 'scramble': {
      const p = nearestPlayer(v, s.side, v.ball.x, v.ball.y, true);
      if (p) startFlight(v, { toKey: p.key, speed: ballSpeed(v, 'loose'), kind: 'loose' });
      break;
    }
    case 'snap': {
      Object.entries(hl.overrides).forEach(([k, o]) => { const p = v.players[k]; if (p) { p.x = o.x; p.y = o.y; } });
      const c = v.carrier ? v.players[v.carrier] : null;
      if (c) v.ball = { x: c.x, y: c.y };
      break;
    }
    case 'release':
      Object.values(v.players).forEach((p) => { if (p.pid === s.pid) p.holdExit = false; });
      break;
    case 'celebrate': {
      hl.phase = 'celebrate';
      hl.timer = 3.6; // 2.62: long enough for a knee slide, a pile-on or a point to the crowd
      hl.celebrateKey = s.key;
      const scorer = v.players[s.key];
      hl.corner = scorer && (atRight(scorer.side) ? scorer.y : 1 - scorer.y) > 0.5 ? 0.94 : 0.06;
      hl.overrides = {};
      v.banner = { title: 'GOAL!', subtitle: `${s.scorer ? `${s.scorer} · ` : ''}${m.names[hl.side]}`, color: m.kits[hl.side].primary };
      break;
    }
    default:
      break;
  }
}

export function runScript(v, m, dt) {
  const hl = v.hl;
  hl.elapsed += dt;
  if (hl.carryTimer > 0) hl.carryTimer -= dt;
  if (hl.elapsed > VIS.MAX_HIGHLIGHT_SECONDS && hl.phase === 'play') { // a celebration always plays out
    if (hl.phase !== 'play') setKickoff(v, m, other(hl.side));
    v.banner = null;
    endHighlight(v);
    return;
  }
  if (hl.phase === 'celebrate') {
    hl.timer -= dt;
    if (hl.timer <= 0) { hl.phase = 'reset'; hl.timer = 1.0; v.banner = null; }
    return;
  }
  if (hl.phase === 'reset') {
    hl.timer -= dt;
    if (hl.timer <= 0) { setKickoff(v, m, other(hl.side)); endHighlight(v); }
    return;
  }
  if (v.flight) return;
  if (hl.waitTimer > 0) { hl.waitTimer -= dt; return; }
  let guard = 0;
  while (v.hl === hl && hl.phase === 'play' && !v.flight && hl.waitTimer <= 0 && guard < 20) {
    guard += 1;
    const step = v.script.shift();
    if (!step) { endHighlight(v); return; }
    applyStep(v, m, step);
  }
}

/* ---------- event intake ---------- */

export function processEvents(v, m) {
  if (m.events.length - v.cursor > VIS.SKIP_BACKLOG) {
    v.cursor = m.events.length;
    v.hl = null;
    v.script = [];
    v.banner = null;
    v.flash = null;
    v.swapped = swappedAt(m.minute || 0); ENDS_SWAPPED = v.swapped;
    setKickoff(v, m, m.possession);
    return;
  }
  while (!v.hl && v.cursor < m.events.length) {
    const e = m.events[v.cursor];
    v.swapped = swappedAt(e.minute || 0); ENDS_SWAPPED = v.swapped;
    if (KEY_EVENT_TYPES.has(e.type) && e.side) { startHighlight(v, m, e); return; }
    if ((e.type === 'kickoff' && e.minute > 1) || e.type === 'extratime') setKickoff(v, m, m.possession);
    v.cursor += 1;
  }
}

/* ---------- movement ---------- */

export function shapeTarget(v, m, p, ballSide) {
  const hl = v.hl;
  const lu = m.lineups[p.side];
  const slot = FORMATIONS[lu.formation][p.i];
  const ment = MENTALITY[lu.mentality];
  const ownBall = ownX(p.side, v.ball.x);
  const inPoss = ballSide === p.side;
  let ox;
  if (slot.role === 'GK') {
    ox = 0.025 + clamp(ownBall, 0, 1) * 0.07;
  } else {
    const [lo, hi] = ROLE_X_BOUNDS[slot.role];
    if (hl && inPoss) ox = clamp(slot.x + 0.2 + ment.push, lo, hi + 0.03);
    else if (hl && hl.shape === 'counter' && p.side !== hl.side && hl.elapsed < 1.2) ox = clamp(slot.x + 0.25, lo, 0.85);
    else if (hl) ox = clamp(slot.x * 0.72 + 0.03, 0.05, 0.55);
    else {
      const shift = inPoss ? (ownBall - 0.4) * 0.45 + 0.03 + ment.push : (ownBall - 0.5) * 0.45 - 0.05 + ment.push * 0.5;
      ox = clamp(slot.x + shift, lo, hi);
    }
  }
  const baseY = atRight(p.side) ? slot.y : 1 - slot.y;
  const pull = hl ? (inPoss ? 0.12 : 0.35) : 0.22;
  p.tx = ownX(p.side, ox);
  p.ty = slot.role === 'GK'
    ? clamp(0.5 + (v.ball.y - 0.5) * 0.3, 0.42, 0.58)
    : clamp(baseY + (v.ball.y - baseY) * pull + Math.sin(v.time * 0.7 + p.seed) * 0.012, 0.03, 0.97);
}

export function celebrateTarget(v, m, p) {
  const hl = v.hl;
  const scorer = v.players[hl.celebrateKey];
  if (p.key === hl.celebrateKey) {
    const c = toWorld(hl.side, 0.97, hl.corner);
    p.tx = c.x; p.ty = c.y;
  } else if (scorer && p.side === hl.side && p.role !== 'GK') {
    p.tx = clamp(scorer.x + Math.cos(p.seed) * 0.03, 0.01, 0.99);
    p.ty = clamp(scorer.y + Math.sin(p.seed) * 0.05, 0.01, 0.99);
  } else {
    const a = anchorFor(m, p.side, p.i, true);
    p.tx = a.x; p.ty = a.y;
  }
}

export function computeTargets(v, m) {
  const hl = v.hl;
  const flightSide = v.flight && v.flight.toKey ? v.players[v.flight.toKey]?.side : null;
  const ballSide = (v.carrier && v.players[v.carrier]?.side) || flightSide || (hl ? hl.side : m.possession);
  const list = Object.values(v.players);
  list.forEach((p) => {
    p.chasing = false;
    if (p.leaving) {
      p.tx = p.x;
      p.ty = p.holdExit ? p.y : p.y < 0.5 ? -0.06 : 1.06;
      return;
    }
    if (hl && hl.phase === 'reset') { const a = anchorFor(m, p.side, p.i, true); p.tx = a.x; p.ty = a.y; return; }
    if (hl && hl.phase === 'celebrate') { celebrateTarget(v, m, p); return; }
    const ov = hl && hl.overrides[p.key];
    if (ov) { p.tx = ov.x; p.ty = ov.y; return; }
    if (hl && hl.shape === 'freeze') { p.tx = p.x; p.ty = p.y; return; }
    shapeTarget(v, m, p, ballSide);
  });
  if (hl && (hl.phase !== 'play' || hl.shape === 'freeze')) return;

  const defSide = other(ballSide);
  const chasers = hl ? 1 : PRESSING[m.lineups[defSide].pressing].chasers;
  list.filter((p) => p.side === defSide && !p.leaving && p.role !== 'GK' && !(hl && hl.overrides[p.key]))
    .sort((a, b) => distToBall(v, a) - distToBall(v, b))
    .slice(0, chasers)
    .forEach((p) => {
      p.tx = v.ball.x + (atRight(p.side) ? -0.012 : 0.012);
      p.ty = v.ball.y;
      p.chasing = true;
    });

  const c = v.carrier ? v.players[v.carrier] : null;
  if (c && !c.leaving) {
    const dir = attackDir(c.side);
    if (hl && hl.carryTimer > 0) {
      c.tx = clamp(c.x + dir * 0.08, 0.02, 0.98);
      c.ty = c.y + (0.5 - c.y) * 0.25;
    } else if (!hl) {
      c.tx = clamp(c.x + dir * 0.02, 0.02, 0.98);
      c.ty = c.y;
    }
  }
}

export function playerSpeed(v, p) {
  if (p.leaving) return VIS.LEAVE;
  const hl = v.hl;
  let base = p.key === v.carrier ? VIS.CARRY : p.chasing ? VIS.CHASE : VIS.RUN;
  if (!hl) return base;
  if (hl.phase === 'celebrate') return VIS.RUN * 1.4;
  if (hl.phase === 'reset') return VIS.RUN * 3.5;
  if (hl.carryTimer > 0 && p.key === v.carrier) base = VIS.CHASE;
  const boost = hl.shape === 'counter' && p.side !== hl.side ? 1.7 : VIS.HIGHLIGHT_BOOST;
  return base * boost;
}

export function movePlayers(v, dt) {
  Object.values(v.players).forEach((p) => {
    if (p.leaving && !p.holdExit) {
      p.leaveT += dt;
      if (p.y < -0.04 || p.y > 1.04 || p.leaveT > 10) { delete v.players[p.key]; return; }
    }
    const dist = metersBetween(p.x, p.y, p.tx, p.ty);
    if (dist < 0.05) return;
    const k = Math.min(1, (playerSpeed(v, p) * dt) / dist);
    p.x += (p.tx - p.x) * k;
    p.y += (p.ty - p.y) * k;
  });
}

/**
 * Advance the visual by `realDt` seconds. Quiet play is scaled by the full speed
 * multiplier; highlights by its square root so they stay watchable at 4x.
 */
export function updatePitchVisual(v, m, realDt, speed = 1) {
  ENDS_SWAPPED = !!v.swapped;
  syncVisualPlayers(v, m, false);
  processEvents(v, m);
  if (realDt <= 0) return;
  const dt = realDt * (v.hl ? Math.sqrt(speed) : speed);
  v.time += dt;
  if (v.flash) { v.flash.timer -= realDt; if (v.flash.timer <= 0) v.flash = null; }
  if (v.hl) runScript(v, m, dt);
  else { updateQuiet(v, m, dt); updateStatus(v, m, realDt); }
  if (!v.hl) processEvents(v, m);
  computeTargets(v, m);
  movePlayers(v, dt);
  updateBall(v, dt);
}

/** Commentary, scoreboard and shot stats built only from events the director has shown. */
export function revealedView(m, count) {
  const events = m.events.slice(0, Math.min(count, m.events.length));
  const z = () => ({ home: 0, away: 0 });
  const view = { events, score: z(), shots: z(), onTarget: z(), yellows: z(), reds: z(), corners: z(), xg: z(), big: z(), ratings: { ...(m.ratingBase || {}) }, motm: null, pens: null, extraTime: false };
  events.forEach((e) => {
    if (e.ratings) {
      e.ratings.forEach(([pid, delta]) => {
        if (view.ratings[pid] !== undefined) view.ratings[pid] = clamp(view.ratings[pid] + delta, 1, 10);
      });
    }
    if (e.type === 'motm') view.motm = e.playerId;
    if (e.type === 'extratime') view.extraTime = true;
    if (e.type === 'shootout') view.pens = e.pens;
    if (!e.side) return;
    if (e.type === 'goal') view.score[e.side] += 1;
    if (e.type === 'goal' || e.type === 'save' || e.type === 'miss') view.shots[e.side] += 1;
    if (e.type === 'goal' || e.type === 'save') view.onTarget[e.side] += 1;
    if (e.type === 'yellow') view.yellows[e.side] += 1;
    if (e.type === 'corner') view.corners[e.side] += 1;
    if (e.shot && (e.type === 'goal' || e.type === 'save' || e.type === 'miss')) {
      view.xg[e.side] += e.shot.xg;
      if (e.shot.xg >= 0.3) view.big[e.side] += 1;
    }
    if (e.type === 'red') view.reds[e.side] += 1;
  });
  return view;
}
