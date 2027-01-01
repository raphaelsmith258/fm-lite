// FM-Lite · game/systems/pressPack.js — 3.1: who asks the questions, and the topics added in 3.1. See ARCHITECTURE.md.
// Everything here uses the press conference's own random numbers (passed in as `rnd`), never the game's.
import { matchVenue } from '../../ui/match/venue.js';
import { allFixtures, getSquad, involves, resultLetter } from '../selectors.js';
import { M } from '../moneyScale.js';
import { formatMoney, ordinal } from '../utils.js';

/* ---------- the press pack ---------- */

const FIRST = ['Tom', 'Priya', 'Marco', 'Sipho', 'Hannah', 'Callum', 'Aisha', 'Luca', 'Nadia', 'Femi', 'Greta', 'Dan', 'Sofia', 'Kieran', 'Yusuf', 'Elena', 'Rory', 'Maya', 'Jonas', 'Zanele', 'Owen', 'Ines', 'Theo', 'Leah'];
const LAST = ['Harris', 'Shah', 'Bellini', 'Dlamini', 'Becker', 'Reid', 'Okafor', 'Moretti', 'Kowalski', 'Adeyemi', 'Lindqvist', 'Walsh', 'García', 'Doyle', 'Haddad', 'Novak', 'Fraser', 'Patel', 'Vogel', 'Mokoena', 'Price', 'Ferreira', 'Baxter', 'Quinn'];
const STOP = new Set(['FC', 'AFC', 'CF', 'SC', 'AC', 'AS', 'RC', 'OGC', 'SV', 'VfB', 'VfL', 'TSG', 'United', 'City', 'Town', 'Rovers', 'Athletic', 'Albion', 'Wanderers', 'County', 'Club', 'de', 'CD', 'UD', 'SL', '1.', 'Real', 'Sporting', 'Olympique', 'Stade', 'Borussia', 'Hotspur', '&', 'Hove']);

const hash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/** The local name for a club's area: "Rotherham United" → "Rotherham". */
export function townOf(club) {
  const words = String(club.name || '').split(/\s+/).filter((w) => w && !STOP.has(w));
  return words[0] || club.short || club.name;
}

/**
 * The regulars at your press conferences, fixed per club so the same faces come back.
 * beat: which topics they go for. style: how they ask (used for the "asks" line).
 */
export function pressPack(club) {
  const town = townOf(club);
  const outlets = [
    { key: 'local', outlet: `${town} Courier`, style: 'local', beat: ['crowd', 'kid', 'kidGoal', 'loan', 'captain', 'weather', 'attendance', 'next', 'homeRecord', 'formerClub', 'fans', 'academy'] },
    { key: 'radio', outlet: `${town} Matchday Radio`, style: 'local', beat: ['injuries', 'doubt', 'newSigning', 'contract', 'lateWinner', 'lateDrama', 'comeback', 'keeper', 'h2h'] },
    { key: 'tabloid', outlet: 'The Daily Whistle', style: 'tabloid', beat: ['unhappy', 'pressure', 'rival', 'referees', 'dropped', 'window', 'theirMotm', 'redUs', 'redThem', 'blewLead', 'debt', 'fans'] },
    { key: 'paper', outlet: 'The Football Chronicle', style: 'broadsheet', beat: ['target', 'top', 'relegation', 'winRun', 'winless', 'oppForm', 'oppStar', 'h2h', 'awayRecord', 'fixtures'] },
    { key: 'data', outlet: 'The Numbers Game', style: 'analyst', beat: ['xgRobbed', 'xgLucky', 'possession', 'setPieces', 'tactics', 'cleanRun', 'scorer', 'inForm'] },
    { key: 'tv', outlet: 'Sport 24', style: 'tv', beat: ['motm', 'brace', 'pens', 'debutGoal', 'oldClubGoal'] },
  ];
  const h = hash(String(club.id));
  return outlets.map((o, i) => ({ ...o, name: `${FIRST[(h + i * 7) % FIRST.length]} ${LAST[(Math.floor(h / 24) + i * 5) % LAST.length]}` }));
}

/** Who asks about `key`: someone whose beat it is, else anyone; not the same person twice in a row if avoidable. */
export function reporterFor(pack, key, rnd, lastKey) {
  const onBeat = pack.filter((r) => r.beat.includes(key));
  let pool = (onBeat.length ? onBeat : pack).filter((r) => r.key !== lastKey);
  if (!pool.length) pool = pack;
  const r = pool[Math.floor(rnd() * pool.length)];
  return { name: r.name, outlet: r.outlet, style: r.style, key: r.key };
}

/* ---------- 3.1 topics ---------- */

/** Goals in order with the running score, from our side's point of view. */
function timeline(result, us) {
  let f = 0; let a = 0;
  return (result.goals || []).slice().sort((x, y) => x.minute - y.minute).map((g) => {
    if (g.side === us) f += 1; else a += 1;
    return { ...g, ours: g.side === us, f, a };
  });
}

/**
 * Adds the 3.1 topics. `x` carries the builder's helpers and facts:
 * { d, phase, fixture, club, opp, home, isCup, rnd, pick, q, A, T, addExtra, choose, squad, recentPids, follow }
 */
export function addPressTopics(x) {
  const { d, phase, fixture, club, opp, home, rnd, pick, q, A, T, addExtra, choose, squad } = x;
  const venue = (() => { try { return matchVenue(d, fixture); } catch (e) { return null; } })();
  const season = d.calendar.season;
  const played = (clubId) => allFixtures(d).filter((f) => f.result && involves(f, clubId) && (!f.season || f.season === season)).sort((a, b) => b.day - a.day);
  const runOf = (list, clubId, test) => { let k = 0; for (const f of list) { if (test(resultLetter(f, clubId))) k += 1; else break; } return k; };

  // ----- both phases -----
  if (d.board.fanMood < -0.06 && T('fans')) addExtra(2, () => q(pick(['Some supporters booed at the final whistle last time. Have you lost them?', 'Fans are unhappy with the direction of the club. What do you say to them?', 'There was a banner aimed at you last week. Did you see it?']), [
    A("I understand. They want a winning team and so do I.", 'Humble', 'Fans soften a little', { fans: 0.04 }),
    A("Real fans stick with the team when it's hard.", 'Defiant', 'Squad appreciates it; fans less so', { squad: 1, fans: -0.03 }),
    A("Judge me in May, not now.", 'Measured', 'Board steadied', { board: 1 }),
  ]));
  if (club.budget < 0 && T('debt')) addExtra(1.5, () => q(pick(['The club is in the red. Will you have to sell your best players?', "There's talk of money problems behind the scenes. Is that affecting the squad?"]), [
    A("Nobody is being sold on the cheap. Not while I'm here.", 'Defiant', 'Squad reassured; board uneasy', { squad: 2, board: -1 }),
    A("We all have to be sensible. The board and I are aligned.", 'Diplomatic', 'Board approves', { board: 2 }),
    A("That's a question for the chairman.", 'Evasive', 'No real effect'),
  ]));
  if (rnd() < 0.3 && T('tactics')) {
    const f = club.tactics.formation;
    addExtra(1, () => q(pick([`You've set up in a ${f} most weeks. Will we see anything different?`, `Critics say your ${f} is too predictable. Fair?`, `What's the thinking behind the ${f}?`]), [
      A('It suits the players we have. Why change what works?', 'Confident', 'Squad backs the plan', { squad: 1 }),
      A("I'll always adapt to the opponent. Wait and see.", 'Coy', 'Keeps everyone guessing', { fans: 0.01 }),
      A("I don't explain tactics in public.", 'Guarded', 'No real effect'),
    ]));
  }
  const academyGrad = choose(squad.filter((p) => (p.homegrown || p.academy) && p.stats.apps >= 3 && p.age <= 23));
  if (academyGrad && T('academy', academyGrad.id)) addExtra(1.2, () => q(`${academyGrad.name} came through your academy. How much does that mean to the club?`, [
    A("Everything. He's one of our own and the fans love him.", 'Proud', 'He and the fans love it', { player: { pid: academyGrad.id, delta: 4 }, fans: 0.03 }),
    A('He gets no special treatment. He plays on merit.', 'Fair', 'Squad respects it', { squad: 1 }),
  ]));

  if (phase === 'pre') {
    // Facing an old club
    const old = choose(squad.filter((p) => p.lastTransfer && p.lastTransfer.from === opp.id));
    if (old && T('formerClub', old.id)) addExtra(3, () => q(pick([`${old.name} faces his old club. Will he have a point to prove?`, `Will ${old.name} celebrate if he scores against ${opp.name}?`]), [
      A("He's desperate to play. He'll be up for it.", 'Backing', `${old.name.split(' ')[0]} fired up`, { player: { pid: old.id, delta: 4 } }),
      A("It's just another game. He's our player now.", 'Calm', 'No real effect'),
      A("I'll decide if he starts. No sentiment in football.", 'Hard', 'Board approves', { board: 1 }),
    ]));
    // Last time we met
    const last = allFixtures(d).filter((f) => f.result && f.id !== fixture.id && ((f.homeId === club.id && f.awayId === opp.id) || (f.homeId === opp.id && f.awayId === club.id))).sort((a, b) => ((b.season || 0) - (a.season || 0)) || (b.day - a.day))[0];
    if (last && T('h2h')) {
      const r = resultLetter(last, club.id);
      const us = last.homeId === club.id ? 'home' : 'away';
      const sc = `${last.result[us]}-${last.result[us === 'home' ? 'away' : 'home']}`;
      addExtra(1.8, () => q(r === 'L' ? pick([`They beat you ${sc} last time. Is this about revenge?`, `You lost ${sc} to ${opp.name} last time out. What's different now?`]) : r === 'W' ? pick([`You won ${sc} the last time you met. Can you do it again?`, `${opp.name} will remember that ${sc}. Expecting a reaction?`]) : `It finished ${sc} last time. Another tight one?`, [
        A(r === 'L' ? "We owe them one. The players know it." : "We know how to hurt them. We'll do it again.", 'Fired up', 'Squad fired up', { squad: 2 }),
        A("Past results mean nothing. It's a new game.", 'Calm', 'No real effect'),
        A("They'll have learned from it. So have we.", 'Respectful', 'Board likes the caution', { board: 1 }),
      ]));
    }
    // Their form
    const theirs = played(opp.id);
    const theirWins = runOf(theirs, opp.id, (l) => l === 'W');
    const theirWinless = runOf(theirs, opp.id, (l) => l !== 'W');
    if ((theirWins >= 4 || theirWinless >= 4) && T('oppForm')) addExtra(1.8, () => q(theirWins >= 4 ? `${opp.name} have won ${theirWins} in a row. Worst possible time to play them?` : `${opp.name} haven't won in ${theirWinless}. Is this the perfect time to face them?`, theirWins >= 4 ? [
      A("Runs end eventually. Why not against us?", 'Confident', 'Squad lifted', { squad: 2 }),
      A("They're flying. We'll need to be at our very best.", 'Respectful', 'Board likes the caution', { board: 1 }),
    ] : [
      A("Wounded teams are dangerous. We won't relax.", 'Wary', 'Squad focused', { squad: 1 }),
      A("We'll make sure that run continues.", 'Bold', 'Fans love it', { fans: 0.03 }),
    ]));
    // Home and away records
    const mine = played(club.id);
    const homeUnbeaten = runOf(mine.filter((f) => f.homeId === club.id), club.id, (l) => l !== 'L');
    const awayWinless = runOf(mine.filter((f) => f.awayId === club.id), club.id, (l) => l !== 'W');
    if (home && homeUnbeaten >= 5 && T('homeRecord')) addExtra(1.8, () => q(`${homeUnbeaten} home games unbeaten. What makes your ground so hard for visitors?`, [
      A('The supporters. They are worth a goal a game.', 'Fans', 'Fans thrilled', { fans: 0.05 }),
      A("We're organised and we don't give anything away.", 'Proud', 'Squad morale up', { squad: 1 }),
    ]));
    if (!home && awayWinless >= 4 && T('awayRecord')) addExtra(1.8, () => q(`No away win in ${awayWinless}. Why do you struggle on the road?`, [
      A("It's a mental thing and we're working on it.", 'Honest', 'Board appreciates it', { board: 1 }),
      A("The performances away have been decent. The luck hasn't.", 'Defensive', 'Squad backed', { squad: 1 }),
      A("That run ends this weekend.", 'Bold', 'Squad fired up; board will expect it', { squad: 2, promise: 'win' }),
    ]));
    // Fitness doubt
    const lineup = new Set(club.tactics.lineup || []);
    const doubt = choose(squad.filter((p) => p.injuryDays > 0 && p.injuryDays <= 5 && (lineup.has(p.id) || p.ovr >= 70)).sort((a, b) => b.ovr - a.ovr));
    if (doubt && T('doubt', doubt.id)) addExtra(2.5, () => q(pick([`Will ${doubt.name} be fit?`, `Any update on ${doubt.name}?`, `Is ${doubt.name} a doubt for this one?`]), [
      A("He's touch and go. We'll give him every chance.", 'Honest', 'No real effect'),
      A("I'm not telling the opposition my team.", 'Coy', 'Keeps them guessing', { squad: 1 }),
      A("We won't take any risks with him.", 'Careful', 'Board approves', { board: 1 }),
    ]));
    // Weather
    if (venue && ['rain', 'snow', 'fog'].includes(venue.weather) && T('weather')) addExtra(1.2, () => q(venue.weather === 'snow' ? 'Snow is forecast. Could the game even be called off?' : venue.weather === 'fog' ? "Fog is rolling in. Will you be able to see anything from the touchline?" : 'Heavy rain is forecast. Does that change how you play?', [
      A("Both teams play in it. No excuses.", 'Stoic', 'Board approves', { board: 1 }),
      A(venue.weather === 'rain' ? "A wet pitch suits us. Quick passing, quick ball." : "We'll adapt. The players are ready for anything.", 'Positive', 'Squad lifted', { squad: 1 }),
      A("I'll wear an extra coat.", 'Witty', 'The room laughs', { fans: 0.01 }),
    ]));
    return;
  }

  // ----- post-match -----
  const r = fixture.result;
  const us = home ? 'home' : 'away';
  const them = home ? 'away' : 'home';
  const gf = r[us];
  const ga = r[them];
  const won = r.winner ? r.winner === us : gf > ga;
  const drew = !r.winner && gf === ga;
  const tl = timeline(r, us);
  const lastGoal = tl[tl.length - 1];
  const everBehind = tl.some((g) => g.a > g.f);
  const maxLead = tl.reduce((m, g) => Math.max(m, g.f - g.a), 0);
  const name = (pid) => (d.players[pid] ? d.players[pid].name : 'him');

  if (won && lastGoal && lastGoal.ours && lastGoal.minute >= 85 && lastGoal.f - lastGoal.a === 1 && T('lateWinner')) addExtra(3.5, () => q(pick([`A winner in the ${ordinal(lastGoal.minute)} minute from ${name(lastGoal.pid)}! Describe that feeling.`, `${name(lastGoal.pid)} won it at the death. Did you think it was coming?`, `Late drama again. Is this team never beaten until the final whistle?`]), [
    A("Never give up. That's this team.", 'Proud', 'Squad buzzing', { squad: 3 }),
    A(`What a moment for ${name(lastGoal.pid)}. He deserves it.`, 'Praise', 'Scorer on cloud nine', { player: { pid: lastGoal.pid, delta: 6 } }),
    A("We made it harder than it needed to be.", 'Grounded', 'Board likes the realism', { board: 1 }),
  ]));
  if (drew && lastGoal && lastGoal.minute >= 85 && T('lateDrama')) addExtra(3, () => q(lastGoal.ours ? `Rescued a point in the ${ordinal(lastGoal.minute)} minute. Does it feel like a win?` : `Pegged back in the ${ordinal(lastGoal.minute)} minute. How much does that hurt?`, lastGoal.ours ? [
    A("It shows the character in this group.", 'Proud', 'Squad lifted', { squad: 2 }),
    A("We shouldn't need late goals. We were too slow to start.", 'Demanding', 'Board approves', { board: 1 }),
  ] : [
    A("It hurts. We had it and let it go.", 'Honest', 'Board appreciates it', { board: 1 }),
    A("We switched off. That can't happen at this level.", 'Critical', 'Board approves; squad stung', { board: 2, squad: -2 }),
    A("Sometimes you have to hold your hands up. Credit to them.", 'Gracious', 'No real effect'),
  ]));
  if (won && everBehind && T('comeback')) addExtra(3, () => q(pick(['You came from behind to win. What did you say at half-time?', 'A real comeback. Where does that spirit come from?', 'Behind, then winners. Is that the best you have felt as a manager here?']), [
    A("I told them the truth. They responded like men.", 'Proud', 'Squad lifted', { squad: 3 }),
    A("I just reminded them who they are.", 'Inspiring', 'Squad and fans lifted', { squad: 2, fans: 0.03 }),
    A("We shouldn't have gone behind in the first place.", 'Demanding', 'Board approves', { board: 2 }),
  ]));
  if (!won && maxLead >= 1 && T('blewLead')) addExtra(3, () => q(maxLead >= 2 ? `You were two goals up. How on earth did you not win?` : pick(['You were ahead and threw it away. What happened?', 'Leading, then not. Is there a mentality problem?']), [
    A("We stopped doing the basics. That's on all of us.", 'Accountable', 'Squad appreciates it; board less so', { squad: 2, board: -1 }),
    A("Some players switched off. They know who they are.", 'Critical', 'Board approves; squad stung', { board: 2, squad: -2 }),
    A("Football can be cruel. We move on.", 'Calm', 'No real effect'),
  ]));
  const ts = r.ts || {};
  if (ts[us] && ts[us].rc > 0 && T('redUs')) addExtra(2.8, () => q(pick(['You had a player sent off. Was it a red card?', 'The red card changed the game. Will you appeal?', 'Down to ten men. Do you blame the player or the referee?']), [
    A("It was never a red. We'll look at appealing.", 'Outspoken', `Squad likes it, but a ${formatMoney(M(10000))} fine`, { squad: 1, fine: M(10000) }),
    A("He let the team down. We'll deal with it internally.", 'Firm', 'Board approves', { board: 1 }),
    A("The ten men were heroic after that.", 'Proud', 'Squad lifted', { squad: 2 }),
  ]));
  if (ts[them] && ts[them].rc > 0 && T('redThem')) addExtra(1.8, () => q(won ? 'They went down to ten. Did that make it easy?' : 'They had ten men and you still could not win. Why?', won ? [
    A("It helped, but we were the better side anyway.", 'Confident', 'Squad lifted', { squad: 1 }),
    A("It's never easy against ten. They sit deep.", 'Respectful', 'No real effect'),
  ] : [
    A("We didn't use the ball well enough. I'm disappointed.", 'Honest', 'Board approves', { board: 1 }),
    A("Ten men can be harder to break down. It happens.", 'Defensive', 'Squad backed', { squad: 1 }),
  ]));
  const xg = r.xg || { home: 0, away: 0 };
  const xgF = xg[us] || 0; const xgA = xg[them] || 0;
  if (!won && xgF - xgA >= 0.9 && T('xgRobbed')) addExtra(2.2, () => q(`Your side created ${xgF.toFixed(1)} expected goals to their ${xgA.toFixed(1)}. Were you robbed?`, [
    A("On chances we deserved to win. Keep doing that and the goals come.", 'Analytical', 'Squad reassured', { squad: 2 }),
    A("xG doesn't win games. We have to be more clinical.", 'Demanding', 'Board approves', { board: 1 }),
    A("Their keeper had the game of his life.", 'Gracious', 'No real effect'),
  ]));
  if (won && xgA - xgF >= 0.9 && T('xgLucky')) addExtra(2, () => q(`On expected goals they should have won. Did you get lucky?`, [
    A("We defended our box like our lives depended on it.", 'Proud', 'Squad lifted', { squad: 1 }),
    A("Some days you win ugly. I'll take it.", 'Pragmatic', 'Board likes it', { board: 1 }),
    A("Luck? Look at the scoreboard.", 'Blunt', 'Squad loves it; the press less so', { squad: 1 }),
  ]));
  const poss = us === 'home' ? r.possession : 100 - (r.possession || 50);
  if (poss >= 64 && !won && T('possession')) addExtra(1.8, () => q(`${poss}% possession and no win. Is your team too slow with the ball?`, [
    A("Control is good, but we need more risk in the final third.", 'Analytical', 'Board approves', { board: 1 }),
    A("They parked the bus. It's hard to break down.", 'Defensive', 'Squad backed', { squad: 1 }),
  ]));
  if (poss <= 36 && won && T('possession')) addExtra(1.8, () => q(`Only ${poss}% of the ball, but you won. Was that the plan?`, [
    A("Exactly the plan. Let them have it, hurt them on the break.", 'Tactical', 'Squad backs the plan', { squad: 2 }),
    A("Not ideal, but the players suffered for each other.", 'Proud', 'Squad lifted', { squad: 1 }),
  ]));
  const spGoals = tl.filter((g) => g.ours && g.setPiece).length;
  if (spGoals >= 2 && T('setPieces')) addExtra(1.8, () => q(`${spGoals} goals from set pieces. How much time goes into those on the training ground?`, [
    A("Hours. It's an area we've worked very hard on.", 'Proud', 'Staff and squad pleased', { squad: 1 }),
    A("Credit to the coaches. It's their work.", 'Gracious', 'No real effect'),
  ]));
  const ourScorers = tl.filter((g) => g.ours).map((g) => d.players[g.pid]).filter(Boolean);
  const nowIdx = season * 400 + d.calendar.day;
  const debut = ourScorers.find((p) => p.lastTransfer && p.lastTransfer.season * 400 + p.lastTransfer.day > nowIdx - 60 && (p.stats.apps || 0) <= 3);
  if (debut && T('debutGoal', debut.id)) addExtra(3, () => q(`A goal for ${debut.name} so soon after arriving. Dream start?`, [
    A("Couldn't have asked for more. The fans will love him.", 'Praise', `${debut.name.split(' ')[0]} settles in fast`, { player: { pid: debut.id, delta: 6 }, fans: 0.02 }),
    A("He'll be judged over a season, not one game.", 'Grounded', 'Board likes the patience', { board: 1 }),
  ]));
  const oldClub = ourScorers.find((p) => p.lastTransfer && p.lastTransfer.from === opp.id);
  if (oldClub && T('oldClubGoal', oldClub.id)) addExtra(3, () => q(`${oldClub.name} scored against his old club. He didn't celebrate much. Respect?`, [
    A("He's a class act. That's who he is.", 'Praise', 'His morale up', { player: { pid: oldClub.id, delta: 4 } }),
    A("He's our player now. He can celebrate all he likes.", 'Bold', 'Fans love it', { fans: 0.03 }),
  ]));
  const box = r.box || {};
  const gk = getSquad(d, club.id).find((p) => p.position === 'GK' && box[p.id]);
  const gkRating = gk && box[gk.id] ? box[gk.id][box[gk.id].length - 1] : 0;
  const theirShots = (r.shots && r.shots[them]) || 0;
  if (gk && ga <= 1 && (theirShots >= 16 || gkRating >= 12) && T('keeper', gk.id)) addExtra(2.2, () => q(`${gk.name} made save after save. Is he the best keeper in the league?`, [
    A("On that form, nobody is better.", 'Praise', `${gk.name.split(' ')[0]}'s morale up`, { player: { pid: gk.id, delta: 5 } }),
    A("He did his job. That's why he's our number one.", 'Calm', 'Small lift for him', { player: { pid: gk.id, delta: 2 } }),
    A("We can't keep leaving him exposed like that.", 'Demanding', 'Defence stung; board approves', { squad: -1, board: 1 }),
  ]));
  if (venue && home && venue.capacity && T('attendance')) {
    const full = venue.attendance >= venue.capacity * 0.97;
    const empty = venue.attendance < venue.capacity * 0.55;
    if (full || empty) addExtra(1.2, () => q(full ? `A sell-out crowd of ${venue.attendance.toLocaleString('en-GB')} tonight. Did the players feed off it?` : `Plenty of empty seats tonight, only ${venue.attendance.toLocaleString('en-GB')} here. Disappointed?`, full ? [
      A("Incredible atmosphere. Thank you to every one of them.", 'Fans', 'Fans thrilled', { fans: 0.05 }),
      A("That's what we play for.", 'Proud', 'Squad lifted', { squad: 1 }),
    ] : [
      A("Our job is to give people a reason to come.", 'Accountable', 'Fans appreciate it', { fans: 0.03 }),
      A("Ticket prices are for the board, not me.", 'Blunt', 'Fans agree; board less so', { fans: 0.02, board: -1 }),
    ]));
  }
  if (venue && ['rain', 'snow', 'fog'].includes(venue.weather) && T('weather')) addExtra(1, () => q(venue.weather === 'snow' ? 'Playing in the snow. Should that game have gone ahead?' : venue.weather === 'fog' ? 'Could you actually see the far side of the pitch in that fog?' : 'Horrible conditions out there. How much did the rain affect it?', [
    A("Same for both teams. No complaints.", 'Stoic', 'Board approves', { board: 1 }),
    A(venue.weather === 'fog' ? "I saw about half of it. I'll watch the rest on TV." : "It turned into a battle. We handled it.", 'Witty', 'The room laughs', { fans: 0.01 }),
  ]));
}

/* ---------- follow-ups ---------- */

/** A reporter presses you on a bold answer. Returns a question spec or null. */
export function followUpFor(answer, q, ctx) {
  const t = answer.tone;
  const opp = ctx.oppName;
  if (answer.effects && answer.effects.promise === 'win') return {
    text: pick2(ctx.rnd, [`So you're guaranteeing a win against ${opp}?`, 'Just to be clear: three points, guaranteed?', "Bold words. What happens if you don't win?"]),
    answers: [
      { label: "I said it and I meant it.", tone: 'Doubling down', hint: 'Squad lifted; everyone will remember it', effects: { squad: 2, fans: 0.02 } },
      { label: "I'm saying we'll go out to win. Nothing more.", tone: 'Backtrack', hint: 'Cools it down; players a little flat', effects: { squad: -1, board: 1 } },
    ],
  };
  if (t === 'Outspoken' || t === 'Deflect') return {
    text: pick2(ctx.rnd, ['Are you worried about a charge from the league for those comments?', 'Would you say that to the referee\'s face?']),
    answers: [
      { label: "I'll say it to anyone. Somebody has to.", tone: 'Defiant', hint: 'Squad loves it; a bigger fine is likely', effects: { squad: 1, fine: ctx.fine * 2 } },
      { label: "I got a bit emotional. Let's leave it there.", tone: 'Calm', hint: 'Board relieved', effects: { board: 1 } },
    ],
  };
  if (t === 'Firm' || t === 'Critical') return {
    text: pick2(ctx.rnd, ['Is that a message to anyone in particular?', 'Will there be changes to the team?']),
    answers: [
      { label: "They know who they are.", tone: 'Cold', hint: 'Board approves; the squad is on edge', effects: { board: 1, squad: -1 } },
      { label: "It's for all of us, me included.", tone: 'Accountable', hint: 'Squad steadied', effects: { squad: 2 } },
    ],
  };
  if (t === 'Fire back') return {
    text: 'Is this getting personal between the two of you?',
    answers: [
      { label: "Only if he wants it to be.", tone: 'Provocative', hint: 'Fans love it; his grudge grows', effects: { fans: 0.03, grudge: { clubId: ctx.oppId, delta: 6 } } },
      { label: "No. I respect him. It's just football.", tone: 'Gracious', hint: 'Grudge eases a little', effects: { grudge: { clubId: ctx.oppId, delta: -4 } } },
    ],
  };
  return null;
}
function pick2(rnd, arr) { return arr[Math.floor(rnd() * arr.length)]; }
