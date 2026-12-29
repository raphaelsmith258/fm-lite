// FM-Lite · ui/match/commentary.js — the two-person TV commentary (2.49). See ARCHITECTURE.md.
// Lines react to the match situation (equaliser, late winner, hat-trick, derby, against the run of play...).
// Picks are made with a hash of the match and event, never the game's random numbers, so results never change.

export const COMMENTATORS = { pbp: 'Tom Archer', co: 'Sipho Dlamini' }; // fictional broadcast team

const hash = (str) => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};
const pickFrom = (seed, list) => list[hash(seed) % list.length];
const chance = (seed, p) => (hash(`${seed}~`) % 1000) / 1000 < p;

/** What the match looks like up to and including event `e`. */
function situation(match, events, e) {
  const score = { home: 0, away: 0 };
  const xg = { home: 0, away: 0 };
  const goalsBy = {};
  const reds = { home: 0, away: 0 };
  let derby = false;
  events.forEach((x) => {
    if (x.id > e.id) return;
    if (x.type === 'derby') derby = true;
    if (!x.side) return;
    if (x.type === 'goal') { score[x.side] += 1; goalsBy[x.playerId] = (goalsBy[x.playerId] || 0) + 1; }
    if (x.type === 'red') reds[x.side] += 1;
    if (x.shot && (x.type === 'goal' || x.type === 'save' || x.type === 'miss')) xg[x.side] += x.shot.xg;
  });
  return { score, xg, goalsBy, reds, derby };
}

const other = (sd) => (sd === 'home' ? 'away' : 'home');

/**
 * Commentary for one event: zero to two lines, [{ who: 'pbp' | 'co', text }].
 * `info` is the broadcast info (ground, crowd, weather) and may be null.
 */
export function commentaryFor(match, events, e, info) {
  const seed = `${match.id}|${e.id}`;
  const pi = match.playerInfo;
  const nm = (pid) => (pid && pi[pid] ? pi[pid].short : 'him');
  const full = (pid) => (pid && pi[pid] ? pi[pid].name : 'He');
  const team = (sd) => match.names[sd];
  const s = situation(match, events, e);
  const out = [];
  const say = (who, text) => { if (text) out.push({ who, text }); };
  const m = e.minute;

  if (e.type === 'kickoff' && m <= 1) {
    const where = info && info.ground && info.ground !== 'Neutral venue' ? info.ground : 'the ground';
    const crowd = info && info.attendance ? `${info.attendance.toLocaleString()} here` : 'a big crowd here';
    say('pbp', pickFrom(`${seed}a`, [
      `Good afternoon from ${where}, ${crowd}, and we're under way.`,
      `${team('home')} get us started at ${where}. ${crowd[0].toUpperCase()}${crowd.slice(1)} to watch it.`,
      `And we're off at ${where}! ${team('home')} against ${team('away')}.`,
    ]).replace('Good afternoon', info && info.kickoff && info.kickoff >= '19' ? 'Good evening' : 'Good afternoon'));
    if (s.derby) say('co', pickFrom(`${seed}b`, ['Derby day. Form goes out of the window in games like this.', "You can feel it already. Nobody wants to lose this one."]));
    else if (info && info.weather && /Rain|Snow/.test(info.weather)) say('co', `Tricky conditions too. ${info.weather === 'Snow' ? 'Snow on the pitch' : 'A wet surface'} — the ball will skid.`);
    else if (chance(`${seed}c`, 0.6)) say('co', pickFrom(`${seed}d`, ['Big game for both. Let\'s see who settles first.', 'Early goal would change everything today.', "I'm expecting a tight one, if I'm honest."]));
    return out;
  }
  if (e.type === 'kickoff') {
    say('pbp', pickFrom(seed, ['We go again — second half under way.', 'Back out for the second half.', 'The second 45 is up and running.']));
    return out;
  }

  if (e.type === 'goal') {
    const sd = e.side;
    const me = s.score[sd];
    const them = s.score[other(sd)];
    const n = s.goalsBy[e.playerId] || 1;
    const scorer = full(e.playerId);
    const kind = e.shot ? e.shot.k : '';
    const how = kind === 'pen' ? 'from the spot' : kind === 'header' ? 'with the header' : kind === 'counter' ? 'on the break' : kind === 'fk' || kind === 'setpiece' ? 'from the set piece' : e.shot && e.shot.d > 22 ? 'from distance' : '';
    let call;
    if (n === 3) call = pickFrom(seed, [`HAT-TRICK! ${scorer} has three!`, `That's his third! A hat-trick for ${scorer}!`]);
    else if (me === them) call = pickFrom(seed, [`${scorer} ${how ? `${how} — ` : ''}and it's level!`, `EQUALISER! ${scorer} brings ${team(sd)} back into it!`, `They're level! ${scorer}!`]);
    else if (me === them + 1 && m >= 85) call = pickFrom(seed, [`LATE, LATE DRAMA! ${scorer}!`, `${scorer}! Surely that's the winner!`, `In the ${m}th minute — ${scorer}! Unbelievable!`]);
    else if (me === them + 1 && them > 0) call = pickFrom(seed, [`${scorer} puts ${team(sd)} back in front!`, `And ${team(sd)} lead again! ${scorer}!`]);
    else if (me === 1 && them === 0) call = pickFrom(seed, [`GOAL! ${scorer} ${how || 'breaks the deadlock'}!`, `${scorer}! ${team(sd)} lead!`, `There it is! ${scorer} ${how ? `scores ${how}` : 'with the opener'}!`]);
    else if (me < them) call = pickFrom(seed, [`${scorer} pulls one back for ${team(sd)}.`, `A goal back. ${scorer}. Is there a twist coming?`]);
    else call = pickFrom(seed, [`${scorer} makes it ${me}-${them}!`, `Another one! ${scorer}!`, `${team(sd)} are rampant — ${scorer}!`]);
    say('pbp', call);
    const assist = e.assistId ? nm(e.assistId) : null;
    const xgFor = s.xg[sd]; const xgAg = s.xg[other(sd)];
    let co = null;
    if (n === 2 && chance(`${seed}2`, 0.8)) co = `That's two for him today. He's in the mood.`;
    else if (assist && chance(`${seed}as`, 0.55)) co = pickFrom(`${seed}ca`, [`What a ball from ${assist}. Made it easy.`, `Credit to ${assist} — saw the pass early.`, `${assist} with the vision there. Lovely.`]);
    else if (me > them && xgAg > xgFor + 0.6) co = 'Against the run of play, that. They\'ll take it.';
    else if (kind === 'pen') co = pickFrom(`${seed}p`, ['Kept his nerve. Keeper went the wrong way.', 'Sent the keeper the wrong way. Cool as you like.']);
    else if (s.derby && chance(`${seed}d`, 0.7)) co = 'In a derby! Listen to this place!';
    else if (chance(`${seed}g`, 0.5)) co = pickFrom(`${seed}gg`, ['The defending will be looked at, mind.', 'Clinical. One chance, one goal.', "The manager will be delighted with that."]);
    say('co', co);
    return out;
  }

  if (e.type === 'save') {
    const big = e.shot && e.shot.xg >= 0.3;
    if (!big && !chance(seed, 0.2)) return out;
    const gk = e.keeperId ? nm(e.keeperId) : 'the keeper';
    say('pbp', big
      ? pickFrom(seed, [`What a save from ${gk}!`, `${nm(e.playerId)} has to score... ${gk} says no!`, `Brilliant from ${gk} — how has that stayed out?`])
      : pickFrom(seed, [`${nm(e.playerId)} tries his luck — comfortable for ${gk}.`, `Straight at ${gk}.`, `${gk} gathers.`]));
    if (big && chance(`${seed}c`, 0.6)) say('co', pickFrom(`${seed}cc`, ['That could be a big moment in this game.', 'World-class stop, that.', 'He should have done better, but take nothing away from the keeper.']));
    return out;
  }

  if (e.type === 'miss') {
    const big = e.bigChance || (e.shot && e.shot.xg >= 0.3);
    if (!big && !chance(seed, 0.1)) return out;
    say('pbp', big
      ? pickFrom(seed, [`Oh, ${nm(e.playerId)}! How has he missed that?`, `${nm(e.playerId)} — wide! That was the chance!`, `Inches away! ${nm(e.playerId)} can't believe it.`])
      : pickFrom(seed, [`${nm(e.playerId)} snatches at it. Off target.`, 'Over the bar.', `Ambitious from ${nm(e.playerId)}. Never troubling the keeper.`]));
    if (big && chance(`${seed}c`, 0.5)) say('co', pickFrom(`${seed}cc`, ['You have to hit the target from there.', 'He\'ll see that one in his sleep tonight.', 'Big let-off for the defence.']));
    return out;
  }

  if (e.type === 'red') {
    say('pbp', pickFrom(seed, [`It's red! ${full(e.playerId)} is off!`, `Straight red for ${full(e.playerId)}. ${team(e.side)} down to ten.`, `${full(e.playerId)} has to go! Ten men for ${team(e.side)}.`]));
    say('co', pickFrom(`${seed}c`, ['That changes the whole game.', 'Reckless. He\'s let his team-mates down there.', "Can't have any complaints."]));
    return out;
  }
  if (e.type === 'yellow') {
    if (!chance(seed, 0.4)) return out;
    say('pbp', pickFrom(seed, [`Booked. ${nm(e.playerId)} will have to be careful now.`, `Yellow for ${nm(e.playerId)}.`, `The referee reaches for his pocket — ${nm(e.playerId)}.`]));
    return out;
  }
  if (e.type === 'sub') {
    if (!chance(seed, 0.55)) return out;
    say('co', pickFrom(seed, [`${nm(e.inPid)} on for ${nm(e.outPid)}. Fresh legs.`, `Interesting change. ${nm(e.inPid)} gives them something different.`, `${nm(e.outPid)} makes way. Decent shift from him.`]));
    return out;
  }
  if (e.type === 'injury') {
    say('pbp', `${nm(e.playerId)} is down, and that doesn't look good.`);
    return out;
  }
  if (e.type === 'halftime') {
    const { home: h, away: a } = s.score;
    say('pbp', `The whistle goes for half-time. ${team('home')} ${h}, ${team('away')} ${a}.`);
    const lead = h > a ? 'home' : a > h ? 'away' : null;
    const xgl = s.xg.home - s.xg.away > 0.5 ? 'home' : s.xg.away - s.xg.home > 0.5 ? 'away' : null;
    say('co', lead && xgl && lead !== xgl ? `${team(xgl)} will wonder how they're behind. They've made the better chances.`
      : lead ? pickFrom(seed, [`${team(lead)} deserve to be in front.`, `Good half for ${team(lead)}. The other lot need a big talk now.`])
        : xgl ? `${team(xgl)} have been the better side. They need a goal to show for it.` : 'Very little in it. Cagey first half.');
    return out;
  }
  if (e.type === 'fulltime') {
    const { home: h, away: a } = s.score;
    const win = h > a ? 'home' : a > h ? 'away' : null;
    // 3.0.1: cup ties go through (no points), shootouts are won on penalties (not "honours even"), second legs on aggregate.
    if (match.shootout) say('pbp', pickFrom(seed, [`${team(match.shootout.winner)} win it on penalties!`, `It's ${team(match.shootout.winner)} who hold their nerve from the spot!`]));
    else if (match.agg && match.tieWinner) say('pbp', `Full-time. ${team(match.tieWinner)} go through on aggregate!`);
    else if (match.knockout && win) say('pbp', pickFrom(seed, [`And that's it! ${team(win)} are through!`, `Full-time, and ${team(win)} march on to the next round.`]));
    else say('pbp', win ? pickFrom(seed, [`And that's it! ${team(win)} win it!`, `Full-time, and the points go to ${team(win)}.`]) : pickFrom(seed, ['Full-time. Honours even.', "That's the final whistle. A draw it is."]));
    if (win && Math.abs(h - a) >= 3) say('co', 'Emphatic. A statement result, that.');
    else if (win && s.xg[other(win)] > s.xg[win] + 0.6) say('co', `${team(other(win))} will feel hard done by tonight.`);
    else if (chance(`${seed}c`, 0.6)) say('co', pickFrom(`${seed}cc`, ['Plenty for both managers to think about.', 'Entertaining game, that.', "Fair result on the balance of play."]));
    return out;
  }
  if (e.type === 'extratime') { say('pbp', 'Nothing to separate them. Thirty more minutes!'); return out; }
  if (e.type === 'shootout') {
    if (e.outcome === 'scored') { if (chance(seed, 0.5)) say('pbp', `${nm(e.playerId)} — scores.`); }
    else say('pbp', e.outcome === 'saved' ? `Saved! ${nm(e.playerId)} is denied!` : `${nm(e.playerId)} misses! Huge moment!`);
    return out;
  }
  return out;
}
