// FM-Lite · ui/match/venue.js — what the 3D view needs to build the ground (2.11). See ARCHITECTURE.md.
// Pure and repeatable: it never calls the game's random numbers, so it can't change a match. Kick-off time and
// weather are visual only (the match engine has neither).
import { baseDemand, clubGround } from '../../game/stadium.js';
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
  return clubGround(state, club).capacity; // 2.40: real grounds
}

/**
 * The venue for a fixture: capacity, attendance (the user's gate formula without its random part), kits, kick-off
 * (evening = floodlights), weather ('clear', 'cloudy', 'rain', 'snow', 'fog'), time ('day', 'dusk', 'evening') and cold
 * (players' breath shows).
 */
export function matchVenue(state, fixture) {
  const home = state.clubs[fixture.homeId];
  const away = state.clubs[fixture.awayId];
  const key = String(fixture.id || `${fixture.homeId}-${fixture.awayId}-${fixture.day}`);
  const cup = !!fixture.competition; // 2.35: any cup or super cup tie
  const capacity = fixture.neutral ? 60000 : stadiumCapacity(state, home);
  const ground = clubGround(state, home);
  const demand = (ground.base && !fixture.neutral ? baseDemand(home, ground.base) : 4000 + (home.reputation || 50) * 180) * (cup ? (fixture.neutral ? 1.6 : 1.2) : 1) * (0.9 + 0.2 * hash01(`${key}|att`));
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
  else if ((winter || autumn) && roll < wet + 0.07) weather = 'fog'; // 3.0: mist in the colder months
  else if (roll < wet + 0.25) weather = 'cloudy';
  // 3.0: time of day — afternoon, a late kick-off at dusk (low golden sun, floodlights coming on), or evening.
  const time = evening ? 'evening' : hash01(`${key}|dusk`) < (winter ? 0.45 : 0.25) ? 'dusk' : 'day';
  const cold = weather === 'snow' || (winter && (time !== 'day' || weather === 'fog')); // breath shows

  return {
    ground: fixture.neutral ? null : ground.name,
    capacity,
    attendance,
    evening,
    weather,
    time,
    cold,
    home: { primary: home.primary || '#334155', secondary: home.secondary || '#f8fafc' },
    away: { primary: away.primary || '#334155', secondary: away.secondary || '#f8fafc' },
  };
}
