// FM-Lite · game/engine/boxScore.js
// Detailed player stats for a finished match (2.4), full engine or Quick result alike.
//
// Exact, from the match's own events: minutes, goals, assists, shots, shots on target, xG, cards, saves, goals
// conceded, clean sheets. Estimated, from the team's possession and each player's attributes, role and minutes:
// passes (and completion), key passes and xA, tackles, interceptions, dribbles, fouls and distance covered, tuned so a
// team's totals look like real top-flight averages.
//
// The estimates use their own random numbers, seeded from the fixture, so building stats never changes a result:
// the match is decided before this runs, and the same match always gets the same stats.
import { AI } from './match.js';

/** Small seeded random generator (mulberry32) so box scores never touch Math.random. */
export function seededRandom(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i += 1) { h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Per-team targets per 90 minutes at 50% possession (roughly a European top flight). */
export const BOX = {
  PASSES: 455, // grows with possession
  TACKLES: 16, // grows with the opponent's possession
  INTERCEPTIONS: 10,
  DRIBBLES: 9,
  FOULS: 11.5,
  SHOT_ASSISTED: 0.72, // share of non-goal shots that came from a teammate's key pass
  ROLE_PASS: { GK: 0.45, DEF: 1.05, MID: 1.35, FWD: 0.7 },
  ROLE_TACKLE: { GK: 0.02, DEF: 1.25, MID: 1.1, FWD: 0.4 },
  ROLE_INT: { GK: 0.05, DEF: 1.45, MID: 1.0, FWD: 0.25 },
  ROLE_DRIBBLE: { GK: 0, DEF: 0.3, MID: 1.0, FWD: 1.5 },
  ROLE_FOUL: { GK: 0.05, DEF: 1.1, MID: 1.1, FWD: 0.8 },
  ROLE_KEYPASS: { GK: 0.02, DEF: 0.45, MID: 1.3, FWD: 1.0 },
  ROLE_KM: { GK: 5.3, DEF: 9.9, MID: 11.1, FWD: 10.1 },
};

const FIELDS = ['min', 'g', 'a', 'sh', 'sot', 'xg', 'xa', 'kp', 'pas', 'pc', 'tkl', 'int', 'drb', 'fls', 'yc', 'rc', 'sv', 'ga', 'cs', 'km'];
export const BOX_FIELDS = FIELDS;

/**
 * Splits a team total between players by weight, giving whole numbers that add up to the total
 * (each player's share is sampled, so two similar players don't always get the same numbers).
 */
function share(rand, total, players, weight) {
  const out = new Map(players.map((p) => [p, 0]));
  const ws = players.map(weight);
  const sum = ws.reduce((a, b) => a + b, 0);
  if (sum <= 0 || total <= 0) return out;
  for (let k = 0; k < total; k += 1) {
    let r = rand() * sum;
    for (let i = 0; i < players.length; i += 1) { r -= ws[i]; if (r <= 0) { out.set(players[i], out.get(players[i]) + 1); break; } }
  }
  return out;
}
const noise = (rand, spread) => 1 + (rand() + rand() - 1) * spread;

/** Builds { players: { pid: line }, teams: { home, away } } for a finished match. */
export function buildBoxScore(m) {
  const rand = seededRandom(`${m.fixtureId}|${m.homeId}|${m.awayId}`);
  const end = m.endMinute || 90;
  const lines = {};
  const sideOf = {};
  ['home', 'away'].forEach((side) => (m.appeared[side] || []).forEach((pid) => {
    sideOf[pid] = side;
    const on = m.onMinute[pid] ?? 0;
    const off = m.offMinute[pid] ?? end;
    lines[pid] = Object.fromEntries(FIELDS.map((f) => [f, 0]));
    lines[pid].min = Math.max(0, off - on);
    lines[pid].on = on;
    lines[pid].off = off;
  }));
  const info = (pid) => m.playerInfo[pid] || {};
  const at = (pid, key) => { const a = info(pid).a; return a ? a[AI[key]] : 10; };
  const role = (pid) => info(pid).position || 'MID';
  const onPitch = (side, minute) => (m.appeared[side] || []).filter((pid) => lines[pid] && lines[pid].on <= minute && lines[pid].off >= minute);

  // Exact: goals, assists, shots, xG, saves, cards.
  m.goals.forEach((g) => { if (lines[g.pid]) lines[g.pid].g += 1; if (g.assistId && lines[g.assistId]) lines[g.assistId].a += 1; });
  const shots = m.events.filter((e) => e.shot && (e.type === 'goal' || e.type === 'save' || e.type === 'miss'));
  shots.forEach((e) => {
    const L = lines[e.playerId];
    if (L) { L.sh += 1; L.xg += e.shot.xg; if (e.type !== 'miss') L.sot += 1; }
    if (e.type === 'save' && e.keeperId && lines[e.keeperId]) lines[e.keeperId].sv += 1;
    // Key pass: the assist for goals; otherwise usually a teammate's pass, picked by vision and passing.
    let passer = e.type === 'goal' ? e.assistId : null;
    if (!passer && e.type !== 'goal' && !e.penalty && rand() < BOX.SHOT_ASSISTED) {
      const mates = onPitch(e.side, e.minute).filter((pid) => pid !== e.playerId);
      if (mates.length) {
        const w = mates.map((pid) => (BOX.ROLE_KEYPASS[role(pid)] || 0.5) * (0.4 + (at(pid, 'vision') + at(pid, 'passing') + at(pid, 'crossing') * 0.5) / 25));
        let r = rand() * w.reduce((a, b) => a + b, 0);
        passer = mates[w.findIndex((x) => (r -= x) <= 0)] || mates[0];
      }
    }
    if (passer && lines[passer]) { lines[passer].kp += 1; lines[passer].xa += e.shot.xg; }
  });
  const cards = { yellow: {}, red: {} };
  m.events.forEach((e) => {
    if ((e.type === 'yellow' || e.type === 'red') && lines[e.playerId]) { lines[e.playerId][e.type === 'yellow' ? 'yc' : 'rc'] += 1; cards[e.type][e.side] = (cards[e.type][e.side] || 0) + 1; }
    if (e.type === 'foul' && lines[e.playerId]) lines[e.playerId].fls += 1;
  });

  const teams = {};
  const totalPoss = Math.max(1, (m.possMinutes.home || 0) + (m.possMinutes.away || 0));
  ['home', 'away'].forEach((side) => {
    const opp = side === 'home' ? 'away' : 'home';
    const squad = (m.appeared[side] || []).filter((pid) => lines[pid] && lines[pid].min > 0);
    const poss = (m.possMinutes[side] || 0) / totalPoss;
    const length = end / 90;
    const mins = (pid) => lines[pid].min / 90;
    // Quick results only count cards; give them to players (likeliest: aggressive defenders and midfielders).
    ['yellow', 'red'].forEach((kind) => {
      const missing = ((m.stats[`${kind}s`] || {})[side] || 0) - (cards[kind][side] || 0);
      const outfield = squad.filter((pid) => role(pid) !== 'GK');
      for (let i = 0; i < missing && outfield.length; i += 1) {
        const w = outfield.map((pid) => mins(pid) * (BOX.ROLE_FOUL[role(pid)] || 1) * (0.5 + at(pid, 'aggression') / 10));
        let r = rand() * w.reduce((a, b) => a + b, 0);
        const pid = outfield[w.findIndex((x) => (r -= x) <= 0)] || outfield[0];
        lines[pid][kind === 'yellow' ? 'yc' : 'rc'] += 1;
      }
    });
    // Estimated volumes.
    const passes = Math.round(BOX.PASSES * Math.pow(poss / 0.5, 0.95) * length * noise(rand, 0.1));
    const tackles = Math.round(BOX.TACKLES * Math.pow((1 - poss) / 0.5, 0.8) * length * noise(rand, 0.25));
    const ints = Math.round(BOX.INTERCEPTIONS * Math.pow((1 - poss) / 0.5, 0.7) * length * noise(rand, 0.3));
    const dribbles = Math.round(BOX.DRIBBLES * Math.pow(poss / 0.5, 0.6) * length * noise(rand, 0.35));
    const loggedFouls = squad.reduce((t, pid) => t + lines[pid].fls, 0);
    const fouls = Math.max(loggedFouls, Math.round(BOX.FOULS * length * noise(rand, 0.3)));
    const pas = share(rand, passes, squad, (pid) => mins(pid) * BOX.ROLE_PASS[role(pid)] * (0.6 + (at(pid, 'passing') + at(pid, 'firstTouch') + at(pid, 'composure')) / 75));
    const tkl = share(rand, tackles, squad, (pid) => mins(pid) * BOX.ROLE_TACKLE[role(pid)] * (0.4 + (at(pid, 'tackling') + at(pid, 'workRate') + at(pid, 'aggression') * 0.5) / 25));
    const itc = share(rand, ints, squad, (pid) => mins(pid) * BOX.ROLE_INT[role(pid)] * (0.4 + (at(pid, 'positioning') + at(pid, 'marking') + at(pid, 'decisions')) / 37.5));
    const drb = share(rand, dribbles, squad, (pid) => mins(pid) * BOX.ROLE_DRIBBLE[role(pid)] * Math.pow((at(pid, 'dribbling') + at(pid, 'agility') + at(pid, 'pace')) / 30, 2));
    const fls = share(rand, fouls - loggedFouls, squad, (pid) => mins(pid) * BOX.ROLE_FOUL[role(pid)] * (0.5 + at(pid, 'aggression') / 10));
    // Opponent pressing makes passing harder; better passers complete more.
    const oppPress = { High: 0.03, Medium: 0, Low: -0.02 }[(m.lineups[opp] || {}).pressing] || 0;
    squad.forEach((pid) => {
      const L = lines[pid];
      L.pas = pas.get(pid);
      const base = role(pid) === 'GK' ? 0.66 + at(pid, 'kicking') * 0.01 : 0.66 + at(pid, 'passing') * 0.0075 + at(pid, 'composure') * 0.004 + (role(pid) === 'FWD' ? -0.05 : role(pid) === 'DEF' ? 0.02 : 0);
      const pct = Math.min(0.96, Math.max(0.45, base - oppPress + (poss - 0.5) * 0.12 + (rand() - 0.5) * 0.08));
      L.pc = Math.round(L.pas * pct);
      L.tkl = tkl.get(pid);
      L.int = itc.get(pid);
      L.drb = drb.get(pid);
      L.fls += fls.get(pid);
      L.km = Math.round(((BOX.ROLE_KM[role(pid)] + (role(pid) === 'GK' ? 0 : (at(pid, 'workRate') - 10) * 0.12 + (at(pid, 'stamina') - 10) * 0.07)) * mins(pid) * noise(rand, 0.05)) * 10) / 10;
      // Goals conceded while on the pitch; clean sheets for keepers and defenders who played an hour.
      L.ga = m.goals.filter((g) => g.side === opp && g.minute >= L.on && g.minute <= L.off).length;
      if ((role(pid) === 'GK' || role(pid) === 'DEF') && L.min >= 60 && (m.score[opp] || 0) === 0) L.cs = 1;
      L.xg = Math.round(L.xg * 100) / 100;
      L.xa = Math.round(L.xa * 100) / 100;
      delete L.on; delete L.off;
    });
    const sum = (f) => squad.reduce((t, pid) => t + lines[pid][f], 0);
    teams[side] = {
      poss: Math.round(poss * 100), sh: sum('sh'), sot: sum('sot'), xg: Math.round(sum('xg') * 100) / 100,
      pas: sum('pas'), pc: sum('pc'), tkl: sum('tkl'), int: sum('int'), drb: sum('drb'), fls: sum('fls'),
      yc: sum('yc'), rc: sum('rc'), cor: (m.stats.corners || {})[side] || 0, km: Math.round(sum('km')),
    };
  });
  Object.keys(lines).forEach((pid) => { if (lines[pid].on !== undefined) { delete lines[pid].on; delete lines[pid].off; } });
  return { players: lines, teams, sideOf };
}
