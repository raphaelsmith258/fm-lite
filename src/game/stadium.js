// FM-Lite · game/stadium.js
// 2.40: every club has a real ground ({ name, capacity }, from the database or estimated from reputation). Your
// stadium upgrades now add seats to that ground instead of replacing it with a generic one. Old saves (no
// club.stadium) keep the old Community Ground → Elite Arena ladder.
import { FACILITIES } from './config.js';

/** Capacity multiplier and name for each stadium level, on a real ground. */
export const EXPANSION = [null, 1, 1.08, 1.16, 1.25, 1.35];
export const EXPANSION_NAMES = [null, 'Current ground', 'Extra seating', 'New stand', 'Stand rebuild', 'Full redevelopment'];
/** Matchday income per fan on a real ground (real capacities are bigger than the old ladder's). */
export const REAL_GATE = 0.5;

/** A ground size for a club with no data: about 3,500 at reputation 50, 20,000 at 70, 60,000 at 90. */
export const defaultCapacity = (rep) => Math.max(1500, Math.min(90000, Math.round((2000 + 70000 * (Math.max(0, (rep || 50) - 40) / 55) ** 2.2) / 500) * 500));
/** A seed's ground: the database's name and capacity, otherwise "<club> Stadium" sized by reputation. */
export const seedStadium = (seed) => ({ name: seed.stadium || `${seed.name} Stadium`, capacity: seed.capacity || defaultCapacity(seed.rep) });

const userLevel = (s) => (s && s.facilities && s.facilities.stadium) || 1;
const userClub = (s) => s && s.clubs && s.clubs[s.userClubId];

/** A facility level's details. On a real ground, stadium levels are expansions of it. */
export function facilityLevel(s, key, level) {
  const club = userClub(s);
  if (key === 'stadium' && club && club.stadium) {
    const lv = Math.max(1, Math.min(5, level));
    return { name: lv === 1 ? club.stadium.name : `${club.stadium.name}: ${EXPANSION_NAMES[lv].toLowerCase()}`, capacity: Math.round((club.stadium.capacity * EXPANSION[lv]) / 100) * 100 };
  }
  return FACILITIES[key].levels[level];
}

/** A club's ground today: name and capacity (yours includes your upgrades). */
export function clubGround(s, club) {
  if (club && club.stadium) {
    if (club.id === s.userClubId) return { name: club.stadium.name, capacity: facilityLevel(s, 'stadium', userLevel(s)).capacity, base: club.stadium.capacity };
    return { name: club.stadium.name, capacity: club.stadium.capacity, base: club.stadium.capacity };
  }
  if (club && club.id === s.userClubId && s.facilities && FACILITIES.stadium.levels[userLevel(s)]) {
    const l = FACILITIES.stadium.levels[userLevel(s)];
    return { name: l.name, capacity: l.capacity, base: null };
  }
  const rep = (club && club.reputation) || 50;
  return { name: null, capacity: Math.max(5000, Math.min(80000, Math.round((3000 + Math.max(0, rep - 40) ** 2 * 22) / 500) * 500)), base: null };
}

/** How many want a ticket before form, table and price: a share of the ground that grows with reputation. */
export const baseDemand = (club, base) => base * Math.min(1.1, 0.42 + (club.reputation || 50) / 160);
