// FM-Lite · game/identity.js — tactical identity (2.58). See ARCHITECTURE.md.
// Your club builds a playing style over many matches: possession, pressing, attacking intent and width, taken from
// the tactics you start matches with. Sticking with a style makes it stronger (the players know your ideas deeply);
// playing far from it gives up the bonus. Measured against other clubs (who have an established style of their own):
// about +1.6% on attack, midfield and defence with a fully established style played as it is, down to about -1.9%
// with no identity or a tactic far from it.
import { DEFAULT_INSTR } from './engine/tactics.js';

export const ID = {
  MEMORY: 0.08, // how much one match moves the style (about a 12-match memory)
  GAIN: 3, LOSS: 5, // strength per match when you play close to / far from your style
  CLOSE: 15, FAR: 30, // style distance that counts as close / far
  START: 20, // a new manager: the players don't know your ideas yet
  MAX_BONUS: 0.035, // at full strength, playing the style (other clubs sit at 55% of this)
  AI_STRENGTH: 55,
  FADE: 40, // distance at which the bonus is gone
};

export const AXES = [
  { key: 'pos', label: 'Possession', low: 'Direct', high: 'Patient possession' },
  { key: 'press', label: 'Pressing', low: 'Sit off', high: 'Press high' },
  { key: 'att', label: 'Intent', low: 'Cautious', high: 'Attacking' },
  { key: 'width', label: 'Width', low: 'Narrow', high: 'Wide' },
];

const MENT = { Defensive: 20, Balanced: 50, Attacking: 80 };
const PRESS = { Low: 20, Medium: 50, High: 80 };
const V = {
  passing: { Short: 85, Mixed: 50, Direct: 15 }, tempo: { Slower: 70, Normal: 50, Higher: 30 },
  onLoss: { 'Counter-press': 85, Balanced: 50, Regroup: 15 }, line: { Deep: 20, Normal: 50, High: 80 },
  width: { Narrow: 20, Normal: 50, Wide: 80 }, transition: { Counter: 35, Balanced: 50, 'Hold Shape': 55 },
};

/** The style of a tactic (formation, mentality, pressing, instructions), each axis 0–100. */
export function styleProfile(t) {
  const ins = { ...DEFAULT_INSTR, ...((t && t.instr) || {}) };
  const g = (k) => (V[k][ins[k]] !== undefined ? V[k][ins[k]] : 50);
  return {
    pos: Math.round(g('passing') * 0.55 + g('tempo') * 0.3 + g('transition') * 0.15),
    press: Math.round((PRESS[t && t.pressing] ?? 50) * 0.5 + g('onLoss') * 0.3 + g('line') * 0.2),
    att: Math.round((MENT[t && t.mentality] ?? 50) * 0.7 + g('line') * 0.15 + g('tempo') * 0.15),
    width: g('width'),
  };
}
export const styleDistance = (a, b) => Math.sqrt(AXES.reduce((t, x) => t + ((a[x.key] || 50) - (b[x.key] || 50)) ** 2, 0) / AXES.length);

/** A name for a style. */
export function styleName(p) {
  if (p.pos >= 65 && p.press >= 62) return 'Positional play';
  if (p.pos >= 65) return 'Tiki-taka';
  if (p.press >= 66 && p.att >= 55) return 'Gegenpressing';
  if (p.press >= 66) return 'High press';
  if (p.att >= 66 && p.width >= 62) return 'Wing play';
  if (p.att >= 66) return 'All-out attack';
  if (p.pos <= 35 && p.att <= 35 && p.press <= 40) return 'Park the bus';
  if (p.pos <= 35 && p.att >= 55) return 'Route one';
  if (p.pos <= 40 && p.att <= 50) return 'Counter-attacking';
  if (p.att <= 34) return 'Defensive solidity';
  return 'Balanced';
}

export function strengthLabel(v) {
  return v >= 85 ? 'Ingrained: the players know it inside out' : v >= 65 ? 'Established' : v >= 40 ? 'Taking shape' : v >= 20 ? 'Early days' : 'No clear identity yet';
}

/** Your club's identity, created when missing (a new career, an older save, or a new job). */
export function ensureIdentity(d) {
  const club = d.clubs[d.userClubId];
  if (!club) return null;
  if (!d.identity || d.identity.clubId !== club.id) {
    const fresh = !d.identity; // an older save keeps a middling strength: you've been here a while
    d.identity = { clubId: club.id, prof: styleProfile(club.tactics), strength: fresh && d.calendar.season > 1 ? 50 : fresh && d.calendar.day > 60 ? 40 : ID.START, history: [], noted: {} };
  }
  return d.identity;
}

/** Strength bonus for a style: 1 → 1.02 (your identity) or AI constant. */
export function identityFactor(prof, strength, current) {
  const close = Math.max(0, 1 - styleDistance(prof, current) / ID.FADE);
  return 1 + ID.MAX_BONUS * (Math.max(0, Math.min(100, strength)) / 100) * close;
}
export const AI_IDENTITY_FACTOR = 1 + ID.MAX_BONUS * (ID.AI_STRENGTH / 100);

/** After one of your matches: the style moves towards how you started it, and its strength follows. */
export function learnIdentity(d, match) {
  const side = match.userSide;
  if (!side) return null;
  const id = ensureIdentity(d);
  if (!id) return null;
  const cur = match.lineups[side].startStyle || styleProfile(match.lineups[side]);
  const dist = styleDistance(id.prof, cur);
  AXES.forEach((x) => { id.prof[x.key] = Math.round((id.prof[x.key] * (1 - ID.MEMORY) + cur[x.key] * ID.MEMORY) * 10) / 10; });
  const before = id.strength;
  if (dist <= ID.CLOSE) id.strength = Math.min(100, id.strength + ID.GAIN);
  else if (dist >= ID.FAR) id.strength = Math.max(0, id.strength - ID.LOSS);
  else id.strength = Math.min(100, id.strength + 1);
  return { before, after: id.strength, name: styleName(id.prof) };
}

/** How well a player suits a style (0–100), from his attributes. */
export function styleFit(p, prof, AI) {
  if (!p || !p.at) return 50;
  const a = (k) => (p.at[AI[k]] !== undefined ? p.at[AI[k]] : 10);
  const w = (v) => (v - 50) / 50; // -1..1 how strongly the style leans that way
  const parts = [
    [w(prof.pos), (a('passing') + a('firstTouch') + a('composure') + a('vision')) / 4, (a('pace') + a('strength') + a('heading')) / 3],
    [w(prof.press), (a('stamina') + a('workRate') + a('aggression')) / 3, (a('positioning') + a('composure')) / 2],
    [w(prof.att), (a('longShots') + a('dribbling') + a('finishing')) / 3, (a('tackling') + a('marking') + a('positioning')) / 3],
    [w(prof.width), (a('crossing') + a('pace') + a('dribbling')) / 3, (a('passing') + a('decisions')) / 2],
  ];
  // All-round quality always counts a little; a balanced style is judged mostly on it.
  const general = (a('passing') + a('firstTouch') + a('decisions') + a('composure') + a('workRate') + a('positioning')) / 6;
  let num = general * 0.4; let den = 0.4;
  parts.forEach(([lean, hi, lo]) => { const m = Math.abs(lean); if (m < 0.05) return; num += m * (lean > 0 ? hi : lo); den += m; });
  const avg = num / den;
  // Suitability: how the style's attributes compare with the player's own all-round level, plus a little for quality.
  const OUTFIELD = ['finishing', 'longShots', 'passing', 'crossing', 'dribbling', 'firstTouch', 'tackling', 'marking', 'heading', 'vision', 'decisions', 'composure', 'positioning', 'workRate', 'aggression', 'pace', 'stamina', 'strength', 'agility'];
  const own = OUTFIELD.reduce((t, k) => t + a(k), 0) / OUTFIELD.length;
  return Math.max(0, Math.min(100, Math.round(55 + (avg - own) * 9 + (own - 12) * 3)));
}

/** Read-only view of your identity for the screens (works before the first match too). */
export function identityView(s) {
  const club = s.clubs[s.userClubId];
  const id = s.identity && s.identity.clubId === club.id ? s.identity : { prof: styleProfile(club.tactics), strength: s.calendar.season > 1 ? 50 : s.calendar.day > 60 ? 40 : ID.START, history: [] };
  const current = styleProfile(club.tactics);
  const dist = styleDistance(id.prof, current);
  return {
    ...id, current, dist, name: styleName(id.prof), currentName: styleName(current),
    effectNow: identityFactor(id.prof, id.strength, current) / AI_IDENTITY_FACTOR - 1,
    effectBest: identityFactor(id.prof, id.strength, id.prof) / AI_IDENTITY_FACTOR - 1,
  };
}
