// FM-Lite · ui/match/broadcast.js — what the TV-style match presentation shows (2.48). See ARCHITECTURE.md.
// Read-only: it only looks at the save, never changes it, and uses no random numbers, so it can't affect a match.
import { DIVISION_NAMES } from '../../game/config.js';
import { allFixtures, clubDivision, computeTable, cupName, resultLetter } from '../../game/selectors.js';
import { gameDate, ordinal } from '../../game/utils.js';

const WEATHER = { clear: 'Clear skies', cloudy: 'Overcast', rain: 'Rain', snow: 'Snow', fog: 'Mist' };

/** Last five results for a club in any competition, oldest first. */
function formOf(state, clubId) {
  return allFixtures(state)
    .filter((f) => f.result && (f.homeId === clubId || f.awayId === clubId))
    .sort((a, b) => a.day - b.day)
    .slice(-5)
    .map((f) => resultLetter(f, clubId));
}

/** League position, points and played for a club (null when the table has none for it). */
function tableSpot(state, clubId) {
  const div = clubDivision(state, clubId);
  const table = computeTable(state, div);
  const i = table.findIndex((r) => r.clubId === clubId);
  if (i < 0 || !table[i].p) return null; // nothing to show before the first game
  return { pos: i + 1, label: ordinal(i + 1), pts: table[i].pts, p: table[i].p, division: DIVISION_NAMES[div] };
}

/** The club's top scorer this season (league and cups together), if anyone has scored. */
function topScorer(state, clubId) {
  const club = state.clubs[clubId];
  const best = (club.playerIds || []).map((id) => state.players[id]).filter((p) => p && p.stats && p.stats.goals > 0)
    .sort((a, b) => b.stats.goals - a.stats.goals || b.stats.assists - a.stats.assists)[0];
  return best ? { id: best.id, name: best.name, goals: best.stats.goals } : null;
}

/** Everything the intro, scorebug and captions need for one fixture. */
export function broadcastInfo(state, fixture, venue) {
  const home = state.clubs[fixture.homeId];
  const away = state.clubs[fixture.awayId];
  const compName = fixture.competition ? (fixture.compName || cupName(state)) : DIVISION_NAMES[clubDivision(state, home.id)];
  const round = fixture.competition ? fixture.roundName : `Matchday ${fixture.round}`;
  const sameLeague = !fixture.competition && clubDivision(state, home.id) === clubDivision(state, away.id);
  const earlier = allFixtures(state)
    .filter((f) => f.result && f.id !== fixture.id && ((f.homeId === home.id && f.awayId === away.id) || (f.homeId === away.id && f.awayId === home.id)))
    .sort((a, b) => b.day - a.day)[0];
  const side = (club) => ({
    id: club.id, club, name: club.name, short: club.short, primary: club.primary, secondary: club.secondary,
    form: formOf(state, club.id),
    table: sameLeague ? tableSpot(state, club.id) : null,
    scorer: topScorer(state, club.id),
  });
  const v = venue || {};
  return {
    compName,
    compNames: [compName, fixture.compShort].filter(Boolean),
    round,
    date: gameDate(fixture.season || state.calendar.season, fixture.day || state.calendar.day),
    kickoff: v.evening ? (fixture.competition ? '20:00' : '19:45') : '15:00',
    ground: fixture.neutral ? 'Neutral venue' : (v.ground || `${home.name} home ground`),
    attendance: v.attendance || null,
    capacity: v.capacity || null,
    weather: WEATHER[v.weather] || null,
    leg: fixture.agg ? 'Second leg' : null,
    lastMeeting: earlier ? { homeShort: state.clubs[earlier.homeId].short, awayShort: state.clubs[earlier.awayId].short, home: earlier.result.home, away: earlier.result.away } : null,
    home: side(home),
    away: side(away),
  };
}
