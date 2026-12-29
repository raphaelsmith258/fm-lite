// FM-Lite · ui/moments/moments.js — big moments (2.52). See ARCHITECTURE.md.
// Read-only: works out from the save which big moments have happened (trophies, clinching the title, promotion,
// relegation, manager milestones) and what's at stake in a match. Which moments you've already seen is kept on
// this computer (localStorage, per game), so nothing is added to the save.
import { pl } from '../../game/plural.js';
import { DIVISION_NAMES, divTier } from '../../game/config.js';
import { allFixtures, clubDivision, computeTable, cupActive, cupName } from '../../game/selectors.js';

const SEEN_KEY = 'fmlite.moments';

function seenStore() { try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || {}; } catch { return {}; } }
export function seenFor(gameId) { const s = seenStore(); return s[gameId] || null; }
export function markSeen(gameId, keys) {
  try {
    const s = seenStore();
    const set = new Set(s[gameId] || []);
    keys.forEach((k) => set.add(k));
    s[gameId] = [...set].slice(-400);
    localStorage.setItem(SEEN_KEY, JSON.stringify(s));
  } catch { /* storage off: moments may show again next time */ }
}

/** League games each club still has to play this season. */
function remaining(state, ids) {
  const left = Object.fromEntries(ids.map((id) => [id, 0]));
  state.fixtures.forEach((f) => { if (!f.result && left[f.homeId] !== undefined && left[f.awayId] !== undefined) { left[f.homeId] += 1; left[f.awayId] += 1; } });
  return left;
}

/** The club's last finished match in a competition (for the final score on a trophy scene). */
function lastTie(state, clubId, compId) {
  return allFixtures(state).filter((f) => f.result && f.competition === compId && (f.homeId === clubId || f.awayId === clubId)).sort((a, b) => b.day - a.day)[0] || null;
}
function tieLine(state, f, clubId) {
  if (!f) return null;
  const home = f.homeId === clubId;
  const opp = state.clubs[home ? f.awayId : f.homeId];
  const r = f.result;
  const us = home ? r.home : r.away; const them = home ? r.away : r.home;
  const pens = r.pens ? ` (${home ? r.pens.home : r.pens.away}–${home ? r.pens.away : r.pens.home} pens)` : '';
  return { opp, us, them, text: `${us}–${them} v ${opp.name}${pens}${r.aet && !r.pens ? ' (aet)' : ''}`, round: f.roundName || '' };
}
function topScorers(state, clubId, n = 3) {
  const club = state.clubs[clubId];
  return (club.playerIds || []).map((id) => state.players[id]).filter((p) => p && p.stats && p.stats.goals > 0)
    .sort((a, b) => b.stats.goals - a.stats.goals).slice(0, n).map((p) => ({ id: p.id, name: p.name, goals: p.stats.goals }));
}

/** Every big moment the save shows right now. Each has a stable `key`. */
export function momentsOf(state) {
  const out = [];
  const uid = state.userClubId;
  const club = state.clubs[uid];
  if (!club) return out;
  const season = state.calendar.season;
  // Domestic cup.
  if (cupActive(state) && state.cup.winnerId === uid) {
    const tie = tieLine(state, lastTie(state, uid, 'cup'), uid);
    out.push({ key: `cup|${season}|${state.cup.nation || ''}`, type: 'trophy', title: `${cupName(state)} winners`, comp: cupName(state), compNames: [cupName(state)], club, season, tie, scorers: topScorers(state, uid) });
  }
  // League cups, super cups, continental and world competitions.
  if (state.comps && state.comps.season === season) {
    state.comps.list.filter((c) => c.winnerId === uid).forEach((c) => {
      const tie = tieLine(state, lastTie(state, uid, c.id), uid);
      out.push({ key: `comp|${season}|${c.id}`, type: 'trophy', title: `${c.name} winners`, comp: c.name, compNames: [c.name, c.short].filter(Boolean), club, season, tie, scorers: topScorers(state, uid), big: c.kind === 'continental' || c.kind === 'world' });
    });
  }
  // League title: as soon as nobody can catch you.
  const div = clubDivision(state, uid);
  const table = computeTable(state, div);
  if (table.length > 1 && table[0].clubId === uid && table[0].p > 0) {
    const left = remaining(state, table.map((r) => r.clubId));
    const best = Math.max(...table.slice(1).map((r) => r.pts + 3 * (left[r.clubId] || 0)));
    const allDone = Object.values(left).every((n) => n === 0);
    if (table[0].pts > best || allDone) {
      const r = table[0];
      out.push({ key: `league|${season}|${div}`, type: 'title', title: `${DIVISION_NAMES[div]} champions`, comp: DIVISION_NAMES[div], compNames: [DIVISION_NAMES[div]], club, season,
        record: `P${r.p} W${r.w} D${r.d} L${r.l} · ${r.pts} pts`, early: left[uid] > 0 ? left[uid] : 0, scorers: topScorers(state, uid), big: divTier(div) === 1 });
    }
  }
  // Promotion / relegation, from the season review.
  const rev = (state.reviews || [])[0];
  if (rev && rev.clubId === uid && rev.movement) {
    out.push({ key: `move|${rev.season}|${rev.movement}`, type: rev.movement, title: rev.movement === 'promoted' ? 'Promoted!' : 'Relegated', comp: rev.divisionName, club, season: rev.season,
      record: `${rev.pos}${['st', 'nd', 'rd'][rev.pos - 1] || 'th'} of ${rev.teams} · P${rev.record.p} W${rev.record.w} D${rev.record.d} L${rev.record.l} · ${rev.record.pts} pts` });
  }
  // Manager milestones at this club.
  const stint = state.manager && (state.manager.stints || []).find((s) => s.clubId === uid && s.toSeason === null);
  if (stint) {
    [50, 100, 150, 200, 300, 400, 500].filter((n) => stint.p >= n).slice(-1).forEach((n) => {
      out.push({ key: `games|${uid}|${n}`, type: 'milestone', title: `${n} ${pl(n, 'games')} in charge`, club, text: `${stint.w} ${pl(stint.w, 'wins')}, ${stint.d} ${pl(stint.d, 'draws')}, ${stint.l} defeats at ${club.name} (${Math.round((stint.w / Math.max(1, stint.p)) * 100)}% won).` });
    });
    [50, 100, 200, 300].filter((n) => stint.w >= n).slice(-1).forEach((n) => {
      out.push({ key: `wins|${uid}|${n}`, type: 'milestone', title: `${n} wins with ${club.short}`, club, text: `Your ${n}th win as ${club.name} manager.` });
    });
  }
  return out;
}

/**
 * What's at stake in a match: { tone, headline, text } or null.
 * Title clinchers, title deciders, relegation battles, finals and derbies.
 */
export function matchStakes(state, fixture) {
  const uid = state.userClubId;
  if (!fixture) return null;
  const oppId = fixture.homeId === uid ? fixture.awayId : fixture.homeId;
  const opp = state.clubs[oppId];
  const round = String(fixture.roundName || '');
  if (fixture.competition && /final/i.test(round) && !/semi|quarter|1\/|round of/i.test(round)) {
    return { tone: 'gold', headline: `${fixture.compName || cupName(state)} final`, text: `One game from silverware. ${opp ? `Beat ${opp.name} and the trophy is yours.` : ''}` };
  }
  if (!fixture.competition) {
    const div = clubDivision(state, uid);
    const table = computeTable(state, div);
    const n = table.length;
    const i = table.findIndex((r) => r.clubId === uid);
    const j = table.findIndex((r) => r.clubId === oppId);
    if (i >= 0 && j >= 0) {
      const left = remaining(state, table.map((r) => r.clubId));
      const me = table[i];
      if (i === 0) {
        const others = table.slice(1).map((r) => r.pts + 3 * Math.max(0, (left[r.clubId] || 0) - (r.clubId === oppId ? 1 : 0)));
        const maxOther = Math.max(...others);
        const drawMax = Math.max(...table.slice(1).map((r) => r.pts + (r.clubId === oppId ? 1 : 0) + 3 * Math.max(0, (left[r.clubId] || 0) - (r.clubId === oppId ? 1 : 0))));
        if (me.pts + 1 > drawMax) return { tone: 'gold', headline: 'A point makes you champions', text: `Avoid defeat against ${opp.name} and the ${DIVISION_NAMES[div]} title is yours.` };
        if (me.pts + 3 > maxOther) return { tone: 'gold', headline: 'Win and you are champions', text: `Three points against ${opp.name} seals the ${DIVISION_NAMES[div]} title.` };
      }
      const gamesLeft = left[uid] || 0;
      if (gamesLeft <= 6 && i <= 1 && j <= 1 && Math.abs(me.pts - table[j].pts) <= 3) {
        return { tone: 'gold', headline: 'Title decider', text: `1st v 2nd with ${gamesLeft} game${gamesLeft === 1 ? '' : 's'} left. ${me.pts === table[j].pts ? 'Level on points.' : `${Math.abs(me.pts - table[j].pts)} point${Math.abs(me.pts - table[j].pts) === 1 ? '' : 's'} between you.`}` };
      }
      const drop = n >= 10 ? 3 : 2;
      const safe = table[n - drop - 1];
      if (gamesLeft <= 8 && safe && i >= n - drop - 2 && j >= n - drop - 3) {
        return { tone: 'red', headline: 'Relegation six-pointer', text: `Both sides are fighting the drop. ${i >= n - drop ? `You're in the bottom ${drop}.` : `You're ${me.pts - table[n - drop].pts} point${me.pts - table[n - drop].pts === 1 ? '' : 's'} above the drop.`}` };
      }
      if (gamesLeft <= 3 && i >= n - drop - 1) {
        return { tone: 'red', headline: 'Fighting for survival', text: `${gamesLeft} game${gamesLeft === 1 ? '' : 's'} left. Every point counts now.` };
      }
    }
  }
  if (opp && state.clubs[uid] && state.clubs[uid].rival === oppId) return { tone: 'red', headline: 'Derby day', text: `${opp.name}. Bragging rights on the line.` };
  return null;
}
