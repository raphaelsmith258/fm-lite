// FM-Lite · ui/panels/Features.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import { pl } from '../../game/plural.js';
import { identityView, styleFit } from '../../game/identity.js';
import { gamesTogether, linkValue } from '../../game/chemistry.js';
import { Crest, Face } from '../graphics.jsx';
import { showAttr } from '../attrDisplay.js';
import { M } from '../../game/moneyScale.js';
import { NationalJobPanel, NationsLeaguePanel, SummerPanel, TournamentPanel } from './Intl.jsx';
import { CareerArc, RetirementsPanel } from './Lifecycle.jsx';
import { NeedsAWordPanel, TeamMeetingPanel, TrustOverview } from './Talks.jsx';
import { trustLabel, trustOf } from '../../game/systems/talks.js';
import { KNOW, knowledgeLabel, knowledgeOf } from '../../game/systems/knowledge.js';
import { scoutFit, scoutMeta, singleDays } from '../../game/systems/scouting.js';
import { Activity, ArrowLeftRight, Repeat, ArrowUp, Award, BookmarkPlus, Briefcase, Building2, Calendar, Check, ChevronRight, ClipboardList, Crosshair, Crown, Dumbbell, FileSignature, Flag, Flame, GitCompare, Globe, GraduationCap, Handshake, Heart, HeartPulse, Landmark, Lock, Mail, Medal, MessageSquare, Mic, Newspaper, Plane, RotateCcw, Shield, ShieldCheck, Sparkles, Sprout, Star, Stethoscope, Swords, Tag, Target, Telescope, Timer, TrendingUp, Trophy, UserCog, Users, Wallet, Zap, Castle, PartyPopper, Rocket } from 'lucide-react';
import React, { useState } from 'react';
import { CONFIG, DIVISIONS, DIVISION_NAMES, activeDivs, nextWindowStart, NATIONS, POSITION_NAMES, STAFF_ROLES, divNation, divShort, posName, sharpOf, sharpTier } from '../../game/config.js';
import { PlayerStatsTab } from './Stats.jsx';
import { AI } from '../../game/engine/match.js';
import { DPOS, PERSONALITY_TEXT, ROLES, ROLE_META, personalityLabel, dposLabel } from '../../game/engine/tactics.js';
import { evaluateDeal } from '../../game/reducer.js';
import { AskingPriceBox } from './Sales.jsx';
import { NEG, bidOutlook, canBid, describeDeal, negotiationFor, talksBlocked, windowEndFor } from '../../game/systems/negotiations.js';
import { allFixtures, askingPriceFor, estimateRange, getSquad, getUserClub, involves, isKnown, userDivision } from '../../game/selectors.js';
import { dressingRoom, loanDestinations, loanEligibility, loanSummary } from '../../game/systems/career.js';
import { HOF_RULES, boardMood, isHallOfFamer } from '../../game/systems/competitions.js';
import { ACHIEVEMENTS, DEADLINE_CLOSE, MANAGER_PERSONAS, derbyRecord, grudgeLabel, rivalOf } from '../../game/systems/fun.js';
import { clubRoles } from '../../game/systems/scouting.js';
import { formatMoney, gameDate, ordinal, round1k } from '../../game/utils.js';
import { NationTag } from './Editor.jsx';
import { AttributesPanel, Btn, CONTRACT_STATUS_BADGE, ClubDot, ComparePanel, FitnessBar, Modal, MoraleBadge, Panel, PlayerStars, PosBadge, PositionMap, RatingBadge, RoleSuitabilityList, Segmented, SharpnessBadge, SuitabilityRing, bestRoleFor, loanClubFor } from '../primitives.jsx';
import { ClubBadge } from '../screens/Home.jsx';
import { PlayerAnalysis } from '../shell/App.jsx';



/* ---------- dressing room view ---------- */

export function DressingRoomView({ state, dispatch, ui }) {
  const club = getUserClub(state);
  const room = dressingRoom(state, club.id);
  const squad = getSquad(state, club.id).slice().sort((a, b) => b.ovr - a.ovr);
  const sel = 'w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm';
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <NeedsAWordPanel state={state} ui={ui} />
      <TeamMeetingPanel state={state} dispatch={dispatch} ui={ui} />
      <Panel title="Captaincy" icon={Crown}>
        <div className="space-y-3 text-sm">
          <label className="block"><span className="mb-1 block text-xs uppercase tracking-wider text-slate-400">Captain</span>
            <select value={club.tactics.captain || ''} onChange={(e) => dispatch({ type: 'SET_CAPTAINS', payload: { captain: e.target.value || null } })} className={sel}>
              <option value="">Let the assistant choose</option>
              {squad.map((p) => <option key={p.id} value={p.id}>{p.name} · Leadership {p.at ? showAttr(p, AI.leadership) : '?'}</option>)}
            </select>
          </label>
          <label className="block"><span className="mb-1 block text-xs uppercase tracking-wider text-slate-400">Vice-captain</span>
            <select value={club.tactics.vice || ''} onChange={(e) => dispatch({ type: 'SET_CAPTAINS', payload: { vice: e.target.value || null } })} className={sel}>
              <option value="">None</option>
              {squad.filter((p) => p.id !== club.tactics.captain).map((p) => <option key={p.id} value={p.id}>{p.name} · Leadership {p.at ? showAttr(p, AI.leadership) : '?'}</option>)}
            </select>
          </label>
          <p className="text-[11px] text-slate-500">The captain's Leadership lifts the team in matches. A happy captain lifts squad morale each week. Taking the armband away from someone upsets him.</p>
        </div>
      </Panel>
      <Panel title={`Atmosphere: ${room.atmosphere[0]}`} icon={HeartPulse}>
        <div className="text-sm">
          <div className="mb-2 flex items-center gap-2"><span className={`text-2xl font-black ${room.atmosphere[1]}`}>{room.avg}</span><span className="text-slate-400">average morale</span></div>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Team leaders</div>
          <ul className="space-y-1">
            {room.leaders.map(({ p }) => (
              <li key={p.id} className="flex items-center gap-2">
                {club.tactics.captain === p.id ? <Crown className="h-3.5 w-3.5 text-amber-300" /> : <Star className="h-3.5 w-3.5 text-slate-500" />}
                <span className="min-w-0 flex-1 truncate"><PlayerName p={p} ui={ui} /> <span className="text-xs text-slate-500">{personalityLabel(p)}</span></span>
                <span className="text-[11px] text-slate-400" title="Trust in you">{trustLabel(trustOf(p))}</span>
                <MoraleBadge value={p.morale} />
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-slate-500">Leaders' moods spread. If a leader is unhappy, the players around him suffer too. A call for unity only works if the leaders trust you.</p>
          <div className="mt-1"><TrustOverview state={state} ui={ui} /></div>
        </div>
      </Panel>
      <Panel title="Social groups" icon={Users} className="lg:col-span-2">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {room.groups.map((g) => (
            <div key={g.key} className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-sm font-semibold"><span className="flex min-w-0 items-center gap-1.5 truncate">{g.nation && <NationTag code={g.nation} />}{g.label}</span><MoraleBadge value={g.avg} /></div>
              <ul className="space-y-0.5 text-sm">
                {g.members.map((p) => <li key={p.id} className="flex items-center gap-2"><PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /><span className="min-w-0 flex-1 truncate"><PlayerName p={p} ui={ui} /></span><span className="text-xs tabular-nums text-slate-400">{p.morale}</span></li>)}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-slate-500">Players in the same group pull each other's morale together every week. Groups form around nationality, and young players stick together.</p>
      </Panel>
    </div>
  );
}

/* ---------- internationals ---------- */

export function InternationalsTab({ state, dispatch, ui }) {
  const intl = state.intl;
  const [nation, setNation] = useState(() => divNation(userDivision(state)));
  const rankings = Object.entries(intl.rankings).sort((a, b) => b[1] - a[1]);
  // 2.38: 59 nations play in a break; show the ones that matter to us first, then a handful more.
  const [allResults, setAllResults] = useState(false);
  const report0 = intl.reports && intl.reports[0];
  const mineN = new Set([...(intl.job ? [intl.job.nation] : []), ...state.clubs[state.userClubId].playerIds.map((id) => state.players[id]).filter(Boolean).map((p) => p.nation), divNation(userDivision(state))]);
  const sortedResults = report0 ? report0.results.slice().sort((x, y) => (mineN.has(y.home) || mineN.has(y.away) ? 1 : 0) - (mineN.has(x.home) || mineN.has(x.away) ? 1 : 0)) : [];
  const shownResults = allResults ? sortedResults : sortedResults.slice(0, 16);
  const report = intl.reports[0];
  const ours = new Set(getUserClub(state).playerIds);
  const squad = (intl.lastSquads[nation] || []).map((id) => state.players[id]).filter(Boolean);
  const pool = Object.values(state.players).filter((p) => p.nation === nation && p.clubId).sort((a, b) => b.ovr - a.ovr).slice(0, 25);
  const nextBreak = (intl.breaks || []).find((x) => x >= state.calendar.day);
  return (
    <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
      <Panel title="World Rankings" icon={Globe}>
        <ol className="space-y-1 text-sm">
          {rankings.map(([code, pts], i) => (
            <li key={code}>
              <button type="button" onClick={() => setNation(code)} className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-slate-800/60 ${code === nation ? 'bg-emerald-500/10' : ''}`}>
                <span className="w-5 text-right text-xs tabular-nums text-slate-500">{i + 1}</span>
                <NationTag code={code} />
                <span className="flex-1 truncate">{NATIONS[code].name}</span>
                <span className="text-xs tabular-nums text-slate-400">{pts}</span>
              </button>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-[11px] text-slate-500">{nextBreak ? `Next international break: ${gameDate(state.calendar.season, nextBreak)}.` : 'No more international breaks this season.'} Called-up players come back tired, and occasionally injured, but proud.</p>
      </Panel>
      <div className="space-y-4">
        <NationalJobPanel state={state} dispatch={dispatch} ui={ui} />
        <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="space-y-4"><SummerPanel state={state} /><NationsLeaguePanel state={state} /></div>
          <TournamentPanel state={state} ui={ui} />
        </div>
        <Panel title={report ? `Latest results · ${gameDate(report.season, report.day)}` : 'Latest results'} icon={Flag}>
          {!report ? <p className="text-sm text-slate-400">The first international break is coming up. Results appear here.</p> : (
            <div className="grid gap-1 text-sm sm:grid-cols-2">
              {shownResults.map((r, k) => (
                <div key={k} className="rounded-md bg-slate-950/40 px-2 py-1.5">
                  <div className="flex items-center gap-2">
                    <span className="flex flex-1 items-center justify-end gap-1.5 truncate">{NATIONS[r.home].name} <NationTag code={r.home} /></span>
                    <span className="w-12 text-center font-bold tabular-nums">{r.hg}–{r.ag}</span>
                    <span className="flex flex-1 items-center gap-1.5 truncate"><NationTag code={r.away} /> {NATIONS[r.away].name}</span>
                  </div>
                  {r.scorers.length > 0 && <div className="mt-0.5 truncate text-center text-[11px] text-slate-500">⚽ {r.scorers.map((x) => (ours.has(x.id) ? `${x.name}*` : x.name)).join(', ')}</div>}
                </div>
              ))}
            </div>
          )}
            {sortedResults.length > 16 && <button type="button" className="mt-2 text-[12px] text-sky-300 hover:text-sky-200" onClick={() => setAllResults((v) => !v)}>{allResults ? 'Show fewer results' : `Show all ${sortedResults.length} results`}</button>}
          {report && report.called.length > 0 && <p className="mt-2 text-xs text-emerald-300">Our players called up: {report.called.map((x) => `${x.name} (${x.nation})`).join(', ')}. * = our player.</p>}
        </Panel>
        <Panel title={NATIONS[nation].name} icon={Users} right={<NationTag code={nation} />}>
          <div className="mb-2 text-xs text-slate-400">{squad.length ? 'Players in the game who were in the last squad:' : 'Best players of this nationality in the game:'}</div>
          <ul className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
            {(squad.length ? squad : pool).map((p) => (
              <li key={p.id} className="flex items-center gap-2">
                <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} />
                <span className={`min-w-0 flex-1 truncate ${ours.has(p.id) ? 'font-semibold text-emerald-300' : ''}`}><PlayerName p={p} ui={ui} /></span>
                <span className="text-xs text-slate-500">{p.clubId && state.clubs[p.clubId] ? state.clubs[p.clubId].short : ''}</span>
                <span className="w-14 text-right text-xs tabular-nums text-slate-400">{p.caps} caps</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-slate-500">National squads also include players at clubs outside the game, so only the best players here get picked.</p>
        </Panel>
      </div>
    </div>
  );
}

/* ---------- manager career ---------- */

export function ManagerPanel({ state }) {
  const m = state.manager;
  const rep = m.reputation;
  const label = rep >= 85 ? 'World class' : rep >= 70 ? 'Highly respected' : rep >= 55 ? 'Established' : rep >= 40 ? 'Promising' : 'Unknown';
  return (
    <Panel title="Manager Career" icon={Briefcase}>
      <div className="mb-3 flex items-center gap-3 text-sm">
        <span className="text-2xl font-black text-emerald-300">{rep}</span>
        <div><div className="font-semibold">Reputation: {label}</div><div className="text-xs text-slate-400">Bigger clubs make offers when your reputation outgrows your club. Sacked {m.sackings} time{m.sackings === 1 ? '' : 's'}.</div></div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-400">{['Club', 'Seasons', 'P', 'W', 'D', 'L', 'Win %', 'Honours'].map((h) => <th key={h} className="px-2 py-1.5 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {m.stints.slice().reverse().map((st, k) => (
              <tr key={k} className="border-b border-slate-800/60 align-top">
                <td className="px-2 py-1.5 font-medium">{st.club}{st.sacked ? <span className="ml-1 text-[10px] text-rose-300">sacked</span> : null}</td>
                <td className="px-2 py-1.5 tabular-nums text-slate-400">S{st.fromSeason}–{st.toSeason ? `S${st.toSeason}` : 'now'}</td>
                <td className="px-2 py-1.5 tabular-nums">{st.p}</td><td className="px-2 py-1.5 tabular-nums">{st.w}</td><td className="px-2 py-1.5 tabular-nums">{st.d}</td><td className="px-2 py-1.5 tabular-nums">{st.l}</td>
                <td className="px-2 py-1.5 tabular-nums">{st.p ? Math.round((st.w / st.p) * 100) : 0}%</td>
                <td className="px-2 py-1.5 text-xs text-slate-300">{st.honours.length ? st.honours.join(', ') : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export function SackedModal({ state, dispatch }) {
  const sk = state.manager.sacked;
  return (
    <Modal title="You have been sacked" onClose={() => {}}>
      <div className="space-y-4 text-sm">
        <p className="text-slate-300">{sk.club} have relieved you of your duties. {sk.why}</p>
        <p className="text-slate-400">Your reputation has taken a hit, but some clubs still want you:</p>
        <div className="space-y-2">
          {sk.offers.length === 0 && <p className="text-slate-400">No club has made an offer.</p>}
          {sk.offers.map((id) => {
            const c = state.clubs[id];
            return (
              <button key={id} type="button" onClick={() => dispatch({ type: 'TAKE_JOB', payload: { clubId: id } })}
                className="flex w-full items-center gap-3 rounded-lg border border-slate-700 px-3 py-2 text-left hover:border-emerald-500/60 hover:bg-slate-800/60">
                <Crest club={c} className="h-8 w-10"><span className="flex h-8 w-10 items-center justify-center rounded text-[10px] font-black" style={{ backgroundColor: c.primary, color: c.secondary }}>{c.short}</span></Crest>
                <span className="min-w-0 flex-1"><span className="block font-semibold">{c.name}</span><span className="block text-xs text-slate-400">{NATIONS[divNation(c.division || 1)].name} · {DIVISION_NAMES[c.division || 1]} · reputation {c.reputation} · budget {formatMoney(c.budget)}</span></span>
                <span className="text-xs font-semibold text-emerald-300">Take job →</span>
              </button>
            );
          })}
        </div>
        <div className="flex justify-end"><Btn variant="ghost" onClick={() => dispatch({ type: 'QUIT_TO_MENU' })}>Retire and start a new career</Btn></div>
      </div>
    </Modal>
  );
}

/* ---------- structured transfer offers ---------- */

/** 2.17: "Window closes in 3 days" / "Deadline day" / "Window shut: opens 26 Sept". */
export function windowLine(state) {
  const day = state.calendar.day;
  const end = windowEndFor(day);
  if (end != null) return end === day ? 'Deadline day: deals must finish today' : `Window closes in ${end - day} day${end - day === 1 ? '' : 's'}`;
  const opens = nextWindowStart(day);
  return `Window shut: deals agreed now complete ${opens ? `on ${gameDate(state.calendar.season, opens)}` : 'next season'}`;
}

export function DealModal({ state, playerId, dispatch, ui, onClose }) {
  const p = state.players[playerId];
  const club = getUserClub(state);
  const ask = p ? askingPriceFor(state, p) : 0;
  const neg = p ? negotiationFor(state, p.id) : null;
  const counter = neg && neg.status === 'open' ? neg.counter : null;
  const start = counter || (neg && neg.offer) || null;
  const [fee, setFee] = useState(() => (start ? start.fee : round1k(ask * 0.85)));
  const [addOnOn, setAddOnOn] = useState(() => !!(start && start.addOn));
  const [addOnAmount, setAddOnAmount] = useState(() => (start && start.addOn ? start.addOn.amount : round1k(ask * 0.2)));
  const [addOnApps, setAddOnApps] = useState(() => (start && start.addOn ? start.addOn.apps : 25));
  const [sellOn, setSellOn] = useState(() => (start ? start.sellOnPct || 0 : 0));
  const [swapId, setSwapId] = useState(() => (start && start.swapId) || '');
  if (!p) return null;
  const seller = p.clubId ? state.clubs[p.clubId] : null;
  const deal = { fee, addOn: addOnOn ? { amount: addOnAmount, apps: addOnApps } : null, sellOnPct: sellOn, swapId: swapId || null };
  const ev = evaluateDeal(state, p, deal);
  const bid = canBid(state, p);
  const blocked = talksBlocked(state, p.id);
  const awaiting = neg && neg.status === 'awaiting';
  const inTerms = neg && neg.status === 'terms';
  const late = neg && ['medical', 'medicalFail', 'agreed'].includes(neg.status);
  const outlook = bidOutlook(ev, neg);
  const squadFull = club.playerIds.length >= CONFIG.MAX_SQUAD;
  const swapOptions = getSquad(state, club.id).filter((x) => x.id !== p.id).sort((a, b) => b.value - a.value);
  const lowerThanFinal = counter && counter.final && ev.value < (neg.demand || 0) - 1;
  const canSubmit = bid.ok && fee >= 0 && fee <= club.budget && (!squadFull || swapId);
  const canAccept = counter && counter.fee <= club.budget && (!squadFull || counter.swapId);
  const target = neg && neg.demand ? neg.demand : ev.ask * (1 + (ev.premium || 0));
  const pct = Math.min(130, Math.round((ev.value / Math.max(1, target)) * 100));
  const matchCounter = () => {
    setFee(counter.fee); setSellOn(counter.sellOnPct || 0); setSwapId(counter.swapId || '');
    setAddOnOn(!!counter.addOn); if (counter.addOn) { setAddOnAmount(counter.addOn.amount); setAddOnApps(counter.addOn.apps); }
  };
  const input = 'w-full rounded-lg bg-black/30 px-2.5 py-1.5 text-sm tabular-nums ring-1 ring-inset ring-white/10 focus:outline-none focus:ring-emerald-400/50';
  const box = 'rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.06]';
  const send = () => {
    dispatch({ type: 'MAKE_DEAL', payload: { playerId: p.id, ...deal } });
    onClose();
    if (seller) ui.notify(`Offer sent to ${seller.name}. Expect a reply in 1-3 days; it'll arrive in your inbox.`);
  };
  return (
    <Modal title={neg ? `Negotiation: ${p.name}` : `Make an offer: ${p.name}`} onClose={onClose}>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /><span>Age {p.age}</span><span>· {seller ? seller.name : 'Free agent'}</span>
          <span>· Asking <span className="font-semibold text-slate-100">{formatMoney(ask)}</span></span>
          <span>· Budget <span className={`font-semibold ${club.budget < fee ? 'text-rose-300' : 'text-slate-100'}`}>{formatMoney(club.budget)}</span></span>
          {seller && <span>· {windowLine(state)}</span>}
        </div>

        {late && (
          <div className={`rounded-xl p-4 ring-1 ring-inset ${neg.status === 'medicalFail' ? 'bg-rose-400/[0.07] ring-rose-400/20' : 'bg-emerald-400/[0.06] ring-emerald-400/20'}`} data-testid="late-stage">
            <p className="text-[13.5px] text-slate-100">{neg.status === 'medical' ? `Terms agreed. ${p.name} has his medical on ${gameDate(state.calendar.season, neg.medicalDay)}.`
              : neg.status === 'agreed' ? `Everything is agreed. The window is shut, so ${p.name} joins when it opens (${neg.completeNote}).`
                : `${p.name} failed his medical: ${neg.medical ? neg.medical.text : ''} Decide by ${gameDate(state.calendar.season, neg.respondBy)}.`}</p>
            {neg.status === 'medicalFail' && (
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Btn variant="ghost" onClick={() => { dispatch({ type: 'MEDICAL_DECISION', payload: { negId: neg.id, choice: 'pull' } }); onClose(); }}>Pull out</Btn>
                {seller && !neg.cutAsked && <Btn onClick={() => dispatch({ type: 'MEDICAL_DECISION', payload: { negId: neg.id, choice: 'cut' } })}>Ask for 20% off</Btn>}
                <Btn variant="primary" onClick={() => { dispatch({ type: 'MEDICAL_DECISION', payload: { negId: neg.id, choice: 'sign' } }); onClose(); ui.notify(`Going ahead with ${p.name}.`); }}>Sign him anyway{neg.cutAgreed ? ` (${formatMoney(neg.offer.fee)})` : ''}</Btn>
              </div>
            )}
          </div>
        )}

        {(inTerms || !seller) && !late && (
          <div className="rounded-xl bg-emerald-400/[0.06] p-4 ring-1 ring-inset ring-emerald-400/20" data-testid="terms-stage">
            <p className="text-[13.5px] text-emerald-100">{inTerms ? (seller ? `Fee agreed with ${seller.name}: ${describeDeal(state, neg.offer)}. Now agree personal terms with ${p.name}'s agent by ${gameDate(state.calendar.season, neg.respondBy)}.` : `Contract talks with ${p.name}'s agent are open until ${gameDate(state.calendar.season, neg.respondBy)}.`) : `${p.name} is a free agent, so there's no fee: you negotiate a contract directly with his agent (wage, length, role, signing bonus and agent fee).`}</p>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <Btn variant="ghost" onClick={onClose}>Close</Btn>
              {inTerms ? <Btn variant="primary" onClick={() => ui.openTerms(p.id)}><FileSignature className="h-4 w-4" /> Personal terms</Btn>
                : <Btn variant="primary" disabled={!bid.ok} onClick={() => { dispatch({ type: 'MAKE_DEAL', payload: { playerId: p.id, fee: 0 } }); ui.openTerms(p.id); }}><FileSignature className="h-4 w-4" /> Open contract talks</Btn>}
            </div>
            {!inTerms && !bid.ok && <p className="mt-2 text-xs text-rose-300">{bid.reason}</p>}
          </div>
        )}

        {neg && seller && (
          <div className={box} data-testid="negotiation-status">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Talks with {seller ? seller.short : 'the club'} · round {neg.round}</span>
              <span className="flex items-center gap-2 text-[11px] text-slate-400">Their patience
                <span className="h-1.5 w-20 overflow-hidden rounded-full bg-white/[0.07]"><span className={`block h-full rounded-full ${neg.patience >= 60 ? 'bg-emerald-400' : neg.patience >= 35 ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ width: `${neg.patience}%` }} /></span>
                <span className="tabular-nums text-slate-200">{neg.patience}%</span>
              </span>
            </div>
            <ol className="mt-2 space-y-1 border-l border-white/10 pl-3">
              {neg.history.slice(-6).map((h, i) => (
                <li key={i} className={`text-[12.5px] ${h.who === 'us' ? 'text-slate-300' : h.who === 'medical' ? 'text-sky-200/90' : h.who === 'agent' ? 'text-violet-200/90' : 'text-amber-200/90'}`}><span className="mr-1.5 text-[11px] tabular-nums text-slate-500">{gameDate(state.calendar.season, h.day).replace(/ \d{4}$/, '')}</span>{h.who === 'us' ? 'Us · ' : h.who === 'medical' ? 'Medical · ' : h.who === 'agent' ? 'Agent · ' : `${seller ? seller.short : 'Them'} · `}{h.text}</li>
              ))}
            </ol>
            {awaiting && <p className="mt-2 text-[12.5px] text-slate-400">Waiting for their reply, due {gameDate(state.calendar.season, neg.replyDay)}.</p>}
            {counter && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-amber-400/[0.07] px-3 py-2 ring-1 ring-inset ring-amber-400/20">
                <span className="mr-auto text-[13px] text-amber-100">{counter.final ? 'Final offer' : 'Their terms'}: <span className="font-semibold">{describeDeal(state, counter)}</span><span className="ml-1 text-[11px] text-amber-200/60">(reply by {gameDate(state.calendar.season, neg.respondBy)})</span></span>
                <Btn size="sm" onClick={matchCounter}>Match their terms</Btn>
                <Btn size="sm" variant="primary" disabled={!canAccept} onClick={() => { dispatch({ type: 'ACCEPT_COUNTER', payload: { negId: neg.id } }); ui.notify(`Fee agreed. Now agree personal terms with ${p.name}'s agent.`, 'success'); ui.openTerms(p.id); }}><Check className="h-4 w-4" /> Accept {formatMoney(counter.fee)}</Btn>
              </div>
            )}
          </div>
        )}

        {!inTerms && !late && seller && !bid.ok && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-[13px] text-rose-200 ring-1 ring-inset ring-rose-400/20">{bid.reason}</p>}

        {!awaiting && !blocked && !inTerms && !late && seller && (
          <>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">{neg ? 'New upfront fee' : 'Upfront fee'}</span>
              <input type="number" inputMode="numeric" min={0} step={M(10000)} value={fee} onChange={(e) => setFee(Math.max(0, Number(e.target.value) || 0))} className={`${input} ${fee > club.budget ? 'text-rose-300 ring-rose-500/60' : ''}`} />
            </label>

            <div className={box}>
              <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={addOnOn} onChange={(e) => setAddOnOn(e.target.checked)} /> Appearance add-on</label>
              <p className="mt-0.5 text-xs text-slate-500">Paid later, only if he plays enough games for us. The seller counts it for part of its value.</p>
              {addOnOn && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <input type="number" inputMode="numeric" min={0} step={M(10000)} value={addOnAmount} onChange={(e) => setAddOnAmount(Math.max(0, Number(e.target.value) || 0))} className={input} />
                  <select value={addOnApps} onChange={(e) => setAddOnApps(Number(e.target.value))} className={input}>
                    {[10, 25, 50].map((n) => <option key={n} value={n}>after {n} apps</option>)}
                  </select>
                </div>
              )}
            </div>

            {seller && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={`block ${box}`}>
                  <span className="block font-medium">Sell-on clause for {seller.short}</span>
                  <span className="mb-2 block text-xs text-slate-500">They get a share if we sell him later. Worth most to them for young players.</span>
                  <select value={sellOn} onChange={(e) => setSellOn(Number(e.target.value))} className={input}>
                    {[0, 10, 15, 20, 30].map((n) => <option key={n} value={n}>{n ? `${n}% of future fee` : 'None'}</option>)}
                  </select>
                </label>
                <label className={`block ${box}`}>
                  <span className="block font-medium">Player swap</span>
                  <span className="mb-2 block text-xs text-slate-500">Include one of your players in the deal.</span>
                  <select value={swapId} onChange={(e) => setSwapId(e.target.value)} className={input}>
                    <option value="">No swap</option>
                    {swapOptions.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.position} {x.ovr} · {formatMoney(x.value)}</option>)}
                  </select>
                </label>
              </div>
            )}

            <div className={box}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">{seller ? 'Chief scout\'s read' : 'How his agent sees it'}</span>
                <span className={`font-semibold ${outlook.tone}`}>{outlook.label}</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.07]">
                <div className={`h-full rounded-full ${pct >= 100 ? 'bg-emerald-400' : pct >= 90 ? 'bg-lime-400' : pct >= 72 ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ width: `${Math.round(pct / 1.3)}%` }} />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-slate-400">
                <span>Fee</span><span className="text-right tabular-nums text-slate-200">{formatMoney(fee)}</span>
                {addOnOn && <><span>Add-on (as they value it)</span><span className="text-right tabular-nums text-slate-200">{formatMoney(ev.addOnValue)}</span></>}
                {sellOn > 0 && <><span>Sell-on (as they value it)</span><span className="text-right tabular-nums text-slate-200">{formatMoney(ev.sellOnValue)}</span></>}
                {swapId && <><span>Swap player</span><span className="text-right tabular-nums text-slate-200">{formatMoney(ev.swapValue)}</span></>}
                <span className="font-semibold text-slate-300">Package value</span><span className="text-right font-semibold tabular-nums text-slate-100">{formatMoney(ev.value)}</span>
                {neg && neg.demand ? <><span>Their demand (as package)</span><span className="text-right tabular-nums text-amber-200">{formatMoney(neg.demand)}</span></> : null}
              </div>
              {seller && !neg && <p className="mt-2 text-xs text-slate-500">Clubs value players privately, so the asking price is a guide. Low bids cost their patience; very low ones annoy their manager.</p>}
              {ev.swapNote && <p className="mt-2 text-xs text-slate-400">{ev.swapNote}</p>}
              {ev.unwilling && <p className="mt-2 text-xs font-semibold text-amber-300">{ev.unwilling}</p>}
              {lowerThanFinal && <p className="mt-2 text-xs font-semibold text-rose-300">This is below their final offer: sending it will probably end talks.</p>}
            </div>
          </>
        )}

        {seller && !inTerms && !late && <div className="flex flex-wrap justify-end gap-2">
          {squadFull && !swapId && !awaiting && <span className="mr-auto self-center text-xs text-amber-300">Squad full ({CONFIG.MAX_SQUAD}): include a swap or sell first.</span>}
          {neg && <Btn variant="ghost" onClick={() => { dispatch({ type: 'WITHDRAW_TALKS', payload: { negId: neg.id } }); onClose(); ui.notify(`You walked away from talks for ${p.name}.`); }}>Walk away</Btn>}
          <Btn variant="ghost" onClick={onClose}>{awaiting || blocked ? 'Close' : 'Cancel'}</Btn>
          {!awaiting && !blocked && (
            <Btn variant="primary" disabled={!canSubmit} onClick={send}>
              <Handshake className="h-4 w-4" /> {neg ? 'Send improved offer' : 'Send offer'}
            </Btn>
          )}
        </div>}
        {seller && !neg && <p className="text-right text-[11px] text-slate-500">Up to {NEG.MAX_ACTIVE} negotiations at once. Track them in Recruitment → Transfer Centre.</p>}
      </div>
    </Modal>
  );
}

/* ---------- staff ---------- */

/** Whole-star display (old 1–5 style), still used for a few summaries. */
export const Stars = ({ n }) => <span className="tracking-tight text-amber-300">{'★'.repeat(n)}<span className="text-slate-700">{'★'.repeat(Math.max(0, 5 - n))}</span></span>;

/* ---------- awards, records, hall of fame ---------- */

export function AwardRow({ icon: Icon, label, e, ui, tone = 'text-amber-300' }) {
  if (!e) return null;
  return (
    <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2">
      <Icon className={`h-5 w-5 shrink-0 ${tone}`} />
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{label}</div>
        <div className="flex items-center gap-1.5 truncate text-sm font-semibold"><ClubDot color={e.primary} club={e} />{e.pid ? <PlayerName p={{ id: e.pid, name: e.name }} ui={ui} /> : e.club}{e.pid && <span className="text-xs font-normal text-slate-400">· {e.short}</span>}</div>
        <div className="truncate text-xs text-slate-400">{e.stat}</div>
      </div>
    </div>
  );
}

export function AwardsView({ a, state, ui }) {
  const ours = (e) => e && e.clubId === state.userClubId;
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <AwardRow icon={Crown} label="Player of the Season" e={a.pots} ui={ui} />
        <AwardRow icon={Sprout} label="Young Player of the Season" e={a.young} ui={ui} tone="text-emerald-300" />
        <AwardRow icon={Target} label="Golden Boot" e={a.boot} ui={ui} />
        <AwardRow icon={Shield} label="Golden Glove" e={a.glove} ui={ui} tone="text-sky-300" />
        <AwardRow icon={Award} label="Manager of the Season" e={{ ...a.manager, club: a.manager.isUser ? `You (${a.manager.club})` : `${a.manager.club} manager` }} ui={ui} tone="text-violet-300" />
      </div>
      <div>
        <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Team of the Season</div>
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {a.tots.map((e) => (
            <div key={e.pid} className={`flex items-center gap-2 rounded-md px-2 py-1 text-sm ${ours(e) ? 'bg-emerald-500/10' : 'bg-slate-950/40'}`}>
              <PosBadge pos={e.position} /><span className="min-w-0 flex-1 truncate"><PlayerName p={{ id: e.pid, name: e.name }} ui={ui} /></span>
              <span className="text-xs text-slate-400">{e.short}</span><span className="w-10 text-right text-xs tabular-nums text-slate-300">{e.stat}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AwardsCeremonyModal({ state, dispatch, ui }) {
  const season = state.awards.ceremony;
  const list = state.awards.history.filter((a) => a.season === season);
  const [div, setDiv] = useState(() => (list.find((a) => a.division === (getUserClub(state).division || 1)) ? (getUserClub(state).division || 1) : list[0] && list[0].division));
  const a = list.find((x) => x.division === div) || list[0];
  if (!a) return null;
  const ourWins = list.flatMap((x) => [x.pots, x.young, x.boot, x.glove].filter((e) => e && e.clubId === state.userClubId).map((e) => e.name));
  return (
    <Modal title={`🏆 Season ${season} Awards`} onClose={() => dispatch({ type: 'CLOSE_AWARDS' })} wide>
      <div className="space-y-3">
        {list.length > 1 && <Segmented size="sm" options={list.map((x) => DIVISION_NAMES[x.division])} value={DIVISION_NAMES[a.division]} onChange={(v) => setDiv(Number(Object.keys(DIVISION_NAMES).find((k) => DIVISION_NAMES[k] === v)))} />}
        {ourWins.length > 0 && <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">Congratulations to {[...new Set(ourWins)].join(', ')}!</p>}
        <AwardsView a={a} state={state} ui={ui} />
        <div className="flex justify-end"><Btn variant="primary" onClick={() => dispatch({ type: 'CLOSE_AWARDS' })}><Check className="h-4 w-4" /> On to the new season</Btn></div>
      </div>
    </Modal>
  );
}

/* ---------- fun features: UI ---------- */

export const ACH_ICONS = { Trophy, Shield, Flame, Plane, RotateCcw, Timer, Target, Zap, Crosshair, Swords, Crown, MessageSquare, TrendingUp, ShieldCheck, ArrowUp, Medal, Star, Tag, Sparkles, Wallet, GraduationCap, Heart, Calendar, Briefcase, Castle, PartyPopper, Rocket, Globe, Award, Repeat };

export function DerbyTag({ className = '' }) {
  return <span title="Derby: a local rivalry" className={`inline-flex items-center gap-0.5 rounded bg-orange-500/20 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-orange-300 ${className}`}><Flame className="h-3 w-3" />Derby</span>;
}

/** Name, personality and how much he dislikes you. */
export function ManagerLine({ state, clubId, compact = false }) {
  const c = state.clubs[clubId];
  if (!c || !c.manager) return null;
  const m = c.manager;
  const persona = MANAGER_PERSONAS[m.persona] || {};
  const [gl, gt] = grudgeLabel(m.grudge || 0);
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 ${compact ? 'text-[11px]' : 'text-xs'}`} title={persona.desc}>
      <span className="text-slate-400">Manager</span>
      <span className="font-semibold text-slate-100">{m.name}</span>
      <span className={`rounded bg-slate-800 px-1.5 py-px text-[10px] font-bold ${persona.tone || 'text-slate-300'}`}>{m.persona}</span>
      {m.interim && <span className="rounded bg-amber-400/15 px-1.5 py-px text-[10px] font-bold text-amber-200">Interim · job open</span>}
      {(m.grudge || 0) >= 15 && <span className={`text-[10px] font-bold ${gt}`}>· {gl} towards you</span>}
    </span>
  );
}

/** Club tab: your rivalry. */
export function RivalryPanel({ state, ui }) {
  const user = getUserClub(state);
  const rival = rivalOf(state, user.id);
  if (!rival) return null;
  const r = derbyRecord(state, user.id, rival.id);
  const total = r.aWins + r.bWins + r.draws;
  const next = allFixtures(state).filter((f) => !f.result && involves(f, user.id) && involves(f, rival.id)).sort((a, b) => a.day - b.day)[0];
  return (
    <Panel title="Rivalry" icon={Flame} right={next ? <span className="text-xs text-orange-300">Next derby: {gameDate(state.calendar.season, next.day)}</span> : null}>
      <div className="flex flex-wrap items-center gap-4">
        <ClubBadge club={user} size="h-12 w-12 text-sm" />
        <div className="min-w-0 flex-1 text-center">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Head to head</div>
          <div className="mt-1 flex items-center justify-center gap-3 text-2xl font-black tabular-nums">
            <span className="text-emerald-300">{r.aWins}</span><span className="text-sm font-semibold text-slate-500">{r.draws} draws</span><span className="text-rose-300">{r.bWins}</span>
          </div>
          {total > 0 && (
            <div className="mx-auto mt-1.5 flex h-1.5 max-w-xs overflow-hidden rounded-full bg-slate-800">
              <div className="bg-emerald-400" style={{ width: `${(r.aWins / total) * 100}%` }} /><div className="bg-slate-500" style={{ width: `${(r.draws / total) * 100}%` }} /><div className="flex-1 bg-rose-400" />
            </div>
          )}
        </div>
        <ClubBadge club={rival} ui={ui} size="h-12 w-12 text-sm" />
      </div>
      <div className="mt-3 grid gap-1 text-xs sm:grid-cols-2">
        <div className="text-slate-400">Your rivals: <span className="font-semibold text-slate-100">{rival.name}</span> ({DIVISION_NAMES[rival.division || 1]})</div>
        <div className="sm:text-right"><ManagerLine state={state} clubId={rival.id} compact /></div>
        {r.last && <div className="text-slate-400">Last meeting: <span className="text-slate-200">{state.clubs[r.last.homeId].short} {r.last.h}-{r.last.a} {state.clubs[r.last.awayId].short}</span> (S{r.last.season})</div>}
        {r.biggest && <div className="text-slate-400 sm:text-right">Biggest win: <span className="text-slate-200">{state.clubs[r.biggest.homeId].short} {r.biggest.h}-{r.biggest.a} {state.clubs[r.biggest.awayId].short}</span></div>}
      </div>
      {!total && <p className="mt-2 text-xs text-slate-500">No derbies played yet. Win one and the whole club will feel it for weeks.</p>}
    </Panel>
  );
}

/** Club tab: the managers who have it in for you, and the rest of the league's characters. */
export function RivalManagersPanel({ state, ui }) {
  const div = userDivision(state);
  const mine = Object.values(state.clubs).filter((c) => c.manager && ((c.division || 1) === div || (c.manager.grudge || 0) >= 15 || c.id === getUserClub(state).rival))
    .sort((a, b) => (b.manager.grudge || 0) - (a.manager.grudge || 0) || a.name.localeCompare(b.name));
  return (
    <Panel title="Rival Managers" icon={Users}>
      <ul className="divide-y divide-slate-800">
        {mine.map((c) => {
          const m = c.manager;
          const [gl, gt] = grudgeLabel(m.grudge || 0);
          return (
            <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
              <ClubBadge club={c} ui={ui} size="h-8 w-8 text-[10px]" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5"><span className="font-semibold">{m.name}</span><span className={`rounded bg-slate-800 px-1.5 py-px text-[10px] font-bold ${(MANAGER_PERSONAS[m.persona] || {}).tone || ''}`}>{m.persona}</span>{c.id === getUserClub(state).rival && <DerbyTag />}</div>
                <div className="text-xs text-slate-400">{c.name} · {(MANAGER_PERSONAS[m.persona] || {}).desc}</div>
              </div>
              <div className="w-24 shrink-0 text-right">
                <div className={`text-[11px] font-bold ${gt}`}>{gl}</div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className={`h-full ${(m.grudge || 0) >= 60 ? 'bg-rose-500' : (m.grudge || 0) >= 35 ? 'bg-amber-400' : 'bg-slate-500'}`} style={{ width: `${m.grudge || 0}%` }} /></div>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[11px] text-slate-500">Managers hold grudges when you beat them, poach their players or fire back in the press. Bitter enemies charge you more for their players and may try to poach yours. Grudges fade slowly.</p>
    </Panel>
  );
}

/** Club tab: the badge wall. */
export function AchievementsPanel({ state }) {
  const unlocked = (state.achievements && state.achievements.unlocked) || {};
  const n = Object.keys(unlocked).length;
  return (
    <Panel title={`Achievements · ${n}/${ACHIEVEMENTS.length}`} icon={Award}
      right={<div className="h-1.5 w-32 overflow-hidden rounded-full bg-slate-800"><div className="h-full bg-amber-400" style={{ width: `${(n / ACHIEVEMENTS.length) * 100}%` }} /></div>}>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {ACHIEVEMENTS.map((a) => {
          const u = unlocked[a.id];
          const Icon = ACH_ICONS[a.icon] || Trophy;
          return (
            <div key={a.id} className={`flex items-start gap-2.5 rounded-lg border p-2.5 ${u ? 'border-amber-500/40 bg-amber-500/10' : 'border-slate-800 bg-slate-950/40 opacity-60'}`}>
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${u ? 'bg-amber-400 text-slate-950 shadow-[0_0_12px_rgba(251,191,36,0.45)]' : 'bg-slate-800 text-slate-500'}`}>{u ? <Icon className="h-4 w-4" /> : <Lock className="h-4 w-4" />}</span>
              <div className="min-w-0">
                <div className={`text-sm font-semibold ${u ? 'text-amber-200' : 'text-slate-300'}`}>{a.title}</div>
                <div className="text-[11px] leading-snug text-slate-400">{a.desc}</div>
                {u && <div className="mt-0.5 text-[10px] text-slate-500">{u.club} · {gameDate(u.season, u.day)}</div>}
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

/** 2.58: how well a player suits your tactical identity. */
function StyleFitCard({ state, p }) {
  const v = identityView(state);
  const known = p.clubId === state.userClubId || isKnown(state, p);
  const f = styleFit(p, v.prof, AI);
  return (
    <div className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/[0.06]" data-testid="style-fit">
      <div className="flex items-center justify-between"><span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Fits your style</span><span className="text-[11px] text-slate-500">{v.name}</span></div>
      {known ? (
        <div className="mt-1 flex items-center gap-2">
          <span className={`text-2xl font-black tabular-nums ${f >= 70 ? 'text-emerald-300' : f >= 50 ? 'text-slate-100' : 'text-rose-300'}`}>{f}</span>
          <span className="text-[12px] text-slate-400">{f >= 75 ? 'Made for how you play' : f >= 60 ? 'A good fit' : f >= 45 ? 'Can adapt' : 'Not suited to your style'}</span>
        </div>
      ) : <div className="mt-1 text-[12px] text-slate-500">Scout him to see how well he fits.</div>}
    </div>
  );
}

/** 2.57: a player's strongest and newest partnerships with his team-mates. */
function PartnershipsList({ state, p, ui }) {
  const mates = (state.clubs[p.clubId].playerIds || []).filter((id) => id !== p.id && state.players[id]);
  const links = mates.map((id) => ({ id, v: Math.round(linkValue(state, p.clubId, p.id, id)), g: Math.floor(gamesTogether(state, p.clubId, p.id, id)) }));
  const best = links.slice().sort((a, b) => b.v - a.v || b.g - a.g).slice(0, 4);
  const newest = links.filter((l) => l.v < 60).sort((a, b) => a.v - b.v).slice(0, 3);
  const row = (l) => (
    <li key={l.id} className="flex items-center gap-2 text-[12.5px]">
      <button type="button" onClick={() => ui.openPlayer(l.id)} className="min-w-0 flex-1 truncate text-left text-slate-200 hover:text-emerald-300">{state.players[l.id].name}</button>
      <span className="text-[10.5px] text-slate-500">{l.g} games</span>
      <span className={`w-8 text-right font-bold tabular-nums ${l.v >= 75 ? 'text-emerald-300' : l.v >= 45 ? 'text-amber-300' : 'text-rose-300'}`}>{l.v}</span>
    </li>
  );
  return (
    <div className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/[0.06]" data-testid="partnerships">
      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Partnerships</div>
      <ul className="space-y-1">{best.map(row)}</ul>
      {newest.length > 0 && (<><div className="mb-1 mt-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">Still building</div><ul className="space-y-1">{newest.map(row)}</ul></>)}
      <p className="mt-2 text-[10.5px] leading-snug text-slate-500">Links grow with time together and, faster, with games side by side. Strong links lift the unit they play in.</p>
    </div>
  );
}

/** The hour-by-hour deadline day screen. */
export function DeadlineDayModal({ state, dispatch, ui, onClose }) {
  const dl = state.deadline;
  const [busy, setBusy] = useState(false);
  if (!dl) return null;
  const hour = dl.hour;
  const shut = hour >= DEADLINE_CLOSE;
  const shown = dl.events.filter((e) => e.hour <= hour).slice().reverse();
  const pendingNext = dl.events.find((e) => e.hour > hour);
  const user = getUserClub(state);
  const advance = (to) => dispatch({ type: 'DEADLINE_HOUR', payload: { hour: to } });
  const act = (ev, a) => {
    dispatch({ type: 'DEADLINE_ACT', payload: { eventId: ev.id, act: a } });
    setBusy(true);
    setTimeout(() => setBusy(false), 50);
  };
  const resultText = { budget: 'Not enough budget!', squad: 'Your squad is full!', thin: 'Your squad is too small to sell!', gone: 'Too late, the deal is off.' };
  const hh = String(Math.min(hour, DEADLINE_CLOSE)).padStart(2, '0');
  return (
    <Modal title="⏰ Deadline Day" onClose={onClose} wide>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-gradient-to-r from-amber-500/15 via-slate-900 to-rose-500/15 p-3">
          <div className="rounded-lg bg-slate-950 px-3 py-1.5 font-mono text-3xl font-black tabular-nums text-amber-300 ring-1 ring-amber-500/40">{hh}:00</div>
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-semibold">{shut ? 'The window has slammed shut!' : `${DEADLINE_CLOSE - hour} hour${DEADLINE_CLOSE - hour === 1 ? '' : 's'} until the window closes`}</div>
            <div className="text-xs text-slate-400">Budget {formatMoney(user.budget)} · Squad {user.playerIds.length}/{CONFIG.MAX_SQUAD} · Deals done today: {dl.deals}</div>
          </div>
          {!shut && (
            <div className="flex gap-1.5">
              <Btn variant="warn" onClick={() => advance(hour + 1)}><Timer className="h-4 w-4" /> Next hour</Btn>
              <Btn variant="ghost" onClick={() => advance(pendingNext ? pendingNext.hour : DEADLINE_CLOSE)}>{pendingNext ? `Skip to ${String(pendingNext.hour).padStart(2, '0')}:00` : 'Skip to close'}</Btn>
            </div>
          )}
        </div>
        <ul className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
          {!shown.length && <li className="py-6 text-center text-sm text-slate-400">The phones are quiet… for now. Move the clock on to see what happens.</li>}
          {shown.map((ev) => {
            const p = ev.playerId ? state.players[ev.playerId] : null;
            const c = ev.clubId ? state.clubs[ev.clubId] : null;
            const time = `${String(ev.hour).padStart(2, '0')}:00`;
            if (ev.type === 'news') {
              return (
                <li key={ev.id} className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-sm">
                  <span className="shrink-0 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">BREAKING</span>
                  <span className="min-w-0 flex-1 text-slate-200">{ev.text}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-slate-500">{time}</span>
                </li>
              );
            }
            if (!p) return null;
            const label = ev.type === 'panic' ? `${c ? c.name : 'A club'} need cash fast` : ev.type === 'agent' ? `An agent calls about a free agent` : `Late bid from ${c ? c.name : 'a club'}`;
            const detail = ev.type === 'panic' ? `They'll let ${p.name} go for ${formatMoney(ev.fee)} (valued at ${formatMoney(p.value)}).` : ev.type === 'agent' ? `${p.name} wants a club before tonight. He'd sign for ${formatMoney(ev.wage)}/wk, no fee.` : `${formatMoney(ev.fee)} for ${p.name} (valued at ${formatMoney(p.value)}). Take it or leave it, tonight only.`;
            return (
              <li key={ev.id} className={`rounded-lg border p-3 text-sm ${ev.type === 'bid' ? 'border-sky-500/30 bg-sky-500/5' : 'border-emerald-500/30 bg-emerald-500/5'}`}>
                <div className="flex items-start gap-2">
                  <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black ${ev.type === 'bid' ? 'bg-sky-500 text-slate-950' : 'bg-emerald-500 text-slate-950'}`}>{ev.type === 'bid' ? 'INCOMING BID' : ev.type === 'panic' ? 'PANIC SALE' : 'FREE AGENT'}</span>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{label}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-300"><PlayerName p={p} ui={ui} /><PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /><span>age {p.age}</span><PlayerStars state={state} p={p} ui={ui} size="h-3 w-3" /></div>
                    <div className="mt-1 text-xs text-slate-400">{detail}</div>
                  </div>
                  <span className="shrink-0 text-[11px] tabular-nums text-slate-500">{time}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {ev.status === 'open' && !shut ? (
                    <>
                      <Btn size="sm" variant="primary" disabled={busy} onClick={() => act(ev, 'accept')}>
                        <Check className="h-3.5 w-3.5" /> {ev.type === 'bid' ? `Sell for ${formatMoney(ev.fee)}` : ev.type === 'panic' ? `Buy for ${formatMoney(ev.fee)}` : 'Sign him'}
                      </Btn>
                      <Btn size="sm" variant="ghost" onClick={() => act(ev, 'reject')}>{ev.type === 'bid' ? 'Reject' : 'No thanks'}</Btn>
                    </>
                  ) : (
                    <span className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ${ev.status === 'done' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-300'}`}>{ev.status === 'done' ? 'Done deal ✓' : ev.status === 'open' ? 'Window shut' : ev.status}</span>
                  )}
                  {ev.result && resultText[ev.result] && ev.status === 'open' && <span className="text-xs font-semibold text-rose-300">{resultText[ev.result]}</span>}
                </div>
              </li>
            );
          })}
        </ul>
        {shut && <p className="text-center text-sm text-slate-300">That's it until the next window. {dl.deals ? `You did ${dl.deals} deal${dl.deals === 1 ? '' : 's'} today.` : 'You kept your powder dry today.'}</p>}
      </div>
    </Modal>
  );
}

export function ClubTab({ state, ui }) {
  const club = getUserClub(state);
  const r = state.modules.records || {};
  const allTime = Object.entries(r.allTime || {}).map(([pid, e]) => ({ pid, ...e, current: state.players[pid] && state.players[pid].clubId === club.id }));
  const hof = allTime.filter(isHallOfFamer).sort((a, b) => b.apps - a.apps);
  const topApps = allTime.slice().sort((a, b) => b.apps - a.apps).slice(0, 10);
  const topGoals = allTime.filter((e) => e.goals > 0).sort((a, b) => b.goals - a.goals).slice(0, 10);
  const seasons = [...new Set((state.awards ? state.awards.history : []).map((a) => a.season))].sort((a, b) => b - a);
  const [season, setSeason] = useState(seasons[0] || null);
  const [div, setDiv] = useState(club.division || 1);
  const shown = state.awards ? state.awards.history.find((a) => a.season === season && a.division === div) || state.awards.history.find((a) => a.season === season) : null;
  const here = state.history.filter((h) => !h.club || h.club === club.name);
  const titles = here.filter((h) => h.userPosition === 1);
  const cups = here.filter((h) => h.cupWon);
  const promos = here.filter((h) => h.movement === 'promoted');
  const recordRows = [
    ['Biggest win', r.biggestWin && `${r.biggestWin.gf}-${r.biggestWin.ga} vs ${r.biggestWin.opponent} (S${r.biggestWin.season})`],
    ['Heaviest defeat', r.heaviestDefeat && `${r.heaviestDefeat.gf}-${r.heaviestDefeat.ga} vs ${r.heaviestDefeat.opponent} (S${r.heaviestDefeat.season})`],
    ['Best season', r.bestSeason && `${r.bestSeason.pts} pts, ${ordinal(r.bestSeason.pos)} in ${DIVISION_NAMES[r.bestSeason.division]} (S${r.bestSeason.season})`],
    ['Most goals in a season', r.mostGoalsSeason && `${r.mostGoalsSeason.name}, ${r.mostGoalsSeason.goals} (S${r.mostGoalsSeason.season})`],
    ['Record signing', r.recordSigning && `${r.recordSigning.name}, ${formatMoney(r.recordSigning.fee)} from ${r.recordSigning.from} (S${r.recordSigning.season})`],
    ['Record sale', r.recordSale && `${r.recordSale.name}, ${formatMoney(r.recordSale.fee)} to ${r.recordSale.to} (S${r.recordSale.season})`],
    ['Highest attendance', r.highestAttendance && `${r.highestAttendance.attendance.toLocaleString()} vs ${r.highestAttendance.opponent} (S${r.highestAttendance.season})`],
    ['Longest unbeaten run', r.bestUnbeatenRun ? `${r.bestUnbeatenRun} match${r.bestUnbeatenRun === 1 ? '' : 'es'}` : null],
    ['Longest winning run', r.bestWinRun ? `${r.bestWinRun} match${r.bestWinRun === 1 ? '' : 'es'}` : null],
  ];
  const listRow = (e, val) => (
    <li key={e.pid} className="flex items-center gap-2 py-1 text-sm">
      <PosBadge pos={e.position} />
      <span className={`min-w-0 flex-1 truncate ${e.current ? 'font-semibold text-emerald-300' : ''}`}>{state.players[e.pid] ? <PlayerName p={{ id: e.pid, name: e.name }} ui={ui} /> : e.name}</span>
      <span className="text-xs text-slate-500">S{e.first}{e.last !== e.first ? `–${e.last}` : ''}</span>
      <span className="w-8 text-right font-semibold tabular-nums">{val}</span>
    </li>
  );
  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <RivalryPanel state={state} ui={ui} />
        <RivalManagersPanel state={state} ui={ui} />
      </div>
      <AchievementsPanel state={state} />
      <Panel title={`${club.name} · Trophy Cabinet`} icon={Trophy}>
        <div className="grid grid-cols-3 gap-2 text-center">
          {[[titles.length, 'League titles', 'text-amber-300'], [cups.length, 'Cups', 'text-sky-300'], [promos.length, 'Promotions', 'text-emerald-300']].map(([n, l, t]) => (
            <div key={l} className="rounded-lg border border-slate-800 bg-slate-950/50 p-3"><div className={`text-2xl font-black ${t}`}>{n}</div><div className="text-[11px] uppercase tracking-wider text-slate-400">{l}</div></div>
          ))}
        </div>
        {(titles.length > 0 || cups.length > 0 || promos.length > 0) && (
          <ul className="mt-3 space-y-1 text-sm">
            {here.filter((h) => h.userPosition === 1 || h.cupWon || h.movement === 'promoted').map((h) => (
              <li key={h.season} className="flex items-center gap-2"><Trophy className="h-3.5 w-3.5 text-amber-400" /> Season {h.season}: {[h.userPosition === 1 ? `${DIVISION_NAMES[h.division || 1]} champions` : null, h.cupWon ? 'Cup winners' : null, h.movement === 'promoted' && h.userPosition !== 1 ? 'Promoted' : null].filter(Boolean).join(' · ')}</li>
            ))}
          </ul>
        )}
      </Panel>

      {state.manager && <ManagerPanel state={state} />}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Club Records" icon={ClipboardList}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            {recordRows.map(([k, v]) => <React.Fragment key={k}><dt className="text-slate-400">{k}</dt><dd className="text-right">{v || <span className="text-slate-600">—</span>}</dd></React.Fragment>)}
          </dl>
        </Panel>
        <Panel title={`Hall of Fame · ${hof.length}`} icon={Landmark}>
          <div>
            {hof.length === 0 ? (
              <p className="text-sm text-slate-400">No one has made it yet. Players are inducted at the end of a season once they reach {HOF_RULES.apps} appearances or {HOF_RULES.goals} goals for the club (or {HOF_RULES.legendApps}+ apps with {HOF_RULES.legendGoals} goals or {HOF_RULES.legendMotm} man of the match awards).</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {hof.map((e) => (
                  <div key={e.pid} className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5">
                    <div className="flex items-center gap-1.5 font-semibold"><Landmark className="h-3.5 w-3.5 text-amber-300" />{state.players[e.pid] ? <PlayerName p={{ id: e.pid, name: e.name }} ui={ui} /> : e.name}</div>
                    <div className="text-xs text-slate-400">{POSITION_NAMES[e.position]} · S{e.first}–{e.last}</div>
                    <div className="mt-1 text-xs tabular-nums">{e.apps} apps · {e.goals} goals · {e.assists} assists</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Panel>
      </div>

      <RetirementsPanel state={state} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="All-time appearances" icon={Users}><ol>{topApps.length ? topApps.map((e) => listRow(e, e.apps)) : <li className="py-2 text-sm text-slate-500">Play some matches first.</li>}</ol></Panel>
        <Panel title="All-time top scorers" icon={Target}><ol>{topGoals.length ? topGoals.map((e) => listRow(e, e.goals)) : <li className="py-2 text-sm text-slate-500">No goals yet.</li>}</ol></Panel>
      </div>

      <Panel title="Season Awards" icon={Crown}
        right={seasons.length ? (
          <div className="flex items-center gap-2">
            <select value={season || ''} onChange={(e) => setSeason(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs">
              {seasons.map((x) => <option key={x} value={x}>Season {x}</option>)}
            </select>
            <select value={div} onChange={(e) => setDiv(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs">
              {DIVISIONS.filter((x) => activeDivs(state).includes(x.id)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>
        ) : null}>
        <div>{shown ? <AwardsView a={shown} state={state} ui={ui} /> : <p className="text-sm text-slate-400">Awards are handed out at the end of each season.</p>}</div>
      </Panel>
    </div>
  );
}

/** A player's name that opens his profile when tapped. */
export function PlayerName({ p, ui, className = '' }) {
  if (!ui || !ui.openPlayer) return <span className={className}>{p.name}</span>;
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); ui.openPlayer(p.id); }}
      className={`max-w-full truncate text-left underline-offset-2 hover:text-emerald-300 hover:underline ${className}`}>
      {p.name}
    </button>
  );
}

/** A small labelled stat block used on the player profile. */
export function ProfileStat({ label, children, tone = '' }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1 text-sm">
      <span className="text-slate-400">{label}</span>
      <span className={`text-right font-semibold ${tone}`}>{children}</span>
    </div>
  );
}

export const TRANSFER_STATUS_OPTIONS = [
  ['none', 'Available', 'Clubs may bid as normal.'],
  ['listed', 'Transfer listed', 'Clubs are told he is for sale: more bids, at lower fees.'],
  ['untouchable', 'Untouchable', 'No club will bid for him.'],
];

export function PlayerProfileModal({ state, playerId, dispatch, ui, onClose }) {
  const [loanPicker, setLoanPicker] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [ptab, setPtab] = useState('Profile');
  const p = state.players[playerId];
  if (!p) {
    return <Modal title="Player" onClose={onClose}><p className="text-sm text-slate-400">This player has retired or is no longer in the game.</p></Modal>;
  }
  const known = isKnown(state, p);
  const kn = knowledgeOf(state, p); // 2.25
  const own = p.clubId === state.userClubId;
  const club = p.clubId ? state.clubs[p.clubId] : null;
  const current = {
    season: state.calendar.season, short: loanClubFor(state, p, club).short, club: loanClubFor(state, p, club).name, division: loanClubFor(state, p, club).division || 1,
    apps: p.stats.apps, goals: p.stats.goals, assists: p.stats.assists, cupGoals: p.stats.cupGoals || 0, motm: p.stats.motm || 0,
    avgRating: p.ratingCount ? p.avgRating : 0, ovr: p.ovr, current: true, min: p.stats.min || 0, xg: p.stats.xg || 0, xa: p.stats.xa || 0,
  };
  const rows = [...(p.career || []), current];
  const totals = rows.reduce((t, r) => ({ apps: t.apps + r.apps, goals: t.goals + r.goals + (r.cupGoals || 0), motm: t.motm + (r.motm || 0) }), { apps: 0, goals: 0, motm: 0 });
  const chart = rows.map((r) => r.ovr);
  const lo = Math.min(...chart) - 2;
  const hi = Math.max(...chart, p.potential) + 2;
  const W = 300;
  const H = 70;
  const pt = (v, i) => `${chart.length === 1 ? W / 2 : (i / (chart.length - 1)) * (W - 20) + 10},${H - 8 - ((v - lo) / Math.max(1, hi - lo)) * (H - 16)}`;
  const shortlisted = state.scouting.shortlist.includes(p.id);
  const loanClub = p.loan ? state.clubs[p.loan.toClubId] : null;
  const loanCheck = own && !p.loan ? loanEligibility(state, p) : { ok: false, reason: '' };
  const canOfferLoan = own && !p.loan && p.age <= CONFIG.LOAN.MAX_AGE;
  const destinations = loanPicker && loanCheck.ok ? loanDestinations(state, p) : [];
  const squadFull = getUserClub(state).playerIds.length >= CONFIG.MAX_SQUAD;
  const listed = state.market.listings.some((l) => l.playerId === p.id);
  const canBid = !own && (p.clubId || listed) && !p.loan && ui.openDeal;
  const best = bestRoleFor(p);
  const status = p.transferStatus || 'none';
  const expires = p.clubId ? state.calendar.season + Math.max(0, p.contractYears - 1) : null;
  const goalsAll = p.stats.goals + (p.stats.cupGoals || 0);
  // Players to compare against: the same unit first, from your squad and your shortlist.
  const compareWith = [...getSquad(state, state.userClubId), ...state.scouting.shortlist.map((id) => state.players[id]).filter(Boolean)]
    .filter((q, i, arr) => q.id !== p.id && arr.findIndex((x) => x.id === q.id) === i)
    .sort((a, b) => (b.position === p.position) - (a.position === p.position) || (b.dpos === p.dpos) - (a.dpos === p.dpos) || b.ovr - a.ovr);
  const tierTone = p.contractYears <= 1 && p.clubId ? 'text-amber-300' : '';

  return (
    <Modal title="Player profile" onClose={onClose} wide="xl">
      <div className="space-y-4">
        {/* ---- header ---- */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 p-3" style={club ? { background: `linear-gradient(100deg, ${club.primary}33, transparent 60%)` } : undefined}>
          <Face p={p} club={club} className="h-16 w-16 ring-2 ring-white/10"><span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-lg font-black shadow-lg" style={club ? { backgroundColor: club.primary, color: club.secondary } : { backgroundColor: '#334155', color: '#e2e8f0' }}>{p.number || '—'}</span></Face>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xl font-bold">
              {p.name}
              {p.homegrown && <span className="rounded bg-teal-500/20 px-1.5 text-[11px] font-bold text-teal-300">HOMEGROWN</span>}
              {own && status === 'listed' && <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 text-[11px] font-bold text-amber-300"><Tag className="h-3 w-3" />LISTED</span>}
              {own && status === 'untouchable' && <span className="inline-flex items-center gap-0.5 rounded bg-violet-500/20 px-1.5 text-[11px] font-bold text-violet-300"><Lock className="h-3 w-3" />UNTOUCHABLE</span>}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300">
              {p.nation && NATIONS[p.nation] && <span className="inline-flex items-center gap-1"><NationTag code={p.nation} />{NATIONS[p.nation].name}</span>}
              <span>{p.dpos && DPOS[p.dpos] ? DPOS[p.dpos].name : posName(p)}{p.dalt && p.dalt.length ? ` (also ${p.dalt.map(dposLabel).join(', ')})` : ''}</span>
              <span>· Age {p.age}</span>
              <span>· {club ? `${club.name} (${DIVISION_NAMES[club.division || 1]})` : 'Free agent'}{loanClub ? ` · on loan at ${loanClub.name}` : ''}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div className="text-center">
              <div className="mb-0.5 text-[10px] uppercase tracking-wider text-slate-400">Ability · Potential</div>
              <PlayerStars state={state} p={p} ui={{ prefs: { ratingStyle: 'stars' } }} size="h-5 w-5" />
              <div className="mt-0.5 flex justify-center gap-1.5 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1">OVR <RatingCell player={p} field="ovr" known={known} k={kn} /></span>
                <span className="inline-flex items-center gap-1">POT <RatingCell player={p} field="potential" known={known} k={kn} /></span>
              </div>
            </div>
            {known && (
              <div className="text-center">
                <div className="mb-0.5 text-[10px] uppercase tracking-wider text-slate-400">Best role</div>
                <SuitabilityRing size={40} rating={best.value} ovr={p.ovr} title={`${ROLES[best.roleId].name}: ${Math.round(best.value)}`} />
                <div className="text-[10px] font-bold text-slate-300">{ROLE_META[best.roleId].abbr}</div>
              </div>
            )}
          </div>
        </div>

        {!own && <ScoutKnowledgeBar state={state} p={p} k={kn} dispatch={dispatch} ui={ui} />}

        {/* ---- action bar ---- */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2">
          <Btn size="sm" variant={comparing ? 'primary' : 'default'} onClick={() => setComparing((c) => !c)} disabled={!compareWith.length} title={compareWith.length ? 'Compare attributes side by side' : 'Nobody to compare with yet'}>
            <GitCompare className="h-4 w-4" /> Compare
          </Btn>
          <Btn size="sm" variant={(state.scouting.compare || []).includes(p.id) ? 'primary' : 'default'} onClick={() => dispatch({ type: 'COMPARE_TOGGLE', payload: { playerId: p.id } })} disabled={!(state.scouting.compare || []).includes(p.id) && (state.scouting.compare || []).length >= 4} title="Add to the comparison tray (up to 4 players)">
            {(state.scouting.compare || []).includes(p.id) ? 'In comparison' : '+ Comparison'}
          </Btn>
          {own ? (
            <>
              <Btn size="sm" variant={p.contract.status !== 'content' ? 'warn' : 'primary'} onClick={() => { onClose(); ui.openNegotiation(p.id); }}><FileSignature className="h-4 w-4" /> Offer contract</Btn>
              {ui.openTalk && <Btn size="sm" onClick={() => { onClose(); ui.openTalk(p.id); }}><MessageSquare className="h-4 w-4" /> Talk</Btn>}
            </>
          ) : p.loanIn ? (
            <span className="flex flex-wrap items-center gap-2 rounded-lg bg-sky-400/10 px-2.5 py-1 text-xs text-sky-200 ring-1 ring-inset ring-sky-400/20" data-testid="loan-in-banner">
              On loan from {state.clubs[p.loanIn.fromClubId] ? state.clubs[p.loanIn.fromClubId].name : 'his club'}
              {p.loanIn.terms.option && <Btn size="sm" onClick={() => dispatch({ type: 'EXERCISE_OPTION', payload: { playerId: p.id } })}>Buy for {formatMoney(p.loanIn.terms.optionFee)}</Btn>}
            </span>
          ) : canBid ? (
            <Btn size="sm" variant="primary" onClick={() => { onClose(); ui.openDeal(p.id); }}><Handshake className="h-4 w-4" /> {negotiationFor(state, p.id) ? 'Continue talks' : p.clubId ? 'Make transfer offer' : 'Offer contract'}</Btn>
          ) : null}
          {!own && p.clubId && !p.loan && !p.loanIn && ui.openLoan ? (
            <Btn size="sm" onClick={() => { onClose(); ui.openLoan({ playerId: p.id, dir: 'in' }); }}><Repeat className="h-4 w-4" /> Ask about a loan</Btn>
          ) : null}
          {own && status === 'listed' && <AskingPriceBox key={p.askingPrice || 0} p={p} dispatch={dispatch} ui={ui} />}
          {own ? (
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-400">Transfer status</span>
              <div className="flex overflow-hidden rounded-md border border-slate-700" role="group" aria-label="Transfer status">
                {TRANSFER_STATUS_OPTIONS.map(([val, label, hint]) => (
                  <button key={val} type="button" title={hint} disabled={!!p.loan}
                    onClick={() => { dispatch({ type: 'SET_TRANSFER_STATUS', payload: { playerId: p.id, status: val } }); ui.notify(`${p.name}: ${label.toLowerCase()}.`); }}
                    className={`px-2 py-1 text-xs font-medium disabled:opacity-40 ${status === val ? (val === 'listed' ? 'bg-amber-500 text-slate-950' : val === 'untouchable' ? 'bg-violet-500 text-white' : 'bg-slate-600 text-white') : 'text-slate-300 hover:bg-slate-800'}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <Btn size="sm" onClick={() => {
              dispatch({ type: shortlisted ? 'SHORTLIST_REMOVE' : 'SHORTLIST_ADD', payload: { playerId: p.id } });
              ui.notify(shortlisted ? `${p.name} removed from your shortlist.` : `${p.name} added to your shortlist.`);
            }}>
              <BookmarkPlus className="h-4 w-4" /> {shortlisted ? 'Remove from shortlist' : 'Add to shortlist'}
            </Btn>
          )}
          {canOfferLoan && !loanPicker && (
            <Btn size="sm" onClick={() => setLoanPicker(true)} title={loanCheck.ok ? 'Send him out for regular games' : loanCheck.reason}><Plane className="h-4 w-4" /> Loan out</Btn>
          )}
          <Btn size="sm" variant="ghost" className="ml-auto" onClick={onClose}>Close</Btn>
        </div>

        {comparing && <ComparePanel state={state} p={p} others={compareWith} onClose={() => setComparing(false)} />}

        {loanClub && (() => {
          const x = loanSummary(state, p);
          return (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-sm">
              <Plane className="h-5 w-5 shrink-0 text-sky-300" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-sky-100">On loan at {loanClub.name} ({DIVISION_NAMES[loanClub.division || 1]}) until the end of the season</div>
                <div className="text-xs text-sky-200/80">{x.apps} apps · {x.goals} goals{p.ratingCount ? ` · avg ${p.avgRating.toFixed(2)}` : ''} · OVR {p.loan.startOvr} → {p.ovr}{x.ovrChange > 0 ? ` (+${x.ovrChange})` : ''}</div>
              </div>
              {own && <Btn disabled={squadFull} title={squadFull ? `Squad is full (${CONFIG.MAX_SQUAD})` : ''} onClick={() => { dispatch({ type: 'RECALL_LOAN', payload: { playerId: p.id } }); ui.notify(`${p.name} recalled from ${loanClub.name}.`); }}><RotateCcw className="h-4 w-4" /> Recall</Btn>}
            </div>
          );
        })()}

        {loanPicker && (
          <div className="rounded-lg border border-slate-700 bg-slate-950/60 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">Loan {p.name} out until the end of the season</span>
              <button type="button" className="text-xs text-slate-400 hover:text-slate-200" onClick={() => setLoanPicker(false)}>Cancel</button>
            </div>
            {!loanCheck.ok ? <p className="text-sm text-amber-300">{loanCheck.reason}</p> : destinations.length === 0 ? (
              <p className="text-sm text-slate-400">No club would start him right now, so a loan wouldn't get him games. Try again once he has improved.</p>
            ) : (
              <>
                <p className="mb-2 text-xs text-slate-400">These clubs will play him regularly. Pick one to agree terms: their share of his wages, a fee, a playing-time promise, a recall clause and an option to buy.</p>
                <ul className="space-y-1.5">
                  {destinations.map((x) => (
                    <li key={x.clubId}>
                      <button type="button" onClick={() => { setLoanPicker(false); onClose(); ui.openLoan({ playerId: p.id, dir: 'out', clubId: x.clubId }); }}
                        className="flex w-full items-center gap-2 rounded-lg border border-slate-800 px-3 py-2 text-left text-sm hover:border-emerald-500/60 hover:bg-slate-800/60">
                        <ClubDot color={x.primary} club={x} />
                        <span className="min-w-0 flex-1 truncate text-slate-100">{x.name} <span className="text-xs text-slate-500">· {DIVISION_NAMES[x.division]}</span></span>
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-bold text-emerald-300">Would start</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        <div className="flex gap-1 border-b border-white/10">
          {['Profile', 'Analysis', 'Stats', 'Career'].map((x) => (
            <button key={x} type="button" onClick={() => setPtab(x)}
              className={`-mb-px border-b-2 px-3 py-2 text-[13px] transition ${ptab === x ? 'border-fuchsia-400 font-semibold text-white' : 'border-transparent text-slate-400 hover:text-white'}`}>{x}</button>
          ))}
        </div>
        {ptab === 'Analysis' && <PlayerAnalysis state={state} p={p} ui={ui} />}
        {ptab === 'Stats' && <PlayerStatsTab state={state} p={p} />}
        {ptab === 'Profile' && (<>
        {/* ---- attributes + positions ---- */}
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
          <div className="space-y-4">
            <AttributesPanel p={p} known={known} k={kn} />
            <RoleSuitabilityList p={p} known={known} />
          </div>
          <div className="space-y-4">
            <PositionMap p={p} />
            {p.position !== 'GK' && <StyleFitCard state={state} p={p} />}
            {p.clubId === state.userClubId && <PartnershipsList state={state} p={p} ui={ui} />}
          </div>
        </div>

        {/* ---- contract · season · profile ---- */}
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400"><FileSignature className="h-3.5 w-3.5" /> Contract</div>
            <ProfileStat label="Wage">{p.clubId ? `${formatMoney(p.wage)}/wk` : '—'}</ProfileStat>
            <ProfileStat label="Expires" tone={tierTone}>{expires ? `End of S${expires} (${p.contractYears} yr)` : '—'}</ProfileStat>
            <ProfileStat label="Value">{formatMoney(p.value)}</ProfileStat>
            {own && <ProfileStat label="Squad role">{p.squadRole && p.squadRole !== 'Auto' ? `${p.squadRole} (promised)` : clubRoles(state, p.clubId)[p.id] || '—'}</ProfileStat>}
            {own && CONTRACT_STATUS_BADGE[p.contract.status] && <ProfileStat label="Status"><span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${CONTRACT_STATUS_BADGE[p.contract.status][0]}`}>{CONTRACT_STATUS_BADGE[p.contract.status][1]}</span></ProfileStat>}
            {!own && <ProfileStat label="Asking price">{p.clubId || listed ? formatMoney(askingPriceFor(state, p)) : '—'}</ProfileStat>}
            {p.sellOn && state.clubs[p.sellOn.clubId] && <ProfileStat label="Sell-on">{p.sellOn.pct}% to {state.clubs[p.sellOn.clubId].short}</ProfileStat>}
            {(p.addOns || []).map((a, k) => <ProfileStat key={k} label="Add-on">{formatMoney(a.amount)} after {a.apps} apps ({p.clubApps || 0}/{a.apps})</ProfileStat>)}
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400"><Activity className="h-3.5 w-3.5" /> Season {state.calendar.season}</div>
            <ProfileStat label="Appearances">{p.stats.apps}</ProfileStat>
            <ProfileStat label="Goals">{p.stats.goals}{p.stats.cupGoals ? ` (+${p.stats.cupGoals} cup)` : ''}</ProfileStat>
            <ProfileStat label="Assists">{p.stats.assists}</ProfileStat>
            <ProfileStat label="Goals per game">{p.stats.apps ? (goalsAll / p.stats.apps).toFixed(2) : '—'}</ProfileStat>
            <ProfileStat label="Shots · xG">{p.stats.sh || 0} · {(p.stats.xg || 0).toFixed(2)}</ProfileStat>
            {(p.stats.sh || 0) >= 5 && (() => {
              const diff = goalsAll - (p.stats.xg || 0);
              return <ProfileStat label="Finishing vs xG" tone={diff >= 1 ? 'text-emerald-300' : diff <= -1 ? 'text-rose-300' : ''}>{diff >= 0 ? '+' : ''}{diff.toFixed(2)} {diff >= 1 ? '(clinical)' : diff <= -1 ? '(wasteful)' : '(as expected)'}</ProfileStat>;
            })()}
            <ProfileStat label="Player of the match">{p.stats.motm || 0}</ProfileStat>
            <ProfileStat label="Average rating"><MatchRating value={p.ratingCount ? p.avgRating : 0} /></ProfileStat>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400"><Users className="h-3.5 w-3.5" /> Profile</div>
            <ProfileStat label="Personality"><span title={PERSONALITY_TEXT[personalityLabel(p)]}>{known || own || kn >= 75 ? personalityLabel(p) : 'Unknown'}</span></ProfileStat>
            {own && <ProfileStat label="Morale"><MoraleBadge value={p.morale} /></ProfileStat>}
            {own && <ProfileStat label="Fitness"><FitnessBar value={p.fitness} /></ProfileStat>}
            {p.clubId && <ProfileStat label="Match sharpness"><span className="inline-flex items-center gap-1.5"><SharpnessBadge value={sharpOf(p)} /><span className={sharpTier(sharpOf(p))[2]}>{sharpTier(sharpOf(p))[0]} ({Math.round(sharpOf(p))}%)</span></span></ProfileStat>}
            <ProfileStat label="International">{p.caps || 0} caps · {p.intGoals || 0} goals</ProfileStat>
            <ProfileStat label="Career">{totals.apps} apps · {totals.goals} goals</ProfileStat>
            {(known || own) && <p className="mt-1 text-[11px] leading-snug text-slate-500">{PERSONALITY_TEXT[personalityLabel(p)]}</p>}
          </div>
        </div>

        </>)}
        {ptab === 'Career' && (<>
        <CareerArc state={state} p={p} revealed={own || kn >= 75} />
        {/* ---- history ---- */}
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Overall rating by season</div>
            {known ? (
              <svg viewBox={`0 0 ${W} ${H}`} className="h-20 w-full rounded-lg border border-slate-800 bg-slate-950/50">
                <line x1="10" x2={W - 10} y1={H - 8 - ((p.potential - lo) / Math.max(1, hi - lo)) * (H - 16)} y2={H - 8 - ((p.potential - lo) / Math.max(1, hi - lo)) * (H - 16)} stroke="#475569" strokeDasharray="4 4" />
                {chart.length > 1 && <polyline points={chart.map(pt).join(' ')} fill="none" stroke="#34d399" strokeWidth="2.5" />}
                {chart.map((v, i) => {
                  const [x, y] = pt(v, i).split(',').map(Number);
                  return <g key={i}><circle cx={x} cy={y} r="3.5" fill="#34d399" /><text x={x} y={y - 7} textAnchor="middle" fontSize="10" fill="#e2e8f0">{v}</text></g>;
                })}
              </svg>
            ) : <p className="rounded-lg border border-dashed border-slate-700 p-3 text-xs text-slate-400">Scout this player to see his exact rating history.</p>}
            <p className="mt-1 text-[11px] text-slate-500">{known ? `Dashed line = potential (${p.potential}).` : ''}</p>
          </div>
          <div>
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Recent form</div>
            <div className="flex flex-wrap gap-1">
              {(p.form || []).length ? p.form.map((r, k) => <span key={k} className={`rounded px-1.5 py-0.5 text-xs font-bold tabular-nums ${matchRatingTone(r)}`}>{r.toFixed(1)}</span>) : <span className="text-sm text-slate-500">No recent matches.</span>}
            </div>
            <div className="mb-1.5 mt-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Honours</div>
            {(p.honours || []).length ? (
              <ul className="space-y-1 text-sm">{p.honours.map((h, k) => <li key={k} className="flex items-start gap-1.5"><Trophy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />{h}</li>)}</ul>
            ) : <p className="text-sm text-slate-500">No trophies yet.</p>}
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Career</div>
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-400">
                  {['Season', 'Club', 'Apps', 'Min', 'Goals', 'xG', 'Assists', 'xA', 'Cup G', 'Avg', 'OVR'].map((h) => <th key={h} className={`px-2 py-1.5 font-semibold ${['Min', 'xG', 'xA'].includes(h) ? 'hidden sm:table-cell' : ''}`}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.slice().reverse().map((r) => (
                  <tr key={`${r.season}-${r.short}`} className={`border-b border-slate-800/60 ${r.current ? 'bg-emerald-500/5' : ''}`}>
                    <td className="px-2 py-1.5 tabular-nums text-slate-400">S{r.season}{r.current ? ' (now)' : ''}</td>
                    <td className="px-2 py-1.5">{r.short}{r.division && r.division !== 1 ? <span className="ml-1 text-[10px] text-slate-500">{divShort(r.division)}</span> : null}{r.loan || (r.current && p.loan) ? <span className="ml-1 text-[10px] text-sky-300">loan</span> : null}</td>
                    <td className="px-2 py-1.5 tabular-nums">{r.apps}</td>
                    <td className="hidden px-2 py-1.5 tabular-nums text-slate-400 sm:table-cell">{r.min !== undefined ? r.min : '–'}</td>
                    <td className="px-2 py-1.5 tabular-nums">{r.goals}</td>
                    <td className="hidden px-2 py-1.5 tabular-nums text-slate-400 sm:table-cell">{r.xg !== undefined ? Number(r.xg).toFixed(1) : '–'}</td>
                    <td className="px-2 py-1.5 tabular-nums">{r.assists}</td>
                    <td className="hidden px-2 py-1.5 tabular-nums text-slate-400 sm:table-cell">{r.xa !== undefined ? Number(r.xa).toFixed(1) : '–'}</td>
                    <td className="px-2 py-1.5 tabular-nums">{r.cupGoals || 0}</td>
                    <td className="px-2 py-1.5"><MatchRating value={r.avgRating} /></td>
                    <td className="px-2 py-1.5 tabular-nums">{known ? r.ovr : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {(p.transfers || []).length > 0 && (
          <div>
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Transfer history</div>
            <ul className="space-y-1 text-sm">
              {p.transfers.slice().reverse().map((t, k) => (
                <li key={k} className="flex flex-wrap items-center gap-2">
                  <span className="text-xs tabular-nums text-slate-500">S{t.season}</span>
                  <span>{t.from}</span><ChevronRight className="h-3.5 w-3.5 text-slate-500" /><span className="font-medium">{t.to}</span>
                  <span className="ml-auto text-xs tabular-nums text-slate-400">{t.loan ? 'Loan' : t.swap ? 'Swap' : t.fee ? formatMoney(t.fee) : 'Free'}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        </>)}
      </div>
    </Modal>
  );
}

export function PressConferenceModal({ state, dispatch, ui }) {
  const pend = state.press.pending;
  const fixture = allFixtures(state).find((f) => f.id === pend.fixtureId);
  const opp = fixture ? state.clubs[fixture.homeId === state.userClubId ? fixture.awayId : fixture.homeId] : null;
  const answered = pend.questions.filter((q) => q.answered).length;
  const done = answered === pend.questions.length;
  const [mood, moodTone] = boardMood(state.board.confidence);
  const close = (skipped) => {
    dispatch({ type: 'CLOSE_PRESS', payload: { skipped } });
    if (pend.phase === 'pre') ui.openPreMatch();
  };
  return (
    <Modal title={pend.phase === 'pre' ? `Pre-match press conference${opp ? ` · vs ${opp.name}` : ''}` : `Post-match press conference${opp ? ` · ${opp.name}` : ''}`} onClose={() => close(!done)}>
      <div className="space-y-4">
        <p className="text-xs text-slate-400">Your answers affect squad morale, individual players, the fans and the board. Board confidence: <span className={`font-semibold ${moodTone}`}>{mood} ({state.board.confidence}/100)</span></p>
        {pend.questions.map((q) => (
          <div key={q.id} className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
            {q.reporter && (
              <p className="mb-1 flex items-center gap-1.5 pl-6 text-[11px] text-slate-400">
                <span className="font-semibold text-slate-300">{q.reporter.name}</span>
                <span>·</span>
                <span>{q.reporter.outlet}</span>
                {q.followUp && <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">Follow-up</span>}
              </p>
            )}
            <p className="flex gap-2 text-sm font-medium text-slate-100"><Mic className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />{q.text}</p>
            <div className="mt-2 space-y-1.5">
              {q.answers.map((a) => {
                const chosen = q.answered === a.id;
                return (
                  <button key={a.id} type="button" disabled={!!q.answered}
                    onClick={() => dispatch({ type: 'ANSWER_PRESS', payload: { questionId: q.id, answerId: a.id } })}
                    className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition ${chosen ? 'border-emerald-500 bg-emerald-500/10' : q.answered ? 'border-slate-800 opacity-40' : 'border-slate-700 hover:border-emerald-500/60 hover:bg-slate-800/60'}`}>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-300">{a.tone}</span>
                      <span className="text-slate-100">{a.label}</span>
                    </span>
                    <span className="mt-1 block text-[11px] text-slate-500">{a.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <div className="flex flex-wrap justify-end gap-2">
          {done ? (
            <Btn variant="primary" onClick={() => close(false)}><Check className="h-4 w-4" /> {pend.phase === 'pre' ? 'Back to matchday' : 'Done'}</Btn>
          ) : (
            <Btn variant="ghost" onClick={() => close(true)}>{pend.phase === 'post' && answered === 0 ? 'Skip (the board will notice)' : 'Leave'}</Btn>
          )}
        </div>
      </div>
    </Modal>
  );
}

export const CATEGORY_ICON = { achievement: Award, match: Trophy, medical: HeartPulse, transfer: ArrowLeftRight, board: Shield, general: Mail, academy: GraduationCap, scouting: Telescope, training: Dumbbell, contract: FileSignature, news: Newspaper, cup: Medal, facilities: Building2, press: Mic };

export const matchRatingTone = (r) => (r >= 8 ? 'bg-emerald-500 text-slate-950'
  : r >= 7 ? 'bg-lime-400 text-slate-950'
    : r >= 6 ? 'bg-slate-600 text-slate-100'
      : r >= 5 ? 'bg-orange-500 text-slate-950'
        : 'bg-rose-600 text-white');

/** Match rating on the 1.0–10.0 scale. Pass 0/undefined to show a dash. */
export function MatchRating({ value, motm = false }) {
  if (!value) return <span className="text-xs text-slate-600">—</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`inline-flex min-w-[2.2rem] justify-center rounded px-1.5 py-0.5 text-xs font-bold tabular-nums ${matchRatingTone(value)}`}>{value.toFixed(1)}</span>
      {motm && <span title="Man of the Match" className="inline-flex items-center gap-0.5 rounded bg-amber-400 px-1 py-0.5 text-[10px] font-black text-slate-950"><Award className="h-3 w-3" />MOTM</span>}
    </span>
  );
}

export function RatingCell({ player, field, known, k = 0 }) {
  if (known) return <RatingBadge value={player[field]} />;
  const [lo, hi] = estimateRange(player, field, k);
  return (
    <span title={`Estimate (we know ${k}% about him): scout him to narrow it down`}
      className="inline-flex justify-center rounded border border-dashed border-slate-600 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-slate-300">
      ~{lo}–{hi}
    </span>
  );
}


/** 2.25: how much we know about a player, and a button to send a scout. */
function ScoutKnowledgeBar({ state, p, k, dispatch, ui }) {
  const sc = state.scouting;
  const busy = new Set(sc.activeAssignments.map((a) => a.scoutId));
  const onHim = sc.activeAssignments.find((a) => a.playerId === p.id);
  const idle = sc.scouts.filter((x) => !busy.has(x.id)).map((x) => scoutMeta(state, x));
  const [pick, setPick] = useState('');
  const scout = idle.find((x) => x.id === pick) || idle[0];
  const fit = scout ? scoutFit(state, scout, p) : null;
  const tone = k >= 100 ? 'bg-emerald-400' : k >= 60 ? 'bg-sky-400' : k >= 25 ? 'bg-amber-400' : 'bg-slate-500';
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2" data-testid="knowledge-bar">
      <div className="min-w-[180px] flex-1">
        <div className="flex items-center justify-between text-[11px]"><span className="uppercase tracking-wider text-slate-400">What we know</span><span className="font-semibold text-slate-200">{k}% · {knowledgeLabel(k)}</span></div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className={`h-full ${tone}`} style={{ width: `${k}%` }} /></div>
        <div className="mt-1 text-[10.5px] text-slate-500">{k >= 100 ? 'Every rating and attribute is exact.' : `Ranges narrow as we learn more. Attributes show from ${KNOW.ATTRS_AT}%, personality from 75%.`}</div>
      </div>
      {k < 100 && (onHim
        ? <span className="text-[12px] text-sky-300">{(sc.scouts.find((x) => x.id === onHim.scoutId) || {}).name} is watching him: report in {Math.max(0, onHim.endDay - state.calendar.day)} days</span>
        : idle.length === 0 ? <span className="text-[12px] text-slate-500">All scouts are busy.</span> : (
          <span className="flex flex-wrap items-center gap-1.5">
            {idle.length > 1 && (
              <select value={scout.id} onChange={(e) => setPick(e.target.value)} className="rounded-md bg-black/30 px-2 py-1 text-[12px] text-white ring-1 ring-inset ring-white/10">
                {idle.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.spec})</option>)}
              </select>
            )}
            <Btn size="sm" variant="primary" onClick={() => { dispatch({ type: 'ASSIGN_SCOUT', payload: { scoutId: scout.id, playerId: p.id } }); ui.notify(`${scout.name} will report on ${p.name} in ${singleDays(state, scout, p)} ${pl(singleDays(state, scout, p), 'days')}.`, 'success'); }}>
              <Telescope className="h-4 w-4" /> Scout him ({singleDays(state, scout, p)} days)
            </Btn>
            {fit && !fit.home && <span className="text-[11px] text-amber-300">Outside {scout.name.split(' ')[0]}'s region: slower, less sure</span>}
          </span>
        ))}
    </div>
  );
}
