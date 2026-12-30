// FM-Lite · game/config.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { M, scaled } from './moneyScale.js';
import { CONFED, EXTRA_CUP_NAMES, EXTRA_DIVISIONS, EXTRA_NAME_POOLS, EXTRA_NATIONS, EXTRA_SEEDS, INTL_NAME_POOLS, INTL_NATIONS, WORLD_SLOT_BASE } from './worldLeagues.js';
import { pushEvent } from './engine/match.js';
import { DPOS } from './engine/tactics.js';
import { NATION_ALIASES, OTHER_NATIONS } from './nations.js';
import { clamp, deepClone, other, pick, rand, randInt, uid } from './utils.js';

/* =============================================================================
   1. CONFIG & STATIC DATA
   ========================================================================== */

export const CONFIG = {
  STATE_VERSION: 6,
  /** 'auto' = full engine in the nation you manage in, quick results elsewhere (or as set per league in Settings); 'full' or 'quick' forces every league. */
  MATCH_DETAIL: 'auto',
  SAVE_KEY_AUTO: 'fm-lite:autosave',
  SAVE_KEY_MANUAL: 'fm-lite:manual',
  CURRENCY: '€',
  START_YEAR: 2026,
  SQUAD_TEMPLATE: { GK: 2, DEF: 7, MID: 6, FWD: 5 },
  FIRST_MATCH_DAY: 3,
  MATCH_INTERVAL_DAYS: 7,
  DAILY_FITNESS_RECOVERY: 9,
  BENCH_SIZE: 7,
  MAX_SUBS: 5,
  MIN_SQUAD: 16,
  MAX_SQUAD: 36,
  AI_MIN_SQUAD: 18,
  /** A regular moves to a smaller club only if it's at most this much less famous (reputation points). */
  STEP_DOWN_TOLERANCE: 12,
  /** Squad top-ups take free agents up to this many OVR above the club's usual new-player level. */
  FREE_AGENT_TOPUP_MAX: -2,
  /** Computer clubs let unwanted players go when their contracts end (free transfers). */
  AI_FREE_TRANSFERS: true,
  /** Computer clubs above AI_BUDGET_COMFORT × their starting budget reinvest this share of the excess each season. */
  AI_BUDGET_COMFORT: 1.5,
  AI_REINVEST_SHARE: 0.4,
  /** How much recent form (average rating) counts when computer clubs pick transfer targets. */
  AI_FORM_WEIGHT: 2.5,
  /** Computer squads are topped up to AI_MIN_SQUAD + this when they fall below AI_MIN_SQUAD + AI_TOPUP_TRIGGER. */
  AI_TOPUP_TRIGGER: 2,
  MARKET_SIZE: 24,
  OFFER_CHANCE: 0.08,
  OFFER_EXPIRY_DAYS: 5,
  INBOX_LIMIT: 150,
  MS_PER_MINUTE: 1000, // quiet play: 1 in-game minute per real second at 1x
  HIGHLIGHT_CLOCK_FACTOR: 0.12, // clock runs at 12% speed while a key highlight plays
  BASE_CHANCE: 0.165, // was 0.14 (too few goals: 1.97/game → now ~2.75)
  HOME_ADVANTAGE: 1.13, // home side's share of possession
  // Match-engine tuning knobs (found by the automated test harness; see TESTING.md)
  HOME_CHANCE: 1.24, // 2.5: re-tuned (tools/tune_real.js) after the shot-sharing changes // home side's chance of turning possession into a shot
  LATE_CHANCE: 0.46, // extra chances late on (tired legs, chasing teams): +x at 90' rising from 60'
  CORNER_RATE: 0.078,
  FOUL_RATE: 0.168, // per minute, for the side out of possession
  YELLOW_SHARE: 0.21, // share of fouls that are booked
  RED_SHARE: 0.001, // share of fouls that are straight reds
  BOOKED_CAUTION: 0.15, // a booked player's chance of committing the next foul (1 = no change, 0.35 = much more careful)
  // World-balance knobs (see TESTING.md)
  AI_YOUTH_PER_SEASON: 1, // youngsters each AI club adds from its own academy every season
  AI_YOUTH_HEADROOM: [6, 18], // potential above current ability for those youngsters
  AI_RUNNING_COST: 1.0, // weekly running costs for AI clubs, as a share of reputation x 1,000 (scaled by ECONOMY.AI_COST)
  // 2.24: the economy. A season is about 17 weeks, so weekly wages are a small bill next to season-long income;
  // these scales bring income in line (a passive mid-table club roughly breaks even).
  ECONOMY: scaled({ GATE: 0.7, TV: 0.5, LEAGUE_PRIZE: { 1: [60000, 45000], 2: [25000, 20000] }, AI_COST: 0.3 }, { only: ['LEAGUE_PRIZE'] }),
  ACADEMY_MAX_PROSPECTS: 8,
  ACADEMY_INTAKE_DAYS: 30,
  YOUTH_TRIAL_COOLDOWN: 14,
  get YOUTH_TRIAL_COST() { return M(25000); },
  YOUTH_MIN_PROMOTE_AGE: 16,
  YOUTH_MAX_AGE: 19,
  SCOUT_ASSIGNMENT_DAYS: 7,
  AI_TRANSFER_WEEKDAY: 3, // AI clubs audit squads and trade on day % 7 === 3
  AI_MAX_MOVES_PER_WEEK: 4,
  AI_MAX_SIGNINGS_PER_SEASON: 3,
  AI_UPGRADE_GAP: 3, // only chase an upgrade when the weakest starter is this far below the XI average
  LOAN: { MAX_AGE: 23, MAX_OUT: 10, MAX_PER_CLUB: 2, DEV_MULT: 1.3, REPORT_EVERY: 28, STARTER_PREF: 8, PREDICT_PREF: 4 }, // youth loans: who, how many, growth bonus with minutes
  TRANSFER_WINDOWS: [[1, 28], [57, 77]], // [firstDay, lastDay] of each window within a season
  RESALE_LOCK_DAYS: 60, // a player can't be sold on again this soon after joining
  AI_MAX_SQUAD: 25,
  AI_USER_BID_CHANCE: 0.45,
  CONTRACT_UNHAPPY_WEEKS: 6,
  NEWS_LIMIT: 60,
  ASSISTANT: {
    PROTECT_YOUTH_AGE: 21, // never suggest selling players this age or younger
    MIN_HEALTHY_SQUAD: 22, // never suggest sales that take the squad below this
    TRIM_ABOVE_SQUAD: 25, // squad size at which trimming is suggested even when finances are fine
  },
  // Player development (weekly progress %, +100 = +1 OVR). Tuned so league-wide ratings stay
  // roughly level from season to season instead of inflating.
  DEV: {
    YOUNG_BASE: 3, YOUNG_GAP_F: 0.8, YOUNG_CAP: 24, // age <= 23: growth driven mostly by the gap to potential
    PEAK_BASE: 0, PEAK_EXCEL: 6, // age 24 until decline starts (EXCEL applies at a 7.5+ average)
    LATE_GROWTH_AGE: 26, LATE_BASE: 1.2, // players up to this age keep growing a little towards potential (23 = off)
    VET_START_AGE: 31, GK_VET_START_AGE: 34, VET_BASE: 5, VET_PER_YEAR: 4, // gradual decline from 31 (keepers from 34); 3.0.8: was 30/33, 9 / 5 (too early, too steep)
    VET_FORM_75: 0.5, VET_FORM_70: 0.75, // decline kept for veterans averaging 7.5+ / 7.0+ (2.5: was 0.25 / 0.5)
  },
  /** Player generation (2.5): OVR offset from a club's level by age, and where young players' potential centres. */
  GEN_AGE_CURVE: { 16: -13, 17: -11, 18: -9, 19: -7, 20: -5, 21: -4, 22: -2, 23: -1, 24: 0, 25: 1, 26: 2, 27: 2, 28: 2, 29: 2, 30: 1, 31: 0, 32: -1, 33: -3, 34: -5, 35: -7, 36: -9 },
  GEN_PRIME: 2,
  /** How much a player's quality decides who takes a team's shots (1 = in proportion; lower = shared more evenly). */
  SHOOTER_QUALITY_EXP: 0.5,
  GEN_WONDERKID_CHANCE: 0.12,
  GEN_STAR_CHANCE: 0.06, // players aged 24–31 who are a cut above their club (+4 to +9)
  FREE_AGENT_BASE: [46, 64], // free agents are journeymen, not hidden stars (keeps league talent level)
  // Cup: 10 clubs. Seeds 7–10 play the First Round, seeds 1–6 get byes. Midweek dates (day % 7 === 6).
  // Cup: every club enters. With 20 clubs: 8 lowest seeds play a Preliminary Round, 12 get byes to the Round of 16.
  // Midweek dates (day % 7 === 6); the last N are used when fewer rounds are needed.
  CUP_DAYS: [13, 20, 41, 69, 111],
  CUP_PRIZES: scaled({ exitEarly: 25000, exitQF: 70000, exitSF: 140000, runnerUp: 280000, winner: 500000 }), // 2.24: economy
};

export const POSITIONS = ['GK', 'DEF', 'MID', 'FWD'];
export const POS_ORDER = { GK: 0, DEF: 1, MID: 2, FWD: 3 };

// [label, role, x (0 = own goal, 1 = opponent goal), y (0 = left touchline, 1 = right)]
export const FORMATION_DATA = {
  '4-4-2': [
    ['GK', 'GK', 0.05, 0.5], ['LB', 'DEF', 0.22, 0.14], ['CB', 'DEF', 0.19, 0.38], ['CB', 'DEF', 0.19, 0.62], ['RB', 'DEF', 0.22, 0.86],
    ['LM', 'MID', 0.46, 0.14], ['CM', 'MID', 0.42, 0.38], ['CM', 'MID', 0.42, 0.62], ['RM', 'MID', 0.46, 0.86],
    ['ST', 'FWD', 0.68, 0.38], ['ST', 'FWD', 0.68, 0.62],
  ],
  '4-3-3': [
    ['GK', 'GK', 0.05, 0.5], ['LB', 'DEF', 0.22, 0.14], ['CB', 'DEF', 0.19, 0.38], ['CB', 'DEF', 0.19, 0.62], ['RB', 'DEF', 0.22, 0.86],
    ['DM', 'MID', 0.37, 0.5], ['CM', 'MID', 0.47, 0.3], ['CM', 'MID', 0.47, 0.7],
    ['LW', 'FWD', 0.67, 0.16], ['ST', 'FWD', 0.72, 0.5], ['RW', 'FWD', 0.67, 0.84],
  ],
  '3-5-2': [
    ['GK', 'GK', 0.05, 0.5], ['CB', 'DEF', 0.2, 0.25], ['CB', 'DEF', 0.18, 0.5], ['CB', 'DEF', 0.2, 0.75],
    ['LWB', 'MID', 0.43, 0.09], ['CM', 'MID', 0.43, 0.33], ['DM', 'MID', 0.36, 0.5], ['CM', 'MID', 0.43, 0.67], ['RWB', 'MID', 0.43, 0.91],
    ['ST', 'FWD', 0.68, 0.38], ['ST', 'FWD', 0.68, 0.62],
  ],
  '4-2-3-1': [
    ['GK', 'GK', 0.05, 0.5], ['LB', 'DEF', 0.22, 0.14], ['CB', 'DEF', 0.19, 0.38], ['CB', 'DEF', 0.19, 0.62], ['RB', 'DEF', 0.22, 0.86],
    ['DM', 'MID', 0.35, 0.38], ['DM', 'MID', 0.35, 0.62], ['LAM', 'MID', 0.56, 0.18], ['CAM', 'MID', 0.56, 0.5], ['RAM', 'MID', 0.56, 0.82],
    ['ST', 'FWD', 0.74, 0.5],
  ],
  // 2.41: more shapes. Wing-backs in a back five are defenders (LWB/RWB, DEF).
  '4-4-2 (Diamond)': [
    ['GK', 'GK', 0.05, 0.5], ['LB', 'DEF', 0.22, 0.14], ['CB', 'DEF', 0.19, 0.38], ['CB', 'DEF', 0.19, 0.62], ['RB', 'DEF', 0.22, 0.86],
    ['DM', 'MID', 0.35, 0.5], ['CM', 'MID', 0.45, 0.28], ['CM', 'MID', 0.45, 0.72], ['CAM', 'MID', 0.57, 0.5],
    ['ST', 'FWD', 0.7, 0.38], ['ST', 'FWD', 0.7, 0.62],
  ],
  '4-4-1-1': [
    ['GK', 'GK', 0.05, 0.5], ['LB', 'DEF', 0.22, 0.14], ['CB', 'DEF', 0.19, 0.38], ['CB', 'DEF', 0.19, 0.62], ['RB', 'DEF', 0.22, 0.86],
    ['LM', 'MID', 0.46, 0.14], ['CM', 'MID', 0.42, 0.38], ['CM', 'MID', 0.42, 0.62], ['RM', 'MID', 0.46, 0.86], ['CAM', 'MID', 0.6, 0.5],
    ['ST', 'FWD', 0.74, 0.5],
  ],
  '4-1-4-1': [
    ['GK', 'GK', 0.05, 0.5], ['LB', 'DEF', 0.22, 0.14], ['CB', 'DEF', 0.19, 0.38], ['CB', 'DEF', 0.19, 0.62], ['RB', 'DEF', 0.22, 0.86],
    ['DM', 'MID', 0.34, 0.5], ['LM', 'MID', 0.5, 0.14], ['CM', 'MID', 0.47, 0.36], ['CM', 'MID', 0.47, 0.64], ['RM', 'MID', 0.5, 0.86],
    ['ST', 'FWD', 0.73, 0.5],
  ],
  '4-5-1': [
    ['GK', 'GK', 0.05, 0.5], ['LB', 'DEF', 0.22, 0.14], ['CB', 'DEF', 0.19, 0.38], ['CB', 'DEF', 0.19, 0.62], ['RB', 'DEF', 0.22, 0.86],
    ['LM', 'MID', 0.47, 0.12], ['CM', 'MID', 0.43, 0.3], ['CM', 'MID', 0.41, 0.5], ['CM', 'MID', 0.43, 0.7], ['RM', 'MID', 0.47, 0.88],
    ['ST', 'FWD', 0.72, 0.5],
  ],
  '4-3-3 (Attack)': [
    ['GK', 'GK', 0.05, 0.5], ['LB', 'DEF', 0.22, 0.14], ['CB', 'DEF', 0.19, 0.38], ['CB', 'DEF', 0.19, 0.62], ['RB', 'DEF', 0.22, 0.86],
    ['CM', 'MID', 0.43, 0.3], ['CAM', 'MID', 0.55, 0.5], ['CM', 'MID', 0.43, 0.7],
    ['LW', 'FWD', 0.68, 0.16], ['ST', 'FWD', 0.73, 0.5], ['RW', 'FWD', 0.68, 0.84],
  ],
  '4-2-2-2': [
    ['GK', 'GK', 0.05, 0.5], ['LB', 'DEF', 0.22, 0.14], ['CB', 'DEF', 0.19, 0.38], ['CB', 'DEF', 0.19, 0.62], ['RB', 'DEF', 0.22, 0.86],
    ['DM', 'MID', 0.36, 0.36], ['DM', 'MID', 0.36, 0.64], ['LAM', 'MID', 0.56, 0.2], ['RAM', 'MID', 0.56, 0.8],
    ['ST', 'FWD', 0.72, 0.38], ['ST', 'FWD', 0.72, 0.62],
  ],
  '4-3-2-1': [
    ['GK', 'GK', 0.05, 0.5], ['LB', 'DEF', 0.22, 0.14], ['CB', 'DEF', 0.19, 0.38], ['CB', 'DEF', 0.19, 0.62], ['RB', 'DEF', 0.22, 0.86],
    ['CM', 'MID', 0.42, 0.28], ['DM', 'MID', 0.38, 0.5], ['CM', 'MID', 0.42, 0.72], ['CAM', 'MID', 0.58, 0.34], ['CAM', 'MID', 0.58, 0.66],
    ['ST', 'FWD', 0.74, 0.5],
  ],
  '4-3-1-2': [
    ['GK', 'GK', 0.05, 0.5], ['LB', 'DEF', 0.22, 0.14], ['CB', 'DEF', 0.19, 0.38], ['CB', 'DEF', 0.19, 0.62], ['RB', 'DEF', 0.22, 0.86],
    ['CM', 'MID', 0.42, 0.25], ['CM', 'MID', 0.4, 0.5], ['CM', 'MID', 0.42, 0.75], ['CAM', 'MID', 0.57, 0.5],
    ['ST', 'FWD', 0.71, 0.38], ['ST', 'FWD', 0.71, 0.62],
  ],
  '4-2-4': [
    ['GK', 'GK', 0.05, 0.5], ['LB', 'DEF', 0.22, 0.14], ['CB', 'DEF', 0.19, 0.38], ['CB', 'DEF', 0.19, 0.62], ['RB', 'DEF', 0.22, 0.86],
    ['CM', 'MID', 0.42, 0.36], ['CM', 'MID', 0.42, 0.64],
    ['LW', 'FWD', 0.66, 0.12], ['ST', 'FWD', 0.72, 0.38], ['ST', 'FWD', 0.72, 0.62], ['RW', 'FWD', 0.66, 0.88],
  ],
  '3-4-3': [
    ['GK', 'GK', 0.05, 0.5], ['CB', 'DEF', 0.2, 0.25], ['CB', 'DEF', 0.18, 0.5], ['CB', 'DEF', 0.2, 0.75],
    ['LM', 'MID', 0.45, 0.1], ['CM', 'MID', 0.42, 0.37], ['CM', 'MID', 0.42, 0.63], ['RM', 'MID', 0.45, 0.9],
    ['LW', 'FWD', 0.68, 0.18], ['ST', 'FWD', 0.73, 0.5], ['RW', 'FWD', 0.68, 0.82],
  ],
  '3-4-1-2': [
    ['GK', 'GK', 0.05, 0.5], ['CB', 'DEF', 0.2, 0.25], ['CB', 'DEF', 0.18, 0.5], ['CB', 'DEF', 0.2, 0.75],
    ['LWB', 'MID', 0.43, 0.09], ['CM', 'MID', 0.42, 0.37], ['CM', 'MID', 0.42, 0.63], ['RWB', 'MID', 0.43, 0.91], ['CAM', 'MID', 0.57, 0.5],
    ['ST', 'FWD', 0.71, 0.38], ['ST', 'FWD', 0.71, 0.62],
  ],
  '3-4-2-1': [
    ['GK', 'GK', 0.05, 0.5], ['CB', 'DEF', 0.2, 0.25], ['CB', 'DEF', 0.18, 0.5], ['CB', 'DEF', 0.2, 0.75],
    ['LWB', 'MID', 0.43, 0.09], ['CM', 'MID', 0.42, 0.37], ['CM', 'MID', 0.42, 0.63], ['RWB', 'MID', 0.43, 0.91], ['CAM', 'MID', 0.58, 0.33], ['CAM', 'MID', 0.58, 0.67],
    ['ST', 'FWD', 0.74, 0.5],
  ],
  '5-3-2': [
    ['GK', 'GK', 0.05, 0.5], ['LWB', 'DEF', 0.27, 0.08], ['CB', 'DEF', 0.18, 0.3], ['CB', 'DEF', 0.17, 0.5], ['CB', 'DEF', 0.18, 0.7], ['RWB', 'DEF', 0.27, 0.92],
    ['CM', 'MID', 0.44, 0.3], ['CM', 'MID', 0.41, 0.5], ['CM', 'MID', 0.44, 0.7],
    ['ST', 'FWD', 0.69, 0.38], ['ST', 'FWD', 0.69, 0.62],
  ],
  '5-4-1': [
    ['GK', 'GK', 0.05, 0.5], ['LWB', 'DEF', 0.27, 0.08], ['CB', 'DEF', 0.18, 0.3], ['CB', 'DEF', 0.17, 0.5], ['CB', 'DEF', 0.18, 0.7], ['RWB', 'DEF', 0.27, 0.92],
    ['LM', 'MID', 0.47, 0.14], ['CM', 'MID', 0.43, 0.38], ['CM', 'MID', 0.43, 0.62], ['RM', 'MID', 0.47, 0.86],
    ['ST', 'FWD', 0.72, 0.5],
  ],
  '5-2-3': [
    ['GK', 'GK', 0.05, 0.5], ['LWB', 'DEF', 0.27, 0.08], ['CB', 'DEF', 0.18, 0.3], ['CB', 'DEF', 0.17, 0.5], ['CB', 'DEF', 0.18, 0.7], ['RWB', 'DEF', 0.27, 0.92],
    ['CM', 'MID', 0.42, 0.36], ['CM', 'MID', 0.42, 0.64],
    ['LW', 'FWD', 0.67, 0.16], ['ST', 'FWD', 0.72, 0.5], ['RW', 'FWD', 0.67, 0.84],
  ],
};
export const FORMATIONS = Object.fromEntries(
  Object.entries(FORMATION_DATA).map(([k, rows]) => [k, rows.map(([label, role, x, y]) => ({ label, role, x, y }))]),
);

export const MENTALITY = {
  Defensive: { attack: 0.8, concede: 0.82, poss: 0.96, push: -0.07 },
  Balanced: { attack: 1, concede: 1, poss: 1, push: 0 },
  Attacking: { attack: 1.22, concede: 1.14, poss: 1.03, push: 0.07 },
};
export const PRESSING = {
  Low: { poss: 0.96, turnover: 0.85, drain: 0.85, chasers: 1 },
  Medium: { poss: 1, turnover: 1, drain: 1, chasers: 1 },
  High: { poss: 1.05, turnover: 1.2, drain: 1.3, chasers: 2 },
};
/** Who takes a team's shots (2.5: forwards 6 → 3.2, so top scorers take about a quarter of their team's shots, as in real football). */
export const ROLE_SHOT_WEIGHT = { GK: 0, DEF: 0.55, MID: 2.2, FWD: 3.2 };
export const ROLE_ASSIST_WEIGHT = { GK: 0.1, DEF: 0.8, MID: 3, FWD: 2 };
export const ROLE_X_BOUNDS = { GK: [0.02, 0.12], DEF: [0.06, 0.62], MID: [0.14, 0.82], FWD: [0.22, 0.93] };
export const SHIRT_POOLS = {
  GK: [1, 13, 31],
  DEF: [2, 3, 4, 5, 6, 12, 15, 16, 22, 24],
  MID: [8, 10, 14, 17, 18, 20, 21, 23, 26],
  FWD: [7, 9, 11, 19, 27, 29, 30],
};

/** Nations: the two with leagues in the game, plus others that only have national teams. base = national-team strength. */
export const NATIONS = { // 2.37: plus the World's nations (EXTRA_NATIONS) below
  RSA: { name: 'South Africa', flag: '🇿🇦', base: 70 },
  ENG: { name: 'England', flag: '🏴', base: 81 },
  NGA: { name: 'Nigeria', flag: '🇳🇬', base: 74 },
  GHA: { name: 'Ghana', flag: '🇬🇭', base: 71 },
  BRA: { name: 'Brazil', flag: '🇧🇷', base: 84 },
  ARG: { name: 'Argentina', flag: '🇦🇷', base: 84 },
  ESP: { name: 'Spain', flag: '🇪🇸', base: 84 },
  FRA: { name: 'France', flag: '🇫🇷', base: 85 },
  GER: { name: 'Germany', flag: '🇩🇪', base: 82 },
  POR: { name: 'Portugal', flag: '🇵🇹', base: 82 },
  NED: { name: 'Netherlands', flag: '🇳🇱', base: 80 },
  ITA: { name: 'Italy', flag: '🇮🇹', base: 81 },
};
Object.assign(NATIONS, EXTRA_NATIONS, INTL_NATIONS, OTHER_NATIONS); // 2.39: + every nationality in the real database
/** 2.39: a nation code from a code or a country name ("Holland", "Korea Republic", "Spain"), or null. */
export function nationCode(v) {
  if (v == null) return null;
  const t = String(v).trim();
  if (!t) return null;
  if (NATIONS[t.toUpperCase()]) return t.toUpperCase();
  if (NATION_ALIASES[t]) return NATION_ALIASES[t];
  const low = t.toLowerCase();
  const hit = Object.keys(NATIONS).find((k) => NATIONS[k].name.toLowerCase() === low) || Object.keys(NATION_ALIASES).find((k) => k.toLowerCase() === low);
  return hit ? (NATIONS[hit] ? hit : NATION_ALIASES[hit]) : null;
}
/** The original 12 nations: where generated players' foreign nationalities come from (keeps squads as they were). */
export const NATION_CODES = ['RSA', 'ENG', 'NGA', 'GHA', 'BRA', 'ARG', 'ESP', 'FRA', 'GER', 'POR', 'NED', 'ITA'];
/** 2.38: every national team in international football (59), and its confederation. */
export const INTL_CODES = Object.keys(CONFED);
export const confedOf = (code) => CONFED[code] || 'UEFA';
export { CONFED };
export const NAME_POOLS = {
  RSA: [['Thabo', 'Sipho', 'Kagiso', 'Lwazi', 'Bongani', 'Mandla', 'Themba', 'Tshepo', 'Siya', 'Lebo', 'Ayanda', 'Jaco', 'Pieter', 'Ruan', 'Kyle', 'Neo', 'Karabo', 'Teboho', 'Sizwe', 'Wandile', 'Musa', 'Ethan'],
    ['Dlamini', 'Nkosi', 'Mokoena', 'Khumalo', 'Ndlovu', 'Mahlangu', 'van der Merwe', 'Botha', 'Pretorius', 'Fortuin', 'Petersen', 'Davids', 'Abrahams', 'September', 'Zulu', 'Mbatha', 'Sithole', 'Radebe', 'Ngcobo', 'Mabaso', 'Jacobs', 'Hendricks', 'Booysen', 'Maseko']],
  ENG: [['Jack', 'Harry', 'Oliver', 'George', 'Charlie', 'James', 'Tom', 'Ben', 'Joe', 'Sam', 'Callum', 'Lewis', 'Ryan', 'Jake', 'Connor', 'Dan', 'Luke', 'Alfie', 'Jamie', 'Will', 'Archie', 'Reece'],
    ['Smith', 'Jones', 'Taylor', 'Brown', 'Wilson', 'Evans', 'Walker', 'Wright', 'Robinson', 'Thompson', 'Hughes', 'Edwards', 'Green', 'Hall', 'Wood', 'Clarke', 'Turner', 'Hill', 'Cooper', 'Ward', 'Morris', 'Baker', 'Harris', 'Fletcher']],
  NGA: [['Chidi', 'Emeka', 'Tunde', 'Femi', 'Obinna', 'Ikenna', 'Segun', 'Kelechi', 'Uche', 'Ade', 'Chinedu', 'Ifeanyi'],
    ['Okafor', 'Okonkwo', 'Adeyemi', 'Balogun', 'Eze', 'Nwosu', 'Ogunleye', 'Ibekwe', 'Musa', 'Bello', 'Okoro', 'Afolabi']],
  GHA: [['Kwame', 'Kofi', 'Yaw', 'Kojo', 'Kwabena', 'Akwasi', 'Ebo', 'Nana', 'Fiifi', 'Kwesi', 'Kwaku', 'Yaw'],
    ['Mensah', 'Boateng', 'Asante', 'Owusu', 'Appiah', 'Osei', 'Agyemang', 'Amoah', 'Badu', 'Opoku', 'Darko', 'Addo']],
  BRA: [['João', 'Lucas', 'Gabriel', 'Matheus', 'Rafael', 'Bruno', 'Felipe', 'Caio', 'Vinícius', 'Eduardo', 'Gustavo', 'Henrique'],
    ['Silva', 'Santos', 'Oliveira', 'Souza', 'Lima', 'Pereira', 'Costa', 'Rodrigues', 'Almeida', 'Carvalho', 'Barbosa', 'Ribas']],
  ARG: [['Santiago', 'Matías', 'Facundo', 'Nicolás', 'Agustín', 'Franco', 'Joaquín', 'Tomás', 'Ezequiel', 'Gonzalo', 'Leandro', 'Mauro'],
    ['González', 'Rodríguez', 'Gómez', 'Díaz', 'Álvarez', 'Sosa', 'Benítez', 'Acosta', 'Medina', 'Herrera', 'Aguirre', 'Ledesma']],
  ESP: [['Pablo', 'Javier', 'Álvaro', 'Sergio', 'Diego', 'Marcos', 'Iker', 'Carlos', 'Adrián', 'Hugo', 'Raúl', 'Unai'],
    ['García', 'Fernández', 'López', 'Martínez', 'Sánchez', 'Romero', 'Navarro', 'Torres', 'Ruiz', 'Moreno', 'Iglesias', 'Castro']],
  FRA: [['Hugo', 'Théo', 'Antoine', 'Mathis', 'Enzo', 'Louis', 'Maxime', 'Yanis', 'Bastien', 'Quentin', 'Clément', 'Romain'],
    ['Martin', 'Bernard', 'Dubois', 'Moreau', 'Laurent', 'Lefebvre', 'Girard', 'Fontaine', 'Mercier', 'Roux', 'Blanc', 'Chevalier']],
  GER: [['Jonas', 'Leon', 'Felix', 'Lukas', 'Niklas', 'Tim', 'Jan', 'Moritz', 'Paul', 'Finn', 'Julian', 'Florian'],
    ['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Wagner', 'Becker', 'Hoffmann', 'Koch', 'Richter', 'Krüger', 'Wolf']],
  POR: [['Rúben', 'Diogo', 'Tiago', 'André', 'Gonçalo', 'Rui', 'Nuno', 'Pedro', 'Francisco', 'Duarte', 'Vasco', 'Miguel'],
    ['Ferreira', 'Sousa', 'Gonçalves', 'Mendes', 'Lopes', 'Marques', 'Ribeiro', 'Pinto', 'Teixeira', 'Moreira', 'Cardoso', 'Nunes']],
  NED: [['Daan', 'Sem', 'Lars', 'Bram', 'Jesse', 'Thijs', 'Ruben', 'Stijn', 'Milan', 'Niels', 'Joris', 'Wouter'],
    ['de Jong', 'de Vries', 'Jansen', 'Bakker', 'Visser', 'Smit', 'Meijer', 'de Boer', 'Mulder', 'Bos', 'Dekker', 'Vos']],
  ITA: [['Luca', 'Marco', 'Matteo', 'Alessandro', 'Lorenzo', 'Davide', 'Simone', 'Andrea', 'Federico', 'Riccardo', 'Stefano', 'Paolo'],
    ['Rossi', 'Bianchi', 'Romano', 'Colombo', 'Ricci', 'Marino', 'Greco', 'Bruno', 'Gallo', 'Conti', 'Esposito', 'Fontana']],
};
Object.assign(NAME_POOLS, EXTRA_NAME_POOLS, INTL_NAME_POOLS); // 2.37 / 2.38
export const nameFor = (nation) => { const pool = NAME_POOLS[nation] || NAME_POOLS.RSA; return `${pick(pool[0])} ${pick(pool[1])}`; };
/** Nationality for a new player at a club in `home`: mostly local, some foreign. */
export const randomNation = (home = 'RSA') => {
  if (Math.random() < 0.68) return home;
  const foreign = NATION_CODES.filter((n) => n !== home);
  const w = foreign.map((n) => (n === 'RSA' || n === 'ENG' ? 1.2 : ['NGA', 'GHA', 'POR', 'NED'].includes(n) ? 1.1 : 0.8));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  return foreign[w.findIndex((x) => (r -= x) <= 0)] || foreign[0];
};

export const FIRST_NAMES = [
  'Thabo', 'Sipho', 'Kagiso', 'Lebo', 'Themba', 'Bongani', 'Mandla', 'Tshepo', 'Neo', 'Musa', 'Lwazi', 'Ruan',
  'Pieter', 'Jaco', 'Liam', 'Ethan', 'Noah', 'Lucas', 'Mateo', 'Diego', 'Rafael', 'João', 'Luca', 'Marco', 'Kofi',
  'Yaw', 'Chidi', 'Emeka', 'Ibrahim', 'Youssef', 'Karim', 'Tomás', 'Jonas', 'Erik', 'Jamie', 'Callum', 'Kyle',
  'Daniel', 'Ayanda', 'Siya', 'Nathan', 'Aaron',
];
export const LAST_NAMES = [
  'Mokoena', 'Dlamini', 'Nkosi', 'Khumalo', 'Ndlovu', 'Mahlangu', 'Botha', 'van der Merwe', 'Pretorius', 'Smith',
  'Jacobs', 'Petersen', 'Williams', 'Adams', 'Mensah', 'Okafor', 'Diallo', 'Traoré', 'Silva', 'Santos', 'Fernandes',
  'Rossi', 'Bianchi', 'García', 'Martínez', 'López', 'Müller', 'Schmidt', 'Jansen', 'de Vries', 'Kowalski', 'Novak',
  'Hughes', 'Murphy', "O'Brien", 'Haddad', 'Benali', 'Mbatha', 'Zulu', 'Sithole', 'Radebe', 'Ngcobo', 'Maseko',
  'Hendricks', 'Abrahams', 'September', 'Fortuin', 'Davids', 'Booysen',
];

export const CLUB_SEEDS = [
  { name: 'Highveld Rovers', short: 'HVR', primary: '#dc2626', secondary: '#fde047', rep: 82 },
  { name: 'Harbour City FC', short: 'HCF', primary: '#2563eb', secondary: '#f8fafc', rep: 78 },
  { name: 'Northgate Wanderers', short: 'NGW', primary: '#7c3aed', secondary: '#f8fafc', rep: 74 },
  { name: 'Atlantic Mariners', short: 'ATM', primary: '#0891b2', secondary: '#0f172a', rep: 70 },
  { name: 'Bayview Albion', short: 'BAY', primary: '#db2777', secondary: '#0f172a', rep: 68 },
  { name: 'Riverside Athletic', short: 'RIV', primary: '#16a34a', secondary: '#f8fafc', rep: 66 },
  { name: 'Coastal Phoenix', short: 'CPX', primary: '#f8fafc', secondary: '#b91c1c', rep: 64 },
  { name: 'Karoo United', short: 'KAR', primary: '#ca8a04', secondary: '#1c1917', rep: 62 },
  { name: 'Ironbridge Town', short: 'IRB', primary: '#475569', secondary: '#f97316', rep: 60 },
  { name: 'Summit Rangers', short: 'SUM', primary: '#ea580c', secondary: '#0f172a', rep: 58 },
];
export const CLUB_SEEDS_D2 = [
  { name: 'Valley Stars', short: 'VAL', primary: '#0d9488', secondary: '#f8fafc', rep: 57 },
  { name: 'Port Elliot FC', short: 'PEL', primary: '#1e3a8a', secondary: '#fbbf24', rep: 56 },
  { name: 'Mountain City', short: 'MTC', primary: '#65a30d', secondary: '#0f172a', rep: 55 },
  { name: 'Dune Raiders', short: 'DUN', primary: '#d97706', secondary: '#f8fafc', rep: 54 },
  { name: 'Lakeside Celtic', short: 'LKC', primary: '#15803d', secondary: '#fde68a', rep: 53 },
  { name: 'Granite Athletic', short: 'GRA', primary: '#57534e', secondary: '#f8fafc', rep: 52 },
  { name: 'Sunset Strikers', short: 'SSK', primary: '#f43f5e', secondary: '#0f172a', rep: 50 },
  { name: 'Riverbend Rovers', short: 'RBR', primary: '#4338ca', secondary: '#f8fafc', rep: 49 },
  { name: 'Copperfield Town', short: 'CPT', primary: '#b45309', secondary: '#fef3c7', rep: 47 },
  { name: 'Northern Eagles', short: 'NEA', primary: '#0f172a', secondary: '#e2e8f0', rep: 45 },
];
export const CLUB_SEEDS_ENG1 = [
  { name: 'Kingsmere United', short: 'KMU', primary: '#b91c1c', secondary: '#f8fafc', rep: 84 },
  { name: 'Hollowbrook City', short: 'HBC', primary: '#0ea5e9', secondary: '#f8fafc', rep: 81 },
  { name: 'Redcastle Albion', short: 'RCA', primary: '#991b1b', secondary: '#fde68a', rep: 78 },
  { name: 'Westholm Wanderers', short: 'WHW', primary: '#1e40af', secondary: '#f8fafc', rep: 74 },
  { name: 'Brackenford Town', short: 'BFT', primary: '#7c3aed', secondary: '#fde047', rep: 71 },
  { name: 'Thornwick Athletic', short: 'TWA', primary: '#0f172a', secondary: '#fbbf24', rep: 68 },
  { name: 'Easterby Rovers', short: 'ESR', primary: '#16a34a', secondary: '#0f172a', rep: 66 },
  { name: 'Saltmarsh FC', short: 'SMF', primary: '#f97316', secondary: '#0f172a', rep: 64 },
  { name: 'Ironvale County', short: 'IVC', primary: '#64748b', secondary: '#dc2626', rep: 62 },
  { name: 'Ashcombe Vale', short: 'ACV', primary: '#0d9488', secondary: '#fef3c7', rep: 60 },
];
export const CLUB_SEEDS_ENG2 = [
  { name: 'Millbury Town', short: 'MBT', primary: '#2563eb', secondary: '#fde047', rep: 58 },
  { name: 'Corrowdale FC', short: 'CDF', primary: '#be123c', secondary: '#f8fafc', rep: 57 },
  { name: 'Fenwick Harriers', short: 'FWH', primary: '#15803d', secondary: '#f8fafc', rep: 55 },
  { name: 'Greystoke Rangers', short: 'GSR', primary: '#475569', secondary: '#38bdf8', rep: 54 },
  { name: 'Larkhill United', short: 'LHU', primary: '#ca8a04', secondary: '#0f172a', rep: 53 },
  { name: 'Oakhurst Borough', short: 'OKB', primary: '#7f1d1d', secondary: '#f8fafc', rep: 51 },
  { name: 'Pendlemoor FC', short: 'PMF', primary: '#4c1d95', secondary: '#f8fafc', rep: 50 },
  { name: 'Whitcliffe Town', short: 'WCT', primary: '#f8fafc', secondary: '#1d4ed8', rep: 48 },
  { name: 'Barrowmere Athletic', short: 'BMA', primary: '#a16207', secondary: '#f8fafc', rep: 47 },
  { name: 'Stonegate Wanderers', short: 'SGW', primary: '#334155', secondary: '#f59e0b', rep: 45 },
];
/** 2.2 world: 14 more leagues (all clubs fictional). Each league has 10 clubs, so every league shares one calendar. */
export const CLUB_SEEDS_ENG3 = [
  { name: "Ashbridge Town", short: 'AST', primary: '#dc2626', secondary: '#f8fafc', rep: 47 },
  { name: "Coldwater United", short: 'COU', primary: '#a16207', secondary: '#475569', rep: 46 },
  { name: "Fenmoor Rovers", short: 'FER', primary: '#0891b2', secondary: '#ea580c', rep: 45 },
  { name: "Harlow Heath", short: 'HAH', primary: '#db2777', secondary: '#0f172a', rep: 45 },
  { name: "Kestrel Bay", short: 'KEB', primary: '#be123c', secondary: '#f59e0b', rep: 44 },
  { name: "Marston Vale", short: 'MAV', primary: '#4c1d95', secondary: '#f8fafc', rep: 43 },
  { name: "Netherby Athletic", short: 'NAT', primary: '#7f1d1d', secondary: '#dc2626', rep: 42 },
  { name: "Penhallow City", short: 'PEC', primary: '#1e3a8a', secondary: '#a16207', rep: 42 },
  { name: "Rookwood Albion", short: 'ROA', primary: '#16a34a', secondary: '#f8fafc', rep: 41 },
  { name: "Tidebury Town", short: 'TTO', primary: '#dc2626', secondary: '#f8fafc', rep: 40 },
];
export const CLUB_SEEDS_ESP1 = [
  { name: "Real Montaluna", short: 'MON', primary: '#ca8a04', secondary: '#ea580c', rep: 86 },
  { name: "Atlético Valdoro", short: 'ATV', primary: '#065f46', secondary: '#db2777', rep: 83 },
  { name: "Deportivo Puertoalto", short: 'PUE', primary: '#0f172a', secondary: '#f59e0b', rep: 80 },
  { name: "CD Sierranova", short: 'SIE', primary: '#0f172a', secondary: '#a16207', rep: 77 },
  { name: "Racing Albarela", short: 'ALB', primary: '#db2777', secondary: '#4c1d95', rep: 74 },
  { name: "UD Castellar del Río", short: 'CAR', primary: '#475569', secondary: '#065f46', rep: 72 },
  { name: "Sporting Lucentia", short: 'LUC', primary: '#a16207', secondary: '#065f46', rep: 69 },
  { name: "CF Villaclara", short: 'VIL', primary: '#14b8a6', secondary: '#ca8a04', rep: 66 },
  { name: "Unión Torremar", short: 'TOR', primary: '#be123c', secondary: '#7f1d1d', rep: 63 },
  { name: "SD Peñaroja", short: 'PEN', primary: '#db2777', secondary: '#7f1d1d', rep: 60 },
];
export const CLUB_SEEDS_ESP2 = [
  { name: "Real Bosquevera", short: 'BOS', primary: '#7f1d1d', secondary: '#475569', rep: 57 },
  { name: "CD Fuentemora", short: 'FUE', primary: '#a16207', secondary: '#14b8a6', rep: 56 },
  { name: "UD Navalrío", short: 'NAV', primary: '#1e3a8a', secondary: '#a16207', rep: 54 },
  { name: "Atlético Cerrogrande", short: 'ATC', primary: '#7f1d1d', secondary: '#84cc16', rep: 53 },
  { name: "CF Olivares Altos", short: 'OLA', primary: '#f59e0b', secondary: '#4c1d95', rep: 52 },
  { name: "SD Montesur", short: 'MNT', primary: '#db2777', secondary: '#065f46', rep: 50 },
  { name: "Racing Pradollano", short: 'PRA', primary: '#a16207', secondary: '#2563eb', rep: 49 },
  { name: "CD Aguaclara", short: 'AGU', primary: '#0891b2', secondary: '#f59e0b', rep: 48 },
  { name: "UD Robledal", short: 'ROB', primary: '#84cc16', secondary: '#f8fafc', rep: 46 },
  { name: "Deportivo Salinera", short: 'SAL', primary: '#a16207', secondary: '#14b8a6', rep: 45 },
];
export const CLUB_SEEDS_GER1 = [
  { name: "FC Rheinfeld", short: 'RHE', primary: '#0f172a', secondary: '#ea580c', rep: 86 },
  { name: "Borussia Waldheim", short: 'BOW', primary: '#475569', secondary: '#0891b2', rep: 83 },
  { name: "SV Elbstadt", short: 'ELB', primary: '#7f1d1d', secondary: '#4c1d95', rep: 80 },
  { name: "Eintracht Brunnau", short: 'EIB', primary: '#7f1d1d', secondary: '#1e3a8a', rep: 77 },
  { name: "VfB Lindenberg", short: 'LIN', primary: '#475569', secondary: '#ca8a04', rep: 74 },
  { name: "TSV Hohenwald", short: 'HOH', primary: '#14b8a6', secondary: '#2563eb', rep: 72 },
  { name: "Fortuna Kesselburg", short: 'FOK', primary: '#16a34a', secondary: '#f8fafc', rep: 69 },
  { name: "1. FC Ahrenstein", short: 'AHR', primary: '#14b8a6', secondary: '#dc2626', rep: 66 },
  { name: "SpVgg Mühlental", short: 'MUH', primary: '#7f1d1d', secondary: '#dc2626', rep: 63 },
  { name: "VfL Sternfeld", short: 'STE', primary: '#16a34a', secondary: '#14b8a6', rep: 60 },
];
export const CLUB_SEEDS_GER2 = [
  { name: "SC Grünwiesen", short: 'GRU', primary: '#7f1d1d', secondary: '#0f172a', rep: 57 },
  { name: "FC Hafenstedt", short: 'HAF', primary: '#1e3a8a', secondary: '#84cc16', rep: 56 },
  { name: "TuS Bergheide", short: 'BER', primary: '#16a34a', secondary: '#ea580c', rep: 54 },
  { name: "SV Eichendorf", short: 'EIC', primary: '#16a34a', secondary: '#db2777', rep: 53 },
  { name: "VfR Kalkhausen", short: 'KAL', primary: '#16a34a', secondary: '#7f1d1d', rep: 52 },
  { name: "Rot-Weiss Lautersee", short: 'RWL', primary: '#2563eb', secondary: '#be123c', rep: 50 },
  { name: "FSV Moorbrück", short: 'MOO', primary: '#db2777', secondary: '#ea580c', rep: 49 },
  { name: "SG Talheim", short: 'TAL', primary: '#0891b2', secondary: '#065f46', rep: 48 },
  { name: "Alemannia Felsach", short: 'ALF', primary: '#f59e0b', secondary: '#16a34a', rep: 46 },
  { name: "Viktoria Seestadt", short: 'VIS', primary: '#dc2626', secondary: '#4c1d95', rep: 45 },
];
export const CLUB_SEEDS_ITA1 = [
  { name: "AC Valmontana", short: 'VLM', primary: '#a16207', secondary: '#1e3a8a', rep: 86 },
  { name: "Inter Portoverde", short: 'POR', primary: '#f59e0b', secondary: '#f8fafc', rep: 83 },
  { name: "US Castellara", short: 'CAS', primary: '#065f46', secondary: '#4c1d95', rep: 80 },
  { name: "SS Lagonero", short: 'LAG', primary: '#065f46', secondary: '#2563eb', rep: 77 },
  { name: "AS Montebruno", short: 'MNO', primary: '#84cc16', secondary: '#f8fafc', rep: 74 },
  { name: "Calcio Ravenzano", short: 'RAV', primary: '#db2777', secondary: '#f59e0b', rep: 72 },
  { name: "FC Torrebianca", short: 'TRR', primary: '#065f46', secondary: '#0891b2', rep: 69 },
  { name: "Virtus Aurelia", short: 'AUR', primary: '#1e3a8a', secondary: '#db2777', rep: 66 },
  { name: "Sporting Collemare", short: 'COL', primary: '#0891b2', secondary: '#7f1d1d', rep: 63 },
  { name: "AC Pietrafonda", short: 'PIE', primary: '#a16207', secondary: '#dc2626', rep: 60 },
];
export const CLUB_SEEDS_ITA2 = [
  { name: "US Borgoalto", short: 'BOR', primary: '#ea580c', secondary: '#be123c', rep: 57 },
  { name: "AS Valfredda", short: 'VLF', primary: '#2563eb', secondary: '#f59e0b', rep: 56 },
  { name: "Calcio Marinella", short: 'MAR', primary: '#db2777', secondary: '#475569', rep: 54 },
  { name: "FC Poggiofiore", short: 'POG', primary: '#a16207', secondary: '#ca8a04', rep: 53 },
  { name: "SS Ventimonte", short: 'VEN', primary: '#dc2626', secondary: '#16a34a', rep: 52 },
  { name: "AC Sassoriva", short: 'SAS', primary: '#16a34a', secondary: '#065f46', rep: 50 },
  { name: "US Arcadora", short: 'ARC', primary: '#be123c', secondary: '#f59e0b', rep: 49 },
  { name: "Virtus Lucerna", short: 'LCE', primary: '#0891b2', secondary: '#f8fafc', rep: 48 },
  { name: "Pro Montecalvo", short: 'MVO', primary: '#be123c', secondary: '#2563eb', rep: 46 },
  { name: "AS Fiumeverde", short: 'FIU', primary: '#7f1d1d', secondary: '#84cc16', rep: 45 },
];
export const CLUB_SEEDS_FRA1 = [
  { name: "Olympique Valmont", short: 'VAT', primary: '#2563eb', secondary: '#4c1d95', rep: 84 },
  { name: "AS Saint-Clair", short: 'SAC', primary: '#a16207', secondary: '#f59e0b', rep: 81 },
  { name: "FC Rivemer", short: 'RVE', primary: '#db2777', secondary: '#a16207', rep: 78 },
  { name: "Stade Belcourt", short: 'BEL', primary: '#be123c', secondary: '#065f46', rep: 75 },
  { name: "Racing Montfaucon", short: 'MOA', primary: '#16a34a', secondary: '#f8fafc', rep: 72 },
  { name: "RC Lyrac", short: 'LYR', primary: '#475569', secondary: '#f8fafc', rep: 70 },
  { name: "US Château-Bleu", short: 'CHB', primary: '#7f1d1d', secondary: '#2563eb', rep: 67 },
  { name: "En Avant Morlais", short: 'MOR', primary: '#84cc16', secondary: '#dc2626', rep: 64 },
  { name: "SC Port-Aurore", short: 'POA', primary: '#4c1d95', secondary: '#7f1d1d', rep: 61 },
  { name: "Girondins de Sablenac", short: 'GIS', primary: '#0f172a', secondary: '#ca8a04', rep: 58 },
];
export const CLUB_SEEDS_FRA2 = [
  { name: "AS Vauclaire", short: 'VAU', primary: '#14b8a6', secondary: '#0f172a', rep: 57 },
  { name: "FC Mirebois", short: 'MIR', primary: '#16a34a', secondary: '#ea580c', rep: 56 },
  { name: "Stade Lancourt", short: 'LAN', primary: '#be123c', secondary: '#dc2626', rep: 54 },
  { name: "US Pontvieux", short: 'PON', primary: '#065f46', secondary: '#0f172a', rep: 53 },
  { name: "Olympique Brivenne", short: 'BRI', primary: '#7f1d1d', secondary: '#db2777', rep: 52 },
  { name: "SC Douvelle", short: 'DOU', primary: '#ea580c', secondary: '#0891b2', rep: 50 },
  { name: "FC Haute-Lande", short: 'HAL', primary: '#065f46', secondary: '#dc2626', rep: 49 },
  { name: "AC Beaumarais", short: 'BEA', primary: '#2563eb', secondary: '#dc2626', rep: 48 },
  { name: "Étoile Corvalle", short: 'ETC', primary: '#84cc16', secondary: '#f8fafc', rep: 46 },
  { name: "Union Sainte-Mareine", short: 'SAM', primary: '#2563eb', secondary: '#4c1d95', rep: 45 },
];
export const CLUB_SEEDS_NED1 = [
  { name: "FC Dijkveld", short: 'DIJ', primary: '#16a34a', secondary: '#2563eb', rep: 80 },
  { name: "SC Waterhaven", short: 'WAT', primary: '#0891b2', secondary: '#1e3a8a', rep: 77 },
  { name: "Vitesse Lindhorst", short: 'VLI', primary: '#2563eb', secondary: '#065f46', rep: 75 },
  { name: "Vooruit Brugmond", short: 'VOB', primary: '#7c3aed', secondary: '#1e3a8a', rep: 72 },
  { name: "Sparta Kanaalstad", short: 'SPK', primary: '#7c3aed', secondary: '#1e3a8a', rep: 69 },
  { name: "FC Zeedijk", short: 'ZEE', primary: '#7f1d1d', secondary: '#475569', rep: 67 },
  { name: "Excelsior Molendam", short: 'EXM', primary: '#2563eb', secondary: '#f8fafc', rep: 64 },
  { name: "Hercules Velderen", short: 'HEV', primary: '#ca8a04', secondary: '#ea580c', rep: 61 },
  { name: "Graafwijk FC", short: 'GAA', primary: '#065f46', secondary: '#db2777', rep: 59 },
  { name: "Rapid Ooststad", short: 'RAO', primary: '#84cc16', secondary: '#ca8a04', rep: 56 },
];
export const CLUB_SEEDS_POR1 = [
  { name: "Sporting Alvarenga", short: 'ALV', primary: '#db2777', secondary: '#be123c', rep: 80 },
  { name: "Vitória de Serramar", short: 'VSE', primary: '#7f1d1d', secondary: '#be123c', rep: 77 },
  { name: "CD Ribeira Alta", short: 'RIA', primary: '#1e3a8a', secondary: '#2563eb', rep: 75 },
  { name: "SC Monteverde", short: 'MOE', primary: '#0f172a', secondary: '#be123c', rep: 72 },
  { name: "União Lagoafria", short: 'UNL', primary: '#0891b2', secondary: '#4c1d95', rep: 69 },
  { name: "Académica de Valcôa", short: 'AVA', primary: '#475569', secondary: '#14b8a6', rep: 67 },
  { name: "CF Belamar", short: 'BLA', primary: '#a16207', secondary: '#db2777', rep: 64 },
  { name: "Desportivo Torrinha", short: 'DET', primary: '#a16207', secondary: '#dc2626', rep: 61 },
  { name: "Marítimo Sul", short: 'MAS', primary: '#16a34a', secondary: '#0f172a', rep: 59 },
  { name: "Estrela da Serrana", short: 'ESS', primary: '#f59e0b', secondary: '#0891b2', rep: 56 },
];
export const CLUB_SEEDS_BRA1 = [
  { name: "Atlético Serra Azul", short: 'ASA', primary: '#16a34a', secondary: '#475569', rep: 82 },
  { name: "CR Litoral", short: 'LIT', primary: '#ea580c', secondary: '#1e3a8a', rep: 79 },
  { name: "EC Vale Dourado", short: 'VAD', primary: '#dc2626', secondary: '#7c3aed', rep: 77 },
  { name: "Sport Recanto", short: 'SPR', primary: '#ca8a04', secondary: '#065f46', rep: 74 },
  { name: "Grêmio Araúna", short: 'GAR', primary: '#a16207', secondary: '#1e3a8a', rep: 71 },
  { name: "SE Palmares Novos", short: 'PAN', primary: '#065f46', secondary: '#db2777', rep: 69 },
  { name: "Bravo Itajara", short: 'BIT', primary: '#0f172a', secondary: '#14b8a6', rep: 66 },
  { name: "CA Mangueiral", short: 'MAN', primary: '#475569', secondary: '#4c1d95', rep: 63 },
  { name: "América do Sertão", short: 'AMS', primary: '#0891b2', secondary: '#065f46', rep: 61 },
  { name: "Náutico Coralina", short: 'NAC', primary: '#dc2626', secondary: '#f8fafc', rep: 58 },
];
export const CLUB_SEEDS_BRA2 = [
  { name: "EC Jatobá", short: 'JAT', primary: '#ca8a04', secondary: '#f59e0b', rep: 57 },
  { name: "Ferroviário Planaltino", short: 'FEP', primary: '#be123c', secondary: '#0f172a', rep: 56 },
  { name: "Vila Itaré FC", short: 'VII', primary: '#be123c', secondary: '#065f46', rep: 54 },
  { name: "AA Riacho Claro", short: 'RIC', primary: '#0f172a', secondary: '#f8fafc', rep: 53 },
  { name: "Tupi do Cerrado", short: 'TUC', primary: '#7c3aed', secondary: '#f59e0b', rep: 52 },
  { name: "Operário Juremal", short: 'OPJ', primary: '#be123c', secondary: '#0891b2', rep: 50 },
  { name: "Guarani Ventania", short: 'GUV', primary: '#16a34a', secondary: '#0891b2', rep: 49 },
  { name: "CS Maré Alta", short: 'MAA', primary: '#475569', secondary: '#f59e0b', rep: 48 },
  { name: "Nacional de Ibiraté", short: 'NAI', primary: '#7f1d1d', secondary: '#a16207', rep: 46 },
  { name: "União Buritizal", short: 'UNB', primary: '#f59e0b', secondary: '#065f46', rep: 45 },
];
export const CLUB_SEEDS_ARG1 = [
  { name: "CA Pampa Alta", short: 'PAA', primary: '#4c1d95', secondary: '#be123c', rep: 80 },
  { name: "Racing de Lomas Verdes", short: 'LOV', primary: '#a16207', secondary: '#f8fafc', rep: 77 },
  { name: "Estudiantes de Villa Ombú", short: 'EVO', primary: '#be123c', secondary: '#0891b2', rep: 75 },
  { name: "Gimnasia de Paraná Viejo", short: 'GPV', primary: '#16a34a', secondary: '#0f172a', rep: 72 },
  { name: "Ferro Oeste", short: 'FEO', primary: '#7f1d1d', secondary: '#1e3a8a', rep: 69 },
  { name: "Huracán de Bahía Clara", short: 'HUB', primary: '#ea580c', secondary: '#2563eb', rep: 67 },
  { name: "Unión de Cuatro Ríos", short: 'CUR', primary: '#ea580c', secondary: '#065f46', rep: 64 },
  { name: "Talleres de Sierra Chica", short: 'TSC', primary: '#0f172a', secondary: '#065f46', rep: 61 },
  { name: "Defensores del Plata", short: 'DEP', primary: '#f8fafc', secondary: '#065f46', rep: 59 },
  { name: "Central Ceibal", short: 'CEC', primary: '#475569', secondary: '#4c1d95', rep: 56 },
];
/** Leagues. 1–2 South Africa, 3–4 and 5 England, then the 2.2 nations. A nation can have any number of tiers. */
export const DIVISIONS = [
  // 2.34.1: the real competition names.
  { id: 1, nation: 'RSA', tier: 1, name: 'Premiership', short: 'PSL' },
  { id: 2, nation: 'RSA', tier: 2, name: 'Motsepe Foundation Championship', short: 'MFC' },
  { id: 3, nation: 'ENG', tier: 1, name: 'Premier League', short: 'PL' },
  { id: 4, nation: 'ENG', tier: 2, name: 'Championship', short: 'Champ' },
  { id: 5, nation: 'ENG', tier: 3, name: 'League One', short: 'L1' },
  { id: 6, nation: 'ESP', tier: 1, name: 'LaLiga', short: 'LaLiga' },
  { id: 7, nation: 'ESP', tier: 2, name: 'Segunda División', short: 'Segunda' },
  { id: 8, nation: 'GER', tier: 1, name: 'Bundesliga', short: 'BL' },
  { id: 9, nation: 'GER', tier: 2, name: '2. Bundesliga', short: '2. BL' },
  { id: 10, nation: 'ITA', tier: 1, name: 'Serie A', short: 'Serie A' },
  { id: 11, nation: 'ITA', tier: 2, name: 'Serie B', short: 'Serie B' },
  { id: 12, nation: 'FRA', tier: 1, name: 'Ligue 1', short: 'Ligue 1' },
  { id: 13, nation: 'FRA', tier: 2, name: 'Ligue 2', short: 'Ligue 2' },
  { id: 14, nation: 'NED', tier: 1, name: 'Eredivisie', short: 'Ere' },
  { id: 15, nation: 'POR', tier: 1, name: 'Primeira Liga', short: 'Liga' },
  { id: 16, nation: 'BRA', tier: 1, name: 'Brasileirão Série A', short: 'BRA A' },
  { id: 17, nation: 'BRA', tier: 2, name: 'Brasileirão Série B', short: 'BRA B' },
  { id: 18, nation: 'ARG', tier: 1, name: 'Liga Profesional', short: 'LPF' },
  ...EXTRA_DIVISIONS, // 2.37: the World
];
export const DIV_IDS = DIVISIONS.map((x) => x.id);
export const DIV = Object.fromEntries(DIVISIONS.map((x) => [x.id, x]));
export const DIVISION_NAMES = Object.fromEntries(DIVISIONS.map((x) => [x.id, x.name]));
/** 2.34.1: each nation's domestic cup (the game's single cup is played in the user's nation). */
export const CUP_NAMES = { RSA: 'Nedbank Cup', ENG: 'FA Cup', ESP: 'Copa del Rey', GER: 'DFB-Pokal', ITA: 'Coppa Italia', FRA: 'Coupe de France', NED: 'KNVB Cup', POR: 'Taça de Portugal', BRA: 'Copa do Brasil', ARG: 'Copa Argentina' };
Object.assign(CUP_NAMES, EXTRA_CUP_NAMES); // 2.37
export const cupNameFor = (nation) => CUP_NAMES[nation] || 'Cup';
export const divTier = (div) => (DIV[div] ? DIV[div].tier : 1);
export const divNation = (div) => (DIV[div] ? DIV[div].nation : 'RSA');
export const divShort = (div) => (DIV[div] ? DIV[div].short : 'Prem');
/** The league one tier up / down in the same nation (null at the top / bottom). */
export const divAbove = (div) => { const x = DIV[div]; const y = x && DIVISIONS.find((z) => z.nation === x.nation && z.tier === x.tier - 1); return y ? y.id : null; };
export const divBelow = (div) => { const x = DIV[div]; const y = x && DIVISIONS.find((z) => z.nation === x.nation && z.tier === x.tier + 1); return y ? y.id : null; };
/** Kept for old code: the league below, or above for the bottom tier. */
export const pairedDiv = (div) => divBelow(div) || divAbove(div) || div;
/** Nations in display order, and each nation's leagues from the top down. */
export const LEAGUE_NATIONS = [...new Set(DIVISIONS.map((x) => x.nation))];
export const nationDivs = (nation) => DIVISIONS.filter((x) => x.nation === nation).sort((a, b) => a.tier - b.tier).map((x) => x.id);
/** World sizes you can start a career in. Classic is the original 40 clubs (1.x and 2.0/2.1 worlds). */
export const WORLDS = {
  classic: { label: 'Classic', divisions: [1, 2, 3, 4] },
  big: { label: 'Big', divisions: DIVISIONS.filter((x) => x.id <= 18).map((x) => x.id) },
  world: { label: 'World', divisions: DIVISIONS.map((x) => x.id) }, // 2.37: every league, including the extra nations
};
/** Leagues running in this career (old saves: the classic four). */
export const activeDivs = (s) => (s && s.world && Array.isArray(s.world.divisions) ? s.world.divisions : WORLDS.classic.divisions);
/** Every club in the world (180). Index = club id number (club_0 …). The first 40 are the classic world. */
export const ALL_CLUB_SEEDS = [
  ...CLUB_SEEDS.map((c) => ({ ...c, division: 1 })), ...CLUB_SEEDS_D2.map((c) => ({ ...c, division: 2 })),
  ...CLUB_SEEDS_ENG1.map((c) => ({ ...c, division: 3 })), ...CLUB_SEEDS_ENG2.map((c) => ({ ...c, division: 4 })),
  ...CLUB_SEEDS_ENG3.map((c) => ({ ...c, division: 5 })), ...CLUB_SEEDS_ESP1.map((c) => ({ ...c, division: 6 })), ...CLUB_SEEDS_ESP2.map((c) => ({ ...c, division: 7 })), ...CLUB_SEEDS_GER1.map((c) => ({ ...c, division: 8 })), ...CLUB_SEEDS_GER2.map((c) => ({ ...c, division: 9 })), ...CLUB_SEEDS_ITA1.map((c) => ({ ...c, division: 10 })), ...CLUB_SEEDS_ITA2.map((c) => ({ ...c, division: 11 })), ...CLUB_SEEDS_FRA1.map((c) => ({ ...c, division: 12 })), ...CLUB_SEEDS_FRA2.map((c) => ({ ...c, division: 13 })), ...CLUB_SEEDS_NED1.map((c) => ({ ...c, division: 14 })), ...CLUB_SEEDS_POR1.map((c) => ({ ...c, division: 15 })), ...CLUB_SEEDS_BRA1.map((c) => ({ ...c, division: 16 })), ...CLUB_SEEDS_BRA2.map((c) => ({ ...c, division: 17 })), ...CLUB_SEEDS_ARG1.map((c) => ({ ...c, division: 18 })),
];
/** 2.37: the World's extra clubs, each with its fixed slot (WORLD_SLOT_BASE + index; clear of database slots from 180). */
export const WORLD_SEEDS = EXTRA_SEEDS.map((seed, i) => ({ ...seed, slot: WORLD_SLOT_BASE + i }));
export const isWorldSlot = (slot) => slot >= WORLD_SLOT_BASE && slot < WORLD_SLOT_BASE + EXTRA_SEEDS.length;
/** Every default club with its slot. */
export const allSeedSlots = () => [...ALL_CLUB_SEEDS.map((seed, slot) => ({ seed, slot })), ...WORLD_SEEDS.map((seed) => ({ seed, slot: seed.slot }))];
export const PROMOTION_PLACES = 2; // between two 10-club leagues: the top 2 go up and the bottom 2 go down
/** 2.6: leagues can have 4–24 clubs (from a database). Club slots above 179 are new clubs a database adds. */
export const MIN_LEAGUE_CLUBS = 4;
export const MAX_LEAGUE_CLUBS = 24;
export const MAX_CLUB_SLOTS = 1000;
/** How many go up and down between two leagues: 2 (as before), 3 once both leagues have 16+ clubs, never more than a quarter of the smaller one. */
export const promotionPlaces = (topSize, lowSize) => {
  const small = Math.min(topSize || 10, lowSize || 10);
  return Math.max(1, Math.min(small >= 16 ? 3 : PROMOTION_PLACES, Math.floor(small / 4)));
};

export const ACADEMY_LEVELS = scaled({
  1: { label: 'Basic', upgradeCost: 400000, upkeep: 4000 },
  2: { label: 'Developing', upgradeCost: 900000, upkeep: 8000 },
  3: { label: 'Established', upgradeCost: 1800000, upkeep: 14000 },
  4: { label: 'Advanced', upgradeCost: 3200000, upkeep: 22000 },
  5: { label: 'Elite', upgradeCost: null, upkeep: 32000 },
}, { only: ['upgradeCost', 'upkeep'] });
export const academyGrowthChance = (level) => 0.2 + 0.08 * level;

// Scout assignment focuses. match(player, ctx) filters the pool, score(player) ranks it.
export const SCOUT_FOCI = {
  GK: { label: 'Goalkeepers', match: (p) => p.position === 'GK', score: (p) => p.ovr + (p.potential - p.ovr) * 0.4 },
  DEF: { label: 'Defenders', match: (p) => p.position === 'DEF', score: (p) => p.ovr + (p.potential - p.ovr) * 0.4 },
  MID: { label: 'Midfielders', match: (p) => p.position === 'MID', score: (p) => p.ovr + (p.potential - p.ovr) * 0.4 },
  FWD: { label: 'Forwards', match: (p) => p.position === 'FWD', score: (p) => p.ovr + (p.potential - p.ovr) * 0.4 },
  Wonderkids: { label: 'Wonderkids (21 & under, high potential)', match: (p) => p.age <= 21 && p.potential >= 72, score: (p) => p.potential + (p.potential - p.ovr) * 0.3 },
  'First-Team Ready': { label: 'First-team ready (21–31)', match: (p, ctx) => p.age >= 21 && p.age <= 31 && p.ovr >= ctx.teamLevel - 2, score: (p) => p.ovr },
  Bargains: { label: 'Bargains (useful & cheap)', match: (p, ctx) => p.ovr >= ctx.teamLevel - 6 && p.value <= M(1500000), score: (p) => p.ovr - p.value / M(150000) },
};

// Morale is stored as 0–100 and shown as five tiers, each with an on-pitch effect.
export const MORALE_TIERS = [
  { min: 80, label: 'Superb', mod: 0.05, tone: 'text-emerald-300' },
  { min: 65, label: 'Good', mod: 0.025, tone: 'text-lime-300' },
  { min: 45, label: 'Okay', mod: 0, tone: 'text-slate-300' },
  { min: 25, label: 'Poor', mod: -0.025, tone: 'text-amber-300' },
  { min: 0, label: 'Very Poor', mod: -0.05, tone: 'text-rose-300' },
];
export const moraleTier = (v) => MORALE_TIERS.find((t) => v >= t.min) || MORALE_TIERS[MORALE_TIERS.length - 1];

export const SQUAD_ROLES = ['Key Player', 'First Team', 'Rotation', 'Backup', 'Youth'];
export const ROLE_WAGE_FACTOR = { 'Key Player': 0.95, 'First Team': 1, Rotation: 1.06, Backup: 1.12, Youth: 1 };
/**
 * 2.6: the season calendar. Worlds where every league has 10 clubs use the classic dates in CONFIG, exactly as
 * before. Bigger leagues need more rounds, so createSeasonFixtures() builds a longer calendar for that career and
 * stores it in state.world.calendar ({ last, cupDays, windows }). The reducer and the app call applySeasonCalendar(state)
 * so these helpers (used all over the game and UI, without the state) always answer for the career being played.
 */
let SEASON_CAL = null;
export const applySeasonCalendar = (s) => { SEASON_CAL = (s && s.world && s.world.calendar) || null; };
export const seasonWindows = () => (SEASON_CAL ? SEASON_CAL.windows : CONFIG.TRANSFER_WINDOWS);
export const seasonCupDays = () => (SEASON_CAL ? SEASON_CAL.cupDays : CONFIG.CUP_DAYS);
/** Weekly effects tuned for the classic season (training growth, training injuries) are scaled by this, so a longer season doesn't mean more growth per season. 1 on the classic calendar. */
export const CLASSIC_LAST_DAY = 3 + 17 * 7;
export const seasonWeekScale = () => (SEASON_CAL ? CLASSIC_LAST_DAY / SEASON_CAL.last : 1);
export const isTransferWindow = (day) => seasonWindows().some(([a, b]) => day >= a && day <= b);
export const nextWindowStart = (day) => (seasonWindows().find(([a]) => a > day) || [null])[0];
export const POSITION_NAMES = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Striker' };
/** Detailed position name when known ("Left Winger"), otherwise the group ("Forward"). */
export const posName = (p) => (p && p.dpos && DPOS[p.dpos] ? DPOS[p.dpos].name : POSITION_NAMES[p.position]);
export const NEED_REASONS = { GK: 'end their goalkeeping woes', DEF: 'shore up the defence', MID: 'take control of midfield', FWD: 'solve their goal drought' };

export const FACILITIES = scaled({
  stadium: {
    label: 'Stadium',
    desc: 'Bigger capacity means more fans through the gates on home matchdays.',
    levels: [null, { name: 'Community Ground', capacity: 8000 }, { name: 'New Main Stand', capacity: 12000 }, { name: 'Two-Tier Arena', capacity: 18000 }, { name: 'Modern Stadium', capacity: 25000 }, { name: 'Elite Arena', capacity: 35000 }],
    cost: [null, 1200000, 2500000, 4500000, 7000000],
    buildDays: 28,
    upkeep: 5000,
  },
  training: {
    label: 'Training Ground',
    desc: 'Better pitches, gym and coaching tech speed up player development.',
    levels: [null, { name: 'Basic Pitches', devMult: 1 }, { name: 'Upgraded Gym', devMult: 1.08 }, { name: 'Performance Centre', devMult: 1.16 }, { name: 'Sports Science Hub', devMult: 1.25 }, { name: 'Elite Campus', devMult: 1.35 }],
    cost: [null, 600000, 1200000, 2200000, 3500000],
    buildDays: 21,
    upkeep: 3000,
  },
  medical: {
    label: 'Medical Centre',
    desc: 'Shorter injuries, fewer training knocks and faster day-to-day recovery.',
    levels: [null, { name: 'Physio Room', injuryCut: 0, recovery: 0 }, { name: 'Treatment Suite', injuryCut: 0.1, recovery: 0 }, { name: 'Rehab Clinic', injuryCut: 0.2, recovery: 1 }, { name: 'Medical Centre', injuryCut: 0.3, recovery: 1 }, { name: 'Elite Medical Institute', injuryCut: 0.4, recovery: 2 }],
    cost: [null, 400000, 800000, 1500000, 2500000],
    buildDays: 14,
    upkeep: 2000,
  },
}, { only: ['cost', 'upkeep'] });
/** Backroom staff. Stars 1–5; 2 stars matches the old baseline, so existing balance is unchanged. */
/**
 * Backroom staff roles (2.3: real people at every club, see systems/staff.js). `weights` say which attributes make
 * someone good in the role; `slots` is how many posts a club has.
 */
export const STAFF_ROLES = {
  assistant: { label: 'Assistant Manager', icon: 'clipboard', slots: 1, weights: { tactics: 0.5, motivating: 0.3, coaching: 0.2 }, desc: 'Helps your tactics sink in faster (tactical familiarity).' },
  coach: { label: 'First-Team Coach', icon: 'dumbbell', slots: 2, weights: { coaching: 0.7, motivating: 0.2, tactics: 0.1 }, desc: 'Develops outfield players in training. Both coaches count.' },
  gkcoach: { label: 'Goalkeeping Coach', icon: 'hand', slots: 1, weights: { goalkeeping: 0.8, coaching: 0.2 }, desc: 'Develops your goalkeepers in training.' },
  fitness: { label: 'Fitness Coach', icon: 'heart', slots: 1, weights: { fitness: 0.85, motivating: 0.15 }, desc: 'Faster day-to-day recovery and fewer training injuries.' },
  physio: { label: 'Head Physio', icon: 'steth', slots: 1, weights: { physio: 0.9, fitness: 0.1 }, desc: 'Shortens injuries from matches and training.' },
  youth: { label: 'Head of Youth Development', icon: 'sprout', slots: 1, weights: { youth: 0.6, judging: 0.4 }, desc: 'Academy intakes arrive with higher potential.' },
  scout: { label: 'Scout', icon: 'telescope', slots: 2, weights: { judging: 0.9, tactics: 0.1 }, desc: 'Scouts players for you: better judges give more accurate reports.' },
};
/** Effects at the old 1–5 star levels (2 = average). A member of staff's 1–20 rating is mapped onto this scale. */
export const STAFF_EFFECTS = {
  coach: [null, 0.92, 1, 1.06, 1.12, 1.2], // development multiplier
  fitnessRecovery: [null, -1, 0, 1, 1, 2], // extra fitness per day
  fitnessInjury: [null, -0.1, 0, 0.1, 0.15, 0.2], // cut to training injury risk
  physio: [null, -0.1, 0, 0.1, 0.18, 0.25], // cut to injury length
  youth: [null, -3, 0, 2, 4, 6], // prospect potential bonus
  assistant: [null, 0.8, 1, 1.15, 1.3, 1.5], // tactical familiarity learning speed
};
export const STAFF_WAGES = scaled([null, 500, 1000, 2500, 4500, 7500]);

/** Half-time team talks. Effects by situation: [attack mult, defence mult, morale]. */
export const TEAM_TALKS = {
  praise: { label: 'Praise them', tone: 'Praise', line: 'Brilliant half. Keep doing exactly this.', lead: [1.03, 1.04, 3], level: [1.01, 1.01, 1], behind: [0.97, 0.97, -1] },
  demand: { label: 'Demand more', tone: 'Demanding', line: "That wasn't good enough. I want more from every one of you!", lead: [0.98, 0.98, -3], level: [1.04, 1.03, -1], behind: [1.06, 1.04, -2] },
  calm: { label: 'Stay calm', tone: 'Calm', line: 'Stay calm and stick to the plan.', lead: [1.0, 1.05, 1], level: [1.01, 1.01, 0], behind: [0.99, 1.0, 0] },
  fire: { label: 'Fire them up', tone: 'Passionate', line: 'Go out there and win this. Leave everything on the pitch!', lead: [1.02, 0.96, 0], level: [1.05, 0.99, 1], behind: [1.08, 0.97, 1] },
  reassure: { label: 'Reassure them', tone: 'Supportive', line: "Don't worry. Play your game and it will come.", lead: [1.0, 1.01, 1], level: [1.02, 1.02, 1], behind: [1.03, 1.02, 2] },
};
export const talkSituation = (m, side) => { const diff = m.score[side] - m.score[other(side)]; return diff > 0 ? 'lead' : diff < 0 ? 'behind' : 'level'; };
export const suggestedTalk = (m, side) => ({ lead: 'calm', level: 'demand', behind: 'fire' }[talkSituation(m, side)]);

/** Pure: give a half-time team talk. Effects get a random spread, so the same talk doesn't always land the same. */
export function giveTeamTalk(m, side, talkId) {
  const n = deepClone(m);
  const t = TEAM_TALKS[talkId];
  if (!t || (n.talk && n.talk[side])) return m;
  const [att, def, morale] = t[talkSituation(n, side)];
  const spread = rand(0.5, 1.5);
  const a = 1 + (att - 1) * spread;
  const dd = 1 + (def - 1) * spread;
  const net = (a + dd) / 2 - 1;
  const reaction = net > 0.025 ? 'The players look fired up for the second half.' : net > 0.005 ? 'The players respond well.' : net > -0.01 ? 'The message gets a muted reaction.' : 'That talk falls flat. Heads drop in the dressing room.';
  n.talk = { ...(n.talk || {}), [side]: { id: talkId, att: a, def: dd, morale: Math.round(morale * spread), reaction, quality: net > 0.005 ? 'good' : net > -0.01 ? 'ok' : 'bad' } };
  pushEvent(n, 'tactic', side, `Team talk (${t.tone}): "${t.line}" ${reaction}`);
  return n;
}

/* ---------- touchline shouts (2.14) ---------- */
// Short emotional shouts from the touchline. One at a time; each lasts SHOUT.MINUTES and you must wait SHOUT.COOLDOWN
// minutes before the next. The reaction depends only on the scoreline and the minute (no dice), so it's predictable:
// read the situation and pick the right one. Effects multiply attack / defence strength and the team's foul rate.
export const SHOUT = { MINUTES: 10, COOLDOWN: 5 };
const shoutSit = (m, side) => {
  const diff = m.score[side] - m.score[other(side)];
  return diff >= 2 ? 'cruising' : diff === 1 ? 'ahead' : diff === 0 ? 'level' : diff === -1 ? 'behind' : 'losing';
};
// Per situation: [attack, defence, fouls] multipliers.
export const TOUCHLINE_SHOUTS = {
  encourage: { label: 'Encourage', line: 'Come on, keep going!', hint: 'Lifts a side that is level or behind.',
    cruising: [1.01, 1.01, 1], ahead: [1.015, 1.015, 1], level: [1.025, 1.02, 1], behind: [1.03, 1.02, 1], losing: [1.03, 1.015, 1] },
  demand: { label: 'Demand More', line: 'That\'s not good enough!', hint: 'Big push when behind; resented when ahead.',
    cruising: [0.97, 0.97, 1.05], ahead: [0.985, 0.985, 1], level: [1.03, 1, 1], behind: [1.05, 0.99, 1.05], losing: [1.045, 0.98, 1.1] },
  focus: { label: 'Focus', line: 'Concentrate! Stay switched on!', hint: 'Tightens the defence to protect a lead.',
    cruising: [1, 1.03, 0.95], ahead: [1, 1.045, 0.95], level: [1, 1.02, 1], behind: [0.99, 1.01, 1], losing: [0.98, 1, 1] },
  praise: { label: 'Praise', line: 'Brilliant, lads! Keep it up!', hint: 'Keeps a winning side happy; complacency if not.',
    cruising: [1.025, 1.025, 1], ahead: [1.025, 1.02, 1], level: [1.005, 1.005, 1], behind: [0.975, 0.985, 1], losing: [0.96, 0.97, 1] },
  fireUp: { label: 'Fire Up', line: 'Get into them! Win every battle!', hint: 'Big intensity boost, but more fouls and cards.',
    cruising: [1.01, 1, 1.35], ahead: [1.02, 1.01, 1.3], level: [1.04, 1.015, 1.3], behind: [1.055, 1.01, 1.3], losing: [1.05, 1, 1.35] },
  calmDown: { label: 'Calm Down', line: 'Calm heads! Keep your discipline!', hint: 'Fewer fouls and cards; less urgency.',
    cruising: [0.99, 1.02, 0.65], ahead: [0.995, 1.02, 0.65], level: [0.99, 1.01, 0.7], behind: [0.97, 1, 0.75], losing: [0.95, 0.99, 0.75] },
};
const shoutReaction = (a, d) => {
  const net = (a + d) / 2 - 1;
  if (net >= 0.025) return ['great', 'The players respond brilliantly.'];
  if (net >= 0.008) return ['good', 'That gets a reaction.'];
  if (net > -0.008) return ['ok', 'The shout has little effect.'];
  return ['bad', 'That backfires. The players look rattled.'];
};
/** Minutes until a new shout is allowed for this side (0 = now). */
export const shoutWait = (m, side) => {
  const sh = m.shout && m.shout[side];
  if (!sh) return 0;
  return Math.max(0, sh.from + SHOUT.COOLDOWN - m.minute);
};
/** What a shout would do right now: { quality, text } (no effect applied). */
export function previewShout(m, side, id) {
  const t = TOUCHLINE_SHOUTS[id];
  const [a, d] = t[shoutSit(m, side)];
  return shoutReaction(a, d)[0];
}
export function giveShout(m, side, id) {
  const t = TOUCHLINE_SHOUTS[id];
  if (!t || !(m.phase === 'first' || m.phase === 'second') || shoutWait(m, side) > 0) return m;
  const n = deepClone(m);
  const [att, def, fouls] = t[shoutSit(n, side)];
  const [quality, reaction] = shoutReaction(att, def);
  n.shout = { ...(n.shout || {}), [side]: { id, from: n.minute, until: n.minute + SHOUT.MINUTES, att, def, fouls, quality } };
  pushEvent(n, 'tactic', side, `Touchline shout (${t.label}): "${t.line}" ${reaction}`);
  return n;
}

export const TICKET_PRICES = { Low: { price: 10, demand: 1.15 }, Normal: { price: 15, demand: 1 }, High: { price: 22, demand: 0.82 } };

/* ---------- match sharpness ---------- */
/** Match sharpness 0–100: built by playing, slowly lost without games. Players without a value count as fairly sharp. */
export const sharpOf = (p) => (p && typeof p.sharp === 'number' ? p.sharp : 75);
export const SHARP = {
  PER_90: 14, // gained for a full match
  DECAY: 1.0, // lost per day once a player hasn't played for a few days
  GRACE_DAYS: 4,
  TRAIN_GAIN: 0.5, // daily gain from training, up to the training cap
  TRAIN_CAP: 62, // training alone keeps a player only this sharp
  PRACTICE_CAP: 80, // "Match Practice" training keeps fringe players sharper
  PRACTICE_GAIN: 1.2,
  INJURED_LOSS: 1.5,
  PRESEASON: 60, // everyone starts a season at most this sharp
};
export const sharpTier = (v) => (v >= 85 ? ['Match sharp', '#34d399', 'text-emerald-300'] : v >= 70 ? ['Sharp', '#a3e635', 'text-lime-300'] : v >= 55 ? ['Lacking sharpness', '#fbbf24', 'text-amber-300'] : ['Rusty', '#f43f5e', 'text-rose-300']);
/** Rating multiplier in matches: a fully sharp player is at 100%; at 60% sharpness he plays about 4% below his best. */
export const sharpFactor = (v) => 0.9 + 0.1 * clamp(v, 0, 100) / 100;

export const TRAINING_SCHEDULES = {
  Balanced: {
    desc: 'Steady, well-rounded progression and normal fitness recovery.',
    growth: { GK: 1, DEF: 1, MID: 1, FWD: 1 }, recovery: 0, injury: 0.006,
  },
  'Attacking & Finishing': {
    desc: 'Faster growth for forwards and midfielders. Slightly more fatigue.',
    growth: { GK: 0.85, DEF: 0.85, MID: 1.35, FWD: 1.4 }, recovery: -1, injury: 0.009,
  },
  'Defensive Shape': {
    desc: 'Faster growth for defenders and goalkeepers. Slightly more fatigue.',
    growth: { GK: 1.35, DEF: 1.4, MID: 0.85, FWD: 0.85 }, recovery: -1, injury: 0.009,
  },
  'Match Practice': {
    desc: 'Practice matches keep squad players sharp (up to 80% sharpness without games). Slower skill growth.',
    growth: { GK: 0.85, DEF: 0.85, MID: 0.85, FWD: 0.85 }, recovery: -1, injury: 0.008,
  },
  'Fitness & Recovery': {
    desc: 'Faster stamina recovery and lower injury risk. Minimal skill growth.',
    growth: { GK: 0.4, DEF: 0.4, MID: 0.4, FWD: 0.4 }, recovery: 3, injury: 0.002,
  },
};
/* ---------- weekly training plan (2.21) ---------- */
// A week is five sessions. Each session type has growth multipliers per position group, a recovery and an injury
// contribution. They are calibrated so the old presets come out the same: the Balanced week averages growth 1,
// recovery 0, injury 0.006. While the user is on an unchanged preset at normal intensity, the old preset numbers
// are used directly, so a game that never touches the plan trains exactly as before.
export const TRAINING_SESSIONS = {
  Attacking: { desc: 'Finishing and attacking movement. Forwards and midfielders improve fastest.', growth: { GK: 0.5, DEF: 0.6, MID: 1.4, FWD: 1.8 }, recovery: -0.2, injury: 0.0014 },
  Defending: { desc: 'Shape, marking and goalkeeping. Defenders and keepers improve fastest.', growth: { GK: 1.9, DEF: 1.8, MID: 0.8, FWD: 0.6 }, recovery: -0.2, injury: 0.0014 },
  Tactical: { desc: 'Walk-throughs of your tactic. The squad learns it faster.', growth: { GK: 1, DEF: 1, MID: 1, FWD: 1 }, recovery: 0.3, injury: 0.0008 },
  Physical: { desc: 'Conditioning work. Slows veterans\' decline but tires players.', growth: { GK: 0.8, DEF: 0.8, MID: 0.8, FWD: 0.8 }, recovery: -0.4, injury: 0.0016 },
  'Match Practice': { desc: 'Practice games. Two or more keep squad players sharp.', growth: { GK: 0.8, DEF: 0.8, MID: 1, FWD: 0.8 }, recovery: 0.5, injury: 0.0008 },
  'Set Pieces': { desc: 'Corners and free kicks: better chances from set pieces in matches.', growth: { GK: 0.7, DEF: 0.7, MID: 0.7, FWD: 0.7 }, recovery: 0.2, injury: 0.0008 },
  'Match Prep': { desc: 'Prepares the next match using your preparation focus.', growth: { GK: 0.6, DEF: 0.6, MID: 0.6, FWD: 0.6 }, recovery: 0.3, injury: 0.0006 },
  Recovery: { desc: 'Rest and recovery. Fitness returns faster, almost no injuries, little growth.', growth: { GK: 0.3, DEF: 0.3, MID: 0.3, FWD: 0.3 }, recovery: 1.2, injury: 0.0001 },
};
export const PRESET_PLANS = {
  Balanced: ['Attacking', 'Defending', 'Tactical', 'Physical', 'Match Practice'],
  'Attacking & Finishing': ['Attacking', 'Attacking', 'Tactical', 'Physical', 'Match Practice'],
  'Defensive Shape': ['Defending', 'Defending', 'Tactical', 'Physical', 'Match Practice'],
  'Match Practice': ['Match Practice', 'Match Practice', 'Match Practice', 'Tactical', 'Physical'],
  'Fitness & Recovery': ['Recovery', 'Recovery', 'Physical', 'Tactical', 'Recovery'],
};
export const INTENSITY = {
  Low: { growth: 0.8, injury: 0.5, recovery: 1, morale: 0, desc: 'Slower progress, fresher players, half the training injuries.' },
  Normal: { growth: 1, injury: 1, recovery: 0, morale: 0, desc: 'The standard load.' },
  High: { growth: 1.2, injury: 1.8, recovery: -1.5, morale: -1, desc: '20% faster progress, but nearly twice the injuries, slower recovery and grumbling.' },
};
export const PREP_FOCI = {
  None: { desc: 'No special preparation.' },
  Attacking: { desc: 'Rehearse attacking patterns: a stronger attack next match.' },
  Defensive: { desc: 'Drill the back line: a tighter defence next match.' },
  Opposition: { desc: 'Study the opponent: a little stronger at both ends.' },
  'Set Pieces': { desc: 'Rehearse routines: better set-piece chances next match.' },
};
const count = (plan, k) => plan.filter((x) => x === k).length;

/** The user's week as a schedule object (same shape as TRAINING_SCHEDULES entries, plus extras). Pure. */
export function planSchedule(training) {
  const t = training || {};
  const name = t.trainingSchedule || 'Balanced';
  const intensity = INTENSITY[t.intensity] ? t.intensity : 'Normal';
  const plan = Array.isArray(t.plan) && t.plan.length === 5 && t.plan.every((x) => TRAINING_SESSIONS[x]) ? t.plan : PRESET_PLANS[name] || PRESET_PLANS.Balanced;
  const preset = TRAINING_SCHEDULES[name] && (!t.plan || PRESET_PLANS[name].join() === plan.join());
  const n = (k) => count(plan, k);
  const extras = {
    plan, intensity, name: preset ? name : 'Custom',
    practice: preset ? name === 'Match Practice' : n('Match Practice') >= 2,
    famMult: preset ? 1 : [0.8, 1, 1.3, 1.6, 1.8, 2][n('Tactical')],
    declineMult: preset ? (name === 'Fitness & Recovery' ? 0.8 : 1) : Math.max(0.6, 1 - 0.1 * n('Physical') - 0.04 * n('Recovery')),
    prep: n('Match Prep'), setPieces: n('Set Pieces'),
    morale: INTENSITY[intensity].morale,
  };
  if (preset && intensity === 'Normal') return { ...TRAINING_SCHEDULES[name], ...extras };
  const I = INTENSITY[intensity];
  const growth = {};
  ['GK', 'DEF', 'MID', 'FWD'].forEach((g) => { growth[g] = (plan.reduce((sum, k) => sum + TRAINING_SESSIONS[k].growth[g], 0) / 5) * I.growth; });
  return {
    desc: 'Your own week.',
    growth,
    recovery: plan.reduce((sum, k) => sum + TRAINING_SESSIONS[k].recovery, 0) + I.recovery,
    injury: plan.reduce((sum, k) => sum + TRAINING_SESSIONS[k].injury, 0) * I.injury,
    ...extras,
  };
}

/** The boost the user's preparation gives in the next match: { att, def, sp } or null (no change at all). Pure. */
export function matchPrepFor(training) {
  if (!training || (!training.plan && !training.prepFocus)) return null;
  const sch = planSchedule(training);
  const k = Math.min(2, sch.prep);
  const focus = training.prepFocus || 'None';
  const out = { att: 1, def: 1, sp: Math.min(2, sch.setPieces) * 0.015 };
  if (k && focus === 'Attacking') out.att = 1 + 0.02 * k;
  if (k && focus === 'Defensive') out.def = 1 + 0.02 * k;
  if (k && focus === 'Opposition') { out.att = 1 + 0.01 * k; out.def = 1 + 0.01 * k; }
  if (k && focus === 'Set Pieces') out.sp += 0.03 * k;
  return out.att === 1 && out.def === 1 && !out.sp ? null : out;
}

export const INDIVIDUAL_FOCI = {
  None: { desc: 'Follows the team schedule only.' },
  'Youth Development': { desc: 'Under-23s only: +40% growth.', maxAge: 23 },
  'Physical Conditioning': { desc: 'Halves age decline and training-injury risk, +2 daily recovery, -10% skill growth.' },
  'Match Sharpness': { desc: 'No growth penalty for missing games, +3 morale per week.' },
};

export const PLAY_LINES = [
  (p) => `${p} sprays a long ball out to the flank.`,
  (p, t) => `${t} keep it patiently at the back.`,
  (p) => `${p} drives forward through midfield.`,
  (p) => `${p} plays a neat one-two on the edge of the area.`,
  (p, t) => `${t} are pinning their opponents back.`,
  (p) => `${p} looks for space between the lines.`,
  (p) => `Lovely turn from ${p} to escape the press.`,
  (p) => `${p} whips in a cross, but it's cleared.`,
];
export const GOAL_LINES = [
  'slots it low into the corner', 'powers a header past the keeper', 'curls one in from the edge of the box',
  'taps in at the back post', 'fires an unstoppable strike into the top corner', 'dinks it over the onrushing keeper',
];
export const SAVE_LINES = ['lets fly from distance', 'gets a shot away from a tight angle', 'meets the cross with a firm header', 'tries his luck from 20 yards'];
export const MISS_LINES = ['drags his shot wide.', 'blazes it over the bar.', 'sees his effort flash just past the post.', 'skews a volley off target.', 'heads over from close range.'];
