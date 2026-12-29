// FM-Lite · ui/social/feed.js — the social media feed (2.51). See ARCHITECTURE.md.
// Posts are worked out from the save (results, xG, scorers, transfers, listings, injuries, contracts, board
// confidence, fan mood). Nothing is stored and no game random numbers are used: the same save gives the same feed.
// Every account and outlet is fictional.
import { pl } from '../../game/plural.js';
import { DIVISION_NAMES } from '../../game/config.js';
import { allFixtures, clubDivision, computeTable } from '../../game/selectors.js';
import { fanScore } from '../../game/systems/fans.js';
import { ordinal } from '../../game/utils.js';

const WINDOW = 28; // days of posts shown

const hash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const h01 = (str) => (hash(str) % 10000) / 10000;
const pick = (seed, list) => list[hash(seed) % list.length];
const surname = (n) => { const p = String(n || '').trim().split(' '); return p.length > 1 ? p.slice(1).join(' ') : p[0]; };
const clean = (s) => s.replace(/[^A-Za-zÀ-ÿ]/g, '');
let firstWords = {}; // first word of every club name -> how many clubs share it (set in buildFeed)
/** A short name word for handles: "Arsenal", "Liverpool"; "ManUnited" / "ManCity" when clubs share a first word. */
const word = (club) => {
  const ws = club.name.replace(/^(FC|AFC|SC|AC|CF|SL|SK|FK|CD|RC|SV|VfL|VfB|TSG|1\. FC)\s+/i, '').split(/\s+/).map(clean).filter(Boolean);
  if (!ws.length) return club.short;
  return (firstWords[ws[0]] || 0) > 1 && ws[1] ? `${ws[0].slice(0, 3)}${ws[1]}` : ws[0];
};
const tagOf = (club) => `#${(club.short || word(club)).toUpperCase()}`;

/* ---------- accounts ---------- */

const FAN_FIRST = ['Dan', 'Kev', 'Lerato', 'Jay', 'Thabo', 'Mo', 'Chris', 'Siya', 'Ben', 'Aisha', 'Tom', 'Zane', 'Nadia', 'Luke', 'Pete', 'Ama'];
const FAN_PATTERNS = [(c) => `${c.short}Faithful`, (c) => `${word(c)}Ultras`, (c) => `Proper${word(c)}`, (c) => `${word(c)}Talk`, (c) => `${c.short}_Matchday`, (c) => `${word(c)}TilIDie`, (c) => `The${word(c)}End`];

/** A fan account for a club. `n` picks which one (each club has a few regulars). */
export function fanAccount(club, n = 0) {
  const seed = `${club.id}|fan|${n}`;
  const handle = FAN_PATTERNS[hash(seed) % FAN_PATTERNS.length](club).replace(/\s+/g, '');
  return { name: `${pick(`${seed}n`, FAN_FIRST)} · ${club.short} fan`, handle: `@${handle}${n > 2 ? n : ''}`, kind: 'fan', club, color: club.primary, text: club.secondary };
}
const MEDIA = {
  reporter: { name: 'Rob Kemp', handle: '@RobKempTouchline', kind: 'press', role: 'Chief football writer, The Touchline', color: '#1e3a8a', text: '#e0e7ff' },
  insider: { name: 'Luca Ferri', handle: '@FerriTransfers', kind: 'press', role: 'Transfer news', color: '#7c2d12', text: '#ffedd5' },
  daily: { name: 'Back Post Daily', handle: '@BackPostDaily', kind: 'press', role: 'Football news', color: '#334155', text: '#f1f5f9' },
  stats: { name: 'Numbers on the Pitch', handle: '@NumbersOnPitch', kind: 'stats', role: 'Football data', color: '#0f766e', text: '#ccfbf1' },
  pundit: { name: 'Kev Moyo', handle: '@KevMoyo', kind: 'pundit', role: 'Former pro · TV pundit', color: '#4c1d95', text: '#ede9fe' },
};

/** Likes and reposts: bigger clubs and bigger moments get more. */
function engagement(seed, weight, club) {
  const rep = club ? Math.max(0.3, (club.reputation || 50) / 70) : 1;
  const likes = Math.round((40 + weight * 900) * rep * (0.45 + h01(`${seed}l`) * 1.3));
  return { likes, reposts: Math.round(likes * (0.08 + h01(`${seed}r`) * 0.22)), replies: Math.round(likes * (0.03 + h01(`${seed}c`) * 0.08)) };
}

/* ---------- posts from results ---------- */

function goalsFor(result, side) { return (result.goals || []).filter((g) => g.side === side); }
function topScorer(result, side) {
  const c = {};
  goalsFor(result, side).forEach((g) => { c[g.name] = (c[g.name] || 0) + 1; });
  const best = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
  return best ? { name: best[0], n: best[1] } : null;
}

function userMatchPosts(state, f, userId, rivalId) {
  const out = [];
  const r = f.result;
  const home = f.homeId === userId;
  const us = home ? 'home' : 'away'; const them = home ? 'away' : 'home';
  const club = state.clubs[userId]; const opp = state.clubs[home ? f.awayId : f.homeId];
  const gf = r[us]; const ga = r[them];
  const xgf = r.xg ? r.xg[us] : null; const xga = r.xg ? r.xg[them] : null;
  const derby = opp.id === rivalId;
  const ts = topScorer(r, us);
  const seed = `${f.id}`;
  const card = { type: 'score', home: state.clubs[f.homeId], away: state.clubs[f.awayId], hs: r.home, as: r.away, comp: f.competition ? (f.compName || 'Cup') : DIVISION_NAMES[f.division || clubDivision(state, f.homeId)], round: f.competition ? f.roundName : `Round ${f.round}`, pens: r.pens };
  const won = gf > ga; const drew = gf === ga;
  const cup = !!f.competition; // 3.0.1: cup ties go through — no points
  const margin = gf - ga;
  const scorerBit = ts ? (ts.n >= 3 ? `${surname(ts.name)} HAT-TRICK 🎩` : ts.n === 2 ? `${surname(ts.name)} with two` : `${surname(ts.name)} on the scoresheet`) : '';
  // 1. A fan reacts.
  let fan;
  if (won && derby) fan = pick(`${seed}f`, [`DERBY DAY BELONGS TO US 🔥 ${gf}-${ga}. ${tagOf(opp)} fans very quiet tonight 🤫`, `${club.short} ${gf}-${ga} ${opp.short}. City is ours. ${scorerBit ? `${scorerBit}. ` : ''}Get in!!`]);
  else if (won && margin >= 3) fan = pick(`${seed}f`, [`WHAT. A. PERFORMANCE. ${gf}-${ga} 🔥 ${scorerBit}`, `${gf}-${ga}! Absolute demolition job. This is the team I know ${tagOf(club)}`, `Ruthless today. ${gf} goals and it could've been more. ${scorerBit}`]);
  else if (won && xgf !== null && xga > xgf + 0.5) fan = pick(`${seed}f`, [cup ? 'Not pretty, not deserved, don\'t care. We\'re through 😅' : 'Not pretty, not deserved, don\'t care. 3 points 😅', `Robbery? Call it what you like. ${gf}-${ga} ✅`, 'Smash and grab. We take those all day.']);
  else if (won) fan = pick(`${seed}f`, [`Job done. ${gf}-${ga}. ${scorerBit}${scorerBit ? ' 👏' : ''}`, `${cup ? 'Through ✅' : '3 points ✅'} ${scorerBit ? `${scorerBit}. ` : ''}Onto the next one ${tagOf(club)}`, `Big win that. ${gf}-${ga} vs ${opp.short} 💪`]);
  else if (drew && xgf !== null && xgf > xga + 0.7) fan = pick(`${seed}f`, [`How did we not win that?? ${xgf.toFixed(1)} xG and one point. Finishing is a joke.`, `Dominated and drew ${gf}-${ga}. Need a striker. Simple.`]);
  else if (drew) fan = pick(`${seed}f`, [`${gf}-${ga}. Meh. Point's a point I guess`, 'Frustrating afternoon. Should be beating teams like that.', `Draw vs ${opp.short}. Not good enough if we want to go anywhere.`]);
  else if (derby) fan = pick(`${seed}f`, [`Losing the derby. Worst feeling in football. ${gf}-${ga}. Players should be ashamed.`, `Can't show my face at work tomorrow. ${gf}-${ga} to THEM 😡`]);
  else if (margin <= -3) fan = pick(`${seed}f`, [`${gf}-${ga}. Embarrassing. Absolutely embarrassing. Someone has to answer for this.`, `Humiliated. ${ga} conceded to ${opp.short}. Where's the fight? 😡`, `I paid to watch THAT? ${gf}-${ga}. Shambles.`]);
  else fan = pick(`${seed}f`, [`Lost ${gf}-${ga}. No ideas going forward again.`, `Another defeat. Something has to change ${tagOf(club)}`, `${gf}-${ga} to ${opp.short}. Defence asleep again.`]);
  const fanReplyPool = won ? ['Calm down, it\'s one game 😂', 'Told you we\'d be fine', 'Best we\'ve played all season'] : drew ? ['Glass half full: unbeaten 🤷', 'Can\'t win them all', 'Same old story'] : ['Relax, long season', 'Board need to back the manager', 'Been saying this for weeks'];
  out.push({ id: `${seed}-fan`, day: f.day, author: fanAccount(club, hash(`${seed}a`) % 3), text: fan, card, weight: 0.6 + (derby ? 0.4 : 0) + Math.abs(margin) * 0.08, tags: ['club'], replies: [{ author: fanAccount(club, 3 + (hash(`${seed}b`) % 3)), text: pick(`${seed}rp`, fanReplyPool) }] });
  // 2. The reporter's line.
  const scorers = goalsFor(r, us).map((g) => surname(g.name));
  const uniq = [...new Set(scorers)];
  const rep = won
    ? `${club.name} ${gf}-${ga} ${opp.name}: ${uniq.length ? `${uniq.slice(0, 3).join(', ')} ${uniq.length === 1 ? 'does' : 'do'} the damage` : (cup ? 'a clean sheet sees them through' : 'a clean sheet earns the points')}${derby ? ' in the derby' : ''}.`
    : drew ? `${club.name} and ${opp.name} ${cup ? `draw ${gf}-${ga}${r.pens ? ' and it goes to penalties' : ''}` : `share the points in a ${gf}-${ga} draw`}${uniq.length ? `. ${uniq.join(', ')} scored for ${club.short}` : ''}.`
      : `${opp.name} beat ${club.name} ${ga}-${gf}${derby ? ' in the derby' : ''}. Questions for the ${club.short} manager after ${margin <= -3 ? 'a heavy defeat' : 'another loss'}.`;
  out.push({ id: `${seed}-rep`, day: f.day, author: MEDIA.reporter, text: rep, weight: 0.5 + (derby ? 0.3 : 0), tags: ['club'] });
  // 3. Stats, when the numbers tell a story.
  let stat = null;
  if (xgf !== null && won && xga > xgf + 0.6) stat = `${club.short} beat ${opp.short} ${gf}-${ga} despite losing the xG battle ${xgf.toFixed(2)}–${xga.toFixed(2)}. Efficiency, or luck? 📊`;
  else if (xgf !== null && !won && xgf > xga + 0.8) stat = `${club.short} created ${xgf.toFixed(2)} xG to ${opp.short}'s ${xga.toFixed(2)}… and ${drew ? 'only drew' : 'lost'} ${gf}-${ga}. 📊`;
  else if (ts && ts.n >= 3) stat = `${ts.name} scores a hat-trick for ${club.short} against ${opp.short}. ⚽⚽⚽`;
  if (stat) out.push({ id: `${seed}-stat`, day: f.day, author: MEDIA.stats, text: stat, weight: 0.45, tags: ['club'] });
  // 4. A pundit, now and then.
  if (h01(`${seed}pd`) < 0.4) {
    const t = won ? pick(`${seed}pd2`, [`Good from ${club.name}. ${ts ? `${surname(ts.name)} was the difference.` : 'Organised, hard to break down.'}`, `${club.short} were the better side. ${xgf !== null && xgf > xga ? 'Created more, deserved it.' : 'Rode their luck a bit, mind.'}`])
      : drew ? pick(`${seed}pd2`, [cup ? `${club.name} should have finished that off in normal time.` : `Two points dropped for ${club.name} if you ask me.`, 'Fair result. Neither side did enough to win it.'])
        : pick(`${seed}pd2`, [`Worrying for ${club.name}. They look short of ideas.`, `${opp.name} wanted it more. Simple as that.`]);
    out.push({ id: `${seed}-pundit`, day: f.day, author: MEDIA.pundit, text: t, weight: 0.4, tags: ['club'] });
  }
  // 5. The other side's fans, after derbies and thrashings.
  if (derby || Math.abs(margin) >= 3) {
    const of = fanAccount(opp, hash(`${seed}o`) % 3);
    const t = ga > gf ? pick(`${seed}o`, [`${tagOf(club)} fans awfully quiet 😂 ${ga}-${gf}`, `Enjoy that one, ${club.short}? 🤣`, `${ga}-${gf}. Never in doubt.`]) : gf > ga ? pick(`${seed}o`, ['Not talking about it.', `${ga}-${gf}. I need a long walk.`, 'Deleting the app for a week.']) : 'A point in their place. We\'ll take it.';
    out.push({ id: `${seed}-opp`, day: f.day, author: of, text: t, weight: 0.4, tags: ['league'] });
  }
  return out;
}

function leaguePosts(state, fixtures, userId) {
  const out = [];
  const bigDays = new Set();
  fixtures.slice().sort((a, b) => Math.abs(b.result.home - b.result.away) - Math.abs(a.result.home - a.result.away)).forEach((f) => {
    if (f.homeId === userId || f.awayId === userId) return;
    const r = f.result;
    const h = state.clubs[f.homeId]; const a = state.clubs[f.awayId];
    const win = r.home > r.away ? h : r.away > r.home ? a : null;
    const lose = win === h ? a : win === a ? h : null;
    const big = Math.abs(r.home - r.away);
    const card = { type: 'score', home: h, away: a, hs: r.home, as: r.away, comp: DIVISION_NAMES[f.division || clubDivision(state, f.homeId)], round: `Round ${f.round}` };
    if (win && lose && (lose.reputation || 50) - (win.reputation || 50) >= 15) {
      out.push({ id: `${f.id}-upset`, day: f.day, author: MEDIA.daily, text: `SHOCK: ${win.name} stun ${lose.name} ${Math.max(r.home, r.away)}-${Math.min(r.home, r.away)} 😱`, card, weight: 0.55, tags: ['league'] });
    } else if (big >= 4 && !bigDays.has(f.day)) {
      bigDays.add(f.day);
      out.push({ id: `${f.id}-big`, day: f.day, author: MEDIA.stats, text: `${win.name} put ${big > 4 ? 'a whopping ' : ''}${Math.max(r.home, r.away)} past ${lose.name}. 🔥`, card, weight: 0.4, tags: ['league'] });
    }
  });
  return out;
}

/* ---------- transfers ---------- */

function transferPosts(state, from, userId) {
  const out = [];
  const userDiv = clubDivision(state, userId);
  const items = ((state.news && state.news.items) || []).filter((n) => n.season === state.calendar.season && n.day >= from);
  const signings = items.filter((n) => n.type === 'signing');
  const local = signings.filter((n) => state.clubs[n.clubId] && clubDivision(state, n.clubId) === userDiv);
  const biggest = signings.slice().sort((a, b) => (b.fee || 0) - (a.fee || 0)).slice(0, 4);
  [...new Map([...local, ...biggest].map((n) => [n.id, n])).values()].forEach((n) => {
    const club = state.clubs[n.clubId];
    out.push({ id: `${n.id}-ins`, day: n.day, author: MEDIA.insider, text: `🚨 Deal done: ${n.text}`, weight: 0.35 + Math.min(0.5, (n.fee || 0) / 8e8), tags: ['transfers', club && clubDivision(state, club.id) === userDiv ? 'league' : null].filter(Boolean), club });
    if (club && club.id !== userId && clubDivision(state, club.id) === userDiv && h01(`${n.id}fan`) < 0.6) {
      out.push({ id: `${n.id}-fan`, day: n.day, author: fanAccount(club, hash(n.id) % 3), text: pick(`${n.id}t`, ['Finally some ambition 👏', 'Decent signing. Not the one we needed though.', 'Who?? 😂 Trust the process I suppose', 'Love this. Welcome!']), weight: 0.25, tags: ['transfers', 'league'] });
    }
  });
  items.filter((n) => n.type === 'listing' && state.clubs[n.clubId] && clubDivision(state, n.clubId) === userDiv).slice(0, 6).forEach((n) => {
    out.push({ id: `${n.id}-rum`, day: n.day, author: MEDIA.insider, text: `Understand ${n.text.replace(/\.$/, '')}. Clubs already asking about him.`, weight: 0.25, tags: ['transfers', 'league'] });
  });
  // The user's own signings: fans judge them against the squad.
  const club = state.clubs[userId];
  const squad = (club.playerIds || []).map((id) => state.players[id]).filter(Boolean);
  const avg = squad.length ? squad.reduce((t, p) => t + p.ovr, 0) / squad.length : 60;
  squad.forEach((p) => {
    const t = (p.transfers || []).find((x) => x.season === state.calendar.season && x.day >= from && x.to === club.name);
    if (!t) return;
    const good = p.ovr >= avg + 3;
    const fee = t.fee ? `€${(t.fee / 1e6).toFixed(1)}M` : 'a free';
    out.push({ id: `${p.id}-sign`, day: t.day, author: fanAccount(club, hash(p.id) % 3), text: good ? pick(`${p.id}g`, [`WELCOME ${surname(p.name).toUpperCase()} 🔥 Proper signing this. ${tagOf(club)}`, `${p.name} for ${fee}?? Steal of the window 👏`]) : pick(`${p.id}b`, [`${p.name}? Not sure about this one… prove me wrong 🤷`, `${fee} on ${surname(p.name)}. Hope the scouts know something we don't.`]),
      card: { type: 'player', player: p, club, fee }, weight: 0.55, tags: ['club', 'transfers'] });
  });
  return out;
}

/* ---------- club status ---------- */

function clubPosts(state, userId) {
  const out = [];
  const day = state.calendar.day;
  const club = state.clubs[userId];
  const squad = (club.playerIds || []).map((id) => state.players[id]).filter(Boolean);
  const best = squad.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 14);
  squad.filter((p) => p.injuryDays >= 14 && best.includes(p)).forEach((p) => {
    const d = Math.max(day - 3, day - (hash(p.id) % 4));
    out.push({ id: `${p.id}-inj-${p.injuryDays > 40 ? 'long' : 'short'}`, day: d, author: MEDIA.reporter, text: `Blow for ${club.name}: ${p.name} is expected to miss around ${Math.round(p.injuryDays / 7)} week${p.injuryDays >= 14 ? 's' : ''}.`, weight: 0.4, tags: ['club'] });
  });
  best.filter((p) => (p.contractYears || 0) <= 1 && p.ovr >= 70).slice(0, 2).forEach((p) => {
    out.push({ id: `${p.id}-contract`, day: day - (hash(`${p.id}c`) % 12), author: fanAccount(club, hash(p.id) % 3), text: `Can someone at the club sort ${surname(p.name)}'s contract out please 🙏 Can't lose him for nothing.`, weight: 0.3, tags: ['club'] });
  });
  // Matchday hype for the next game.
  const next = allFixtures(state).filter((f) => !f.result && (f.homeId === userId || f.awayId === userId) && f.day >= day && f.day <= day + 3).sort((a, b) => a.day - b.day)[0];
  if (next) {
    const opp = state.clubs[next.homeId === userId ? next.awayId : next.homeId];
    const when = next.day === day ? 'today' : next.day === day + 1 ? 'tomorrow' : (next.day - day === 2 ? 'in two days' : 'in three days');
    const derby = opp.id === club.rival;
    out.push({ id: `hype-${next.id}`, day, author: fanAccount(club, hash(next.id) % 3), text: derby ? `DERBY ${when.toUpperCase()} 🔥🔥 ${tagOf(club)} v ${tagOf(opp)}. Nothing else matters.` : pick(`hype${next.id}`, [`${opp.name} ${when}. Need a big performance 💪 ${tagOf(club)}`, `Matchday ${when}! ${club.short} v ${opp.short}. Predictions? 👇`, next.competition ? `Cup tie ${when}. Let's have a run this year 🏆` : `Can't wait for ${when}. Three points or bust.`]), weight: derby ? 0.7 : 0.35, tags: ['club'] });
  }
  const conf = state.board ? state.board.confidence : 60;
  const mgrName = state.manager && state.manager.profile && state.manager.profile.name ? state.manager.profile.name : '';
  const mood = fanScore(state);
  const tableNow = computeTable(state, clubDivision(state, userId));
  const pos = tableNow.findIndex((r) => r.clubId === userId) + 1;
  const played = tableNow[0] ? tableNow[0].p : 0;
  const weekDay = day - (day % 7);
  if (played >= 3) {
    if (conf < 35 || mood < 35) out.push({ id: `mgr-out-${weekDay}`, day: weekDay, author: fanAccount(club, 4), text: `${ordinal(pos)} in the league. Board confidence on the floor. Time for a change? #${mgrName ? `${clean(surname(mgrName))}Out` : `${club.short}ManagerOut`}`, weight: 0.6, tags: ['club'] });
    else if (conf > 75 && mood > 60) out.push({ id: `mgr-in-${weekDay}`, day: weekDay, author: fanAccount(club, 5), text: `Say what you want, ${mgrName ? surname(mgrName) : 'the manager'} has us flying. ${ordinal(pos)} and playing proper football 👏 ${tagOf(club)}`, weight: 0.5, tags: ['club'] });
    const top = tableNow[0];
    if (top) out.push({ id: `table-${weekDay}`, day: weekDay, author: MEDIA.stats, text: `${DIVISION_NAMES[clubDivision(state, userId)]} after ${played} ${pl(played, 'games')}: ${top.name} lead on ${top.pts} pts. ${tableNow[1] ? (top.pts === tableNow[1].pts ? `${tableNow[1].name} level on points.` : `${tableNow[1].name} ${top.pts - tableNow[1].pts} behind.`) : ''} 📊`, card: { type: 'table', rows: tableNow.slice(0, 5), userId }, weight: 0.35, tags: ['league'] });
    const pundit = pos <= 2 ? `${club.name} look the real deal this season. Hard to see anyone stopping them.` : pos > tableNow.length - 3 ? `I'll be honest, ${club.name} are in trouble. No identity, no confidence.` : null;
    if (pundit) out.push({ id: `pundit-${weekDay}`, day: weekDay, author: MEDIA.pundit, text: pundit, weight: 0.45, tags: ['club'] });
  }
  return out;
}

/** The whole feed, newest first. Each post: { id, day, author, text, card, weight, likes, reposts, replies, tags, ago }. */
export function buildFeed(state) {
  const userId = state.userClubId;
  const club = state.clubs[userId];
  if (!club) return { posts: [], trending: [] };
  const day = state.calendar.day;
  const from = day - WINDOW;
  const fixtures = allFixtures(state).filter((f) => f.result && f.day >= from && f.day <= day && (!f.season || f.season === state.calendar.season));
  const rivalId = club.rival || null;
  const userDiv = clubDivision(state, userId);
  firstWords = {};
  Object.values(state.clubs).forEach((c) => { const w = clean(c.name.replace(/^(FC|AFC|SC|AC|CF)\s+/i, '').split(/\s+/)[0] || ''); firstWords[w] = (firstWords[w] || 0) + 1; });
  const posts = [
    ...fixtures.filter((f) => f.homeId === userId || f.awayId === userId).flatMap((f) => userMatchPosts(state, f, userId, rivalId)),
    ...leaguePosts(state, fixtures.filter((f) => !f.competition && state.clubs[f.homeId] && clubDivision(state, f.homeId) === userDiv), userId),
    ...transferPosts(state, from, userId),
    ...clubPosts(state, userId),
  ].filter((p) => p.day >= from && p.day <= day);
  posts.forEach((p) => {
    const e = engagement(p.id, p.weight || 0.3, p.author.club || p.club || club);
    p.likes = e.likes; p.reposts = e.reposts; p.replyCount = e.replies + (p.replies ? p.replies.length : 0);
    p.ago = day - p.day <= 0 ? 'Today' : `${day - p.day}d`;
  });
  posts.sort((a, b) => b.day - a.day || (b.weight || 0) - (a.weight || 0));
  // Trending: hashtags and names that turn up most, weighted by engagement.
  const counts = {};
  posts.forEach((p) => {
    (p.text.match(/#[A-Za-z0-9_]+/g) || []).forEach((t) => { counts[t] = (counts[t] || 0) + p.likes; });
    if (p.card && p.card.type === 'player') counts[p.card.player.name] = (counts[p.card.player.name] || 0) + p.likes;
    if (p.card && p.card.type === 'score') [p.card.home, p.card.away].forEach((c) => { const t = tagOf(c); counts[t] = (counts[t] || 0) + p.likes * 0.6; });
    if (p.club) { const t = tagOf(p.club); counts[t] = (counts[t] || 0) + p.likes * 0.4; }
  });
  const trending = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([tag, n]) => ({ tag, posts: Math.round(n / 7) }));
  return { posts, trending, mood: fanScore(state) };
}
