// FM-Lite · game/systems/board.js (2.23: the board and the club vision)
//
//  • Owner: a type (investment group, benefactor, local businessman, family, supporters' trust) with wealth and
//    patience. Patience decides how low confidence can fall before an ultimatum; wealth decides what the board can
//    fund. Rare takeovers bring a new owner, a new philosophy and sometimes money.
//  • Philosophy: two principles the club lives by (develop our own, attacking football, live within our means, win
//    now, sign young players). They decide which objectives and long-term goals the board sets.
//  • Season objectives: league (graded by the existing review), cup, finances, youth minutes, goals, squad age.
//    Tracked live and graded at the end of the season.
//  • Club vision: two or three long-term goals with a deadline season. Achieving one lifts confidence; failing
//    one at its deadline hurts.
//  • Requests: transfer funds, help with a facility upgrade, softer targets, more time during an ultimatum, or a
//    change to the vision. Decided by rules (confidence, owner wealth and patience), never by dice.
//
// Randomness (owner generation, takeovers) runs on the board's own stream (state.board.rng), like the academy.
import { pl } from '../plural.js';
import { facilityLevel } from '../stadium.js';
import { M } from '../moneyScale.js';
import { ACADEMY_LEVELS, CLASSIC_LAST_DAY, DIVISION_NAMES, FACILITIES, divTier, seasonWeekScale } from '../config.js';
import { boardExpectation, clubsInDivision, computeBoardExpectation } from '../factories.js';
import { computeTable, cupActive, getUserClub, userDivision, cupName } from '../selectors.js';
import { clamp, formatMoney, ordinal, round1k } from '../utils.js';
import { book } from './money.js';
import { pushInbox } from './scouting.js';

/* ---------- the board's own random stream ---------- */

function br(d) {
  const b = d.board;
  if (typeof b.rng !== 'number') b.rng = Math.floor(Math.random() * 4294967296) >>> 0; // seeded once from the game's stream
  b.rng = (b.rng + 0x6d2b79f5) >>> 0;
  let t = b.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const bInt = (d, lo, hi) => lo + Math.floor(br(d) * (hi - lo + 1));
const bPick = (d, arr) => arr[Math.floor(br(d) * arr.length)];

/* ---------- owners and philosophy ---------- */

export const OWNERS = {
  'Investment group': { wealth: [14, 19], patience: [4, 8], phil: 'win', line: 'They bought the club to win, and they expect it quickly.' },
  'Wealthy benefactor': { wealth: [15, 20], patience: [8, 13], phil: 'attack', line: 'A lifelong fan with deep pockets who wants to be entertained.' },
  'Local businessman': { wealth: [7, 12], patience: [9, 14], phil: 'stable', line: 'Runs the club like his business: carefully.' },
  'Family dynasty': { wealth: [9, 14], patience: [12, 17], phil: 'youth', line: 'The family has owned the club for generations and thinks long-term.' },
  "Supporters' trust": { wealth: [3, 7], patience: [13, 18], phil: 'youth', line: 'Owned by the fans: patient, but there is little money.' },
};
export const PHILOSOPHIES = {
  youth: { label: 'Develop our own players', desc: 'Academy graduates and young players get their chance.' },
  attack: { label: 'Play attacking football', desc: 'The fans want goals and entertainment.' },
  stable: { label: 'Live within our means', desc: 'No reckless spending: the books must balance.' },
  win: { label: 'Win trophies now', desc: 'Success on the pitch comes first.' },
  young: { label: 'Sign young players with resale value', desc: 'Build a young squad that grows in value.' },
};
const FIRST = ['James', 'Robert', 'Thabo', 'Pieter', 'Ahmed', 'Michael', 'David', 'Sipho', 'Carlos', 'Henry', 'Marco', 'Lars'];
const LAST = ['Whitfield', 'Botha', 'Okafor', 'Hendricks', 'Marsh', 'Delgado', 'Vermeulen', 'Ashford', 'Mokoena', 'Larsen', 'Brennan', 'Pillay'];

function ownerTypesFor(rep) {
  if (rep >= 75) return ['Investment group', 'Wealthy benefactor', 'Family dynasty'];
  if (rep >= 55) return ['Local businessman', 'Family dynasty', 'Wealthy benefactor', 'Investment group'];
  return ["Supporters' trust", 'Local businessman', 'Family dynasty'];
}
function makeOwner(d, avoidType) {
  const club = getUserClub(d);
  const types = ownerTypesFor(club.reputation).filter((t) => t !== avoidType);
  const type = bPick(d, types);
  const def = OWNERS[type];
  const name = type === "Supporters' trust" ? `${club.name} Supporters' Trust` : type === 'Investment group' ? `${bPick(d, LAST)} Capital Partners` : `${bPick(d, FIRST)} ${bPick(d, LAST)}`;
  return { type, name, wealth: bInt(d, ...def.wealth), patience: bInt(d, ...def.patience), since: d.calendar.season };
}
function makePhilosophy(d, owner) {
  const first = OWNERS[owner.type].phil;
  const club = getUserClub(d);
  const opts = ['youth', 'attack', 'stable', 'win', 'young'].filter((p) => p !== first);
  // The club's own character picks the second principle.
  let second;
  if (d.academy && d.academy.level >= 3 && first !== 'youth') second = 'youth';
  else if (club.budget < M(1500000) && first !== 'stable') second = 'stable';
  else if (club.reputation >= 72 && first !== 'win') second = 'win';
  else second = bPick(d, opts.filter((p) => p !== 'win' || club.reputation >= 60));
  return [first, second];
}

/* ---------- helpers for measuring ---------- */

const leagueGames = (d) => Math.max(1, (clubsInDivision(d, userDivision(d)).length - 1) * 2);
const userRow = (d) => computeTable(d).find((r) => r.clubId === d.userClubId) || { p: 0, gf: 0, ga: 0 };
/** Trading result this season so far (bank loans and repayments excluded). */
export function seasonTrading(d) {
  const m = d.money;
  if (!m) return 0;
  const done = (m.history || []).filter((h) => h.season === d.calendar.season).reduce((t, h) => t + h.income - h.spend, 0);
  const skip = ['bank', 'owner', 'building']; // borrowing, owner money and building projects aren't trading
  const cur = m.month && m.month.season === d.calendar.season ? Object.entries(m.month.cats).filter(([k]) => !skip.includes(k)).reduce((t, [, v]) => t + v, 0) : 0;
  const extra = (m.history || []).filter((h) => h.season === d.calendar.season).reduce((t, h) => t + (h.cats.owner || 0) + (h.cats.building || 0), 0);
  return done - extra + cur;
}
const squadOf = (d) => getUserClub(d).playerIds.map((id) => d.players[id]).filter(Boolean);
const youthApps = (d) => squadOf(d).filter((p) => p.homegrown || p.age <= 21).reduce((t, p) => t + ((p.stats && p.stats.lapps) || 0), 0);
const avgAge = (d) => { const sq = squadOf(d); return sq.length ? sq.reduce((t, p) => t + p.age, 0) / sq.length : 0; };
function cupWins(d) {
  if (!cupActive(d)) return { wins: 0, alive: true, active: false };
  const ties = d.cup.rounds.flatMap((r) => r.ties).filter((t) => t.homeId === d.userClubId || t.awayId === d.userClubId);
  const wins = ties.filter((t) => t.winnerId === d.userClubId).length;
  const out = ties.some((t) => t.winnerId && t.winnerId !== d.userClubId);
  return { wins, alive: !out, active: true, won: d.cup.winnerId === d.userClubId };
}

/* ---------- season objectives ---------- */

export function buildObjectives(d) {
  const b = d.board;
  const club = getUserClub(d);
  const phil = b.philosophy || [];
  const owner = b.owner;
  const tg = boardExpectation(d);
  const list = [{ id: 'league', kind: 'league', weight: 3, label: `League: ${tg.text}`, targetPos: tg.targetPos }];
  // Cup ambition grows with the club's standing in its division.
  const peers = clubsInDivision(d, userDivision(d)).sort((x, y) => y.reputation - x.reputation);
  const rank = peers.findIndex((c) => c.id === club.id);
  // Cups are lotteries: win a round, or two for top clubs that want trophies (2.23.1, from playtests).
  const cupTarget = phil.includes('win') && rank < 3 && divTier(club.division || 1) === 1 ? 2 : 1;
  list.push({ id: 'cup', kind: 'cup', weight: phil.includes('win') ? 2 : 1, wins: cupTarget, label: `${cupName(d)}: ${['', 'win a round', 'win two rounds', 'reach the semi-finals', 'reach the final'][Math.min(cupTarget, 4)]}` });
  // 2.23.1: targets scale with the wage bill (clubs usually trade at a profit, so "don't lose money" was too easy).
  const annualWages = squadOf(d).reduce((t, p) => t + (p.wage || 0), 0) * Math.round(CLASSIC_LAST_DAY / seasonWeekScale() / 7); // the season's wage bill (2.24: was 52 weeks)
  const slack = round1k(annualWages * 0.6);
  if (phil.includes('stable') || (owner && owner.wealth <= 8)) {
    const profit = round1k(annualWages * 0.25);
    list.push({ id: 'money', kind: 'money', weight: phil.includes('stable') ? 2 : 1, limit: profit, slack, label: `Finances: make a profit of at least ${formatMoney(profit)}` });
  } else if (owner && owner.wealth >= 14) {
    const limit = round1k(M(owner.wealth * 20000));
    list.push({ id: 'money', kind: 'money', weight: 1, limit: -limit, slack, label: `Finances: lose no more than ${formatMoney(limit)} this season` });
  } else {
    list.push({ id: 'money', kind: 'money', weight: 1, limit: 0, slack, label: 'Finances: don\'t make a loss this season' });
  }
  if (phil.includes('youth')) {
    // Relative to the squad: what its young players would play anyway, plus roughly one more young starter.
    const games = leagueGames(d);
    const t = club.tactics || {};
    const xi = new Set(t.lineup || []); const bench = new Set(t.bench || []);
    const natural = squadOf(d).reduce((sum, p) => sum + (p.homegrown || p.age <= 21 ? games * (xi.has(p.id) ? 0.65 : bench.has(p.id) ? 0.2 : 0.03) : 0), 0);
    const apps = Math.max(12, Math.round((natural + games * 0.5) / 5) * 5);
    list.push({ id: 'youth', kind: 'youth', weight: 2, apps, label: `Youth: ${apps} league appearances for academy graduates or players aged 21 and under` });
  }
  if (phil.includes('attack')) {
    // Relative to the league (scoring varies a lot between leagues and seasons): be among its top scorers,
    // in line with the league target (2.23.1, from playtests).
    const top = clamp(tg.targetPos, 2, Math.max(2, peers.length - 2));
    list.push({ id: 'goals', kind: 'goals', weight: 2, top, label: `Style: be in the league's top ${top} for goals scored` });
  }
  if (phil.includes('young')) list.push({ id: 'age', kind: 'age', weight: 1, age: 26, label: 'Squad: average age under 26 at the end of the season' });
  return { season: d.calendar.season, list };
}

/**
 * Status of an objective. In-season: 'on' | 'risk' | 'behind' | 'met'; final (atEnd): 'exceeded' | 'met' | 'missed'.
 * `now` is a short line about where things stand.
 */
export function objectiveStatus(d, o, { atEnd = false, finalPos = 0 } = {}) {
  const share = clamp(userRow(d).p / leagueGames(d), 0, 1);
  switch (o.kind) {
    case 'league': {
      const table = computeTable(d);
      const pos = finalPos || table.findIndex((r) => r.clubId === d.userClubId) + 1;
      const now = `${ordinal(pos)} now, target ${ordinal(o.targetPos)} or better`;
      if (atEnd) return { status: pos === 1 || pos <= o.targetPos - 3 ? 'exceeded' : pos <= o.targetPos ? 'met' : 'missed', now: `Finished ${ordinal(pos)}` };
      if (userRow(d).p === 0) return { status: 'on', now: `Target ${ordinal(o.targetPos)} or better` };
      return { status: pos <= o.targetPos ? 'on' : pos <= o.targetPos + 2 ? 'risk' : 'behind', now };
    }
    case 'cup': {
      const c = cupWins(d);
      if (!c.active) return { status: atEnd ? 'missed' : 'on', now: 'The cup has not started yet' };
      const now = c.won ? 'Cup winners!' : `${c.wins} round${c.wins === 1 ? '' : 's'} won${c.alive ? ', still in' : ', knocked out'}`;
      if (c.won || c.wins > o.wins) return { status: atEnd || c.won || !c.alive ? 'exceeded' : 'met', now };
      if (c.wins >= o.wins) return { status: 'met', now };
      if (!c.alive) return { status: atEnd ? 'missed' : 'behind', now };
      return { status: atEnd ? 'missed' : 'on', now };
    }
    case 'money': {
      const net = seasonTrading(d);
      const now = `${net >= 0 ? 'Profit' : 'Loss'} so far: ${formatMoney(Math.abs(net))}`;
      if (atEnd) return { status: net >= o.limit + (o.slack || M(500000)) ? 'exceeded' : net >= o.limit ? 'met' : 'missed', now };
      // Judge the pace: a loss early in the season is normal (wages before prize money), so allow some slack.
      const slack = M(300000) * (1 - share);
      return { status: net >= o.limit ? 'on' : net >= o.limit - slack ? 'risk' : 'behind', now };
    }
    case 'youth': {
      const apps = youthApps(d);
      const now = `${apps} of ${o.apps} appearances`;
      if (atEnd) return { status: apps >= o.apps * 1.6 ? 'exceeded' : apps >= o.apps ? 'met' : 'missed', now };
      if (apps >= o.apps) return { status: 'met', now };
      const pace = apps / Math.max(0.1, share);
      return { status: share < 0.15 || pace >= o.apps ? 'on' : pace >= o.apps * 0.7 ? 'risk' : 'behind', now };
    }
    case 'goals': {
      const rows = computeTable(d);
      const me = rows.find((r) => r.clubId === d.userClubId) || { gf: 0 };
      const rank = rows.filter((r) => r.gf > me.gf).length + 1; // ties share the better place
      const target = o.top || 3;
      const now = `${me.gf} ${pl(me.gf, 'goals')}, ${ordinal(rank)} in the league`;
      if (atEnd) return { status: rank === 1 && target > 1 ? 'exceeded' : rank <= target ? 'met' : 'missed', now };
      if (share < 0.15) return { status: 'on', now };
      return { status: rank <= target ? 'on' : rank <= target + 2 ? 'risk' : 'behind', now };
    }
    case 'age': {
      const a = avgAge(d);
      const now = `Average age ${a.toFixed(1)}`;
      if (atEnd) return { status: a < o.age - 1.5 ? 'exceeded' : a < o.age ? 'met' : 'missed', now };
      return { status: a < o.age ? 'on' : a < o.age + 1 ? 'risk' : 'behind', now };
    }
    default: return { status: 'on', now: '' };
  }
}

/* ---------- long-term vision ---------- */

const VISION_KINDS = {
  topflight: (d, s) => ({ label: `Reach the top division by season ${s + 3}`, deadline: s + 3 }),
  tophalf: (d, s) => ({ label: `Become a top-half side by season ${s + 3}`, deadline: s + 3 }),
  title: (d, s) => ({ label: `Win the league by season ${s + 3}`, deadline: s + 3 }),
  academy: (d, s) => ({ label: `Build a level ${Math.min(5, (d.academy ? d.academy.level : 1) + 2)} academy by season ${s + 3}`, deadline: s + 3, level: Math.min(5, (d.academy ? d.academy.level : 1) + 2) }),
  graduates: (d, s) => ({ label: `Have 3 academy graduates in the first-team squad by season ${s + 3}`, deadline: s + 3, n: 3 }),
  debtfree: (d, s) => { const amt = round1k(Math.max(M(1000000), getUserClub(d).budget * 1.3)); return { label: `No bank debt and ${formatMoney(amt)} in the bank by season ${s + 3}`, deadline: s + 3, amount: amt }; },
  stadium: (d, s) => { const lv = Math.min(5, ((d.facilities && d.facilities.stadium) || 1) + 1); return { label: `Expand the stadium to "${facilityLevel(d, 'stadium', lv).name}" by season ${s + 3}`, deadline: s + 3, level: lv }; },
  reputation: (d, s) => { const rep = Math.min(99, getUserClub(d).reputation + 6); return { label: `Raise the club's reputation to ${rep} by season ${s + 4}`, deadline: s + 4, rep }; },
  trophy: (d, s) => ({ label: `Win a trophy (league or cup) by season ${s + 3}`, deadline: s + 3 }),
};
function visionCandidates(d) {
  const club = getUserClub(d);
  const phil = d.board.philosophy || [];
  const tier = divTier(club.division || 1);
  const exp = computeBoardExpectation(d);
  const out = [];
  if (tier >= 2) out.push('topflight');
  else if (exp.targetPos <= 3) out.push('title');
  else out.push('tophalf');
  if (phil.includes('youth')) out.push(d.academy && d.academy.level <= 3 ? 'academy' : 'graduates');
  if (phil.includes('stable')) out.push('debtfree');
  if (phil.includes('win')) out.push('trophy');
  if (phil.includes('attack') || phil.includes('young')) out.push('reputation');
  if (d.board.owner && d.board.owner.type === 'Local businessman') out.push('stadium');
  ['reputation', 'stadium', 'graduates', 'trophy'].forEach((k) => out.push(k));
  return [...new Set(out)];
}
function addVision(d, n = 3, avoid = []) {
  const b = d.board;
  b.vision = b.vision || [];
  const active = new Set(b.vision.filter((v) => v.status === 'active').map((v) => v.kind));
  const recent = new Set(b.vision.filter((v) => v.status !== 'active' && d.calendar.season - (v.closed || 0) < 2).map((v) => v.kind));
  const cands = visionCandidates(d).filter((k) => !active.has(k) && !avoid.includes(k) && !recent.has(k));
  const s = d.calendar.season;
  while (b.vision.filter((v) => v.status === 'active').length < n && cands.length) {
    const kind = cands.shift();
    b.vision.push({ id: `vis_${s}_${kind}_${b.vision.length}`, kind, set: s, status: 'active', ...VISION_KINDS[kind](d, s) });
  }
}
/** { done: bool, now: text } for a long-term goal. `ctx` has end-of-season info when available. */
export function visionProgress(d, v, ctx = {}) {
  const club = getUserClub(d);
  switch (v.kind) {
    case 'topflight': return { done: divTier(club.division || 1) === 1, now: `Now in the ${DIVISION_NAMES[club.division || 1]}` };
    case 'tophalf': case 'title': {
      const pos = ctx.finalPos || computeTable(d).findIndex((r) => r.clubId === d.userClubId) + 1;
      const n = clubsInDivision(d, userDivision(d)).length;
      const ok = divTier(club.division || 1) === 1 && (v.kind === 'title' ? pos === 1 : pos <= n / 2);
      return { done: !!ctx.finalPos && ok, now: `${ctx.finalPos ? 'Finished' : 'Currently'} ${ordinal(pos)}` };
    }
    case 'academy': return { done: (d.academy ? d.academy.level : 1) >= v.level, now: `Academy level ${d.academy ? d.academy.level : 1} (${ACADEMY_LEVELS[d.academy ? d.academy.level : 1].label})` };
    case 'graduates': { const k = squadOf(d).filter((p) => p.homegrown).length; return { done: k >= v.n, now: `${k} in the squad` }; }
    case 'debtfree': { const debt = (d.money && d.money.loans || []).length; return { done: !debt && club.budget >= v.amount, now: `${formatMoney(club.budget)} in the bank${debt ? `, ${debt} bank loan${debt === 1 ? '' : 's'}` : ', no debt'}` }; }
    case 'stadium': { const lv = (d.facilities && d.facilities.stadium) || 1; return { done: lv >= v.level, now: `Now "${facilityLevel(d, 'stadium', lv).name}"` }; }
    case 'reputation': return { done: club.reputation >= v.rep, now: `Reputation ${club.reputation}` };
    case 'trophy': {
      const won = (d.board.trophies || []).filter((t) => t >= v.set).length;
      return { done: !!ctx.trophy || won > 0, now: won ? `${won} trophy${won === 1 ? '' : ' wins'} so far` : 'No trophy yet' };
    }
    default: return { done: false, now: '' };
  }
}

/* ---------- setup, patience, meetings ---------- */

/** Creates the owner, philosophy, objectives and vision when missing (new games, old saves, a new club). */
export function ensureBoard(d) {
  const b = d.board;
  if (!b.owner) { b.owner = makeOwner(d); b.philosophy = makePhilosophy(d, b.owner); }
  if (!b.objectives || b.objectives.season !== d.calendar.season) b.objectives = buildObjectives(d);
  if (!b.vision || !b.vision.some((v) => v.status === 'active')) addVision(d);
}

/** League games played so far this season (the board judges nobody on pre-season). */
export const leaguePlayed = (d) => userRow(d).p;

/** Confidence at which the board issues an ultimatum: impatient owners act sooner. */
export const ultimatumAt = (d) => (d.board && d.board.owner ? clamp(33 - d.board.owner.patience, 14, 30) : 25);

export function boardMeeting(d) {
  const b = d.board;
  const lines = b.objectives.list.map((o) => { const st = objectiveStatus(d, o); return `• ${o.label}: ${STATUS_TEXT[st.status]} (${st.now})`; });
  const worst = b.objectives.list.map((o) => objectiveStatus(d, o).status).filter((s) => s === 'behind').length;
  pushInbox(d, {
    category: 'board', title: `Board meeting: ${worst ? `${worst} objective${worst === 1 ? '' : 's'} off track` : 'objectives on course'}`,
    body: `The board met to review the season so far (confidence ${b.confidence}/100).\n\n${lines.join('\n')}${worst ? '\n\nThe chairman expects to see improvement before the next meeting.' : ''}`,
  });
  if (worst >= 2) b.confidence = clamp(b.confidence - 2, 0, 100);
}
export const STATUS_TEXT = { on: 'on track', risk: 'at risk', behind: 'off track', met: 'achieved', exceeded: 'exceeded', missed: 'missed' };

/* ---------- end of season ---------- */

/** Grades everything but the league (the existing review scores that) and checks the vision. */
export function boardSeasonEnd(d, ctx) {
  const b = d.board;
  ensureBoard(d);
  const div = userDivision(d);
  const table = (ctx.tables && ctx.tables[div]) || [];
  const finalPos = table.findIndex((r) => r.clubId === d.userClubId) + 1;
  const trophy = finalPos === 1 || (cupActive(d) && d.cup.winnerId === d.userClubId);
  if (trophy) (b.trophies = b.trophies || []).push(d.calendar.season);
  const pat = b.owner ? b.owner.patience : 10;
  const missMult = 1.3 - pat / 30; // patient owners forgive more
  let delta = 0;
  const graded = b.objectives.list.map((o) => {
    const st = objectiveStatus(d, o, { atEnd: true, finalPos });
    if (o.kind !== 'league') delta += st.status === 'exceeded' ? o.weight * 2 : st.status === 'met' ? o.weight : -Math.round(o.weight * 2 * missMult);
    return { label: o.label, status: st.status, now: st.now };
  });
  const visionNotes = [];
  b.vision.filter((v) => v.status === 'active').forEach((v) => {
    const pr = visionProgress(d, v, { finalPos, trophy });
    if (pr.done) { v.status = 'achieved'; v.closed = d.calendar.season; delta += 6; visionNotes.push(`Vision achieved: ${v.label}.`); }
    else if (d.calendar.season >= v.deadline) { v.status = 'failed'; v.closed = d.calendar.season; delta -= Math.round(8 * missMult); visionNotes.push(`Vision failed: ${v.label}.`); }
  });
  delta = clamp(delta, -12, 10); // the league review already moved confidence: this is the rest of the picture
  const before = b.confidence;
  b.confidence = clamp(Math.round(b.confidence + delta), 0, 100);
  (b.reviews = b.reviews || []).push({ season: d.calendar.season, pos: finalPos, target: (b.objectives.list.find((o) => o.kind === 'league') || {}).targetPos, before, after: b.confidence, graded });
  if (b.reviews.length > 12) b.reviews.shift();
  b.vision = b.vision.filter((v) => v.status === 'active' || d.calendar.season - v.closed < 6);
  pushInbox(d, {
    category: 'board', title: `Board: club objectives ${delta >= 0 ? 'reviewed' : 'not met'}`,
    body: `${graded.filter((g) => !g.label.startsWith('League')).map((g) => `• ${g.label}: ${STATUS_TEXT[g.status]} (${g.now})`).join('\n')}${visionNotes.length ? `\n\n${visionNotes.join('\n')}` : ''}\n\nConfidence ${delta >= 0 ? 'rose' : 'fell'} by ${Math.abs(delta)} for these to ${b.confidence}/100.`,
  });
}

export function boardSeasonStart(d) {
  const b = d.board;
  if (b.owner && b.owner.since < d.calendar.season && br(d) < 0.04) takeover(d);
  // 1. A new season is a fresh start: the board gives a manager who survived the summer one last chance.
  if (b.confidence < 15) {
    b.confidence = 15;
    pushInbox(d, { category: 'board', title: 'The board gives you one last chance', body: `After last season the board came close to replacing you. They have decided to keep you, but confidence is at ${b.confidence}/100: a poor start will bring an ultimatum.` });
  }
  b.objectives = buildObjectives(d);
  b.requests = { season: d.calendar.season, used: {} };
  addVision(d);
  pushInbox(d, {
    category: 'board', title: `Season ${d.calendar.season} objectives from the board`,
    body: `${b.owner.name} and the board have set this season's objectives:\n\n${b.objectives.list.map((o) => `• ${o.label}`).join('\n')}\n\nLong-term vision:\n${b.vision.filter((v) => v.status === 'active').map((v) => `• ${v.label}`).join('\n')}`,
  });
}

function takeover(d) {
  const b = d.board;
  const old = b.owner;
  const owner = makeOwner(d, old.type);
  b.owner = owner;
  b.philosophy = makePhilosophy(d, owner);
  (b.vision || []).forEach((v) => { if (v.status === 'active') { v.status = 'dropped'; v.closed = d.calendar.season; } });
  addVision(d);
  b.confidence = Math.max(b.confidence, 55); // new owners give the manager a fresh start
  const club = getUserClub(d);
  let money = '';
  if (owner.wealth > old.wealth + 3) {
    const amt = round1k(M(owner.wealth * 60000));
    club.budget += amt; book(d, 'owner', amt);
    money = `\n\nThe new owners are putting ${formatMoney(amt)} into the club straight away.`;
  }
  pushInbox(d, {
    category: 'board', title: `Takeover! ${owner.name} buy the club`,
    body: `${old.name} (${old.type.toLowerCase()}) have sold ${club.name} to ${owner.name}, a ${owner.type.toLowerCase()}. ${OWNERS[owner.type].line}\n\nNew philosophy: ${b.philosophy.map((p) => PHILOSOPHIES[p].label).join('; ')}.${money}`,
  });
}

/* ---------- requests ---------- */

export const REQUESTS = {
  funds: { label: 'Ask for transfer funds', desc: 'The owner puts money into the club.', once: true },
  facility: { label: 'Ask the board to fund half of an upgrade', desc: 'The board pays 50% of one facility or academy upgrade.', once: true },
  targets: { label: 'Ask for a lower league target', desc: 'The board lowers expectations, but thinks less of you for asking.', once: true },
  time: { label: 'Ask for more time', desc: 'During an ultimatum: three more games to turn it around.', once: false },
  vision: { label: 'Ask to change a long-term goal', desc: 'Swap one vision goal for another. Costs confidence.', once: true },
};
export const fundsAmount = (d) => round1k(M((d.board.owner ? d.board.owner.wealth : 8) * 16000 * (1 + getUserClub(d).reputation / 100)));
const used = (d, k) => d.board.requests && d.board.requests.season === d.calendar.season && d.board.requests.used[k];

/** Whether a request can be made now, and the likely answer (shown to the player: the board is predictable). */
export function requestOutlook(d, kind) {
  const b = d.board;
  const conf = b.confidence;
  const o = b.owner || { wealth: 8, patience: 10 };
  if (REQUESTS[kind].once && used(d, kind)) return { can: false, text: 'Already asked this season.' };
  switch (kind) {
    case 'funds':
      if (o.wealth < 8) return { can: true, likely: false, text: `${o.name} doesn't have the money to invest.` };
      if (conf < 60) return { can: true, likely: false, text: 'Confidence must be 60 or more.' };
      return { can: true, likely: true, text: `About ${formatMoney(fundsAmount(d))}.` };
    case 'facility':
      if (o.wealth < 6) return { can: true, likely: false, text: 'The owner can\'t afford it.' };
      if (conf < 65) return { can: true, likely: false, text: 'Confidence must be 65 or more.' };
      return { can: true, likely: true, text: 'Pick an upgrade: the board pays half.' };
    case 'targets': {
      if (d.calendar.day > 60 || userRow(d).p > leagueGames(d) / 3) return { can: false, text: 'Only in the first third of the season.' };
      if (conf < 45) return { can: true, likely: false, text: 'Confidence must be 45 or more.' };
      return { can: true, likely: true, text: 'Target eased by two places. Confidence −6.' };
    }
    case 'time': {
      const u = d.manager && d.manager.ultimatum;
      if (!u) return { can: false, text: 'Only during an ultimatum.' };
      if (u.extended) return { can: false, text: 'You already have extra time.' };
      if (o.patience < 10 && conf < 15) return { can: true, likely: false, text: 'An impatient owner. It will take some convincing.' };
      return { can: true, likely: true, text: 'Three more games to meet the target.' };
    }
    case 'vision':
      if (conf < 55) return { can: true, likely: false, text: 'Confidence must be 55 or more.' };
      return { can: true, likely: true, text: 'Confidence −8.' };
    default: return { can: false, text: '' };
  }
}

export function makeRequest(d, kind, payload = {}) {
  const b = d.board;
  ensureBoard(d);
  const out = requestOutlook(d, kind);
  if (!out.can) return { ok: false, text: out.text };
  b.requests = b.requests && b.requests.season === d.calendar.season ? b.requests : { season: d.calendar.season, used: {} };
  const say = (title, body) => pushInbox(d, { category: 'board', title, body });
  if (!out.likely) {
    b.requests.used[kind] = true;
    b.confidence = clamp(b.confidence - 2, 0, 100);
    say(`Board request refused: ${REQUESTS[kind].label.toLowerCase().replace(/^ask (for|to|the board to) /, '')}`, `${b.owner.name}: "No. ${out.text}"\n\nAsking costs a little goodwill (confidence −2).`);
    return { ok: false, text: out.text };
  }
  const club = getUserClub(d);
  switch (kind) {
    case 'funds': {
      const amt = fundsAmount(d);
      club.budget += amt; book(d, 'owner', amt);
      b.requests.used.funds = true;
      say('Board approves transfer funds', `${b.owner.name} will put ${formatMoney(amt)} into the club for transfers.${b.owner.type === 'Investment group' ? ' They expect a return on it.' : ''}`);
      return { ok: true, text: `${formatMoney(amt)} added to the budget.` };
    }
    case 'facility': {
      const res = fundUpgrade(d, payload.facility);
      if (!res.ok) return res;
      b.requests.used.facility = true;
      say('Board funds an upgrade', res.text);
      return res;
    }
    case 'targets': {
      const lg = b.objectives.list.find((o) => o.kind === 'league');
      const n = clubsInDivision(d, userDivision(d)).length;
      lg.targetPos = Math.min(n, lg.targetPos + 2);
      lg.label = `League: finish ${ordinal(lg.targetPos)} or better (revised)`;
      b.target = { ...b.target, targetPos: lg.targetPos, text: `finish ${ordinal(lg.targetPos)} or better (revised)` };
      b.confidence = clamp(b.confidence - 6, 0, 100);
      b.requests.used.targets = true;
      say('Board revises the league target', `The board accepts a target of ${ordinal(lg.targetPos)} or better, but they expected more ambition (confidence −6).`);
      return { ok: true, text: `Target now ${ordinal(lg.targetPos)}.` };
    }
    case 'time': {
      const u = d.manager.ultimatum;
      u.games += 3; u.extended = true;
      say('Board grants more time', `The board will give you ${u.games - u.played} more games to win ${Math.max(0, u.needWins - u.wins)}. Don't waste them.`);
      return { ok: true, text: 'Three more games.' };
    }
    case 'vision': {
      const v = b.vision.find((x) => x.id === payload.visionId && x.status === 'active');
      if (!v) return { ok: false, text: 'Pick a goal to change.' };
      v.status = 'dropped'; v.closed = d.calendar.season;
      addVision(d, b.vision.filter((x) => x.status === 'active').length + 1, [v.kind]);
      b.confidence = clamp(b.confidence - 8, 0, 100);
      b.requests.used.vision = true;
      const nv = b.vision[b.vision.length - 1];
      say('Board changes the club vision', `The board drops "${v.label}"${nv && nv.status === 'active' && nv.id !== v.id ? ` and asks instead: ${nv.label}.` : '.'} (confidence −8)`);
      return { ok: true, text: 'Vision changed.' };
    }
    default: return { ok: false, text: '' };
  }
}

/** Upgrades the board can pay half of. */
export function upgradeOptions(d) {
  const out = [];
  Object.entries(FACILITIES).forEach(([k, def]) => {
    const lv = d.facilities[k];
    const cost = def.cost[lv];
    if (cost && !d.facilities.projects.some((p) => p.facility === k)) out.push({ id: k, label: `${def.label}: ${facilityLevel(d, k, lv + 1).name}`, cost });
  });
  const al = d.academy.level;
  if (ACADEMY_LEVELS[al].upgradeCost) out.push({ id: 'academy', label: `Academy: level ${al + 1} (${ACADEMY_LEVELS[al + 1].label})`, cost: ACADEMY_LEVELS[al].upgradeCost });
  return out;
}
function fundUpgrade(d, facility) {
  const opt = upgradeOptions(d).find((o) => o.id === facility);
  if (!opt) return { ok: false, text: 'That upgrade isn\'t available.' };
  const club = getUserClub(d);
  const half = round1k(opt.cost / 2);
  if (club.budget < opt.cost - half) return { ok: false, text: `We need ${formatMoney(opt.cost - half)} for our half.` };
  club.budget -= opt.cost - half;
  book(d, 'building', -(opt.cost - half));
  if (facility === 'academy') d.academy.level += 1;
  else {
    const def = FACILITIES[facility];
    const lv = d.facilities[facility];
    d.facilities.projects.push({ facility, toLevel: lv + 1, startDay: d.calendar.day, completeDay: d.calendar.day + def.buildDays });
  }
  return { ok: true, text: `${opt.label}. Total cost ${formatMoney(opt.cost)}: the board pays ${formatMoney(half)}, we pay ${formatMoney(opt.cost - half)}.` };
}
