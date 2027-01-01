// FM-Lite · game/systems/fans.js (2.28: supporters, rivalries that build, the media)
//
//  • Fan views: what supporters think of results, transfers, style, rivals, the board and ticket prices.
//    The overall figure is the existing fan mood (board.fanMood, which drives ticket demand) shown as 0–100.
//  • Fan favourites: long-serving, homegrown or prolific players. Selling one hurts; selling him to a rival hurts more.
//    Statement signings excite them.
//  • Rivalries: heat with every club, built by derbies, heated games, cup knockouts, title races and transfers
//    between the clubs; it cools a little each summer. Results against hot rivals move fan mood.
//  • Media: a relationship built by how you handle press conferences, and weekly headlines whose tone follows it.
//  • Fan forums: when fans turn, meet them.
import { M } from '../moneyScale.js';
import { DIVISION_NAMES, TICKET_PRICES } from '../config.js';
import { computeTable, getSquad, getUserClub, userDivision } from '../selectors.js';
import { clamp, formatMoney, ordinal } from '../utils.js';

export const RIVALRY_LEVELS = [[14, 'Bitter', 'text-rose-300'], [8, 'Rivalry', 'text-orange-300'], [4, 'Tension', 'text-amber-300'], [0, 'Respect', 'text-slate-400']];
export const rivalryLevel = (heat) => RIVALRY_LEVELS.find(([min]) => heat >= min);
const FAN_MIN = -0.15;
const FAN_MAX = 0.25;

/** Called lazily: the club's fixed derby rival starts hot. */
export function ensureFans(d) {
  if (!d.fans) d.fans = { rivalries: {}, reactions: [] };
  if (!d.media) d.media = { rel: 0, headlines: [] };
  const user = getUserClub(d);
  if (user && user.rival && d.clubs[user.rival] && !d.fans.rivalries[user.rival]) d.fans.rivalries[user.rival] = { heat: 10, history: [{ season: d.calendar.season, why: 'Local derby' }] };
  return d.fans;
}
export const heatOf = (s, clubId) => (s.fans && s.fans.rivalries[clubId] ? s.fans.rivalries[clubId].heat : 0);
const fanMoodTo = (d, delta) => { d.board.fanMood = clamp(Math.round((d.board.fanMood + delta) * 1000) / 1000, FAN_MIN, FAN_MAX); };
export const bumpFanMood = fanMoodTo; // 2.30

/** Fan mood as 0–100 for display. */
export const fanScore = (s) => clamp(Math.round(50 + ((s.board && s.board.fanMood) || 0) * 200), 0, 100);
export const fanLabel = (v) => (v >= 80 ? 'Ecstatic' : v >= 65 ? 'Happy' : v >= 45 ? 'Content' : v >= 30 ? 'Restless' : 'Angry');

function addHeat(d, clubId, n, why) {
  if (!clubId || clubId === d.userClubId || !d.clubs[clubId]) return;
  ensureFans(d);
  const r = d.fans.rivalries[clubId] || (d.fans.rivalries[clubId] = { heat: 0, history: [] });
  const before = rivalryLevel(r.heat)[1];
  r.heat = Math.round((r.heat + n) * 10) / 10;
  r.history = [{ season: d.calendar.season, why }, ...r.history].slice(0, 6);
  const after = rivalryLevel(r.heat)[1];
  if (after !== before && r.heat > 4 && ['Rivalry', 'Bitter'].includes(after)) {
    d.media.headlines = [{ season: d.calendar.season, day: d.calendar.day, text: `${after === 'Bitter' ? 'Bad blood' : 'A rivalry is born'}: ${getUserClub(d).name} and ${d.clubs[clubId].name} (${why.toLowerCase()})`, tone: 'neutral' }, ...d.media.headlines].slice(0, 12);
  }
}

/* ---------- fan favourites ---------- */

export function favouriteScore(s, p) {
  const rec = (s.modules && s.modules.records && s.modules.records.allTime && s.modules.records.allTime[p.id]) || null;
  const apps = rec ? rec.apps : 0;
  const goals = rec ? rec.goals : 0;
  const motm = rec ? rec.motm : 0;
  const seasons = rec ? rec.last - rec.first + 1 : 0;
  return apps * 0.5 + goals * 1.5 + motm * 2 + (p.homegrown ? 15 : 0) + seasons * 3;
}
/** Up to three fan favourites in the user's squad. */
export function fanFavourites(s) {
  return getSquad(s, s.userClubId).map((p) => ({ p, score: favouriteScore(s, p) })).filter((x) => x.score >= 25)
    .sort((a, b) => b.score - a.score).slice(0, 3);
}

/* ---------- transfers ---------- */

const teamLevel = (s) => { const top = getSquad(s, s.userClubId).map((p) => p.ovr).sort((a, b) => b - a).slice(0, 16); return top.length ? top.reduce((a, b) => a + b, 0) / top.length : 60; };
function react(d, delta, title, body) {
  fanMoodTo(d, delta);
  ensureFans(d);
  d.fans.reactions = [{ season: d.calendar.season, day: d.calendar.day, delta, title, body }, ...d.fans.reactions].slice(0, 20);
}
/** Called from transferPlayer before the player moves. Returns inbox text (or null) for the caller to post. */
export function transferReaction(d, p, toClubId, fee) {
  ensureFans(d);
  const from = p.clubId;
  if (from !== d.userClubId && toClubId !== d.userClubId) return null;
  const other = from === d.userClubId ? toClubId : from;
  const rival = other && (heatOf(d, other) >= 8 || getUserClub(d).rival === other);
  if (from === d.userClubId) {
    const favs = fanFavourites(d).map((x) => x.p.id);
    const fav = favs.includes(p.id);
    const star = p.ovr >= teamLevel(d) + 2;
    let delta = fav ? -0.06 : star ? -0.02 : 0;
    if (rival) delta = delta * 1.5 - 0.04;
    if (fee >= (p.value || 0) * 2.5 && fee > 0) delta += 0.02; // the fee softens it
    if (other) addHeat(d, other, fav ? 2 : 1, fav ? `${p.name} sold to them` : 'A transfer between the clubs');
    if (delta > -0.015) return null;
    const club = other ? d.clubs[other].name : 'a new club';
    react(d, delta, `Fans react: ${p.name} sold`, rival
      ? `Supporters are furious that ${p.name} has gone to ${club}, of all clubs.${fav ? ' He was one of their favourites.' : ''} "Unforgivable," reads one banner.`
      : fav ? `${p.name} was a fan favourite, and supporters are upset to see him leave for ${club}.${delta > -0.05 ? ' The fee helps.' : ''}` : `Fans are disappointed to lose one of the better players in the squad.`);
    return { title: `Fans react: ${p.name} sold`, body: d.fans.reactions[0].body };
  }
  // A signing.
  const gap = p.ovr - teamLevel(d);
  let delta = gap >= 4 ? 0.05 : gap >= 1 ? 0.02 : 0;
  if (rival) { delta += 0.02; addHeat(d, other, 1, `${p.name} signed from them`); }
  if (p.age >= 33 && fee > M(1000000)) delta -= 0.01;
  // A fan-forum promise of a signing is kept by a good one.
  if (d.fans.forum && d.fans.forum.promise && gap >= -1) { delta += 0.05; d.fans.forum.promise = null; d.fans.forum.kept = d.calendar.day; }
  if (delta < 0.015) return null;
  react(d, delta, `Fans react: ${p.name} signs`, gap >= 4 ? `A statement signing! Supporters are buzzing about ${p.name}'s arrival${rival ? `, especially from ${d.clubs[other].name}` : ''}.` : `Supporters welcome ${p.name}${rival ? `, and enjoy taking him from ${d.clubs[other].name}` : ''}.`);
  return { title: `Fans react: ${p.name} signs`, body: d.fans.reactions[0].body };
}

/* ---------- matches and seasons ---------- */

/** After a user match: rivalry heat, and fans' reaction to results against hot rivals (the derby has its own). */
export function rivalryAfterMatch(d, match, ctx = {}) {
  ensureFans(d);
  const us = match.homeId === d.userClubId ? 'home' : match.awayId === d.userClubId ? 'away' : null;
  if (!us) return;
  const them = us === 'home' ? 'away' : 'home';
  const oppId = us === 'home' ? match.awayId : match.homeId;
  const user = getUserClub(d);
  const derby = user.rival === oppId;
  const gf = match.score[us];
  const ga = match.score[them];
  const reds = ((match.stats && match.stats.reds) ? match.stats.reds.home + match.stats.reds.away : 0);
  if (derby) addHeat(d, oppId, 1, 'Another derby');
  if (reds) addHeat(d, oppId, Math.min(2, reds), reds > 1 ? 'A bad-tempered game' : 'A red card');
  if (Math.abs(gf - ga) >= 3) addHeat(d, oppId, 1, gf > ga ? 'A thrashing they won\'t forget' : 'A humiliating defeat');
  const late = (match.goals || []).filter((g) => g.minute >= 85);
  if (late.length && Math.abs(gf - ga) <= 1 && gf !== ga) addHeat(d, oppId, 1, 'A late winner');
  if (match.knockout && (match.winner || gf !== ga)) addHeat(d, oppId, 2, 'A cup knockout');
  const heat = heatOf(d, oppId);
  if (!derby && heat >= 8 && gf !== ga) fanMoodTo(d, (gf > ga ? 0.02 : -0.02) * Math.min(1.5, heat / 10));
}

/** End of season: title and promotion races add heat; everything cools a little. */
export function rivalrySeasonEnd(d, ctx) {
  ensureFans(d);
  const div = userDivision(d);
  const table = (ctx && ctx.tables && ctx.tables[div]) || [];
  const me = table.find((r) => r.clubId === d.userClubId);
  const pos = table.findIndex((r) => r.clubId === d.userClubId);
  if (me && pos >= 0 && pos < 4) table.slice(0, 4).forEach((r) => { if (r.clubId !== d.userClubId && Math.abs(r.pts - me.pts) <= 3) addHeat(d, r.clubId, 3, `A tight race in the ${DIVISION_NAMES[div]}`); });
  Object.entries(d.fans.rivalries).forEach(([id, r]) => {
    const fixed = getUserClub(d).rival === id;
    r.heat = Math.round(r.heat * 0.75 * 10) / 10;
    if (fixed) r.heat = Math.max(r.heat, 8); // the derby never goes cold
    if (r.heat < 1 && !fixed) delete d.fans.rivalries[id];
  });
}

/* ---------- views ---------- */

function lastResults(s, filter = () => true, n = 6) {
  return s.fixtures.filter((f) => f.result && (f.homeId === s.userClubId || f.awayId === s.userClubId) && filter(f))
    .sort((a, b) => b.day - a.day).slice(0, n)
    .map((f) => { const us = f.homeId === s.userClubId ? f.result.home : f.result.away; const th = f.homeId === s.userClubId ? f.result.away : f.result.home; return us > th ? 'W' : us < th ? 'L' : 'D'; });
}
/** What fans think, area by area: [{ key, label, value 0–100, text }]. */
export function fanViews(s) {
  const out = [];
  const table = computeTable(s);
  const pos = table.findIndex((r) => r.clubId === s.userClubId) + 1;
  const row = table[pos - 1] || { p: 0, gf: 0 };
  const target = s.board && s.board.objectives ? (s.board.objectives.list.find((o) => o.kind === 'league') || {}).targetPos : null;
  if (row.p >= 3 && target) {
    const v = clamp(Math.round(60 + (target - pos) * 8), 5, 98);
    out.push({ key: 'results', label: 'Results', value: v, text: `${ordinal(pos)} in the table; they hoped for ${ordinal(target)} or better.` });
  } else out.push({ key: 'results', label: 'Results', value: 55, text: 'Too early to judge.' });
  const thisSeason = ((s.fans && s.fans.reactions) || []).filter((r) => r.season === s.calendar.season);
  const tr = thisSeason.reduce((t, r) => t + r.delta, 0);
  out.push({ key: 'transfers', label: 'Transfers', value: clamp(Math.round(55 + tr * 400), 5, 98), text: thisSeason.length ? `${thisSeason.length} deal${thisSeason.length === 1 ? '' : 's'} they had strong feelings about.` : 'Nothing to get excited or angry about yet.' });
  const avgGf = table.length ? table.reduce((t, r) => t + (r.p ? r.gf / r.p : 0), 0) / table.length : 1.3;
  const myGf = row.p ? row.gf / row.p : 0;
  const attackingClub = s.board && (s.board.philosophy || []).includes('attack');
  const style = row.p >= 3 ? clamp(Math.round(55 + (myGf / Math.max(0.5, avgGf) - 1) * (attackingClub ? 110 : 70)), 5, 98) : 55;
  out.push({ key: 'style', label: 'Entertainment', value: style, text: row.p >= 3 ? `${myGf.toFixed(1)} goals a game (league average ${avgGf.toFixed(1)})${attackingClub ? '; this club expects attacking football' : ''}.` : 'Too early to judge.' });
  const hot = Object.entries((s.fans && s.fans.rivalries) || {}).filter(([, r]) => r.heat >= 8).map(([id]) => id);
  const rv = lastResults(s, (f) => hot.includes(f.homeId) || hot.includes(f.awayId), 20);
  const w = rv.filter((x) => x === 'W').length; const l = rv.filter((x) => x === 'L').length;
  out.push({ key: 'rivals', label: 'Against rivals', value: rv.length ? clamp(55 + (w - l) * 12, 5, 98) : 55, text: rv.length ? `${w} won, ${rv.length - w - l} drawn, ${l} lost against your big rivals this season.` : 'No games against your big rivals yet this season.' });
  const conf = s.board ? s.board.confidence : 60;
  const ownerBonus = s.board && s.board.owner && s.board.owner.type === "Supporters' trust" ? 10 : 0;
  out.push({ key: 'board', label: 'The board', value: clamp(Math.round(45 + (conf - 50) * 0.5 + ownerBonus), 5, 98), text: s.board && s.board.owner ? `${s.board.owner.name} (${s.board.owner.type.toLowerCase()}).` : 'The board.' });
  const price = (s.facilities && s.facilities.ticketPrice) || 'Normal';
  out.push({ key: 'tickets', label: 'Ticket prices', value: { Low: 78, Normal: 58, High: 28 }[price] || 58, text: `${price} (€${(TICKET_PRICES[price] || TICKET_PRICES.Normal).price} a ticket).` });
  return out;
}

/* ---------- media ---------- */

const TONE_REL = { Witty: 2, Gracious: 2, Honest: 2, Accountable: 2, Humble: 2, Diplomatic: 2, Calm: 1, Respectful: 1, Professional: 1, Measured: 1, Composed: 1, Grounded: 1, Positive: 1, Proud: 1, Relaxed: 1, Evasive: -1, Coy: -1, Defensive: -1, Blunt: -1, Critical: -1, Shrug: -2, Analytical: 1, Careful: 1, Inspiring: 1, Tactical: 1, Guarded: -1, Backtrack: -1, Cold: -1, Provocative: -1 }; // 3.1: new tones
export function mediaAfterAnswer(d, tone) {
  ensureFans(d);
  d.media.rel = clamp(d.media.rel + (TONE_REL[tone] || 0), -50, 50);
}
export function mediaSkipped(d, phase) {
  ensureFans(d);
  d.media.rel = clamp(d.media.rel - (phase === 'post' ? 3 : 2), -50, 50);
}
export const mediaLabel = (r) => (r >= 25 ? 'Friendly' : r >= 8 ? 'Positive' : r > -8 ? 'Neutral' : r > -25 ? 'Critical' : 'Hostile');

/** Weekly: one headline about the club, picked by the situation; its tone follows the media relationship. */
export function weeklyHeadline(d) {
  ensureFans(d);
  const club = getUserClub(d);
  const poss = (n) => (n.endsWith('s') ? `${n}'` : `${n}'s`);
  const mgr = `${poss(club.name)} manager`; // the user manager has no name in this game
  const rel = d.media.rel;
  const kind = rel >= 15 ? 'kind' : rel <= -15 ? 'harsh' : 'plain';
  const pick3 = (kindTxt, plainTxt, harshTxt) => (kind === 'kind' ? kindTxt : kind === 'harsh' ? harshTxt : plainTxt);
  const r = lastResults(d, (f) => !f.competition, 6);
  const streakW = r.findIndex((x) => x !== 'W'); const wins = streakW === -1 ? r.length : streakW;
  const streakL = r.findIndex((x) => x !== 'L'); const losses = streakL === -1 ? r.length : streakL;
  const table = computeTable(d);
  const pos = table.findIndex((x) => x.clubId === d.userClubId) + 1;
  const played = (table[pos - 1] || {}).p || 0;
  const next = d.fixtures.filter((f) => !f.result && (f.homeId === d.userClubId || f.awayId === d.userClubId) && f.day >= d.calendar.day && f.day - d.calendar.day <= 7).sort((a, b) => a.day - b.day)[0];
  const nextOpp = next ? (next.homeId === d.userClubId ? next.awayId : next.homeId) : null;
  const lastReaction = ((d.fans.reactions || [])[0]);
  let text; let tone;
  if (d.manager && d.manager.ultimatum) { text = pick3(`Board backs ${mgr} to turn it round`, `${mgr} fighting for his job`, `${mgr} on the brink: are his days numbered?`); tone = 'bad'; }
  else if (losses >= 3) { text = pick3(`${club.name} hit a rough patch, but stay calm`, `${losses} defeats in a row for ${club.name}`, `Crisis at ${club.name} as the losses pile up`); tone = 'bad'; }
  else if (nextOpp && heatOf(d, nextOpp) >= 8) { const lv = rivalryLevel(heatOf(d, nextOpp))[1]; text = `${lv === 'Bitter' ? 'Bad blood' : 'Rivalry renewed'}: ${club.name} face ${d.clubs[nextOpp].name} this week`; tone = 'neutral'; }
  else if (lastReaction && lastReaction.season === d.calendar.season && d.calendar.day - lastReaction.day <= 7) { text = lastReaction.title.replace('Fans react: ', '') + (lastReaction.delta > 0 ? ': fans thrilled' : ': supporters unhappy'); tone = lastReaction.delta > 0 ? 'good' : 'bad'; }
  else if (played >= 6 && pos === 1) { text = pick3(`Brilliant ${club.name} set the pace`, `${club.name} top of the ${DIVISION_NAMES[userDivision(d)]}`, `${club.name} top, but can they last?`); tone = 'good'; }
  else if (wins >= 3) { text = pick3(`${club.name} are flying`, `${wins} wins in a row for ${club.name}`, `${club.name} on a run: luck or judgement?`); tone = 'good'; }
  else if (d.board && d.board.confidence < 35) { text = pick3(`${mgr} asks for patience`, `Pressure grows on ${mgr}`, `Board losing faith in ${mgr}`); tone = 'bad'; }
  else {
    // Quiet weeks: rotate features so the back pages don't repeat themselves.
    const squad = getSquad(d, d.userClubId);
    const scorer = squad.slice().sort((a, b) => (b.stats.goals || 0) - (a.stats.goals || 0))[0];
    const fav = fanFavourites(d)[0];
    const kid = d.academy && d.academy.prospects ? d.academy.prospects.slice().sort((a, b) => b.potential - a.potential)[0] : null;
    const opts = [
      next && nextOpp ? `Preview: ${club.name} v ${d.clubs[nextOpp].name}` : null,
      scorer && scorer.stats.goals >= 3 ? `${scorer.name}: "${scorer.stats.goals} goals and I want more"` : null,
      fav ? `Interview: ${fav.p.name} on life at ${club.name}` : null,
      kid ? `One to watch: ${poss(club.name)} academy talent ${kid.name}` : null,
      `${club.name} boss: "We take it one game at a time"`,
    ].filter(Boolean);
    text = opts[Math.floor(d.calendar.day / 7) % opts.length]; tone = 'neutral';
  }
  d.media.headlines = [{ season: d.calendar.season, day: d.calendar.day, text, tone }, ...d.media.headlines.filter((h) => h.text !== text || h.season !== d.calendar.season)].slice(0, 12);
}

/* ---------- fan forum ---------- */

export const FORUM_OPTIONS = [
  { id: 'listen', label: 'Listen to their concerns', hint: 'A small lift: fans like being heard.' },
  { id: 'promise', label: 'Promise a signing within a month', hint: 'A big lift if you sign someone good; a big drop if you don\'t.' },
  { id: 'defend', label: 'Defend the club\'s direction', hint: 'The board likes it; the fans less so.' },
];
/** Weekly: when fans turn (score below 38), a forum is offered, at most every 60 days. Returns a message or null. */
export function maybeFanForum(d) {
  ensureFans(d);
  const f = d.fans.forum || (d.fans.forum = {});
  if (f.promise && d.calendar.day >= f.promise.due) {
    f.promise = null; fanMoodTo(d, -0.06);
    return { title: 'Fans feel let down', body: 'You promised supporters a signing at the fan forum, and none came. They haven\'t forgotten.' };
  }
  if (fanScore(d) >= 38 || (f.last != null && f.lastSeason === d.calendar.season && d.calendar.day - f.last < 60)) return null;
  f.last = d.calendar.day; f.lastSeason = d.calendar.season;
  return { forum: true, title: 'Supporters ask for a fan forum', body: `Fan mood has fallen to ${fanScore(d)}/100 (${fanLabel(fanScore(d)).toLowerCase()}). Supporters' groups want to meet you. What will you tell them?` };
}
export function answerForum(d, choice) {
  ensureFans(d);
  const f = d.fans.forum || (d.fans.forum = {});
  if (choice === 'listen') { fanMoodTo(d, 0.02); return 'Supporters appreciated being heard.'; }
  if (choice === 'promise') { f.promise = { due: d.calendar.day + 30 }; fanMoodTo(d, 0.01); return 'Supporters will hold you to it: a good signing within 30 days.'; }
  if (choice === 'defend') { fanMoodTo(d, -0.02); if (d.board) d.board.confidence = clamp(d.board.confidence + 2, 0, 100); return 'The board liked your loyalty; the fans were less impressed.'; }
  return '';
}
export { formatMoney };
