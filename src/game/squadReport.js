// FM-Lite · game/squadReport.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { M } from './moneyScale.js';
import { knowledgeOf } from './systems/knowledge.js';
import { CONFIG, FACILITIES, FORMATIONS, POSITIONS, POSITION_NAMES, moraleTier, planSchedule, sharpOf } from './config.js';
import { autoSelectLineup } from './engine/match.js';
import { dposFamiliarity, positionFactor, slotDpos, slotRatingFor, slotRole } from './engine/tactics.js';
import { clubsInDivision, prospectRange } from './factories.js';
import { instantSaleFee } from './reducer.js';
import { askingPriceFor, estimateRange, getSquad, getUserClub, getWageBill, isAvailable, isKnown, userDivision, userLoanees } from './selectors.js';
import { seasonalDecline, vetStartAge } from './systems/aiSquads.js';
import { clubRoles, isFreshDeal, isKeyPlayer } from './systems/scouting.js';
import { formatMoney } from './utils.js';



/* =============================================================================
   9b. ASSISTANT MANAGER — SQUAD REPORT (pure, read-only)
   -----------------------------------------------------------------------------
   Builds prioritised squad-improvement advice from the current state. It only
   uses information the manager would know (unscouted players are judged by
   their estimate), never changes state, and needs nothing in the save file.
   ========================================================================== */

export const SEVERITY_ORDER = { high: 0, medium: 1, low: 2 };

/** OVR the user can "see": exact for known players, midpoint of the estimate otherwise. */
export function visibleOvr(s, p) {
  if (isKnown(s, p)) return p.ovr;
  const [lo, hi] = estimateRange(p, 'ovr', knowledgeOf(s, p));
  return Math.round((lo + hi) / 2);
}

export function findTargets(s, { role, dpos = null, minOvr, maxFee, limit = 3, youthOnly = false, maxAge = 33 }) {
  const listed = new Set(s.market.listings.map((l) => l.playerId));
  const out = [];
  const xiCache = {};
  Object.values(s.players).forEach((p) => {
    // 3.0.6: a slot like RW wants players who play RW (natural or second position), not every forward
    if (dpos ? !(p.dpos === dpos || (p.dalt || []).includes(dpos)) : p.position !== role) return;
    if (p.clubId === s.userClubId || p.injuryDays > 14) return;
    if (!p.clubId && !listed.has(p.id)) return;
    if (youthOnly && p.age > 21) return;
    if (p.age > maxAge) return; // 3.0.6: no 37-year-olds as the answer to a weak spot
    const vis = visibleOvr(s, p);
    if (vis < minOvr) return;
    const fee = askingPriceFor(s, p, xiCache);
    if (fee > maxFee) return;
    const known = isKnown(s, p);
    const score = (vis - minOvr) * 2 - fee / M(1e6) + (known ? 3 : 0) + (listed.has(p.id) ? 1 : 0) + (p.age <= 24 ? 1 : 0) - Math.max(0, p.age - 29) * 1.5;
    out.push({ player: p, fee, known, vis, listed: listed.has(p.id), score });
  });
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function buildSquadReport(s) {
  const club = getUserClub(s);
  const squad = getSquad(s, club.id);
  const formation = club.tactics.formation;
  const slots = FORMATIONS[formation];
  const roles = clubRoles(s, club.id);
  const t = club.tactics;
  const auto = autoSelectLineup(squad, formation, t.roles || []);
  const bench = auto.bench;
  // 3.0.6: judge the XI you actually pick (where it's complete and fit), rated the way the Tactics screen rates it:
  // the player's real positions and second positions, not just DEF/MID/FWD.
  // 3.0.7: your lineup slot by slot; only an empty or injured slot falls back to the assistant's own pick.
  const ownLineup = Array.isArray(t.lineup) && t.lineup.length === slots.length ? t.lineup : [];
  const okHere = (id) => id && s.players[id] && s.players[id].clubId === club.id && isAvailable(s.players[id]);
  const usedIds = new Set(ownLineup.filter(okHere));
  const lineup = slots.map((_, i) => {
    if (okHere(ownLineup[i])) return ownLineup[i];
    const alt = auto.lineup[i];
    if (alt && !usedIds.has(alt)) { usedIds.add(alt); return alt; }
    return null;
  });
  const rateAt = (p, i) => (p ? slotRatingFor(p, slots[i], slotRole(t, i)) : 0);
  const starters = lineup.map((pid, i) => ({ p: pid ? s.players[pid] : null, slot: slots[i], i }));
  const eff = (x) => Math.round(rateAt(x.p, x.i));
  const teamAvg = starters.length ? starters.reduce((t, x) => t + eff(x), 0) / starters.length : 0;
  const xiSet = new Set(lineup.filter(Boolean));
  // Players you've picked to start (even if injured today) are never treated as spare.
  const picked = new Set([...ownLineup.filter(Boolean), ...(t.bench || [])]);
  const benchSet = new Set(bench);
  const idleScout = s.scouting.scouts.find((sc) => !s.scouting.activeAssignments.some((a) => a.scoutId === sc.id));
  const budget = Math.max(0, club.budget);
  const recs = [];
  const add = (r) => recs.push({ id: `${r.category}-${recs.length}`, actions: [], targets: [], ...r });

  // --- League context
  const xiAvgFor = (clubId) => {
    const top = getSquad(s, clubId).map((p) => p.ovr).sort((a, b) => b - a).slice(0, 11);
    return top.length ? top.reduce((a, b) => a + b, 0) / top.length : 0;
  };
  const divisionIds = clubsInDivision(s, userDivision(s)).map((c) => c.id);
  const leagueXi = divisionIds.map((id) => ({ id, avg: xiAvgFor(id) })).sort((a, b) => b.avg - a.avg);
  const xiRank = leagueXi.findIndex((x) => x.id === club.id) + 1;
  const wageBill = getWageBill(s, club.id);
  const leagueWage = divisionIds.reduce((t, id) => t + getWageBill(s, id), 0) / Math.max(1, divisionIds.length);

  // --- Depth per position (available = fit players)
  const needed = { GK: 2, DEF: 0, MID: 0, FWD: 0 };
  slots.forEach((sl) => { if (sl.role !== 'GK') needed[sl.role] += 1; });
  ['DEF', 'MID', 'FWD'].forEach((r) => { needed[r] += r === 'FWD' ? 1 : 2; });
  const depth = POSITIONS.map((pos) => {
    const all = squad.filter((p) => p.position === pos);
    const fit = all.filter(isAvailable);
    return { pos, total: all.length, fit: fit.length, needed: needed[pos], starters: slots.filter((sl) => sl.role === pos).length };
  });

  // 1) Weak starting positions -> targeted upgrades
  const weakByRole = {};
  starters.forEach((x) => {
    const gap = teamAvg - eff(x);
    if (gap < 4) return;
    if (!weakByRole[x.slot.role] || eff(x) < weakByRole[x.slot.role].eff) weakByRole[x.slot.role] = { ...x, eff: eff(x), gap };
  });
  Object.values(weakByRole).sort((a, b) => b.gap - a.gap).slice(0, 3).forEach((w) => {
    const role = w.slot.role;
    const dp = slotDpos(w.slot);
    // Someone in the squad who'd do the job better and isn't starting: that's a team-selection tip, not a signing.
    const better = squad.filter((p) => isAvailable(p) && !xiSet.has(p.id)).map((p) => ({ p, r: Math.round(rateAt(p, w.i)) })).sort((a, b) => b.r - a.r)[0];
    if (better && better.r >= w.eff + 4) {
      add({
        severity: 'medium',
        category: 'Selection',
        title: `Play ${better.p.name} at ${w.slot.label}`,
        detail: `${better.p.name} would be rated ${better.r} at ${w.slot.label}, against ${w.eff} for ${w.p ? w.p.name : 'the current pick'}. Change it in Tactics.`,
        actions: [{ label: 'Open Tactics', kind: 'goto', payload: 'tactics' }],
      });
      return;
    }
    const targets = findTargets(s, { role, dpos: dp, minOvr: w.eff + 3, maxFee: budget * 0.7 });
    const outOfPos = w.p && dposFamiliarity(w.p, dp) < 0.9;
    const who = w.p ? `${w.p.name} (${w.p.ovr} OVR${outOfPos ? `, a ${w.p.dpos || w.p.position} playing out of position` : ''})` : 'nobody';
    const actions = [];
    if (idleScout && targets.every((x) => !x.known)) actions.push({ label: `Send ${idleScout.name.split(' ')[0]} to scout for a ${w.slot.label}`, kind: 'scout', payload: { scoutId: idleScout.id, focus: role } });
    actions.push({ label: 'Open Transfer Market', kind: 'goto', payload: 'transfers' });
    add({
      severity: w.gap >= 8 ? 'high' : 'medium',
      category: 'Weak spot',
      title: `Upgrade ${w.slot.label}: ${Math.round(w.gap)} below the team average`,
      detail: `Your best ${w.slot.label} is ${who}, rated ${w.eff} in that role against a starting XI average of ${teamAvg.toFixed(1)}. ${targets.length ? `These players would be a clear upgrade within ${formatMoney(budget * 0.7)}:` : budget < 200000 ? 'There is little budget for a signing, so consider selling surplus players first.' : 'No affordable upgrade is known yet. Scouting the position will reveal options.'}`,
      targets,
      actions,
    });
  });

  // 2) Depth & injury cover
  depth.forEach((d) => {
    if (d.fit >= d.needed) return;
    const crisis = d.fit < d.starters;
    const prospects = s.academy.prospects.filter((pr) => pr.position === d.pos && pr.age >= CONFIG.YOUTH_MIN_PROMOTE_AGE).sort((a, b) => b.ovr - a.ovr);
    const weakest = squad.filter((p) => p.position === d.pos).map((p) => p.ovr);
    const minOvr = Math.max(45, Math.round((weakest.length ? Math.min(...weakest) : teamAvg - 8) - 2));
    const targets = findTargets(s, { role: d.pos, minOvr, maxFee: budget * 0.3 });
    const actions = [];
    if (prospects[0] && club.playerIds.length < CONFIG.MAX_SQUAD) actions.push({ label: `Promote ${prospects[0].name} (${prospects[0].ovr})`, kind: 'promote', payload: { prospectId: prospects[0].id } });
    actions.push({ label: 'Open Transfer Market', kind: 'goto', payload: 'transfers' });
    add({
      severity: crisis ? 'high' : 'medium',
      category: 'Depth',
      title: crisis ? `Selection crisis at ${POSITION_NAMES[d.pos].toLowerCase()}` : `Thin cover at ${POSITION_NAMES[d.pos].toLowerCase()}`,
      detail: `Only ${d.fit} fit ${POSITION_NAMES[d.pos].toLowerCase()}${d.fit === 1 ? '' : 's'} (${d.total - d.fit} injured) for ${d.starters} starting place${d.starters === 1 ? '' : 's'}. A squad this shape should carry at least ${d.needed}.${prospects[0] ? ` ${prospects[0].name} in the academy could step up.` : ''}`,
      targets,
      actions,
    });
  });

  // 3) Contracts
  squad.forEach((p) => {
    const role = roles[p.id];
    const important = role === 'Key Player' || role === 'First Team' || xiSet.has(p.id);
    if (p.contract.status === 'transferRequest') {
      add({ severity: 'high', category: 'Contracts', title: `${p.name} has asked to leave`, detail: `${p.name} (${p.ovr} OVR, ${role}) handed in a transfer request. Offer an improved deal now, or cash in before his value drops.`, actions: [{ label: 'Open contract talks', kind: 'contract', payload: p.id }, { label: `Sell now (${formatMoney(instantSaleFee(p))})`, kind: 'sell', payload: p.id }] });
    } else if (p.contract.status === 'demanding') {
      add({ severity: important ? 'high' : 'medium', category: 'Contracts', title: `${p.name} wants a new deal`, detail: `He has been waiting ${p.contract.unhappyWeeks} week${p.contract.unhappyWeeks === 1 ? '' : 's'}. After ${CONFIG.CONTRACT_UNHAPPY_WEEKS} he will hand in a transfer request.${p.contract.demandWage ? ` His agent mentioned around ${formatMoney(p.contract.demandWage)}/week.` : ''}`, actions: [{ label: 'Open contract talks', kind: 'contract', payload: p.id }] });
    } else if (p.contractYears <= 1 && important && !isFreshDeal(s, p) && p.age < 33) { // 3.2.3: not just-signed deals or veterans on rolling one-year deals
      add({ severity: 'medium', category: 'Contracts', title: `Renew ${p.name} before his final year bites`, detail: `${p.name} (${p.ovr} OVR, ${role}) has ${p.contractYears} year left. Players in their final year get anxious and their morale drops. Offering an extension now keeps him settled.`, actions: [{ label: 'Open contract talks', kind: 'contract', payload: p.id }] });
    }
  });

  // Match sharpness
  const userXI = club.tactics.lineup.map((id) => s.players[id]).filter((p) => p && p.injuryDays <= 0);
  const rusty = userXI.filter((p) => sharpOf(p) < 55);
  if (rusty.length) {
    add({ severity: rusty.length >= 2 ? 'high' : 'medium', category: 'Fitness', title: `${rusty.length === 1 ? `${rusty[0].name} is` : `${rusty.length} of your starters are`} short of match sharpness`,
      detail: `${rusty.map((p) => `${p.name} (${Math.round(sharpOf(p))}%)`).join(', ')}. Rusty players play below their best and tire sooner. Ease them in from the bench, or start them in cup games first.`,
      actions: [{ label: 'Open tactics', kind: 'goto', payload: 'tactics' }] });
  }
  const fringe = squad.filter((p) => !xiSet.has(p.id) && p.injuryDays <= 0 && sharpOf(p) < 64);
  if (fringe.length >= 6 && (!s.training || !planSchedule(s.training).practice)) {
    add({ severity: 'low', category: 'Fitness', title: `${fringe.length} squad players are losing sharpness`,
      detail: 'Players who aren\'t getting games drift down to about 62% sharpness. Rotate in cup games, or add two Match Practice sessions to the training week to keep them at up to 80% (at some cost to skill growth).',
      actions: [{ label: 'Training', kind: 'goto', payload: 'training' }] });
  }

  // 4) Morale
  const unhappy = squad.filter((p) => p.morale < 45 && p.contract.status === 'content').sort((a, b) => a.morale - b.morale);
  unhappy.slice(0, 3).forEach((p) => {
    const benched = p.benchStreak >= 3 && isKeyPlayer(p, roles[p.id]);
    add({
      severity: xiSet.has(p.id) || benched ? 'medium' : 'low',
      category: 'Morale',
      title: `${p.name}'s morale is ${moraleTier(p.morale).label}`,
      detail: benched
        ? `He has been left out for ${p.benchStreak} matches in a row and expects to play as a ${roles[p.id]}. Picking him (or agreeing a smaller role in contract talks) will lift his mood.`
        : `Low morale costs him ${Math.abs(moraleTier(p.morale).mod * 100)}% of his performance. Wins, good match ratings and game time will lift it.`,
      actions: [benched ? { label: 'Go to Tactics', kind: 'goto', payload: 'tactics' } : { label: 'Open contract talks', kind: 'contract', payload: p.id }],
    });
  });

  // 5) Ageing starters -> succession planning
  starters.filter((x) => x.p && seasonalDecline(x.p) >= 2).sort((a, b) => b.p.age - a.p.age).slice(0, 2).forEach((x) => {
    const targets = findTargets(s, { role: x.slot.role, minOvr: x.p.ovr - 6, maxFee: budget * 0.4, youthOnly: true, limit: 2 });
    add({
      severity: 'low',
      category: 'Succession',
      title: `Plan a successor for ${x.p.name} (${x.p.age})`,
      detail: `Your ${x.slot.label} is ${x.p.age} and will lose about ${seasonalDecline(x.p)} OVR per season from here. ${targets.length ? 'Young players who could grow into the role:' : 'Scout for young options at the position.'}`,
      targets,
      actions: idleScout ? [{ label: `Scout wonderkids`, kind: 'scout', payload: { scoutId: idleScout.id, focus: 'Wonderkids' } }] : [],
    });
  });

  // 6) Development: talented youngsters not playing
  const benchSetR = new Set(club.tactics.bench);
  const loanSlots = userLoanees(s).length < CONFIG.LOAN.MAX_OUT;
  const loanable = (p) => !benchSetR.has(p.id) && loanSlots && p.age <= CONFIG.LOAN.MAX_AGE;
  const leagueGames = Math.max(0, ...squad.map((p) => (p.stats && p.stats.apps) || 0));
  const startsRegularly = (p) => leagueGames >= 3 && ((p.stats && p.stats.starts) || 0) >= leagueGames * 0.5; // 3.0.7
  squad.filter((p) => p.age <= 21 && p.potential >= teamAvg + 3 && !xiSet.has(p.id) && !ownLineup.includes(p.id) && !startsRegularly(p) && (p.trainingFocus !== 'Youth Development' || loanable(p)))
    .sort((a, b) => b.potential - a.potential).slice(0, 2).forEach((p) => {
      add({
        severity: 'low',
        category: 'Development',
        title: `Develop ${p.name} (${p.age}, potential ${p.potential})`,
        detail: !loanable(p)
          ? `He could become one of your best players but isn't starting. Youth Development training (+40%) and regular minutes (+20%) speed up his growth.`
          : `He could become one of your best players but isn't even in the matchday squad. A loan gives him regular games (+${Math.round((CONFIG.LOAN.DEV_MULT - 1) * 100)}% growth on top of the minutes bonus) and frees a squad place.`,
        actions: [
          ...(p.trainingFocus !== 'Youth Development' ? [{ label: 'Set Youth Development focus', kind: 'focus', payload: { playerId: p.id, focus: 'Youth Development' } }] : []),
          ...(loanable(p) ? [{ label: 'Find a loan', kind: 'loan', payload: p.id }] : []),
        ],
      });
    });
  const ready = s.academy.prospects.filter((pr) => pr.age >= CONFIG.YOUTH_MIN_PROMOTE_AGE && (pr.ovr >= teamAvg - 12 || prospectRange(pr)[1] >= teamAvg + 8)).sort((a, b) => b.ovr - a.ovr)[0];
  if (ready && club.playerIds.length < CONFIG.MAX_SQUAD) {
    const [lo, hi] = prospectRange(ready);
    add({ severity: 'low', category: 'Academy', title: `${ready.name} is ready for the first team`, detail: `${ready.position}, age ${ready.age}, ${ready.ovr} OVR with potential ${lo}–${hi}. Promotion gives him senior minutes on a cheap youth wage.`, actions: [{ label: 'Promote', kind: 'promote', payload: { prospectId: ready.id } }] });
  }

  // 7) Finances & surplus — only genuine dead wood, never youth, prospects, depth or players you chose to keep
  const keep = new Set((s.assistant && s.assistant.keep) || []);
  const overloaded = squad.length >= CONFIG.ASSISTANT.TRIM_ABOVE_SQUAD;
  const expensive = wageBill > leagueWage * 1.15;
  if (overloaded || expensive || club.budget < 0) {
    const counts = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
    squad.forEach((p) => { counts[p.position] += 1; });
    const candidates = squad.filter((p) => !xiSet.has(p.id) && !benchSet.has(p.id) && !picked.has(p.id) && !keep.has(p.id)
      && p.contract.status !== 'transferRequest'
      && p.age > CONFIG.ASSISTANT.PROTECT_YOUTH_AGE && roles[p.id] !== 'Youth'
      && p.potential < teamAvg + 2 // no realistic route into the first XI
      && (p.age >= vetStartAge(p) + 1 || p.ovr <= teamAvg - 8))
      .sort((a, b) => b.wage - a.wage);
    let remaining = squad.length;
    const surplus = [];
    candidates.forEach((p) => {
      if (surplus.length >= 3 || remaining <= CONFIG.ASSISTANT.MIN_HEALTHY_SQUAD || counts[p.position] - 1 < needed[p.position]) return;
      surplus.push(p);
      counts[p.position] -= 1;
      remaining -= 1;
    });
    if (surplus.length) {
      const saved = surplus.reduce((t, p) => t + p.wage, 0);
      const why = club.budget < 0 ? 'The club is in the red' : expensive ? `Your wage bill is ${Math.round((wageBill / leagueWage - 1) * 100)}% above the league average` : `You have ${squad.length} senior players`;
      add({
        severity: club.budget < 0 ? 'high' : 'low',
        category: 'Finances',
        title: `Consider moving on ${surplus.length} fringe player${surplus.length === 1 ? '' : 's'}`,
        detail: `${why}. These players are over ${CONFIG.ASSISTANT.PROTECT_YOUTH_AGE}, outside your matchday squad and unlikely to break into the XI. Selling them would save ${formatMoney(saved)}/week and raise about ${formatMoney(surplus.reduce((t, p) => t + instantSaleFee(p), 0))} without leaving any position short. Tap Keep on anyone you want to hold on to.`,
        keepable: surplus,
        actions: [{ label: 'Open Sell list', kind: 'sellList', payload: null }],
      });
    }
  }
  if (club.budget < 0) {
    add({ severity: 'high', category: 'Finances', title: 'The club is in the red', detail: `Balance ${formatMoney(club.budget)} with a ${formatMoney(wageBill)}/week wage bill (league average ${formatMoney(leagueWage)}). Sell players or let expensive contracts run down.`, actions: [{ label: 'Open Sell list', kind: 'sellList', payload: null }] });
  }
  const gate = s.facilities.lastGate;
  if (gate && gate.demand > gate.capacity * 1.15 && FACILITIES.stadium.cost[s.facilities.stadium] && !s.facilities.projects.some((pr) => pr.facility === 'stadium')) {
    add({ severity: 'low', category: 'Facilities', title: 'The stadium is selling out', detail: `${gate.demand.toLocaleString('en-GB')} fans wanted tickets for ${gate.capacity.toLocaleString('en-GB')} seats. A bigger stadium would turn that demand into gate income every home match.`, actions: [{ label: 'View Facilities', kind: 'goto', payload: 'facilities' }] });
  }

  recs.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  const xiAges = starters.filter((x) => x.p).map((x) => x.p.age);
  return {
    recommendations: recs,
    summary: {
      teamAvg, xiRank, clubs: leagueXi.length,
      avgAge: xiAges.length ? xiAges.reduce((a, b) => a + b, 0) / xiAges.length : 0,
      depth, wageBill, leagueWage, formation,
      bestXi: starters.map((x) => ({ label: x.slot.label, role: x.slot.role, player: x.p, eff: eff(x) })),
    },
  };
}

/** UI helper (3.0.3): the top strip, Home and Squad all want the same report for the same state; build it once. */
// 3.0.5: keyed on the parts of the state it reads, so reading a message or opening a page doesn't rebuild it.
const REPORT_PARTS = ['players', 'clubs', 'market', 'scouting', 'academy', 'assistant', 'facilities', 'training', 'userClubId', 'calendar', 'staff', 'finances', 'negotiations', 'meta'];
let lastReport = { parts: null, r: null };
export function squadReportFor(s) {
  const parts = REPORT_PARTS.map((k) => s[k]);
  if (!lastReport.parts || parts.some((v, i) => v !== lastReport.parts[i])) lastReport = { parts, r: buildSquadReport(s) };
  return lastReport.r;
}
