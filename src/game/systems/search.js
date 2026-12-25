// FM-Lite · game/systems/search.js (2.33: player search and comparison)
// Everything respects scouting knowledge: unknown players are judged on the same ranges the UI shows
// (OVR/POT ranges, attributes hidden below KNOW.ATTRS_AT and shown as ranges above it).
import { ATTRS, AI } from '../engine/match.js';
import { attrRange, knowledgeOf, KNOW, rangeFor } from './knowledge.js';

export const hashStr = (str) => { let h = 0; for (let i = 0; i < str.length; i += 1) h = (h * 31 + str.charCodeAt(i)) | 0; return Math.abs(h); };

export const SEARCH_DEFAULTS = {
  text: '', pos: 'ALL', ageMin: 15, ageMax: 45, ovrMin: 0, potMin: 0, nation: '', div: '', status: 'any',
  maxValue: 0, maxWage: 0, knownOnly: false, mine: false, attrs: [], sort: 'ovr', dir: 'desc',
};
export const STATUS_OPTIONS = [
  ['any', 'Anyone'], ['listed', 'On the market'], ['free', 'Free agents'], ['expiring', 'Contract ending'], ['shortlist', 'My shortlist'],
];
export const SORTS = { name: 'Name', age: 'Age', ovr: 'Ability', pot: 'Potential', value: 'Value', wage: 'Wage', form: 'Form', goals: 'Goals', knowledge: 'Knowledge' };

/** What the user can see of a player: exact if known, otherwise ranges. */
export function playerView(s, p) {
  const k = knowledgeOf(s, p);
  const known = k >= 100;
  const ovr = known ? [p.ovr, p.ovr] : rangeFor(p, 'ovr', k);
  const pot = known ? [p.potential, p.potential] : rangeFor(p, 'potential', k);
  const h = hashStr(p.id);
  const attr = (key) => {
    const i = AI[key];
    if (i === undefined || !p.at) return null;
    if (known) return [p.at[i], p.at[i]];
    if (k < KNOW.ATTRS_AT) return null; // hidden
    return attrRange(p.at[i], k, h + i * 5);
  };
  return { k, known, ovr, pot, attr, mid: (r) => (r ? (r[0] + r[1]) / 2 : null) };
}

const avgForm = (p) => (p.ratingCount ? p.avgRating : p.form && p.form.length ? p.form.reduce((a, b) => a + b, 0) / p.form.length : 0);

/** Runs a search. Returns { rows, hidden } where hidden = players dropped only because an attribute filter couldn't be checked. */
export function searchPlayers(s, f0, limit = 400) {
  const f = { ...SEARCH_DEFAULTS, ...f0 };
  const text = f.text.trim().toLowerCase();
  const listed = new Map(s.market.listings.map((l) => [l.playerId, l]));
  const short = new Set(s.scouting.shortlist);
  const rows = [];
  let hidden = 0;
  Object.values(s.players).forEach((p) => {
    if (p.retired) return;
    if (!f.mine && p.clubId === s.userClubId) return;
    if (f.pos !== 'ALL' && p.position !== f.pos && p.dpos !== f.pos) return;
    if (p.age < f.ageMin || p.age > f.ageMax) return;
    if (text && !p.name.toLowerCase().includes(text)) return;
    if (f.nation && p.nation !== f.nation) return;
    const club = p.clubId ? s.clubs[p.clubId] : null;
    if (f.div && (!club || String(club.division || 1) !== String(f.div))) return;
    const l = listed.get(p.id);
    if (f.status === 'listed' && !l && p.transferStatus !== 'listed') return;
    if (f.status === 'free' && (p.clubId || !l)) return;
    if (f.status === 'expiring' && !(p.clubId && p.contractYears <= 1)) return;
    if (f.status === 'shortlist' && !short.has(p.id)) return;
    if (!p.clubId && !l) return; // not in the game world (retired / unattached, not on the market)
    if (f.maxValue && p.value > f.maxValue) return;
    if (f.maxWage && p.wage > f.maxWage) return;
    const v = playerView(s, p);
    if (f.knownOnly && !v.known) return;
    if (f.ovrMin && v.mid(v.ovr) < f.ovrMin) return;
    if (f.potMin && v.mid(v.pot) < f.potMin) return;
    for (const a of f.attrs || []) {
      if (!a || !a.key || !a.min) continue;
      const r = v.attr(a.key);
      if (!r) { hidden += 1; return; }
      if (v.mid(r) < a.min) return;
    }
    rows.push({ p, v, listing: l || null, form: avgForm(p) });
  });
  const key = {
    name: (r) => r.p.name, age: (r) => r.p.age, ovr: (r) => r.v.mid(r.v.ovr), pot: (r) => r.v.mid(r.v.pot), value: (r) => r.p.value,
    wage: (r) => r.p.wage, form: (r) => r.form, goals: (r) => (r.p.stats ? r.p.stats.goals : 0), knowledge: (r) => r.v.k,
  }[f.sort] || ((r) => r.v.mid(r.v.ovr));
  const dir = f.dir === 'asc' ? 1 : -1;
  rows.sort((a, b) => { const x = key(a); const y = key(b); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir || b.v.mid(b.v.ovr) - a.v.mid(a.v.ovr); });
  return { rows: rows.slice(0, limit), total: rows.length, hidden };
}

// ---------- comparison ----------

export const RADAR = {
  outfield: [
    ['Pace', ['pace', 'agility']], ['Shooting', ['finishing', 'longShots', 'composure']], ['Passing', ['passing', 'vision', 'crossing']],
    ['Dribbling', ['dribbling', 'firstTouch']], ['Defending', ['tackling', 'marking', 'positioning']], ['Physical', ['strength', 'stamina', 'heading']],
  ],
  gk: [
    ['Reflexes', ['reflexes']], ['Handling', ['handling']], ['One on ones', ['oneOnOnes']], ['Aerial', ['aerial']], ['Kicking', ['kicking']], ['Positioning', ['positioning', 'composure']],
  ],
};

/** Radar values (1–20) for a player, or null for an axis we can't see. */
export function radarOf(s, p, kind) {
  const v = playerView(s, p);
  return RADAR[kind].map(([label, keys]) => {
    const vals = keys.map((k) => v.attr(k)).filter(Boolean).map((r) => v.mid(r));
    return { label, value: vals.length === keys.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null };
  });
}

/** Attribute rows for a comparison: [{ key, label, group, cells: [range|null], best: index[] }] */
export function compareRows(s, players) {
  const anyGk = players.some((p) => p.position === 'GK');
  const allGk = players.every((p) => p.position === 'GK');
  const groups = allGk ? ['goalkeeping', 'mental', 'physical'] : anyGk ? ['technical', 'goalkeeping', 'mental', 'physical'] : ['technical', 'mental', 'physical'];
  const views = players.map((p) => playerView(s, p));
  return groups.map((g) => ({
    group: g,
    rows: ATTRS.filter(([, , grp]) => grp === g).map(([key, label]) => {
      const cells = views.map((v) => v.attr(key));
      const mids = cells.map((c) => (c ? (c[0] + c[1]) / 2 : -1));
      const top = Math.max(...mids);
      return { key, label, cells, best: top > 0 && mids.filter((m) => m === top).length < cells.length ? mids.map((m, i) => (m === top ? i : -1)).filter((i) => i >= 0) : [] };
    }),
  }));
}

export const MAX_COMPARE = 4;
