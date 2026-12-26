// FM-Lite · ui/match/venue.js — what the 3D view needs to build the ground (2.11). See ARCHITECTURE.md.
// Pure and repeatable: it never calls the game's random numbers, so it can't change a match. Kick-off time and
// weather are visual only (the match engine has neither).
import { CONFIG, FACILITIES, divNation } from '../../game/config.js';

/** A stable 0–1 number from a string. */
const hash01 = (str) => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 100003) / 100003;
};

const SOUTHERN = new Set(['RSA', 'BRA', 'ARG']); // winter is June–August
const SNOWY = new Set(['GER', 'NED', 'ENG', 'FRA', 'ITA']); // snow possible in mid-winter

/** Ground size for a club: your stadium from Facilities; other clubs scale with reputation (5k–80k). */
export function stadiumCapacity(state, club) {
  if (club.id === state.userClubId && state.facilities && FACILITIES.stadium.levels[state.facilities.stadium]) {
    return FACILITIES.stadium.levels[state.facilities.stadium].capacity;
  }
  const rep = club.reputation || 50;
  return Math.max(5000, Math.min(80000, Math.round((3000 + Math.max(0, rep - 40) ** 2 * 22) / 500) * 500));
}

/**
 * The venue for a fixture: capacity, attendance (the user's gate formula without its random part), kits, kick-off
 * (evening = floodlights) and weather ('clear', 'cloudy', 'rain', 'snow').
 */
export function matchVenue(state, fixture) {
  const home = state.clubs[fixture.homeId];
  const away = state.clubs[fixture.awayId];
  const key = String(fixture.id || `${fixture.homeId}-${fixture.awayId}-${fixture.day}`);
  const cup = !!fixture.competition; // 2.35: any cup or super cup tie
  const capacity = fixture.neutral ? 60000 : stadiumCapacity(state, home);
  const demand = (4000 + (home.reputation || 50) * 180) * (cup ? (fixture.neutral ? 1.6 : 1.2) : 1) * (0.9 + 0.2 * hash01(`${key}|att`));
  const attendance = Math.round(Math.min(capacity, demand));

  const season = fixture.season || (state.calendar && state.calendar.season) || 1;
  const date = new Date(Date.UTC(CONFIG.START_YEAR + season - 1, 7, 1));
  date.setUTCDate(date.getUTCDate() + (fixture.day || 1) - 1);
  const month = date.getUTCMonth(); // 0 = January
  const nation = divNation(home.division || 1);
  const winter = SOUTHERN.has(nation) ? [5, 6, 7].includes(month) : [11, 0, 1].includes(month);
  const autumn = SOUTHERN.has(nation) ? [3, 4, 8].includes(month) : [9, 10, 2].includes(month);

  const midweek = (fixture.day || 0) % 7 === 6;
  const evening = midweek || cup || hash01(`${key}|eve`) < 0.3 || (winter && hash01(`${key}|eve2`) < 0.4);

  const wet = 0.12 + (winter ? 0.2 : autumn ? 0.1 : 0);
  const roll = hash01(`${key}|wx`);
  let weather = 'clear';
  if (roll < wet) weather = winter && SNOWY.has(nation) && hash01(`${key}|snow`) < 0.45 ? 'snow' : 'rain';
  else if (roll < wet + 0.25) weather = 'cloudy';

  return {
    capacity,
    attendance,
    evening,
    weather,
    home: { primary: home.primary || '#334155', secondary: home.secondary || '#f8fafc' },
    away: { primary: away.primary || '#334155', secondary: away.secondary || '#f8fafc' },
  };
}
