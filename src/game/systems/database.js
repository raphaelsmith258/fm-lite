// FM-Lite · game/systems/database.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { attr100 } from '../attrScale.js';
import { REAL_MONEY, moneyScale } from '../moneyScale.js';
import readExcelFile from 'read-excel-file/universal-single-thread';
import writeExcelFile from 'write-excel-file/universal-single-thread';
import { ALL_CLUB_SEEDS, WORLD_SEEDS, isWorldSlot, CONFIG, DIVISIONS, DIVISION_NAMES, DIV_IDS, MAX_CLUB_SLOTS, MAX_LEAGUE_CLUBS, MIN_LEAGUE_CLUBS, NATIONS, POSITIONS, divNation, nationCode } from '../config.js';
import { DPOS_ALIASES, assignDpos, dposLabel } from '../engine/tactics.js';
import { AI, ATTRS, ATTR_KEYS, autoSelectLineup, generateAttrs, ovrFromAttrs, tidyUserLineup } from '../engine/match.js';
import { calcMarketValue, calcWage, clubBaseRating, generatePlayer } from '../factories.js';
import { getSquad, userLoanees } from '../selectors.js';
import { addPlayerToClub, positionCounts } from './scouting.js';
import { clamp } from '../utils.js';




/* ---------- custom database (editor import / export) ---------- */

export const DB_FORMAT = 'fm-lite-database';
export const POSITION_ALIASES = {
  GK: 'GK', G: 'GK', GOALKEEPER: 'GK',
  DEF: 'DEF', D: 'DEF', CB: 'DEF', LB: 'DEF', RB: 'DEF', LWB: 'DEF', RWB: 'DEF', DEFENDER: 'DEF', FB: 'DEF', WB: 'DEF',
  MID: 'MID', M: 'MID', CM: 'MID', DM: 'MID', CDM: 'MID', AM: 'MID', CAM: 'MID', LM: 'MID', RM: 'MID', MIDFIELDER: 'MID',
  FWD: 'FWD', F: 'FWD', ST: 'FWD', CF: 'FWD', LW: 'FWD', RW: 'FWD', FW: 'FWD', FORWARD: 'FWD', STRIKER: 'FWD',
};
export const cleanText = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : '');
export const cleanColour = (v) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim() : null);
export const clubSlot = (id) => Number(String(id).replace('club_', ''));

/** The whole league as an editable file: clubs, colours, reputation and squads with attributes. */
export function exportDatabase(s) {
  return {
    format: DB_FORMAT,
    version: 1,
    note: 'Edit names, colours, reputation and squads, then import this file from the Editor or the new-game screen. Attributes are 1-100 (1-20 files work too). Positions: GK, CB, LB, RB, CDM, CM, CAM, LM, RM, LW, RW, ST (or GK, DEF, MID, FWD).',
    clubs: Object.values(s.clubs).sort((a, b) => clubSlot(a.id) - clubSlot(b.id)).map((c) => ({
      slot: clubSlot(c.id), name: c.name, short: c.short, primary: c.primary, secondary: c.secondary, reputation: c.reputation, division: c.division || 1,
      stadium: c.stadium ? c.stadium.name : null, capacity: c.stadium ? c.stadium.capacity : null, budget: Math.max(0, Math.round((c.budget * REAL_MONEY) / moneyScale())), // 2.40
      players: getSquad(s, c.id).map((p) => ({ name: p.name, age: p.age, position: p.position, dpos: p.dpos || null, alt: p.dalt || [], nation: p.nation || null, ovr: p.ovr, potential: p.potential, attributes: Object.fromEntries(ATTR_KEYS.map((k, i) => [k, p.at ? attr100(p, i) : 50])) })), // 2.42: written on the 1–100 scale
    })),
  };
}

/** Reads and validates a database file. Throws an Error with a readable message when it can't be used. */
export function parseDatabase(text) {
  let raw;
  try { raw = JSON.parse(text); } catch (e) { throw new Error("That file isn't valid JSON."); }
  if (raw && raw.calendar && raw.clubs && !Array.isArray(raw.clubs)) throw new Error('That is a saved game, not a database. Use Import on the main menu for saves.');
  if (!raw || !Array.isArray(raw.clubs)) throw new Error('No "clubs" list found in that file.');
  const seen = new Set();
  const clubs = [];
  // 2.42: attributes may be 1–100 (real-world style) or 1–20. Any value above 20 in the file means 1–100.
  const hundred = raw.clubs.some((c) => c && Array.isArray(c.players) && c.players.some((p) => p && p.attributes && Object.values(p.attributes).some((v) => Number(v) > 20)));
  raw.clubs.forEach((c, idx) => {
    if (!c || typeof c !== 'object') return;
    const slot = Number.isInteger(c.slot) ? c.slot : idx;
    if (slot < 0 || slot >= MAX_CLUB_SLOTS || seen.has(slot)) return;
    seen.add(slot);
    const players = Array.isArray(c.players) ? c.players.slice(0, CONFIG.MAX_SQUAD).map((p) => {
      if (!p || typeof p !== 'object') return null;
      const name = cleanText(p.name, 40);
      const posText = String(p.position || '').toUpperCase().trim();
      const position = POSITION_ALIASES[posText];
      if (!name || !position) return null;
      const dpos = DPOS_ALIASES[posText] || (p.dpos && DPOS_ALIASES[String(p.dpos).toUpperCase()]) || null; // 2.39: keep CB/LB/CAM… not just DEF/MID
      const altSrc = Array.isArray(p.alt) ? p.alt : String(p.alt || '').split(/[\s,/;]+/);
      const dalt = [...new Set(altSrc.map((x) => DPOS_ALIASES[String(x).toUpperCase().trim()]).filter((x) => x && x !== dpos))].slice(0, 3);
      const attrs = {};
      const exact = {};
      if (p.attributes && typeof p.attributes === 'object') ATTR_KEYS.forEach((k) => {
        const v = Number(p.attributes[k]);
        if (!Number.isFinite(v) || p.attributes[k] === null || p.attributes[k] === '') return;
        if (hundred) { exact[k] = clamp(Math.round(v), 1, 99); attrs[k] = clamp(Math.round(v / 5), 1, 20); } else attrs[k] = clamp(Math.round(v), 1, 20);
      });
      return {
        name, position,
        age: clamp(Math.round(Number(p.age) || 25), 15, 42),
        ovr: Number.isFinite(Number(p.ovr)) ? clamp(Math.round(Number(p.ovr)), 30, 95) : null,
        potential: Number.isFinite(Number(p.potential)) ? clamp(Math.round(Number(p.potential)), 30, 96) : null,
        attributes: Object.keys(attrs).length ? attrs : null,
        exact: Object.keys(exact).length ? exact : null, // 2.42: the 1–100 values, kept for the screen
        dpos, dalt: dpos ? dalt : [],
        nation: nationCode(p.nation),
      };
    }).filter(Boolean) : null;
    clubs.push({
      slot,
      name: cleanText(c.name, 40) || null,
      short: cleanText(c.short, 4).toUpperCase() || null,
      primary: cleanColour(c.primary),
      secondary: cleanColour(c.secondary),
      reputation: Number.isFinite(Number(c.reputation)) ? clamp(Math.round(Number(c.reputation)), 40, 95) : null,
      division: DIV_IDS.includes(c.division) || c.division === 0 ? c.division : null,
      stadium: cleanText(c.stadium, 60) || null, // 2.40
      capacity: Number.isFinite(Number(c.capacity)) && Number(c.capacity) > 0 ? clamp(Math.round(Number(c.capacity)), 500, 120000) : null,
      budget: Number.isFinite(Number(c.budget)) && Number(c.budget) > 0 ? Math.round(Number(c.budget)) : null, // real-world euros
      players: players && players.length ? players : null,
    });
  });
  if (!clubs.length) throw new Error('No usable clubs found in that file.');
  checkLeagueSizes(clubs);
  return { clubs };
}

/**
 * 2.6: a database can change league sizes. Club slots 0–179 keep their default league unless a Division is given;
 * slots from 180 are new clubs and need a name and a Division; Division 0 leaves a club out of the world.
 * Every league that has clubs must end up with MIN_LEAGUE_CLUBS–MAX_LEAGUE_CLUBS of them.
 */
export function checkLeagueSizes(clubs) {
  const bySlot = new Map(clubs.map((c) => [c.slot, c]));
  const missing = clubs.filter((c) => c.slot >= ALL_CLUB_SEEDS.length && !isWorldSlot(c.slot) && (!c.name || c.division == null));
  if (missing.length) throw new Error(`New clubs (slot ${ALL_CLUB_SEEDS.length} and up) need a name and a Division: check slot ${missing.slice(0, 3).map((c) => c.slot).join(', ')}${missing.length > 3 ? ` and ${missing.length - 3} more` : ''}.`);
  const counts = {};
  ALL_CLUB_SEEDS.forEach((seed, i) => { const c = bySlot.get(i); const div = c && c.division != null ? c.division : seed.division; counts[div] = (counts[div] || 0) + 1; });
  clubs.forEach((c) => { if (c.slot >= ALL_CLUB_SEEDS.length && c.division) counts[c.division] = (counts[c.division] || 0) + 1; });
  const bad = DIV_IDS.filter((div) => counts[div] && (counts[div] < MIN_LEAGUE_CLUBS || counts[div] > MAX_LEAGUE_CLUBS));
  if (bad.length) throw new Error(`Each league needs ${MIN_LEAGUE_CLUBS}–${MAX_LEAGUE_CLUBS} clubs. ${bad.map((div) => `${DIVISION_NAMES[div]} (Division ${div}) has ${counts[div]}`).join('; ')}.`);
}

/* ---------- spreadsheet databases (.xlsx / .csv) ----------
   A spreadsheet is turned into the same database object as a JSON file, then checked by parseDatabase(),
   so both routes accept and reject exactly the same things. */
export const SHEET_CLUB_COLS = [['slot', 'Slot'], ['name', 'Club'], ['short', 'Short'], ['primary', 'Primary colour'], ['secondary', 'Secondary colour'], ['reputation', 'Reputation'], ['division', 'Division'], ['stadium', 'Stadium'], ['capacity', 'Capacity'], ['budget', 'Budget']];
export const SHEET_PLAYER_COLS = [['club', 'Club'], ['name', 'Name'], ['age', 'Age'], ['position', 'Position'], ['alt', 'Other positions'], ['nation', 'Nation'], ['ovr', 'OVR'], ['potential', 'Potential']];
export const normHead = (h) => String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9]/g, '');
/** Header text -> field key, for clubs, players and every attribute (by label or key). */
export let headerMapCache = null;
/** Built on first use (not when the file loads), so the attribute list is always ready. */
export const headerMap = () => headerMapCache || (headerMapCache = (() => {
  const m = {};
  SHEET_CLUB_COLS.forEach(([k, label]) => { m[`club:${normHead(label)}`] = k; m[`club:${normHead(k)}`] = k; });
  m['club:name'] = 'name'; m['club:clubname'] = 'name'; m['club:colour1'] = 'primary'; m['club:colour2'] = 'secondary'; m['club:primary'] = 'primary'; m['club:secondary'] = 'secondary';
  SHEET_PLAYER_COLS.forEach(([k, label]) => { m[`player:${normHead(label)}`] = k; m[`player:${normHead(k)}`] = k; });
  m['player:player'] = 'name'; m['player:playername'] = 'name'; m['player:pos'] = 'position'; m['player:clubslot'] = 'club'; m['player:team'] = 'club'; m['player:pot'] = 'potential'; m['player:altpositions'] = 'alt'; m['player:alternatepositions'] = 'alt'; m['player:nationality'] = 'nation'; m['player:country'] = 'nation'; m['player:ability'] = 'ovr'; m['player:rating'] = 'ovr';
  ATTRS.forEach(([key, label]) => { m[`player:${normHead(label)}`] = `at.${key}`; m[`player:${normHead(key)}`] = `at.${key}`; });
  return m;
})());

/** Rows (array of arrays, first row = headers) -> objects, with unknown columns ignored. */
export function rowsToObjects(rows, kind) {
  const nonEmpty = rows.filter((r) => r && r.some((c) => c !== null && c !== undefined && String(c).trim() !== ''));
  if (!nonEmpty.length) return [];
  const heads = nonEmpty[0].map((h) => headerMap()[`${kind}:${normHead(h)}`] || null);
  return nonEmpty.slice(1).map((r, i) => {
    const o = { _row: i + 2 };
    heads.forEach((k, j) => { if (k && r[j] !== null && r[j] !== undefined && String(r[j]).trim() !== '') o[k] = r[j]; });
    return o;
  });
}
/** Which kind of sheet this is, from its headers. */
export function sheetKind(rows) {
  const first = (rows.find((r) => r && r.some((c) => c !== null && String(c).trim() !== '')) || []).map(normHead);
  if (first.includes('position') || first.includes('pos')) return 'player';
  if (first.includes('slot') || first.includes('reputation') || first.includes('primarycolour')) return 'club';
  return null;
}
/** A small CSV reader: commas or semicolons, quoted fields, "" escapes. */
export function parseCsv(text) {
  const t = text.replace(/^\uFEFF/, '');
  const firstLine = t.split(/\r?\n/, 1)[0] || '';
  const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < t.length; i += 1) {
    const ch = t[i];
    if (q) {
      if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i += 1; } else q = false; } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i += 1; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

/** Clubs and players from a spreadsheet -> the JSON database shape. Throws readable errors. */
export function sheetsToDatabase(clubRows, playerRows) {
  const clubs = new Map(); // slot -> club object
  const nameToSlot = new Map();
  ALL_CLUB_SEEDS.forEach((seed, i) => nameToSlot.set(normHead(seed.name), i));
  WORLD_SEEDS.forEach((seed) => { if (!nameToSlot.has(normHead(seed.name))) nameToSlot.set(normHead(seed.name), seed.slot); }); // 2.37
  const clubObjs = rowsToObjects(clubRows || [], 'club');
  // Rows with no Slot and a club name the game doesn't know become new clubs in the first free slots from 180.
  const used = new Set(clubObjs.filter((o) => Number.isFinite(Number(o.slot))).map((o) => Math.round(Number(o.slot))));
  let nextFree = ALL_CLUB_SEEDS.length;
  clubObjs.forEach((o) => {
    const slot = Number.isFinite(Number(o.slot)) ? Number(o.slot) : (o.name != null ? nameToSlot.get(normHead(o.name)) : undefined);
    if (slot === undefined && o.name != null) {
      while (used.has(nextFree) || isWorldSlot(nextFree)) nextFree += 1; // 2.37: skip the World's block
      o.slot = nextFree; used.add(nextFree);
    }
  });
  clubObjs.forEach((o) => {
    const slot = Number.isFinite(Number(o.slot)) ? Number(o.slot) : (o.name != null ? nameToSlot.get(normHead(o.name)) : undefined);
    if (slot === undefined || slot < 0 || slot >= MAX_CLUB_SLOTS) throw new Error(`Clubs sheet, row ${o._row}: "Slot" must be a number from 0 to ${MAX_CLUB_SLOTS - 1}.`);
    const c = { slot: Math.round(slot) };
    if (o.name != null) { c.name = String(o.name); nameToSlot.set(normHead(o.name), c.slot); }
    if (o.short != null) c.short = String(o.short);
    if (o.primary != null) c.primary = String(o.primary).startsWith('#') ? String(o.primary) : `#${o.primary}`;
    if (o.secondary != null) c.secondary = String(o.secondary).startsWith('#') ? String(o.secondary) : `#${o.secondary}`;
    if (o.reputation != null) c.reputation = Number(o.reputation);
    if (o.division != null) c.division = Number(o.division);
    if (o.stadium != null) c.stadium = String(o.stadium);
    if (o.capacity != null) c.capacity = Number(o.capacity);
    if (o.budget != null) c.budget = Number(o.budget);
    clubs.set(c.slot, c);
  });
  const unknown = [];
  rowsToObjects(playerRows || [], 'player').forEach((o) => {
    if (o.name == null && o.position == null) return;
    let slot;
    if (o.club != null && Number.isFinite(Number(o.club)) && String(o.club).trim() !== '') slot = Math.round(Number(o.club));
    else if (o.club != null) slot = nameToSlot.get(normHead(o.club));
    if (slot === undefined || slot < 0 || slot >= MAX_CLUB_SLOTS) { unknown.push(`row ${o._row} (${o.club == null ? 'no club' : `"${o.club}"`})`); return; }
    if (!clubs.has(slot)) clubs.set(slot, { slot });
    const c = clubs.get(slot);
    const p = { name: o.name, position: o.position, age: o.age, ovr: o.ovr, potential: o.potential, alt: o.alt, nation: o.nation };
    const at = {};
    Object.keys(o).forEach((k) => { if (k.startsWith('at.')) at[k.slice(3)] = o[k]; });
    if (Object.keys(at).length) p.attributes = at;
    (c.players = c.players || []).push(p);
  });
  if (unknown.length) throw new Error(`Players sheet: club not recognised on ${unknown.slice(0, 3).join(', ')}${unknown.length > 3 ? ` and ${unknown.length - 3} more` : ''}. Use a club name from the Clubs sheet or its slot number.`);
  if (!clubs.size) throw new Error('No clubs or players found. The first row of each sheet must be the column headings.');
  return parseDatabase(JSON.stringify({ format: DB_FORMAT, version: 1, clubs: [...clubs.values()] }));
}

/** Reads a database from a .json, .xlsx or .csv file. */
export async function readDatabaseFile(file) {
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.xlsx')) {
    let sheets;
    try { sheets = await readExcelFile(file); } catch (e) { throw new Error("That spreadsheet couldn't be read. Save it as .xlsx (Excel Workbook) and try again."); }
    const byName = (n) => sheets.find((s) => normHead(s.sheet) === n);
    const clubS = byName('clubs') || sheets.find((s) => sheetKind(s.data) === 'club');
    const playerS = byName('players') || sheets.find((s) => sheetKind(s.data) === 'player');
    if (!clubS && !playerS) throw new Error('No "Clubs" or "Players" sheet found in that workbook.');
    return sheetsToDatabase(clubS ? clubS.data : [], playerS ? playerS.data : []);
  }
  if (name.endsWith('.csv')) {
    const rows = parseCsv(await file.text());
    const kind = sheetKind(rows);
    if (kind === 'player') return sheetsToDatabase([], rows);
    if (kind === 'club') return sheetsToDatabase(rows, []);
    throw new Error('That CSV needs headings in its first row: a players file needs Club, Name, Age and Position; a clubs file needs Slot and Club.');
  }
  if (name.endsWith('.xls')) throw new Error('Old .xls files are not supported. In Excel use File → Save As → Excel Workbook (.xlsx).');
  return parseDatabase(await file.text());
}
export const DATABASE_ACCEPT = '.json,.xlsx,.csv,application/json,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The whole league as an Excel workbook: a Read me sheet, Clubs and Players. */
export async function exportDatabaseXlsx(state) {
  const db = exportDatabase(state);
  const head = (labels) => labels.map((v) => ({ value: v, fontWeight: 'bold', backgroundColor: '#1e293b', color: '#ffffff' }));
  const clubRows = [head(SHEET_CLUB_COLS.map((c) => c[1]))].concat(db.clubs.map((c) => [c.slot, c.name, c.short, c.primary, c.secondary, c.reputation, c.division, c.stadium, c.capacity, c.budget].map((v) => ({ value: v }))));
  const attrLabels = ATTRS.map((a) => a[1]);
  const playerRows = [head([...SHEET_PLAYER_COLS.map((c) => c[1]), ...attrLabels])];
  db.clubs.forEach((c) => c.players.forEach((p) => {
    playerRows.push([c.name, p.name, p.age, p.dpos ? dposLabel(p.dpos) : p.position, (p.alt || []).map(dposLabel).join(' '), p.nation && NATIONS[p.nation] ? NATIONS[p.nation].name : '', p.ovr, p.potential, ...ATTRS.map(([k]) => p.attributes[k])].map((v) => ({ value: v })));
  }));
  const readme = [
    ['FM-Lite database'], [''],
    ['Edit the Clubs and Players sheets, save as .xlsx, then load the file:'],
    ['• New career: club selection screen → Load database'],
    ['• Running game: Editor → Import database'], [''],
    [`Clubs: Slot 0–${ALL_CLUB_SEEDS.length - 1} are the game's own club places (0–39 are the Classic world). Use Slot ${ALL_CLUB_SEEDS.length} and up (or leave Slot empty) to add new clubs. Reputation 40–95.`],
    [`Division: a number from the Leagues sheet (new games only). Leagues can have ${MIN_LEAGUE_CLUBS}–${MAX_LEAGUE_CLUBS} clubs; Division 0 leaves a club out. Leagues bigger than 10 play midweek rounds too, and 3 go up and down between leagues of 16+ clubs.`],
    ['Colours: hex codes like #0b3d91.'],
    ['Players: Club = a club name from the Clubs sheet (or its slot number). Position = GK, DEF, MID, FWD (ST, CB, CM, LW… also work).'],
    ['OVR 30–95, Potential 30–96, attributes 1–100 (a file with only 1–20 values is read as 1–20). Leave any cell empty and the game fills it in sensibly.'],
    [`At most ${CONFIG.MAX_SQUAD} players per club. A club you list in Players gets exactly those players (topped up if too few).`],
  ].map((r) => r.map((v, i) => ({ value: v, fontWeight: i === 0 && r === undefined ? 'bold' : undefined })));
  const leagueRows = [head(['Division', 'Country', 'Tier', 'League'])].concat(DIVISIONS.map((x) => [x.id, NATIONS[x.nation].name, x.tier, x.name].map((v) => ({ value: v }))));
  return writeExcelFile([
    { sheet: 'Read me', data: readme, columns: [{ width: 120 }] },
    { sheet: 'Leagues', data: leagueRows, columns: [{ width: 9 }, { width: 16 }, { width: 6 }, { width: 26 }] },
    { sheet: 'Clubs', data: clubRows, columns: [{ width: 6 }, { width: 26 }, { width: 7 }, { width: 14 }, { width: 16 }, { width: 11 }, { width: 9 }] },
    { sheet: 'Players', data: playerRows, columns: [{ width: 24 }, { width: 24 }, { width: 6 }, { width: 9 }, { width: 14 }, { width: 16 }, { width: 6 }, { width: 9 }, ...attrLabels.map(() => ({ width: 12 }))] },
  ]).toBlob();
}

/**
 * Club seeds with a database's names, colours, reputation and divisions applied. 2.6: slots from 180 add new clubs
 * (unused slots are null) and Division 0 leaves a club out; league sizes were checked when the database was read.
 */
export function mergedSeeds(db) {
  const seeds = ALL_CLUB_SEEDS.map((seed) => ({ ...seed }));
  WORLD_SEEDS.forEach((w) => { while (seeds.length < w.slot) seeds.push(null); const { slot, ...seed } = w; seeds[slot] = seed; }); // 2.37
  if (!db) return seeds;
  db.clubs.forEach((c) => {
    if ((c.slot >= seeds.length || !seeds[c.slot]) && c.name && c.division) {
      while (seeds.length < c.slot) seeds.push(null);
      const words = c.name.replace(/[^A-Za-zÀ-ÿ0-9 ]/g, '').split(' ').filter(Boolean);
      seeds[c.slot] = {
        name: c.name,
        short: (words.length > 1 ? words.map((w) => w[0]).join('') : c.name).slice(0, 3).toUpperCase(),
        primary: '#334155', secondary: '#f8fafc', rep: 60, division: c.division,
      };
    }
    const seed = seeds[c.slot];
    if (!seed) return;
    if (c.name) seed.name = c.name;
    if (c.short) seed.short = c.short;
    if (c.primary) seed.primary = c.primary;
    if (c.secondary) seed.secondary = c.secondary;
    if (c.reputation) seed.rep = c.reputation;
    if (c.stadium) seed.stadium = c.stadium; // 2.40
    if (c.capacity) seed.capacity = c.capacity;
    if (c.budget) seed.budget = c.budget;
    if (c.division != null) seed.newDivision = c.division;
  });
  seeds.forEach((x) => { if (x && x.newDivision != null) x.division = x.newDivision; if (x) delete x.newDivision; });
  return seeds;
}

/** Builds a player from a database entry: given attributes win, missing ones are filled to fit the profile. */
export function playerFromDb(entry, clubId) {
  const base = entry.ovr || (entry.attributes ? 60 : 62);
  const p = generatePlayer({ position: entry.position, base, clubId, ageRange: [entry.age, entry.age], nation: entry.nation || null });
  p.name = entry.name;
  p.age = entry.age;
  // 2.39: the database's own detailed position, other positions and nationality win over random ones.
  if (entry.dpos) { p.dpos = entry.dpos; p.dalt = (entry.dalt || []).slice(); }
  if (entry.attributes) {
    const at = generateAttrs(entry.position, entry.ovr || base, entry.age, p.dpos);
    Object.entries(entry.attributes).forEach(([k, v]) => { at[AI[k]] = v; });
    p.at = at;
    p.ovr = entry.ovr || ovrFromAttrs(at, entry.position); // 2.39: the database's rating is the rating
  } else if (entry.ovr) {
    p.ovr = entry.ovr;
    p.at = generateAttrs(entry.position, entry.ovr, entry.age, p.dpos);
  }
  if (!entry.dpos && entry.attributes) assignDpos(p);
  if (entry.exact) p.atx = ATTR_KEYS.map((k) => (Number.isFinite(entry.exact[k]) ? entry.exact[k] : null)); // 2.42 // no detailed position given: read it from his attributes
  const headroom = p.age <= 20 ? 14 : p.age <= 23 ? 8 : p.age <= 27 ? 3 : 0;
  p.potential = Math.max(p.ovr, entry.potential || p.ovr + headroom);
  p.value = calcMarketValue(p);
  p.wage = calcWage(p);
  return p;
}

/** Replaces one club's squad with database players (topping up to the minimum squad size if needed). */
export function replaceSquad(d, clubId, entries) {
  const club = d.clubs[clubId];
  club.playerIds.forEach((pid) => {
    d.market.listings = d.market.listings.filter((l) => l.playerId !== pid);
    if (d.scouting) d.scouting.shortlist = d.scouting.shortlist.filter((id) => id !== pid);
    if (d.loans) d.loans.out = d.loans.out.filter((id) => id !== pid);
    delete d.players[pid];
  });
  if (d.loans) userLoanees(d).filter((p) => p.loan.toClubId === clubId).forEach((p) => { delete p.loan; });
  club.playerIds = [];
  club.tactics.lineup = [];
  club.tactics.bench = [];
  entries.forEach((e) => {
    // 3.0.1: a player listed without a nationality is from the club's own country (it used to be random, so a
    // Brazilian side was full of "South Africans" with Brazilian names). Duplicate names: see addPlayerToClub.
    const nation = e.nation || divNation(club.division || 1);
    const p = playerFromDb({ ...e, nation }, null);
    d.players[p.id] = p;
    addPlayerToClub(d, p.id, clubId);
    if (d.scouting && clubId !== d.userClubId) d.scouting.knownPlayers[p.id] = true;
  });
  const min = CONFIG.AI_MIN_SQUAD; // short squad lists are topped up to a playable 18
  let guard = 0;
  while (club.playerIds.length < min && guard++ < 30) {
    const counts = positionCounts(d, club);
    const pos = POSITIONS.slice().sort((a, b) => (counts[a] - CONFIG.SQUAD_TEMPLATE[a]) - (counts[b] - CONFIG.SQUAD_TEMPLATE[b]))[0];
    const p = generatePlayer({ position: pos, base: clubBaseRating(club.reputation) - 4, clubId: null, ageRange: [18, 30] });
    d.players[p.id] = p;
    addPlayerToClub(d, p.id, clubId);
  }
  const sel = autoSelectLineup(getSquad(d, clubId), club.tactics.formation);
  club.tactics.lineup = sel.lineup;
  club.tactics.bench = sel.bench;
}

/** Applies a database to a running game: names, colours, reputation; squads only if asked. */
/**
 * 2.46.3: refresh a running career's players from a database without touching their progress: real detailed
 * position and other positions, nationality and the exact 1–100 attributes shown on screen. Ratings, form, stats,
 * contracts and development stay as they are. Players are matched by name at the same club, else by a name that
 * appears only once in the file.
 */
export function refreshPlayerDetails(d, db) {
  const norm = (x) => String(x || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const byClub = new Map();
  const byName = new Map();
  db.clubs.forEach((c) => (c.players || []).forEach((e) => {
    const k = norm(e.name);
    byClub.set(`club_${c.slot}|${k}`, e);
    byName.set(k, byName.has(k) ? null : e); // null = the name is used twice
  }));
  let updated = 0;
  Object.values(d.players).forEach((p) => {
    const k = norm(p.name);
    const e = byClub.get(`${p.clubId}|${k}`) || byName.get(k);
    if (!e) return;
    let changed = false;
    if (e.dpos && (p.dpos !== e.dpos || JSON.stringify(p.dalt || []) !== JSON.stringify(e.dalt || []))) {
      p.dpos = e.dpos;
      p.dalt = (e.dalt || []).filter((x) => x !== e.dpos);
      if (p.learned) p.learned.forEach((x) => { if (x !== p.dpos && !p.dalt.includes(x)) p.dalt.push(x); }); // keep positions learned in training
      p.dalt = p.dalt.slice(0, 4);
      p.position = e.position || p.position;
      if (p.posTrain && (p.posTrain.dpos === p.dpos || p.dalt.includes(p.posTrain.dpos))) delete p.posTrain;
      changed = true;
    }
    if (e.nation && p.nation !== e.nation) { p.nation = e.nation; changed = true; }
    if (e.exact) { const atx = ATTR_KEYS.map((key) => (Number.isFinite(e.exact[key]) ? e.exact[key] : null)); if (JSON.stringify(atx) !== JSON.stringify(p.atx || null)) { p.atx = atx; changed = true; } }
    if (changed) updated += 1;
  });
  if (d.clubs[d.userClubId]) tidyUserLineup(d);
  return { updated };
}

export function applyDatabase(d, db, { squads }) {
  let clubs = 0;
  let players = 0;
  db.clubs.forEach((c) => {
    const club = d.clubs[`club_${c.slot}`];
    if (!club) return;
    if (c.name) club.name = c.name;
    if (c.short) club.short = c.short;
    if (c.primary) club.primary = c.primary;
    if (c.secondary) club.secondary = c.secondary;
    if (c.reputation) club.reputation = c.reputation;
    clubs += 1;
    if (squads && c.players) { replaceSquad(d, club.id, c.players); players += c.players.length; }
  });
  if (d.clubs[d.userClubId]) tidyUserLineup(d);
  return { clubs, players };
}
