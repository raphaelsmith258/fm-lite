// FM-Lite · game/systems/intl.js (2.31: international football)
// Builds on career.js's international breaks (friendlies + Elo rankings):
// - Nations League: every break match counts towards a season table.
// - A summer tournament at each season end (Confederations Cup in odd seasons, World Cup in even): three groups of four,
//   top two plus the two best thirds go to the quarter-finals. Caps, goals, honours and a Golden Boot for real players.
//   Simulated with hash-based randomness so it never shifts the club game's random stream.
// - The national team job: rival nations offer the manager their job (alongside the club job). He picks the
//   squad for breaks and tournaments; results move his reputation; a poor run gets him sacked.
import { NAME_POOLS, NATIONS, NATION_CODES } from '../config.js';
import { clamp, hashUnit } from '../utils.js';

// ---------- shared helpers ----------

export const TOURNEY_SIZE = { groups: 3, perGroup: 4 };
export const tourneyName = (season) => (season % 2 === 0 ? 'World Cup' : 'Confederations Cup'); // 2.34.1: real names

/** Poisson draw from a hash key (no Math.random). */
export function hashPoisson(lam, key) {
  const u = hashUnit(key);
  let k = 0; let p = Math.exp(-lam); let sum = p;
  while (u > sum && k < 10) { k += 1; p *= lam / k; sum += p; }
  return k;
}

/** Deterministic name for an unseen (overseas) squad player. */
export function phantomName(code, i) {
  const pool = NAME_POOLS[code] || NAME_POOLS.RSA;
  const f = pool[0][Math.floor(hashUnit(`phf:${code}:${i}`) * pool[0].length)];
  const l = pool[1][Math.floor(hashUnit(`phl:${code}:${i}`) * pool[1].length)];
  return `${f} ${l}`;
}

/** Everyone a nation could pick: real players in the game (fit) plus unseen players abroad. */
export function nationPool(d, code) {
  const real = Object.values(d.players).filter((p) => p.nation === code && p.clubId && !p.retired)
    .map((p) => ({ id: p.id, name: p.name, ovr: p.ovr, position: p.position, real: true, injured: p.injuryDays > 0, clubId: p.clubId }));
  const phantoms = ((d.intl && d.intl.phantoms[code]) || []).map((ovr, i) => ({ id: `ph_${code}_${i}`, name: phantomName(code, i), ovr, position: ['GK', 'DEF', 'DEF', 'MID', 'MID', 'FWD'][i % 6], real: false, injured: false }));
  return [...real, ...phantoms].sort((a, b) => b.ovr - a.ovr);
}

const NEED = { GK: 3, DEF: 8, MID: 7, FWD: 5 };
/** The assistant's pick: the best fit players by position (23). */
export function autoPick(pool) {
  const fit = pool.filter((x) => !x.injured);
  const out = [];
  ['GK', 'DEF', 'MID', 'FWD'].forEach((pos) => out.push(...fit.filter((x) => x.position === pos).slice(0, NEED[pos])));
  return out.sort((a, b) => b.ovr - a.ovr);
}

/** The manager's squad for his nation: his picks (fit ones), topped up by the assistant to 23. Starting XI = best 11 with one keeper. */
export function jobSquad(d, code) {
  const pool = nationPool(d, code);
  const picks = d.intl.job && d.intl.job.nation === code && d.intl.job.picks ? d.intl.job.picks : null;
  if (!picks) return orderForXi(autoPick(pool));
  const byId = Object.fromEntries(pool.map((x) => [x.id, x]));
  const chosen = picks.map((id) => byId[id]).filter((x) => x && !x.injured);
  const ids = new Set(chosen.map((x) => x.id));
  const fill = autoPick(pool).filter((x) => !ids.has(x.id));
  while (chosen.length < 23 && fill.length) chosen.push(fill.shift());
  return orderForXi(chosen);
}

/** Puts the best keeper and best ten outfielders first (so slice(0, 11) is a sensible XI). */
export function orderForXi(squad) {
  const gks = squad.filter((x) => x.position === 'GK');
  const out = squad.filter((x) => x.position !== 'GK');
  if (!gks.length) return squad;
  return [gks[0], ...out.slice(0, 10), ...out.slice(10), ...gks.slice(1)];
}

export const strengthOf = (squad) => { const top = squad.slice(0, 11); return top.length ? top.reduce((t, x) => t + x.ovr, 0) / top.length : 60; };

// ---------- Nations League ----------

export function leagueTable(d) {
  const L = d.intl.league;
  if (!L || L.season !== d.calendar.season) return [];
  return Object.entries(L.table).map(([code, r]) => ({ code, ...r, gd: r.gf - r.ga }))
    .sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || (d.intl.rankings[b.code] || 0) - (d.intl.rankings[a.code] || 0));
}

/** Called for every break match. */
export function recordLeagueMatch(d, res) {
  if (!d.intl.league || d.intl.league.season !== d.calendar.season) {
    d.intl.league = { season: d.calendar.season, table: Object.fromEntries(NATION_CODES.map((c) => [c, { p: 0, w: 0, dr: 0, l: 0, gf: 0, ga: 0, pts: 0 }])) };
  }
  const t = d.intl.league.table;
  [[res.home, res.hg, res.ag], [res.away, res.ag, res.hg]].forEach(([c, f, a]) => {
    const r = t[c]; if (!r) return;
    r.p += 1; r.gf += f; r.ga += a;
    if (f > a) { r.w += 1; r.pts += 3; } else if (f === a) { r.dr += 1; r.pts += 1; } else r.l += 1;
  });
}

// ---------- the national team job ----------

/** Rep change for one result of the manager's nation (vs Elo expectation). */
function jobResult(d, mine, other, gf, ga, weight = 1, pensWon = null) {
  const job = d.intl.job;
  const ra = d.intl.rankings[mine] || 1500;
  const rb = d.intl.rankings[other] || 1500;
  const exp = 1 / (1 + Math.pow(10, (rb - ra) / 400));
  const score = gf > ga ? 1 : gf < ga ? 0 : pensWon === true ? 0.75 : pensWon === false ? 0.25 : 0.5;
  job.played += 1;
  if (gf > ga) job.w += 1; else if (gf === ga) job.dr += 1; else job.l += 1;
  job.form = [...(job.form || []), Math.round((score - exp) * 100) / 100].slice(-8);
  job.log = [{ season: d.calendar.season, vs: other, gf, ga, pens: pensWon }, ...(job.log || [])].slice(0, 12);
  if (d.manager) d.manager.reputation = clamp(Math.round((d.manager.reputation + (score - exp) * 2 * weight) * 10) / 10, 1, 99);
}

/** Called by career.js for each break match involving the manager's nation. */
export function jobBreakMatch(d, res) {
  const job = d.intl.job;
  if (!job) return;
  if (res.home === job.nation) jobResult(d, res.home, res.away, res.hg, res.ag);
  else if (res.away === job.nation) jobResult(d, res.away, res.home, res.ag, res.hg);
}

/** Is the job at risk? (sum of the last 8 results vs expectation) */
export const jobHeat = (job) => (job && job.form ? job.form.reduce((a, b) => a + b, 0) : 0);

export function jobSackCheck(d, pushInbox, reason) {
  const job = d.intl.job;
  if (!job) return false;
  if (!reason && !((job.form || []).length >= 6 && jobHeat(job) <= -2.2)) return false;
  const code = job.nation;
  d.intl.pastJobs = [...(d.intl.pastJobs || []), { nation: code, from: job.since, to: d.calendar.season, w: job.w, dr: job.dr, l: job.l, sacked: true }];
  d.intl.job = null;
  d.intl.sackedBy = { nation: code, season: d.calendar.season };
  if (d.manager) d.manager.reputation = clamp(d.manager.reputation - 3, 1, 99);
  pushInbox(d, { id: `msg_natsack_${code}_${d.calendar.season}_${d.calendar.day}`, category: 'board', title: `${NATIONS[code].name} sack you`, body: `The ${NATIONS[code].name} federation has ended your time as national coach. ${reason || 'Results have fallen well short of what a team of this quality should achieve.'} Your club job is not affected.` });
  return true;
}

/** Season end (after the tournament): vacancies and an offer for the manager. */
export function natJobOffers(d, pushInbox) {
  if (d.intl.job || !d.manager) return;
  const rep = d.manager.reputation;
  if (rep < 50) return;
  const season = d.calendar.season;
  const vacant = NATION_CODES.filter((c) => hashUnit(`vac:${c}:${season}`) < 0.3)
    .filter((c) => NATIONS[c].base <= rep + 25)
    .filter((c) => !(d.intl.sackedBy && d.intl.sackedBy.nation === c && season - d.intl.sackedBy.season < 3));
  if (!vacant.length) return;
  const code = vacant.sort((a, b) => NATIONS[b].base - NATIONS[a].base)[0];
  pushInbox(d, {
    id: `msg_natjob_${code}_${season}`, category: 'board', title: `${NATIONS[code].name} want you as national coach`,
    body: `The ${NATIONS[code].name} federation is looking for a new national coach and wants you to do it alongside your club job. You would pick the squad for every international break and the summer tournament. Good results build your reputation; a bad run and they will let you go. (World ranking: ${rankOf(d, code)}.)`,
    action: { kind: 'natJob', status: 'pending', nation: code, expiresDay: d.calendar.day + 21 },
  });
}

export const rankOf = (s, code) => Object.entries(s.intl.rankings).sort((a, b) => b[1] - a[1]).findIndex(([c]) => c === code) + 1;

export function answerNatJob(d, messageId, accept) {
  const msg = d.inbox.find((m) => m.id === messageId);
  const a = msg && msg.action;
  if (!a || a.kind !== 'natJob' || a.status !== 'pending') return null;
  a.status = accept ? 'accepted' : 'declined';
  if (!accept) return `You turn down ${NATIONS[a.nation].name}.`;
  if (d.intl.job) { a.status = 'declined'; return 'You already coach a national team.'; }
  d.intl.job = { nation: a.nation, since: d.calendar.season, played: 0, w: 0, dr: 0, l: 0, form: [], log: [], picks: null };
  return `You are the new national coach of ${NATIONS[a.nation].name}. Pick your squad in Internationals before the next break (or let your assistant do it).`;
}

export function resignNatJob(d, pushInbox) {
  const job = d.intl.job;
  if (!job) return;
  d.intl.pastJobs = [...(d.intl.pastJobs || []), { nation: job.nation, from: job.since, to: d.calendar.season, w: job.w, dr: job.dr, l: job.l, sacked: false }];
  d.intl.job = null;
  pushInbox(d, { id: `msg_natresign_${job.nation}_${d.calendar.season}_${d.calendar.day}`, category: 'board', title: `You leave ${NATIONS[job.nation].name}`, body: `You have stepped down as national coach of ${NATIONS[job.nation].name} after ${job.played} games (${job.w}W ${job.dr}D ${job.l}L).` });
}

/** Saves the manager's 23 (validated: 23 players, at least 2 keepers, all from the pool). */
export function setNatPicks(d, ids) {
  const job = d.intl.job;
  if (!job) return 'No national team job.';
  const pool = Object.fromEntries(nationPool(d, job.nation).map((x) => [x.id, x]));
  const clean = [...new Set(ids)].filter((id) => pool[id]);
  if (clean.length > 23) return 'A squad has at most 23 players.';
  if (clean.length && clean.filter((id) => pool[id].position === 'GK').length < 2) return 'Pick at least two goalkeepers.';
  job.picks = clean.length ? clean : null;
  return null;
}

/** Weekly: a reminder a few days before a break. */
export function natBreakReminder(d, pushInbox) {
  const job = d.intl.job;
  if (!job) return;
  const next = (d.intl.breaks || []).find((x) => x > d.calendar.day);
  if (!next || next - d.calendar.day > 6) return;
  const id = `msg_natpick_${job.nation}_${d.calendar.season}_${next}`;
  if (d.inbox.some((m) => m.id === id)) return;
  pushInbox(d, { id, category: 'board', title: `${NATIONS[job.nation].name}: squad for the international break`, body: `The international break starts in ${next - d.calendar.day} days. ${job.picks ? 'Your saved squad will be used (injured players replaced by your assistant).' : 'You have not picked a squad: your assistant will pick the best 23.'} Check it in Internationals.` });
}

// ---------- the summer tournament ----------

function simMatch(d, squads, a, b, key, knockout) {
  const sa = strengthOf(squads[a]); const sb = strengthOf(squads[b]);
  const lamA = 1.25 * Math.exp((sa - sb) / 25) + 0.05;
  const lamB = 1.25 * Math.exp((sb - sa) / 25) + 0.05;
  let ha = hashPoisson(lamA, `${key}:a`);
  let hb = hashPoisson(lamB, `${key}:b`);
  let pens = null;
  if (knockout && ha === hb) {
    // extra time, then penalties
    ha += hashPoisson(lamA / 3, `${key}:eta`); hb += hashPoisson(lamB / 3, `${key}:etb`);
    if (ha === hb) pens = hashUnit(`${key}:pen`) < 0.5 + (sa - sb) / 100 ? a : b;
  }
  const scorers = [];
  [[a, ha], [b, hb]].forEach(([code, goals]) => {
    const xi = squads[code].slice(0, 11);
    for (let g = 0; g < goals; g += 1) {
      const w = xi.map((x) => ({ GK: 0, DEF: 0.5, MID: 2, FWD: 5 }[x.position]) * (0.6 + x.ovr / 100));
      const tot = w.reduce((t, v) => t + v, 0);
      let u = hashUnit(`${key}:g:${code}:${g}`) * tot; let pick = xi[0];
      for (let i = 0; i < xi.length; i += 1) { u -= w[i]; if (u <= 0) { pick = xi[i]; break; } }
      scorers.push({ id: pick.id, name: pick.name, nation: code, real: pick.real });
    }
  });
  const winner = ha > hb ? a : hb > ha ? b : pens;
  return { home: a, away: b, hg: ha, ag: hb, pens, winner, scorers };
}

/** Season end: plays the whole tournament. Returns the record (also stored on d.intl.tournaments). */
export function runTournament(d, pushInbox, logNews) {
  const season = d.calendar.season;
  if ((d.intl.tournaments || []).some((t) => t.season === season)) return null;
  const name = tourneyName(season);
  const codes = NATION_CODES.slice();
  const squads = Object.fromEntries(codes.map((c) => [c, d.intl.job && d.intl.job.nation === c ? jobSquad(d, c) : orderForXi(autoPick(nationPool(d, c)))]));
  // Seeds: this season's Nations League, then world ranking.
  const lt = leagueTable(d);
  const seeds = codes.slice().sort((x, y) => {
    const ix = lt.findIndex((r) => r.code === x); const iy = lt.findIndex((r) => r.code === y);
    if (ix !== iy && ix >= 0 && iy >= 0) return ix - iy;
    return (d.intl.rankings[y] || 0) - (d.intl.rankings[x] || 0);
  });
  const G = TOURNEY_SIZE.groups;
  const groups = Array.from({ length: G }, (_, g) => ({ name: 'ABC'[g], codes: [] }));
  seeds.forEach((c, i) => { const pot = Math.floor(i / G); const g = pot % 2 === 0 ? i % G : G - 1 - (i % G); groups[g].codes.push(c); });
  const matches = [];
  const apps = {}; // real player id -> apps in the tournament
  const goals = {};
  const play = (a, b, key, ko) => {
    const m = simMatch(d, squads, a, b, `t:${season}:${key}`, ko);
    [a, b].forEach((c) => squads[c].slice(0, 13).forEach((x) => { if (x.real) apps[x.id] = (apps[x.id] || 0) + 1; }));
    m.scorers.forEach((s) => { if (s.real) goals[s.id] = (goals[s.id] || 0) + 1; });
    matches.push(m);
    if (d.intl.job && (a === d.intl.job.nation || b === d.intl.job.nation)) {
      const mine = d.intl.job.nation; const other = a === mine ? b : a;
      const gf = a === mine ? m.hg : m.ag; const ga = a === mine ? m.ag : m.hg;
      jobResult(d, mine, other, gf, ga, 1.5, m.pens ? m.pens === mine : null);
    }
    return m;
  };
  groups.forEach((g) => {
    const t = Object.fromEntries(g.codes.map((c) => [c, { code: c, p: 0, w: 0, dr: 0, l: 0, gf: 0, ga: 0, pts: 0 }]));
    for (let i = 0; i < g.codes.length; i += 1) for (let j = i + 1; j < g.codes.length; j += 1) {
      const m = play(g.codes[i], g.codes[j], `${g.name}${i}${j}`, false);
      [[m.home, m.hg, m.ag], [m.away, m.ag, m.hg]].forEach(([c, f, a]) => { const r = t[c]; r.p += 1; r.gf += f; r.ga += a; if (f > a) { r.w += 1; r.pts += 3; } else if (f === a) { r.dr += 1; r.pts += 1; } else r.l += 1; });
    }
    g.table = Object.values(t).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf);
  });
  const firsts = groups.map((g) => ({ ...g.table[0], pos: 1 }));
  const seconds = groups.map((g) => ({ ...g.table[1], pos: 2 }));
  const thirds = groups.map((g) => ({ ...g.table[2], pos: 3 })).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga)).slice(0, 2);
  const rank = (arr) => arr.sort((x, y) => x.pos - y.pos || y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga));
  const q = rank([...firsts, ...seconds, ...thirds]).map((r) => r.code);
  const ko = [];
  let alive = [[q[0], q[7]], [q[3], q[4]], [q[1], q[6]], [q[2], q[5]]];
  const out = {}; // code -> stage reached
  codes.forEach((c) => { out[c] = q.includes(c) ? 'QF' : 'Group'; });
  ['Quarter-finals', 'Semi-finals', 'Final'].forEach((round, ri) => {
    const ms = alive.map(([a, b], k) => play(a, b, `${round}${k}`, true));
    ko.push({ round, matches: ms });
    const winners = ms.map((m) => m.winner);
    winners.forEach((w) => { out[w] = ['SF', 'Final', 'Winner'][ri]; });
    alive = [];
    for (let k = 0; k < winners.length; k += 2) if (winners[k + 1]) alive.push([winners[k], winners[k + 1]]);
  });
  const final = ko[2].matches[0];
  const winner = final.winner;
  const runnerUp = final.home === winner ? final.away : final.home;
  // Golden Boot (real or not), honours, caps and goals for real players
  const allGoals = {};
  matches.forEach((m) => m.scorers.forEach((s) => { const k = `${s.nation}|${s.id}`; allGoals[k] = allGoals[k] || { ...s, goals: 0 }; allGoals[k].goals += 1; }));
  const boot = Object.values(allGoals).sort((x, y) => y.goals - x.goals || (y.real ? 1 : 0) - (x.real ? 1 : 0))[0] || null;
  const ours = new Set(d.clubs[d.userClubId].playerIds);
  const ourLines = [];
  Object.entries(apps).forEach(([id, n]) => {
    const p = d.players[id]; if (!p) return;
    p.caps = (p.caps || 0) + n;
    p.intGoals = (p.intGoals || 0) + (goals[id] || 0);
    if (p.nation === winner) { p.honours = [...(p.honours || []), `${name} winner (S${season})`]; }
    if (ours.has(id)) {
      p.morale = clamp(p.morale + (p.nation === winner ? 6 : 2), 1, 100);
      ourLines.push(`• ${p.name} (${NATIONS[p.nation].name}): ${n} games${goals[id] ? `, ${goals[id]} goal${goals[id] > 1 ? 's' : ''}` : ''}, ${stageText(out[p.nation])}`);
    }
  });
  if (boot && boot.real && d.players[boot.id]) d.players[boot.id].honours = [...(d.players[boot.id].honours || []), `${name} Golden Boot (S${season}, ${boot.goals} goals)`];
  const rec = { season, name, groups: groups.map((g) => ({ name: g.name, table: g.table })), ko, winner, runnerUp, boot: boot && { name: boot.name, nation: boot.nation, goals: boot.goals, id: boot.real ? boot.id : null }, stages: out };
  d.intl.tournaments = [rec, ...(d.intl.tournaments || [])].slice(0, 8);
  // A tournament win is worth a lot in the rankings.
  d.intl.rankings[winner] = (d.intl.rankings[winner] || 1500) + 40;
  d.intl.rankings[runnerUp] = (d.intl.rankings[runnerUp] || 1500) + 20;
  if (logNews) logNews(d, { type: 'league', text: `${NATIONS[winner].name} win the ${name}, beating ${NATIONS[runnerUp].name} ${final.home === winner ? final.hg : final.ag}-${final.home === winner ? final.ag : final.hg}${final.pens ? ' on penalties' : ''} in the final.${boot ? ` Golden Boot: ${boot.name} (${boot.goals}).` : ''}` });
  if (ourLines.length && pushInbox) pushInbox(d, { id: `msg_tourney_${season}`, category: 'news', title: `${name}: ${ourLines.length} of our players took part`, body: `${NATIONS[winner].name} won the ${name}.\n\n${ourLines.join('\n')}` });
  const job = d.intl.job;
  if (job && pushInbox) {
    const stage = out[job.nation];
    const seed = seeds.indexOf(job.nation) + 1;
    const bonus = { Winner: 6, Final: 4, SF: 2, QF: 0, Group: -2 }[stage];
    if (d.manager) d.manager.reputation = clamp(Math.round(d.manager.reputation + bonus), 1, 99);
    pushInbox(d, { id: `msg_tourneyjob_${season}`, category: 'board', title: `${NATIONS[job.nation].name} at the ${name}: ${stageText(stage)}`, body: `Your ${NATIONS[job.nation].name} side (seed ${seed} of 12) ${stage === 'Winner' ? 'won the whole thing!' : stageText(stage) + '.'} Reputation ${bonus >= 0 ? '+' : ''}${bonus}.` });
    if (stage === 'Group' && seed <= 4) jobSackCheck(d, pushInbox, `Going out in the group stage as one of the top seeds was not acceptable.`);
    else jobSackCheck(d, pushInbox);
  }
  return rec;
}

export const stageText = (s) => ({ Winner: 'won the tournament', Final: 'lost in the final', SF: 'reached the semi-finals', QF: 'reached the quarter-finals', Group: 'went out in the group stage' }[s] || s);
