// FM-Lite · game/systems/talks.js (2.26: talking to players, trust, promises, team meetings)
//
// Everything here is decided by rules (form, personality, trust, results), never dice, so the player can read a
// situation and predict the reaction. Nothing happens unless the manager talks to someone; the only automatic
// effects are promises coming due and "wants a word" notes from unhappy players.
import { pl } from '../plural.js';
import { persVal } from '../engine/tactics.js';
import { getSquad, getUserClub } from '../selectors.js';
import { clamp, formatMoney } from '../utils.js';
import { dressingRoom } from './career.js';
import { clubLeagueGames, pushInbox } from './scouting.js';

export const TALK = {
  COOLDOWN: 14, // days between talks with the same player
  MEETING_COOLDOWN: 14,
  PROMISE_GAMES: 8, // playing-time promises are judged over the next 8 league games
  CONTRACT_DAYS: 30, // a promised new contract must be offered within 30 days
  WORD_GAP: 30, // an unhappy player asks for a word at most once a month
};

export const trustOf = (p) => (typeof p.trust === 'number' ? p.trust : 50);
export const trustLabel = (t) => (t >= 80 ? 'Devoted' : t >= 62 ? 'Trusts you' : t >= 40 ? 'Neutral' : t >= 22 ? 'Doubtful' : 'No trust');
const bump = (p, morale, trust) => {
  p.morale = clamp(Math.round(p.morale + morale), 1, 100);
  p.trust = clamp(Math.round(trustOf(p) + trust), 0, 100);
};
const form = (p) => (p.ratingCount >= 3 ? p.avgRating : null);
/** Form is judged against the squad's: in a strong side even the weakest regular averages 6.8. */
function bar(s, p) {
  const rated = getSquad(s, p.clubId).filter((q) => q.ratingCount >= 3);
  const avg = rated.length ? rated.reduce((t, q) => t + q.avgRating, 0) / rated.length : 6.7;
  return { good: Math.max(6.9, avg + 0.2), poor: Math.min(6.5, avg - 0.25), fair: Math.max(6.75, avg) };
}
const isPro = (p) => persVal(p, 'prof') >= 14;
const isHothead = (p) => persVal(p, 'temp') <= 6;
const leagueFrom = (d, p) => clubLeagueGames(d, p.clubId);

/** Talks the manager can have with this player now, each with { id, label, hint, ok, why }. */
export function talkOptions(s, p) {
  const f = form(p);
  const c = p.contract || {};
  const finalYear = p.contractYears <= 1;
  const cooldown = p.lastTalk != null && s.calendar.day - p.lastTalk < TALK.COOLDOWN && p.lastTalkSeason === s.calendar.season;
  const ago = s.calendar.day - p.lastTalk; const wait = TALK.COOLDOWN - ago;
  const why = cooldown ? `You spoke to him ${ago <= 0 ? 'earlier today' : `${ago} ${pl(ago, 'days')} ago`}. Give it ${wait} more ${pl(wait, 'days')}.` : null;
  const hasPromise = !!p.promise;
  const b = bar(s, p);
  const games = leagueFrom(s, p);
  return [
    { id: 'praise', label: 'Praise his form', hint: f == null ? 'He has hardly played yet.' : f >= b.good ? 'He has earned it.' : f < b.poor ? 'He knows he has not played well: it will ring hollow.' : 'Fair, if not glowing.', ok: !cooldown && f != null },
    { id: 'criticise', label: 'Criticise his form', hint: f == null ? 'He has hardly played yet.' : f >= b.fair ? 'Unfair: he has been playing well.' : isPro(p) ? 'A professional: he should respond.' : isHothead(p) ? 'A hothead: he may sulk and stir up his friends.' : 'He will not enjoy it.', ok: !cooldown && f != null },
    { id: 'promiseRegular', label: 'Promise him regular football', hint: `Start at least 5 of the next ${TALK.PROMISE_GAMES} league games.${trustOf(p) < 30 ? ' He does not believe your promises any more.' : ''}`, ok: !cooldown && !hasPromise && games < 999 },
    { id: 'promiseRotation', label: 'Promise him a squad role', hint: `Play in at least 4 of the next ${TALK.PROMISE_GAMES} league games (starting or off the bench).`, ok: !cooldown && !hasPromise },
    { id: 'promiseContract', label: 'Promise him a new contract', hint: `Offer one he accepts within ${TALK.CONTRACT_DAYS} days. Until then he stops complaining.`, ok: !cooldown && !hasPromise && (c.status === 'demanding' || finalYear) && c.status !== 'transferRequest' },
    { id: 'reassure', label: 'Reassure him he is valued', hint: trustOf(p) >= 50 ? 'He trusts you: it should help.' : 'He doubts you: words alone will not do much.', ok: !cooldown && p.morale < 60 },
    { id: 'encourage', label: 'Encourage his development', hint: 'Young players respond to attention.', ok: !cooldown && p.age <= 21 },
  ].map((o) => ({ ...o, why: !o.ok ? why : null }));
}

/** Has a talk; returns { ok, text } and updates morale, trust and promises. */
export function talkTo(d, pid, kind, extra = {}) {
  const p = d.players[pid];
  if (!p || p.clubId !== d.userClubId) return { ok: false, text: 'He is not one of your players.' };
  const opt = talkOptions(d, p).find((o) => o.id === kind);
  if (!opt || !opt.ok) return { ok: false, text: (opt && opt.why) || 'Not possible right now.' };
  const f = form(p);
  const b = bar(d, p);
  let text = '';
  switch (kind) {
    case 'praise':
      if (f >= b.good) { bump(p, 7, 4); text = `${p.name} is delighted: "Thanks, boss. I'll keep it up."`; }
      else if (f < b.poor) { bump(p, 1, -3); text = `${p.name} looks unconvinced: he knows he hasn't played well.`; }
      else { bump(p, 4, 1); text = `${p.name} appreciates it.`; }
      break;
    case 'criticise':
      if (f >= b.fair) { bump(p, -8, -8); text = `${p.name} is stunned: "I've been one of our best players." He feels you are being unfair.`; }
      else if (isPro(p)) { bump(p, 2, 2); text = `${p.name} takes it on board: "You're right. I'll show you."`; }
      else if (isHothead(p)) {
        bump(p, -10, -8);
        text = `${p.name} storms out. He won't forget this.`;
        // A hothead complains to his friends.
        const room = dressingRoom(d, d.userClubId);
        const g = room.groups.find((x) => x.key !== 'others' && x.members.some((m) => m.id === p.id));
        if (g) { g.members.forEach((m) => { if (m.id !== p.id) d.players[m.id].morale = clamp(d.players[m.id].morale - 2, 1, 100); }); text += ` His friends in the ${g.label.toLowerCase()} take his side.`; }
      } else { bump(p, -4, -2); text = `${p.name} accepts it, but he's not happy.`; }
      break;
    case 'promiseRegular': case 'promiseRotation': {
      const believes = trustOf(p) >= 30;
      p.promise = { kind: kind === 'promiseRegular' ? 'regular' : 'rotation', made: d.calendar.day, season: d.calendar.season, fromGames: leagueFrom(d, p), starts0: p.stats.starts || 0, apps0: p.stats.lapps || 0 };
      bump(p, believes ? 6 : 1, believes ? 2 : 0);
      text = believes ? `${p.name} is pleased: "I won't let you down." He'll judge you on the next ${TALK.PROMISE_GAMES} league games.` : `${p.name} shrugs: "We'll see." You've broken promises before.`;
      break;
    }
    case 'promiseContract':
      p.promise = { kind: 'contract', made: d.calendar.day, season: d.calendar.season, due: d.calendar.day + TALK.CONTRACT_DAYS, years0: p.contractYears, wage0: p.wage };
      if (p.contract) { p.contract.unhappyWeeks = 0; if (p.contract.status === 'demanding') p.contract.status = 'promised'; }
      bump(p, trustOf(p) >= 30 ? 5 : 1, 1);
      text = `${p.name} will wait: "Sort it out within a month and we're fine."`;
      break;
    case 'reassure':
      if (trustOf(p) >= 50) { bump(p, 5, 2); text = `${p.name} feels better for the chat.`; }
      else { bump(p, 1, 0); text = `${p.name} listens, but he needs to see it, not hear it.`; }
      break;
    case 'encourage':
      bump(p, persVal(p, 'amb') >= 15 && f >= 7 ? 2 : 4, 3);
      text = persVal(p, 'amb') >= 15 && f >= 7 ? `${p.name} nods: he already thinks he's ready for more.` : `${p.name} is grateful for the attention.`;
      break;
    default: return { ok: false, text: '' };
  }
  p.lastTalk = d.calendar.day; p.lastTalkSeason = d.calendar.season;
  p.talkLog = [{ day: d.calendar.day, season: d.calendar.season, kind, text }, ...(p.talkLog || [])].slice(0, 6);
  return { ok: true, text };
}

/** Progress of a promise: { done, kept, text }. */
export function promiseProgress(s, p) {
  const pr = p.promise;
  if (!pr) return null;
  if (pr.kind === 'contract') {
    const left = pr.due - s.calendar.day;
    return { done: false, text: `New contract within ${Math.max(0, left)} day${left === 1 ? '' : 's'}` };
  }
  const played = Math.max(0, leagueFrom(s, p) - pr.fromGames);
  const starts = (p.stats.starts || 0) - pr.starts0;
  const apps = (p.stats.lapps || 0) - pr.apps0;
  const need = pr.kind === 'regular' ? 5 : 4;
  const have = pr.kind === 'regular' ? starts : apps;
  return { done: played >= TALK.PROMISE_GAMES, kept: have >= need, text: `${pr.kind === 'regular' ? 'Starts' : 'Games'} ${have}/${need} with ${Math.max(0, TALK.PROMISE_GAMES - played)} league games left`, have, need, played };
}

/** Daily: promises coming due. */
export function checkPromises(d) {
  getSquad(d, d.userClubId).forEach((p) => {
    const pr = p.promise;
    if (!pr) return;
    if (pr.season !== d.calendar.season && pr.kind !== 'contract') { delete p.promise; return; } // a new season wipes the slate
    if (pr.kind === 'contract') {
      if (p.contractYears > pr.years0 || p.wage > pr.wage0) { delete p.promise; bump(p, 4, 8); return; } // a new deal: kept
      if (d.calendar.day >= pr.due) { breakPromise(d, p, `you promised him a new contract and never offered one`); }
      return;
    }
    const pg = promiseProgress(d, p);
    if (pg.kept && pg.have >= pg.need) { delete p.promise; bump(p, 6, 10); pushInbox(d, { category: 'contract', title: `${p.name}: promise kept`, body: `${p.name} has had the football you promised him. He trusts you more now.` }); return; }
    if (pg.done) breakPromise(d, p, pr.kind === 'regular' ? 'you promised him regular starts' : 'you promised him a squad role');
  });
}
function breakPromise(d, p, what) {
  delete p.promise;
  bump(p, -15, -20);
  const leaves = persVal(p, 'amb') >= 13 || trustOf(p) < 25;
  if (leaves && p.contract && p.contract.status !== 'transferRequest') p.contract.status = 'transferRequest';
  else if (p.contract && p.contract.status === 'promised') p.contract.status = 'demanding';
  pushInbox(d, { category: 'contract', title: `${p.name}: promise broken`, body: `${p.name} feels let down: ${what}.${leaves ? ' He has handed in a transfer request.' : ' His trust in you has taken a big hit.'}` });
}

/** Weekly: unhappy players ask for a word (a note only: no effect unless you act). */
export function wantsAWord(d) {
  const club = getUserClub(d);
  const cand = getSquad(d, club.id).filter((p) => p.morale < 40 && !p.loanIn && (p.contract || {}).status !== 'transferRequest'
    && (p.lastWord == null || p.lastWordSeason !== d.calendar.season || d.calendar.day - p.lastWord >= TALK.WORD_GAP)
    // 3.0.5: he has just complained about playing time; no second note saying the same thing
    && !(p.ptNotice && p.ptNotice.season === d.calendar.season && d.calendar.day - p.ptNotice.day < 21))
    .sort((a, b) => a.morale - b.morale)[0];
  if (!cand) return;
  cand.lastWord = d.calendar.day; cand.lastWordSeason = d.calendar.season;
  const reason = (cand.stats.starts || 0) < clubLeagueGames(d, club.id) * 0.3 && cand.ovr >= 55 ? 'is frustrated about his lack of football'
    : (cand.contract || {}).status === 'demanding' ? 'wants to talk about his contract'
      : form(cand) != null && form(cand) < 6.4 ? 'is low on confidence after a poor run' : 'is unhappy and would like a chat';
  pushInbox(d, { id: `msg_word_${d.calendar.season}_${d.calendar.day}_${cand.id}`, category: 'contract', title: `${cand.name} wants a word`, body: `${cand.name} ${reason}. Talk to him from his profile or the Dressing Room page.`, ref: { playerId: cand.id } });
}

/* ---------- team meetings ---------- */

function lastResults(s, n = 5) {
  return s.fixtures.filter((f) => f.result && f.competition !== 'cup' && (f.homeId === s.userClubId || f.awayId === s.userClubId))
    .sort((a, b) => b.day - a.day).slice(0, n)
    .map((f) => { const us = f.homeId === s.userClubId ? f.result.home : f.result.away; const th = f.homeId === s.userClubId ? f.result.away : f.result.home; return us > th ? 'W' : us < th ? 'L' : 'D'; });
}
export function meetingOptions(s) {
  const r = lastResults(s);
  const wins = r.filter((x) => x === 'W').length;
  const losses = r.filter((x) => x === 'L').length;
  const room = dressingRoom(s, s.userClubId);
  const last = s.talks && s.talks.lastMeeting;
  const cooldown = last && last.season === s.calendar.season && s.calendar.day - last.day < TALK.MEETING_COOLDOWN;
  const why = cooldown ? `The last meeting was ${s.calendar.day - last.day <= 0 ? 'earlier today' : `${s.calendar.day - last.day} ${pl(s.calendar.day - last.day, 'days')} ago`}.` : null;
  return {
    form: r.join(''),
    options: [
      { id: 'praise', label: 'Praise the team', hint: r.length < 3 ? 'Too early to judge.' : wins >= 3 || (losses === 0 && r.length >= 4) ? 'They have earned it.' : 'Results don\'t back it up: the leaders won\'t buy it.', ok: !cooldown && r.length >= 3 },
      { id: 'demand', label: 'Demand more', hint: r.length < 3 ? 'Too early to judge.' : wins <= 1 ? 'Fair after this run. Professionals respond; hotheads bristle.' : 'Unfair after decent results.', ok: !cooldown && r.length >= 3 },
      { id: 'calm', label: 'Calm everyone down', hint: 'Low spirits lift; the very high come down a touch.', ok: !cooldown },
      { id: 'unity', label: 'Call for unity', hint: room.avg < 48 ? 'The mood is poor: the leaders can help pull it together.' : 'Not much to fix right now.', ok: !cooldown },
    ].map((o) => ({ ...o, why: !o.ok ? why : null })),
  };
}
export function teamMeeting(d, kind) {
  const m = meetingOptions(d);
  const o = m.options.find((x) => x.id === kind);
  if (!o || !o.ok) return { ok: false, text: (o && o.why) || 'Not possible right now.' };
  const squad = getSquad(d, d.userClubId);
  const r = lastResults(d);
  const wins = r.filter((x) => x === 'W').length;
  const losses = r.filter((x) => x === 'L').length;
  const room = dressingRoom(d, d.userClubId);
  const leaders = new Set(room.leaders.map((x) => x.p.id));
  let text = '';
  if (kind === 'praise') {
    const earned = wins >= 3 || (losses === 0 && r.length >= 4);
    squad.forEach((p) => bump(p, earned ? 4 : 1, earned ? 1 : (leaders.has(p.id) ? -2 : 0)));
    text = earned ? 'The squad lap it up. Spirits are high.' : 'Polite nods. The senior players know results haven\'t been good enough.';
  } else if (kind === 'demand') {
    const fair = wins <= 1;
    squad.forEach((p) => {
      if (!fair) bump(p, -3, -2);
      else if (isPro(p)) bump(p, 3, 1);
      else if (isHothead(p)) bump(p, -4, -2);
      else bump(p, 1, 0);
    });
    text = fair ? 'The professionals nod; a few hotheads bristle. They know it hasn\'t been good enough.' : 'They feel it\'s unfair after decent results.';
  } else if (kind === 'calm') {
    // Low spirits lift towards 60; only the very high come down a touch.
    squad.forEach((p) => { if (p.morale < 60) p.morale = clamp(Math.round(p.morale + (60 - p.morale) * 0.3), 1, 100); else if (p.morale > 88) p.morale = Math.round(p.morale - (p.morale - 88) * 0.5); });
    text = 'The mood settles: the low ones lift, and nobody gets carried away.';
  } else if (kind === 'unity') {
    const poor = room.avg < 48;
    const leaderTrust = room.leaders.reduce((t, x) => t + trustOf(x.p), 0) / Math.max(1, room.leaders.length);
    const works = poor && leaderTrust >= 45;
    squad.forEach((p) => bump(p, works ? 5 : poor ? 1 : 0, leaders.has(p.id) && works ? 2 : 0));
    text = works ? 'The leaders back you and the squad comes together.' : poor ? 'The leaders don\'t trust you enough to carry the message.' : 'There was nothing much to fix.';
  }
  d.talks = d.talks || {};
  d.talks.lastMeeting = { day: d.calendar.day, season: d.calendar.season, kind, text };
  return { ok: true, text };
}

/** Players worth talking to now: unhappy, asked for a word, or with a promise running. */
export function needsAWord(s) {
  return getSquad(s, s.userClubId).filter((p) => p.morale < 45 || p.promise || (p.contract || {}).status === 'demanding')
    .sort((a, b) => a.morale - b.morale);
}
export { formatMoney };
