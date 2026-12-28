// FM-Lite · ui/data/hubData.js — numbers for the Data Hub (2.50). See ARCHITECTURE.md.
// Read-only: everything comes from stored match results (score, xG, xPts, shots, possession, shot maps) and
// player season stats. Nothing here changes the save.
import { DIVISION_NAMES } from '../../game/config.js';
import { allFixtures, clubDivision, cupName } from '../../game/selectors.js';

const res = (gf, ga) => (gf > ga ? 'W' : gf === ga ? 'D' : 'L');

/** Every finished match this season for a club (league and cups), oldest first. */
export function clubMatches(state, clubId) {
  return allFixtures(state)
    .filter((f) => f.result && (f.homeId === clubId || f.awayId === clubId) && (!f.season || f.season === state.calendar.season))
    .sort((a, b) => a.day - b.day)
    .map((f) => {
      const home = f.homeId === clubId;
      const us = home ? 'home' : 'away';
      const them = home ? 'away' : 'home';
      const r = f.result;
      const xg = r.xg || { home: 0, away: 0 };
      const xp = r.xp || null;
      const gf = r[us]; const ga = r[them];
      return {
        id: f.id, day: f.day, home, league: !f.competition,
        comp: f.competition ? (f.compName || cupName(state)) : DIVISION_NAMES[f.division || clubDivision(state, clubId)],
        round: f.competition ? f.roundName : `Round ${f.round}`,
        opp: state.clubs[home ? f.awayId : f.homeId],
        gf, ga, xgf: xg[us] || 0, xga: xg[them] || 0,
        pts: f.competition ? null : gf > ga ? 3 : gf === ga ? 1 : 0,
        xpts: f.competition || !xp ? null : xp[us],
        poss: typeof r.possession === 'number' ? (home ? r.possession : 100 - r.possession) : null,
        shots: r.shots ? r.shots[us] : null, shotsAg: r.shots ? r.shots[them] : null,
        result: res(gf, ga),
        shotMap: r.shotMap || [],
        sideIdx: home ? 0 : 1,
      };
    });
}

/** League stats for every club in a division, from league games only. */
export function leagueStats(state, division) {
  const rows = {};
  Object.values(state.clubs).filter((c) => (c.division || 1) === division).forEach((c) => {
    rows[c.id] = { id: c.id, club: c, name: c.name, short: c.short, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, xgf: 0, xga: 0, sh: 0, sha: 0, poss: 0, possN: 0, pts: 0, xpts: 0, cs: 0 };
  });
  state.fixtures.filter((f) => f.result && rows[f.homeId] && rows[f.awayId]).forEach((f) => {
    const r = f.result;
    [['home', 'away', f.homeId], ['away', 'home', f.awayId]].forEach(([us, them, id]) => {
      const x = rows[id];
      x.p += 1; x.gf += r[us]; x.ga += r[them];
      if (r[them] === 0) x.cs += 1;
      if (r[us] > r[them]) { x.w += 1; x.pts += 3; } else if (r[us] === r[them]) { x.d += 1; x.pts += 1; } else x.l += 1;
      if (r.xg) { x.xgf += r.xg[us]; x.xga += r.xg[them]; }
      if (r.xp) x.xpts += r.xp[us];
      if (r.shots) { x.sh += r.shots[us]; x.sha += r.shots[them]; }
      if (typeof r.possession === 'number') { x.poss += us === 'home' ? r.possession : 100 - r.possession; x.possN += 1; }
    });
  });
  return Object.values(rows).map((x) => {
    const n = Math.max(1, x.p);
    return {
      ...x,
      gd: x.gf - x.ga,
      ppg: x.pts / n, gfPg: x.gf / n, gaPg: x.ga / n, xgfPg: x.xgf / n, xgaPg: x.xga / n, xgdPg: (x.xgf - x.xga) / n,
      shPg: x.sh / n, shaPg: x.sha / n, possAvg: x.possN ? x.poss / x.possN : 50,
      conv: x.sh ? (x.gf / x.sh) * 100 : 0, csPct: (x.cs / n) * 100,
    };
  }).sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || a.name.localeCompare(b.name));
}

/** Rank of a club on one league stat (1 = best). `low` = lower is better. */
export function rankOf(rows, clubId, key, low = false) {
  const sorted = rows.filter((r) => r.p > 0).slice().sort((a, b) => (low ? a[key] - b[key] : b[key] - a[key]));
  const i = sorted.findIndex((r) => r.id === clubId);
  return i < 0 ? null : i + 1;
}

/** League position after each of the club's league games. */
export function positionTrack(state, clubId, division) {
  const ids = Object.values(state.clubs).filter((c) => (c.division || 1) === division).map((c) => c.id);
  const rows = Object.fromEntries(ids.map((id) => [id, { id, name: state.clubs[id].name, pts: 0, gd: 0, gf: 0 }]));
  const fx = state.fixtures.filter((f) => f.result && rows[f.homeId] && rows[f.awayId]).sort((a, b) => a.day - b.day);
  const out = [];
  fx.forEach((f, i) => {
    const r = f.result;
    const h = rows[f.homeId]; const a = rows[f.awayId];
    h.gf += r.home; a.gf += r.away; h.gd += r.home - r.away; a.gd += r.away - r.home;
    if (r.home > r.away) h.pts += 3; else if (r.home < r.away) a.pts += 3; else { h.pts += 1; a.pts += 1; }
    const mine = f.homeId === clubId || f.awayId === clubId;
    const lastOfDay = !fx[i + 1] || fx[i + 1].day !== f.day;
    if (mine) out.push({ day: f.day, pending: true });
    if (lastOfDay) {
      const table = Object.values(rows).sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf || x.name.localeCompare(y.name));
      const pos = table.findIndex((x) => x.id === clubId) + 1;
      out.forEach((o) => { if (o.pending) { o.pos = pos; o.pending = false; } });
    }
  });
  return { points: out.map((o) => o.pos), size: ids.length };
}

/** Player metrics shown in the Data Hub. per90 = shown per 90 minutes played. */
export const PLAYER_METRICS = [
  { key: 'goals', label: 'Goals', per90: true },
  { key: 'xg', label: 'xG', per90: true, dp: 2 },
  { key: 'npxgDiff', label: 'Goals − xG', dp: 2, desc: 'Goals scored minus xG. Above 0 = finishing better than the chances suggest.' },
  { key: 'assists', label: 'Assists', per90: true },
  { key: 'xa', label: 'xA', per90: true, dp: 2, desc: 'Expected assists: the xG of the shots this player set up.' },
  { key: 'sh', label: 'Shots', per90: true },
  { key: 'kp', label: 'Key passes', per90: true },
  { key: 'passPct', label: 'Pass %', dp: 0 },
  { key: 'drb', label: 'Dribbles', per90: true },
  { key: 'tkl', label: 'Tackles', per90: true },
  { key: 'int', label: 'Interceptions', per90: true },
  { key: 'avgRating', label: 'Avg rating', dp: 2 },
  { key: 'km', label: 'Distance (km)', per90: true, dp: 1 },
];

/** One row per player who has played for the club this season. */
export function playerRows(state, clubId) {
  const club = state.clubs[clubId];
  return (club.playerIds || []).map((id) => state.players[id]).filter((p) => p && p.stats && p.stats.min > 0).map((p) => {
    const s = p.stats;
    const per = (v) => (s.min ? (v * 90) / s.min : 0);
    const row = { id: p.id, name: p.name, pos: p.dpos || p.position, min: s.min, apps: s.apps, raw: s };
    PLAYER_METRICS.forEach((m) => {
      let v;
      if (m.key === 'passPct') v = s.pas ? (s.pc / s.pas) * 100 : 0;
      else if (m.key === 'npxgDiff') v = s.goals - s.xg;
      else if (m.key === 'avgRating') v = p.avgRating || 0;
      else v = s[m.key] || 0;
      row[m.key] = m.per90 ? per(v) : v;
      row[`${m.key}_total`] = v;
    });
    return row;
  });
}

/** Every shot for and against a club this season, in ShotMap's shape (ours attack right as "home"). */
export function seasonShots(matches, leagueOnly = false) {
  const out = [];
  matches.filter((m) => !leagueOnly || m.league).forEach((m) => {
    m.shotMap.forEach(([sd, minute, d, a, xg, o, pid, k]) => {
      out.push({ side: sd === m.sideIdx ? 'home' : 'away', minute, d, a, xg, o, pid, k, opp: m.opp ? m.opp.short : '' });
    });
  });
  return out;
}
