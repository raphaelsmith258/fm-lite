// FM-Lite · ui/shell/App.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import Welcome3 from '../front/Welcome3.jsx';
import WhatsNew from '../front/WhatsNew.jsx';
import { setMoneyScale } from '../../game/moneyScale.js';
import { setAttrScale } from '../attrDisplay.js';
import { Crest, loadGraphics } from '../graphics.jsx';
import { knowledgeOf } from '../../game/systems/knowledge.js';
import { Activity, ArrowLeftRight, Handshake, ArrowUpRight, BookmarkPlus, Building2, Calendar, Check, ChevronLeft, ChevronRight, ChevronsDown, ClipboardList, Dumbbell, FileSignature, Flag, Gauge, Globe, GraduationCap, HeartPulse, Home, Landmark, Mail, MailOpen, Medal, MessageSquare, Play, PlusCircle, Repeat, Search, Shield, Stethoscope, Telescope, Timer, Trophy, UserCog, Users, Wallet, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { runAutosaves } from '../../game/autosaves.js';
import { TransferCentreTab } from '../screens/TransferCentre.jsx';
import { FinancesTab } from '../screens/Finances.jsx';
import { BoardTab } from '../screens/Board.jsx';
import { SupportersTab } from '../screens/Supporters.jsx';
import { ManagerTab } from '../screens/Manager.jsx';
import { SearchTab } from '../screens/Search.jsx';
import { ReviewTab, SeasonReviewModal } from '../screens/Review.jsx';
import { DataHubTab } from '../screens/DataHub.jsx';
import { SocialTab } from '../screens/Social.jsx';
import { KitsTab } from '../screens/Kits.jsx';
import { MomentsHost } from '../moments/MomentsHost.jsx';
import { TitleScreen } from '../front/TitleScreen.jsx';
import { AchievementPopup } from '../front/AchievementPopup.jsx';
import { TrophiesTab } from '../screens/Trophies.jsx';
import { IdentityTab } from '../screens/Identity.jsx';
import { TutorialHost } from '../tutorial/Tutorial.jsx';
import { CompsTab } from '../screens/Comps.jsx';
import { ContinentalTab } from '../screens/Continental.jsx';
import { CompareTray } from '../panels/Compare.jsx';
import { PersonalTermsModal } from '../panels/PersonalTerms.jsx';
import { SaleCounterModal } from '../panels/Sales.jsx';
import { LoanModal } from '../panels/Loans.jsx';
import { TalkModal } from '../panels/Talks.jsx';
import { BACKGROUND_ACTIONS, runInBackground } from './simClient.js';
import { LeagueDetailModal } from '../panels/LeagueDetail.jsx';
import { StaffProfileModal, StaffStars } from '../panels/Staff.jsx';
import { roleRating, staffInRole } from '../../game/systems/staff.js';
import { CONFIG, DIVISION_NAMES, FORMATIONS, applySeasonCalendar, isTransferWindow, nextWindowStart, planSchedule, posName } from '../../game/config.js';
import { AI, createMatch, setMatchTactics, tidyUserLineup } from '../../game/engine/match.js';
import { DEFAULT_INSTR, DPOS, ROLES, dposFamiliarity, instrOf, likelyXI, predictAiPlan, slotDpos, slotRatingFor, slotRole } from '../../game/engine/tactics.js';
import { boardExpectation } from '../../game/factories.js';
import { Persistence, useCloudSave } from '../../game/persistence.js';
import { listAutosaves, loadAutosave } from '../../game/autosaves.js';
import { prematchChecks } from '../match/prematchChecks.js';
import { gameReducer } from '../../game/reducer.js';
import { allFixtures, computeTable, cupActive, cupTies, estimateRange, fixtureLabel, getNextUserFixture, getRecentResults, getSquad, getTodayUserFixture, getUserClub, getWageBill, involves, isKnown, isSeasonOver, resultLetter, cupName } from '../../game/selectors.js';
import { squadReportFor } from '../../game/squadReport.js';
import { boardMood } from '../../game/systems/competitions.js';
import { ACH, DEADLINE_CLOSE } from '../../game/systems/fun.js';
import { clamp, formatMoney, gameDate, ordinal, produce, shortName } from '../../game/utils.js';
import { MatchScreen, PreMatchModal, oppositionTips } from '../match/Match.jsx';
import { matchVenue } from '../match/venue.js';
import { broadcastInfo } from '../match/broadcast.js';
import { matchStakes } from '../moments/moments.js';
import { EditorModal, NationTag } from '../panels/Editor.jsx';
import { AwardsCeremonyModal, ClubTab, DeadlineDayModal, DealModal, InternationalsTab, MatchRating, PlayerProfileModal, PressConferenceModal, SackedModal, Stars } from '../panels/Features.jsx';
import { Btn, CloudConflictModal, ClubDot, Modal, PlayerStars, PosBadge, Segmented, SuitabilityRing, TabErrorBoundary, Toast, bestRoleFor, hashStr, starReference, useMediaQuery } from '../primitives.jsx';
import { AcademyTab } from '../screens/Academy.jsx';
import { CupTab, FacilitiesTab, TransfersTab } from '../screens/Club.jsx';
import { ClubBadge, HomeTab, INBOX_FILTERS, INBOX_GROUPS, MessageDetail, NegotiationModal, inboxCat } from '../screens/Home.jsx';
import { LeagueTab } from '../screens/League.jsx';
import { NewGameScreen } from '../screens/NewGame.jsx';
import { SquadTab } from '../screens/Squad.jsx';
import { TacticsTab } from '../screens/Tactics.jsx';
import { TrainingTab } from '../screens/Training.jsx';
import { BOOKMARK_TARGETS, BookmarksStrip, ClubQuickView, DENSITY_CSS, GameMenu, GlobalSearch, TopBar, importSaveFile, makeSaveActions, useUiPrefs } from './TopBar.jsx';



/* ---------- tab registry & app shell ---------- */

export const MOBILE_MAIN_TABS = ['home', 'squad', 'tactics', 'league'];

export function MobileNav({ tab, setTab, unread }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const main = MOBILE_MAIN_TABS.map((id) => TABS.find((t) => t.id === id)).filter(Boolean);
  const more = TABS.filter((t) => !MOBILE_MAIN_TABS.includes(t.id));
  const moreActive = more.some((t) => t.id === tab);
  const item = (active) => `flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-medium ${active ? 'text-emerald-300' : 'text-slate-400'}`;
  return (
    <>
      {moreOpen && (
        <div className="fixed inset-0 z-40 bg-slate-950/70 md:hidden" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-slate-700 bg-slate-900 p-3 pb-[calc(4.5rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="grid grid-cols-3 gap-2">
              {more.map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" onClick={() => { setTab(id); setMoreOpen(false); }}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border p-3 text-xs font-medium ${tab === id ? 'border-emerald-500 bg-emerald-500/10 text-emerald-300' : 'border-slate-800 bg-slate-950/60 text-slate-200'}`}>
                  <Icon className="h-5 w-5" />{label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-slate-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <div className="flex">
          {main.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" onClick={() => { setTab(id); setMoreOpen(false); }} className={item(tab === id)}>
              <span className="relative">
                <Icon className="h-5 w-5" />
                {id === 'home' && unread > 0 && <span className="absolute -right-2.5 -top-1.5 rounded-full bg-emerald-500 px-1 text-[9px] font-bold text-slate-950">{unread}</span>}
              </span>
              {label}
            </button>
          ))}
          <button type="button" onClick={() => setMoreOpen((o) => !o)} className={item(moreActive || moreOpen)}>
            <PlusCircle className="h-5 w-5" />More
          </button>
        </div>
      </nav>
    </>
  );
}

/* ---------- FM27-style Tactical Effectiveness ----------
   A summary of four things the match engine already uses: how well the squad knows the tactic (familiarity),
   how well the players suit their roles, how happy they are, and how well you've prepared for the next opponent.
   It doesn't change results by itself; it shows you where your plan is weakest. */
export const TE_PARTS = [
  { key: 'understanding', label: 'Tactical Understanding', help: 'How well the squad knows this tactic. Grows with training and matches; changing formation or roles sets it back.' },
  { key: 'ability', label: 'Player Ability', help: 'How good your XI is in the roles you have asked them to play, compared with this division.' },
  { key: 'buyIn', label: 'Player Buy-In', help: 'How much the players believe in you right now: morale, results and the dressing room.' },
  { key: 'prep', label: 'Next Match Info', help: 'How many of your assistant\'s points about the next opponent you have already dealt with.' },
];
export const TE_WEIGHTS = { understanding: 0.35, ability: 0.3, buyIn: 0.2, prep: 0.15 };

export function tacticalEffectiveness(state) {
  const club = getUserClub(state);
  const t = club.tactics;
  const slots = FORMATIONS[t.formation];
  const squad = getSquad(state, club.id);
  const byId = Object.fromEntries(squad.map((p) => [p.id, p]));
  const xi = slots.map((slot, i) => ({ slot, p: byId[t.lineup[i]], i })).filter((x) => x.p);
  const understanding = clamp(Math.round(typeof t.fam === 'number' ? t.fam : 100), 0, 100);
  // ability: XI rating in their roles against the division's typical best XI
  const ratings = xi.map((x) => slotRatingFor(x.p, x.slot, slotRole(t, x.i)));
  const xiAvg = ratings.length ? ratings.reduce((a, b) => a + b, 0) / 11 : 0;
  const div = club.division || 1;
  const divClubs = Object.values(state.clubs).filter((c) => (c.division || 1) === div);
  const top11 = (c) => { const v = getSquad(state, c.id).map((p) => p.ovr).sort((a, b) => b - a).slice(0, 11); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
  const divAvg = divClubs.length ? divClubs.reduce((a, c) => a + top11(c), 0) / divClubs.length : xiAvg;
  const ability = clamp(Math.round(55 + (xiAvg - divAvg) * 4.5), 0, 100);
  const suitability = xi.length ? Math.round(100 * xi.reduce((a, x) => a + clamp(dposFamiliarity(x.p, slotDpos(x.slot)), 0, 1), 0) / xi.length) : 0;
  // buy-in: XI morale, nudged by board confidence and recent form
  const morale = xi.length ? xi.reduce((a, x) => a + x.p.morale, 0) / xi.length : 50;
  const recent = getRecentResults(state, club.id, 5);
  const form = recent.length ? recent.reduce((a, f) => a + ({ W: 1, D: 0.5, L: 0 }[resultLetter(f, club.id)] || 0), 0) / recent.length : 0.5;
  const buyIn = clamp(Math.round(morale * 0.7 + form * 20 + (state.board.confidence - 50) * 0.2), 0, 100);
  // next match info: share of the opposition points you've acted on
  let prep = 50; let tips = [];
  const next = getNextUserFixture(state);
  if (next) {
    try {
      const oppId = next.homeId === club.id ? next.awayId : next.homeId;
      const report = { ...predictAiPlan(state, oppId, next.homeId === oppId), me: { ...likelyXI(state, oppId), formation: state.clubs[oppId].tactics.formation } };
      tips = oppositionTips(state, report);
      const actionable = tips.filter((x) => x.fix || x.ok !== undefined);
      prep = actionable.length ? Math.round(35 + 65 * (actionable.filter((x) => x.ok).length / actionable.length)) : 60;
    } catch (e) { prep = 50; }
  }
  const parts = { understanding, ability, buyIn, prep };
  const total = Math.round(Object.entries(TE_WEIGHTS).reduce((a, [k, w]) => a + parts[k] * w, 0));
  const weakest = TE_PARTS.reduce((w, p) => (parts[p.key] < parts[w.key] ? p : w), TE_PARTS[0]);
  return { ...parts, total, weakest, suitability, tips, complexity: tacticalComplexity(t) };
}

/** More (and more extreme) instructions = a more complex tactic, which takes longer to learn. */
export function tacticalComplexity(t) {
  const ins = instrOf(t);
  let c = 0;
  Object.keys(DEFAULT_INSTR).forEach((k) => { if (ins[k] !== DEFAULT_INSTR[k]) c += 1; });
  if (t.mentality !== 'Balanced') c += 1;
  if (t.pressing !== 'Medium') c += 1;
  c += Object.keys(t.pi || {}).filter((k) => t.pi[k] && Object.keys(t.pi[k]).length).length * 0.5;
  return c <= 2 ? 'Low' : c <= 5 ? 'Medium' : 'High';
}

export const teTone = (v) => (v >= 75 ? 'bg-emerald-400' : v >= 55 ? 'bg-lime-400' : v >= 40 ? 'bg-amber-400' : 'bg-rose-500');
/** FM27's segmented gauge: ten bars, lit up to the value. */
export function TEGauge({ value, wide = false }) {
  const lit = Math.round(value / 10);
  return (
    <span className={`inline-flex items-end gap-[2px] ${wide ? 'h-4' : 'h-3.5'}`} title={`${value}/100`}>
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={`${wide ? 'w-[5px]' : 'w-[3px]'} rounded-sm ${i < lit ? teTone(value) : 'bg-slate-700'}`} style={{ height: `${55 + i * 5}%` }} />
      ))}
    </span>
  );
}

export function TacticalEffectivenessBar({ state, ui }) {
  const te = useMemo(() => tacticalEffectiveness(state), [state]);
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-xl border border-white/5 bg-slate-900/70">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 text-left">
        <span className="flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Effectiveness</span>
          <span className="text-lg font-black tabular-nums text-white">{te.total}</span>
          <TEGauge value={te.total} wide />
        </span>
        {TE_PARTS.map((p) => (
          <span key={p.key} className="flex items-center gap-1.5 text-[12px] text-slate-300">
            {p.label}<TEGauge value={te[p.key]} />
          </span>
        ))}
        <span className="ml-auto flex items-center gap-3 text-[12px]">
          <span className="text-slate-400">Complexity <span className={te.complexity === 'High' ? 'text-amber-300' : 'text-slate-100'}>{te.complexity}</span></span>
          <span className="text-slate-400">Weakest: <span className="font-semibold text-amber-300">{te.weakest.label}</span></span>
          <ChevronsDown className={`h-4 w-4 text-slate-500 transition ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>
      {open && (
        <div className="grid gap-3 border-t border-white/5 p-4 md:grid-cols-4">
          {TE_PARTS.map((p) => (
            <div key={p.key} className={`rounded-lg border p-3 ${p.key === te.weakest.key ? 'border-amber-500/40 bg-amber-500/5' : 'border-white/5 bg-slate-950/50'}`}>
              <div className="flex items-center justify-between gap-2"><span className="text-[13px] font-semibold text-white">{p.label}</span><span className="text-sm font-bold tabular-nums">{te[p.key]}</span></div>
              <div className="mt-1.5"><TEGauge value={te[p.key]} wide /></div>
              <p className="mt-2 text-[11.5px] leading-snug text-slate-400">{p.help}</p>
              {p.key === 'ability' && <p className="mt-1 text-[11.5px] text-slate-300">Role suitability: <span className="font-semibold">{te.suitability}%</span></p>}
              {p.key === 'prep' && te.tips.some((x) => !x.ok && x.fix) && <Btn size="sm" className="mt-2" onClick={() => ui.navigate('tactics.opposition')}><Telescope className="h-3.5 w-3.5" /> Opposition report</Btn>}
              {p.key === 'understanding' && te.understanding < 80 && <Btn size="sm" className="mt-2" onClick={() => ui.navigate('training.overview')}><Dumbbell className="h-3.5 w-3.5" /> Training</Btn>}
              {p.key === 'buyIn' && te.buyIn < 55 && <Btn size="sm" className="mt-2" onClick={() => ui.navigate('squad.dynamics')}><HeartPulse className="h-3.5 w-3.5" /> Dynamics</Btn>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/* ---------- FM27-style Tactical Tweaks (in-match) ----------
   One-click touchline changes. Each tweak changes a few instructions; turning it off puts them back. */
export const TACTICAL_TWEAKS = [
  { id: 'urgency', label: 'Play With More Urgency', desc: 'Move the ball quicker and look for the opening sooner.', set: { instr: { tempo: 'Higher' } } },
  { id: 'patience', label: 'Play With More Patience', desc: 'Keep the ball and wait for the right moment.', set: { instr: { tempo: 'Slower', passing: 'Short' } } },
  { id: 'long', label: 'Go Long', desc: 'Skip midfield and get it forward early.', set: { instr: { passing: 'Direct' } } },
  { id: 'direct', label: 'Go Direct', desc: 'Break quickly whenever we win it back.', set: { instr: { transition: 'Counter', tempo: 'Higher' } } },
  { id: 'width', label: 'Exploit the Width', desc: 'Stretch them and get crosses in.', set: { instr: { width: 'Wide' } } },
  { id: 'narrow', label: 'Go Narrower', desc: 'Crowd the middle and play through the centre.', set: { instr: { width: 'Narrow' } } },
  { id: 'pressHard', label: 'Press Aggressively', desc: 'Win it back high up the pitch. Tiring.', set: { pressing: 'High', instr: { onLoss: 'Counter-press' } } },
  { id: 'pressLess', label: 'Press Less Aggressively', desc: 'Sit off them and save energy.', set: { pressing: 'Low', instr: { onLoss: 'Regroup' } } },
  { id: 'higher', label: 'Push Higher Up', desc: 'Squeeze the space between the lines.', set: { instr: { line: 'High' } } },
  { id: 'deeper', label: 'Drop Deeper', desc: 'Protect the space behind the defence.', set: { instr: { line: 'Deep' } } },
  { id: 'breather', label: 'Take a Breather', desc: 'Slow everything down so tired legs recover.', set: { pressing: 'Low', instr: { tempo: 'Slower' } } },
  { id: 'sink', label: 'Throw the Kitchen Sink', desc: 'All-out attack for a late goal.', set: { mentality: 'Attacking', instr: { line: 'High', tempo: 'Higher', width: 'Wide' } } },
  { id: 'shutShop', label: 'Shut Up Shop', desc: 'Protect the lead at all costs.', set: { mentality: 'Defensive', instr: { line: 'Deep', transition: 'Hold Shape', tempo: 'Slower' } } },
];
export const tweakKeys = (tw) => [...['mentality', 'pressing'].filter((k) => tw.set[k]), ...Object.keys(tw.set.instr || {}).map((k) => `instr.${k}`)];

/** The assistant's view on a tweak, given the score and the clock. */
export function tweakAdvice(tw, m, side) {
  const other = side === 'home' ? 'away' : 'home';
  const diff = m.score[side] - m.score[other];
  const min = m.minute || 0;
  const late = min >= 70;
  switch (tw.id) {
    case 'urgency': case 'direct': return diff < 0 ? ['good', 'We need a goal: good idea.'] : diff > 0 && late ? ['bad', 'We are ahead; this invites them onto us.'] : ['ok', 'Could give us more of the ball in their half.'];
    case 'sink': return diff < 0 && late ? ['good', 'Now is the time to risk it.'] : diff >= 0 ? ['bad', 'Too risky while we are not behind.'] : ['ok', 'Early for this; we could get caught on the break.'];
    case 'shutShop': return diff > 0 && late ? ['good', 'Sensible: see the game out.'] : diff <= 0 ? ['bad', 'We are not winning; we need to attack.'] : ['ok', 'A long time to defend from here.'];
    case 'patience': return diff > 0 ? ['good', 'Keep the ball and let the clock run.'] : diff < 0 && late ? ['bad', 'We are running out of time for patience.'] : ['ok', 'Fine if we are not creating much.'];
    case 'breather': return min >= 55 ? ['good', 'The players are tiring: this will help.'] : ['ok', 'Not many are tired yet.'];
    case 'pressHard': return min >= 70 ? ['bad', 'Legs are going; this will tire us further.'] : ['ok', 'Can unsettle them, but it is tiring.'];
    case 'pressLess': return diff > 0 ? ['good', 'Saves energy while we protect the lead.'] : ['ok', 'Gives them more time on the ball.'];
    case 'deeper': return diff > 0 && late ? ['good', 'Stops balls in behind.'] : ['ok', 'Safer, but we will defend deeper.'];
    case 'higher': return diff < 0 ? ['good', 'Pins them back while we chase it.'] : ['ok', 'Watch the space behind our defence.'];
    default: return ['ok', 'Worth a try if things are not working.'];
  }
}

export function TacticalTweaksPanel({ match, side, commit, matchRef, active, setActive }) {
  // active: tweak id -> the values it replaced (kept by the match screen so it survives switching panels)
  const lu = match.lineups[side];
  const current = (k) => (k.startsWith('instr.') ? instrOf(lu)[k.slice(6)] : lu[k]);
  const toPatch = (vals) => {
    const patch = {}; const instr = {};
    Object.entries(vals).forEach(([k, v]) => { if (k.startsWith('instr.')) instr[k.slice(6)] = v; else patch[k] = v; });
    if (Object.keys(instr).length) patch.instr = instr;
    return patch;
  };
  const toggle = (tw) => {
    const next = { ...active };
    let m = matchRef.current;
    if (next[tw.id]) {
      m = setMatchTactics(m, side, toPatch(next[tw.id]));
      delete next[tw.id];
    } else {
      // a tweak that changes the same instruction as an active one replaces it
      const keys = tweakKeys(tw);
      Object.keys(next).forEach((id) => {
        const other = TACTICAL_TWEAKS.find((x) => x.id === id);
        if (tweakKeys(other).some((k) => keys.includes(k))) { m = setMatchTactics(m, side, toPatch(next[id])); delete next[id]; }
      });
      const before = {};
      const luNow = m.lineups[side];
      keys.forEach((k) => { before[k] = k.startsWith('instr.') ? instrOf(luNow)[k.slice(6)] : luNow[k]; });
      next[tw.id] = before;
      m = setMatchTactics(m, side, tw.set);
    }
    setActive(next);
    commit(m);
  };
  return (
    <div className="flex-1 overflow-y-auto p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Team tweaks</span>
        {Object.keys(active).length > 0 && (
          <button type="button" className="text-[11px] text-slate-400 hover:text-white" onClick={() => {
            let m = matchRef.current;
            Object.values(active).forEach((vals) => { m = setMatchTactics(m, side, toPatch(vals)); });
            setActive({}); commit(m);
          }}>Reset all</button>
        )}
      </div>
      <ul className="space-y-1">
        {TACTICAL_TWEAKS.map((tw) => {
          const on = !!active[tw.id];
          const [tone, text] = tweakAdvice(tw, match, side);
          return (
            <li key={tw.id}>
              <button type="button" onClick={() => toggle(tw)}
                className={`w-full rounded-lg border px-3 py-2 text-left transition ${on ? 'border-fuchsia-500/60 bg-fuchsia-500/10' : 'border-white/5 bg-slate-950/50 hover:border-white/15'}`}>
                <span className="flex items-center justify-between gap-2">
                  <span className={`text-[13px] font-semibold ${on ? 'text-fuchsia-200' : 'text-slate-100'}`}>{tw.label}</span>
                  <span className="flex items-center gap-1">
                    {tone === 'good' && !on && <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300">Suggested</span>}
                    {on && <span className="rounded bg-fuchsia-500 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">Active</span>}
                  </span>
                </span>
                <span className="mt-0.5 block text-[11.5px] text-slate-400">{tw.desc}</span>
                <span className={`mt-1 flex items-center gap-1 text-[11px] ${tone === 'good' ? 'text-emerald-300' : tone === 'bad' ? 'text-rose-300' : 'text-slate-400'}`}>
                  {tone === 'good' ? <Check className="h-3 w-3" /> : tone === 'bad' ? <X className="h-3 w-3" /> : <MessageSquare className="h-3 w-3" />}Assistant: {text}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[11px] text-slate-500">Tweaks only last for this match. Turning one off puts your original instructions back.</p>
    </div>
  );
}

/* ---------- FM27-style training calendar ----------
   Shows what the team does each day: three sessions picked from the weekly schedule, match preparation the
   day before a game, recovery the day after. It's a view of the schedule you set; the schedule drives development. */
export const SESSION_STYLE = {
  tactical: 'border-teal-500/40 bg-teal-500/15 text-teal-200',
  attack: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200',
  defend: 'border-sky-500/40 bg-sky-500/15 text-sky-200',
  physical: 'border-violet-500/40 bg-violet-500/15 text-violet-200',
  prep: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
  recovery: 'border-rose-500/40 bg-rose-500/15 text-rose-200',
  rest: 'border-white/5 bg-white/[0.03] text-slate-500',
};
export const SESSION_POOLS = {
  Balanced: [['Team Shape', 'tactical'], ['Ball Control', 'attack'], ['Defensive Positioning', 'defend'], ['Chance Creation', 'attack'], ['Pressing Trap', 'defend'], ['Light Conditioning', 'physical'], ['Build Up', 'tactical']],
  'Attacking & Finishing': [['Finishing', 'attack'], ['Chance Creation', 'attack'], ['Attacking Movement', 'attack'], ['Crossing', 'attack'], ['Final Third', 'attack'], ['Ball Control', 'attack']],
  'Defensive Shape': [['Defensive Positioning', 'defend'], ['Pressing Trap', 'defend'], ['Line of Engagement', 'defend'], ['Defensive Engagement', 'defend'], ['Aerial Duels', 'defend'], ['Out of Possession Shape', 'tactical']],
  'Match Practice': [['Match Practice', 'tactical'], ['In Possession Shape', 'tactical'], ['Out of Possession Shape', 'tactical'], ['Team Shape', 'tactical']],
  'Fitness & Recovery': [['Recovery', 'recovery'], ['Light Conditioning', 'physical'], ['Endurance', 'physical'], ['Pool Recovery', 'recovery']],
};
export const PLAN_TONE = { Attacking: 'attack', Defending: 'defend', Tactical: 'tactical', Physical: 'physical', 'Match Practice': 'tactical', 'Set Pieces': 'prep', 'Match Prep': 'prep', Recovery: 'recovery' };
export const MATCH_PREP = [['Opposition Analysis', 'prep'], ['Set Pieces', 'prep'], ['Team Shape', 'tactical']];

export const dayDate = (season, day) => { const d = new Date(Date.UTC(CONFIG.START_YEAR + season - 1, 7, 1)); d.setUTCDate(d.getUTCDate() + day - 1); return d; };

export function trainingDay(state, day, fixturesByDay) {
  const fx = fixturesByDay[day];
  if (fx) return { match: fx };
  if (fixturesByDay[day - 1]) return { sessions: [['Recovery', 'recovery'], ['Rest', 'rest'], ['Rest', 'rest']] };
  if (fixturesByDay[day + 1]) return { sessions: MATCH_PREP };
  const plan = planSchedule(state.training);
  if (plan.name === 'Custom') { // 2.21: a custom week shows its own sessions, Mon-Fri
    const dow = (dayDate(state.calendar.season, day).getUTCDay() + 6) % 7;
    if (dow > 4) return { sessions: [['Rest', 'rest'], ['Light Conditioning', 'physical'], ['Rest', 'rest']] };
    const sess = plan.plan[dow];
    return { sessions: [[sess, PLAN_TONE[sess] || 'tactical'], ['Team Shape', 'tactical'], [plan.intensity === 'Low' ? 'Rest' : 'Light Conditioning', plan.intensity === 'Low' ? 'rest' : 'physical']] };
  }
  const pool = SESSION_POOLS[state.training.trainingSchedule] || SESSION_POOLS.Balanced;
  const k = (day * 3 + Math.floor(day / 7)) % pool.length;
  return { sessions: [pool[k], pool[(k + 2) % pool.length], (day % 3 === 0 ? ['Rest', 'rest'] : pool[(k + 4) % pool.length])] };
}

export function TrainingCalendar({ state, ui }) {
  const club = getUserClub(state);
  const [offset, setOffset] = useState(0);
  const today = state.calendar.day;
  const start = (() => {
    const d = dayDate(state.calendar.season, today);
    const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
    return today - dow + offset * 7;
  })();
  const fixturesByDay = useMemo(() => {
    const m = {};
    allFixtures(state).forEach((f) => { if (involves(f, club.id)) m[f.day] = f; });
    return m;
  }, [state, club.id]);
  const days = Array.from({ length: 28 }, (_, i) => start + i);
  const monthLabel = dayDate(state.calendar.season, Math.max(1, days[7])).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const te = useMemo(() => tacticalEffectiveness(state), [state]);
  const next = getNextUserFixture(state);
  const opp = next ? state.clubs[next.homeId === club.id ? next.awayId : next.homeId] : null;
  const upcoming = allFixtures(state).filter((f) => !f.result && involves(f, club.id) && f.day >= today).sort((a, b) => a.day - b.day).slice(0, 4);
  const staffRows = [['Assistant', 'assistant'], ['Coach', 'coach'], ['GK Coach', 'gkcoach'], ['Fitness', 'fitness'], ['Physio', 'physio'], ['Youth', 'youth']]
    .map(([label, role]) => [label, staffInRole(state, club.id, role)[0], role]);
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
      <section className="rounded-xl border border-white/5 bg-slate-900/70 p-3">
        <div className="mb-2 flex items-center gap-2">
          <button type="button" className="rounded-md bg-white/5 p-1.5 text-slate-300 hover:bg-white/10" onClick={() => setOffset((o) => o - 1)}><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" className="rounded-md bg-white/5 p-1.5 text-slate-300 hover:bg-white/10" onClick={() => setOffset((o) => o + 1)}><ChevronRight className="h-4 w-4" /></button>
          <span className="text-sm font-bold text-white">{monthLabel}</span>
          <span className="ml-2 rounded bg-white/5 px-2 py-0.5 text-[11px] text-slate-300">Schedule: <span className="font-semibold text-white">{planSchedule(state.training).name}{planSchedule(state.training).intensity !== 'Normal' ? ` · ${planSchedule(state.training).intensity}` : ''}</span></span>
          {offset !== 0 && <button type="button" className="ml-auto rounded-md bg-white/5 px-2.5 py-1 text-[12px] text-slate-200 hover:bg-white/10" onClick={() => setOffset(0)}>Today</button>}
        </div>
        <div className="grid grid-cols-7 gap-1.5 text-[11px] text-slate-500">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="px-1 font-semibold">{d}</div>)}
          {days.map((day) => {
            const info = day >= 1 ? trainingDay(state, day, fixturesByDay) : { sessions: [] };
            const isToday = day === today;
            const past = day < today;
            const date = day >= 1 ? dayDate(state.calendar.season, day).getUTCDate() : '';
            return (
              <div key={day} className={`min-h-[104px] rounded-lg border p-1.5 ${isToday ? 'border-fuchsia-500/70 bg-fuchsia-500/5' : 'border-white/5 bg-slate-950/40'} ${past ? 'opacity-45' : ''}`}>
                <div className={`mb-1 text-[11px] font-bold ${isToday ? 'text-fuchsia-300' : 'text-slate-400'}`}>{date}</div>
                {info.match ? (() => {
                  const f = info.match; const home = f.homeId === club.id; const o = state.clubs[home ? f.awayId : f.homeId];
                  return (
                    <div className="rounded-md border border-white/10 bg-slate-800/80 p-1.5">
                      <div className="flex items-center gap-1"><ClubDot color={o.primary} club={o} /><span className="truncate font-bold text-white">{o.short}</span><span className="text-slate-400">{home ? 'H' : 'A'}</span></div>
                      <div className="mt-0.5 truncate text-[10px] text-slate-400">{f.competition ? `${f.compName ? `${f.compName} ` : ''}${f.roundName}` : `League R${f.round}`}</div>
                      {f.result && <div className="mt-0.5 font-bold tabular-nums text-slate-200">{f.result.home}-{f.result.away}</div>}
                    </div>
                  );
                })() : (
                  <div className="space-y-1">
                    {(info.sessions || []).map(([label, kind], i) => (
                      <div key={i} className={`truncate rounded border px-1.5 py-[3px] text-[10.5px] ${SESSION_STYLE[kind]}`}>{label}</div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <aside className="space-y-3">
        <div className="rounded-xl border border-white/5 bg-slate-900/70 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Next Opposition</div>
          {opp ? (
            <button type="button" onClick={() => ui.navigate('tactics.opposition')} className="flex w-full items-center gap-2 text-left">
              <ClubBadge club={opp} ui={ui} size="h-9 w-9 text-[10px]" />
              <span className="min-w-0"><span className="block truncate text-sm font-semibold text-white">{opp.name}</span><span className="text-[11px] text-slate-400">{fixtureLabel(next, state)} · {gameDate(state.calendar.season, next.day)}</span></span>
            </button>
          ) : <p className="text-sm text-slate-500">No fixtures left.</p>}
        </div>
        <div className="rounded-xl border border-white/5 bg-slate-900/70 p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400"><span>Tactical Effectiveness</span><span className="text-sm text-white">{te.total}</span></div>
          <div className="space-y-1.5">
            {TE_PARTS.map((p) => <div key={p.key} className="flex items-center justify-between gap-2 text-[12px] text-slate-300"><span>{p.label}</span><TEGauge value={te[p.key]} /></div>)}
          </div>
        </div>
        <div className="rounded-xl border border-white/5 bg-slate-900/70 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Coaching Team</div>
          <ul className="space-y-1 text-[12px]">
            {staffRows.map(([label, s, role]) => (s ? (
              <li key={role} className="flex items-center justify-between gap-2"><button type="button" onClick={() => ui.openStaff(s.id)} className="min-w-0 truncate text-left text-slate-200 hover:text-emerald-300">{s.name} <span className="text-slate-500">· {label}</span></button><StaffStars rating={roleRating(s, role)} size="text-xs" /></li>
            ) : (
              <li key={role} className="flex items-center justify-between gap-2"><span className="text-amber-300">{label}: vacant</span><button type="button" onClick={() => ui.navigate('staff')} className="text-[11px] text-emerald-300 hover:underline">Find</button></li>
            )))}
          </ul>
        </div>
        <div className="rounded-xl border border-white/5 bg-slate-900/70 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Fixture Schedule</div>
          <ul className="space-y-1 text-[12px]">
            {upcoming.map((f) => { const home = f.homeId === club.id; const o = state.clubs[home ? f.awayId : f.homeId]; return (
              <li key={f.id} className="flex items-center gap-2"><span className="w-20 shrink-0 text-slate-500">{gameDate(state.calendar.season, f.day).split(' ').slice(0, 3).join(' ')}</span><ClubDot color={o.primary} club={o} /><span className="min-w-0 flex-1 truncate text-slate-200">{o.name} ({home ? 'H' : 'A'})</span></li>
            ); })}
            {!upcoming.length && <li className="text-slate-500">Season finished.</li>}
          </ul>
        </div>
      </aside>
    </div>
  );
}

/* ---------- FM27-style Recruitment overview ---------- */
export function RecruitmentOverview({ state, dispatch, ui }) {
  const club = getUserClub(state);
  const report = useMemo(() => squadReportFor(state), [state]);
  const [posFilter, setPosFilter] = useState('ALL');
  const squad = getSquad(state, club.id);
  // where the squad is thinnest: lowest average of the best two per position group
  const groupAvg = (g) => { const v = squad.filter((p) => p.position === g).map((p) => p.ovr).sort((a, b) => b - a).slice(0, g === 'GK' ? 1 : 2); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
  const needs = ['GK', 'DEF', 'MID', 'FWD'].map((g) => ({ g, avg: groupAvg(g) })).sort((a, b) => a.avg - b.avg);
  const need = Object.fromEntries(needs.map((n, i) => [n.g, i]));
  const budget = Math.max(0, club.budget);
  const rows = state.market.listings.map((l) => {
    const p = state.players[l.playerId];
    if (!p) return null;
    const known = isKnown(state, p);
    const [lo, hi] = known ? [p.ovr, p.ovr] : estimateRange(p, 'ovr', knowledgeOf(state, p));
    const mid = (lo + hi) / 2;
    const upgrade = mid - groupAvg(p.position);
    const price = l.askingPrice || p.value;
    const affordable = price <= budget;
    const score = upgrade * 2 - need[p.position] * 2 + (affordable ? 6 : -10) + (p.age <= 23 ? 2 : 0) + (p.potential > p.ovr + 5 && known ? 2 : 0);
    const verdict = score >= 12 ? ['Excellent', 'text-emerald-300'] : score >= 6 ? ['Very Good', 'text-lime-300'] : score >= 1 ? ['Good', 'text-amber-300'] : ['Average', 'text-slate-400'];
    return { p, l, known, lo, hi, price, affordable, score, verdict };
  }).filter(Boolean).filter((r) => posFilter === 'ALL' || r.p.position === posFilter).sort((a, b) => b.score - a.score).slice(0, 30);
  const sc = state.scouting;
  const windowOpen = isTransferWindow(state.calendar.day);
  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-white/5 bg-slate-900/70">
        <div className="flex flex-wrap items-center gap-3 border-b border-white/5 px-4 py-2.5">
          <span className="text-sm font-black text-white">{rows.length} Recommended Players</span>
          <Segmented size="sm" options={['ALL', 'GK', 'DEF', 'MID', 'FWD']} value={posFilter} onChange={setPosFilter} />
          <span className="ml-auto text-[12px] text-slate-400">Biggest need: <span className="font-semibold text-amber-300">{{ GK: 'Goalkeeper', DEF: 'Defence', MID: 'Midfield', FWD: 'Attack' }[needs[0].g]}</span></span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead><tr className="text-[11px] text-slate-500"><th className="px-4 py-2 text-left">Name</th><th className="text-right">Age</th><th className="px-3 text-left">Nat</th><th className="text-left">Club</th><th className="text-left">Position</th><th className="text-right">Ability</th><th className="px-3 text-right">Asking price</th><th className="px-4 text-left">Recommendation</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const c = r.p.clubId ? state.clubs[r.p.clubId] : null;
                return (
                  <tr key={r.p.id} className="cursor-pointer border-t border-white/5 text-slate-300 hover:bg-white/[0.04]" onClick={() => ui.openPlayer(r.p.id)}>
                    <td className="px-4 py-1.5 font-semibold text-white">{r.p.name}</td>
                    <td className="text-right tabular-nums">{r.p.age}</td>
                    <td className="px-3"><NationTag code={r.p.nation} /></td>
                    <td className="max-w-[160px] truncate">{c ? <span className="inline-flex items-center gap-1.5"><ClubDot color={c.primary} club={c} />{c.name}</span> : <span className="text-slate-500">Free agent</span>}</td>
                    <td><PosBadge pos={r.p.position} dpos={r.p.dpos} /></td>
                    <td className="text-right tabular-nums">{r.known ? <span className="font-bold text-white">{r.p.ovr}</span> : <span className="text-slate-400">{r.lo}–{r.hi}</span>}</td>
                    <td className={`px-3 text-right tabular-nums ${r.affordable ? '' : 'text-rose-300'}`}>{formatMoney(r.price)}</td>
                    <td className={`px-4 font-semibold ${r.verdict[1]}`}>{r.verdict[0]}</td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={8} className="px-4 py-6 text-sm text-slate-500">No players listed right now. The market refreshes during the transfer windows.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-white/5 bg-slate-900/70 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Recruitment Team</div>
          <ul className="space-y-1 text-[12px]">{sc.scouts.map((s) => { const busy = sc.activeAssignments.some((a) => a.scoutId === s.id); return <li key={s.id} className="flex items-center justify-between gap-2"><span className="truncate text-slate-200">{s.name} <span className="text-slate-500">· Scout</span></span><span className={busy ? 'text-amber-300' : 'text-emerald-300'}>{busy ? 'Busy' : 'Free'}</span></li>; })}</ul>
          <Btn size="sm" className="mt-2" onClick={() => ui.navigate('rec.scouting')}><Telescope className="h-3.5 w-3.5" /> Scouting</Btn>
        </div>
        <div className="rounded-xl border border-white/5 bg-slate-900/70 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Shortlist</div>
          <div className="text-2xl font-black text-white">{sc.shortlist.length}</div>
          <div className="text-[12px] text-slate-400">players being tracked</div>
          <Btn size="sm" className="mt-2" onClick={() => ui.navigate('rec.shortlist')}><BookmarkPlus className="h-3.5 w-3.5" /> Open shortlist</Btn>
        </div>
        <div className="rounded-xl border border-white/5 bg-slate-900/70 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Squad Needs</div>
          <ul className="space-y-1 text-[12px]">{needs.map((n, i) => <li key={n.g} className="flex justify-between"><span className={i === 0 ? 'font-semibold text-amber-300' : 'text-slate-300'}>{{ GK: 'Goalkeeper', DEF: 'Defence', MID: 'Midfield', FWD: 'Attack' }[n.g]}</span><span className="tabular-nums text-slate-400">best avg {Math.round(n.avg)}</span></li>)}</ul>
          {report.recommendations.length > 0 && <Btn size="sm" className="mt-2" onClick={() => ui.navigate('squad.advice')}><ClipboardList className="h-3.5 w-3.5" /> Advice ({report.recommendations.length})</Btn>}
        </div>
        <div className="rounded-xl border border-white/5 bg-slate-900/70 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Transfer Window</div>
          <div className={`text-lg font-black ${windowOpen ? 'text-emerald-300' : 'text-slate-300'}`}>{windowOpen ? 'Open' : 'Closed'}</div>
          <div className="text-[12px] text-slate-400">{windowOpen ? 'Bids and sales go through now.' : nextWindowStart(state.calendar.day) ? `Opens ${gameDate(state.calendar.season, nextWindowStart(state.calendar.day))}` : 'No more windows this season.'}</div>
          <Btn size="sm" className="mt-2" onClick={() => ui.navigate('rec.buy')}><ArrowLeftRight className="h-3.5 w-3.5" /> Transfer market</Btn>
        </div>
      </div>
    </div>
  );
}

/* ---------- FM27-style player Analysis tab ---------- */

/** Shots and xG for a player this season, from your matches' shot maps (only your games keep them). */
export function playerShotStats(state, pid) {
  let shots = 0; let xg = 0; let onFixtures = 0;
  state.fixtures.concat(cupTies(state)).forEach((f) => {
    if (!f.result || !f.result.shotMap) return;
    let any = false;
    f.result.shotMap.forEach((s) => { if (s[6] === pid) { shots += 1; xg += s[4] || 0; any = true; } });
    if (any) onFixtures += 1;
  });
  return { shots, xg, tracked: state.fixtures.some((f) => f.result && f.result.shotMap) };
}

/** The six-sided attribute summary FM27 shows on profiles. */
export const HEX_AXES = [
  ['Defending', ['tackling', 'marking', 'positioning']],
  ['Physical', ['strength', 'stamina']],
  ['Speed', ['pace', 'agility']],
  ['Vision', ['vision', 'passing', 'decisions']],
  ['Attacking', ['finishing', 'dribbling', 'longShots']],
  ['Technical', ['firstTouch', 'passing', 'crossing', 'dribbling']],
];
export const HEX_AXES_GK = [
  ['Shot Stopping', ['reflexes', 'oneOnOnes']], ['Physical', ['strength', 'stamina']], ['Speed', ['pace', 'agility']],
  ['Command', ['aerial', 'handling']], ['Distribution', ['kicking', 'passing']], ['Mental', ['decisions', 'composure', 'positioning']],
];
export function AttributeHexagon({ p, size = 150 }) {
  const axes = p.position === 'GK' ? HEX_AXES_GK : HEX_AXES;
  const vals = axes.map(([, keys]) => keys.reduce((a, k) => a + (p.at[AI[k]] || 1), 0) / keys.length);
  const c = size / 2; const R = size / 2 - 26;
  const pt = (i, r) => { const ang = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length; return [c + r * Math.cos(ang), c + r * Math.sin(ang)]; };
  const poly = (f) => axes.map((_, i) => pt(i, f(i)).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[190px]">
      {[0.25, 0.5, 0.75, 1].map((k) => <polygon key={k} points={poly(() => R * k)} fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="1" />)}
      {axes.map((_, i) => { const [x, y] = pt(i, R); return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="rgba(148,163,184,0.15)" />; })}
      <polygon points={poly((i) => R * (vals[i] / 20))} fill="rgba(217,70,239,0.35)" stroke="#e879f9" strokeWidth="1.5" />
      {axes.map(([label], i) => {
        const [x, y] = pt(i, R + 14);
        return (
          <g key={label}>
            <text x={x} y={y - 2} textAnchor="middle" fontSize="8.5" fill="#cbd5e1">{label}</text>
            <text x={x} y={y + 8} textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#f8fafc">{vals[i].toFixed(0)}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** FM27's petal radar: each wedge is a stat, its length the percentile against players in the same position. */
export function PerformanceRadar({ items, size = 260 }) {
  const c = size / 2; const R = size / 2 - 52; const n = items.length;
  const wedge = (i, frac) => {
    const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / n + 0.04; const a1 = -Math.PI / 2 + ((i + 1) * 2 * Math.PI) / n - 0.04;
    const r = 10 + (R - 10) * frac;
    const p = (a, rr) => `${c + rr * Math.cos(a)},${c + rr * Math.sin(a)}`;
    return `M${p(a0, 8)} L${p(a0, r)} A${r},${r} 0 0 1 ${p(a1, r)} L${p(a1, 8)} Z`;
  };
  const col = (pc) => (pc >= 0.66 ? '#f472b6' : pc >= 0.4 ? '#c084fc' : '#60a5fa');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[300px]">
      {[0.33, 0.66, 1].map((k) => <circle key={k} cx={c} cy={c} r={10 + (R - 10) * k} fill="none" stroke="rgba(148,163,184,0.15)" />)}
      {items.map((it, i) => <path key={it.label} d={wedge(i, Math.max(0.04, it.pct))} fill={col(it.pct)} opacity="0.85" />)}
      {items.map((it, i) => {
        const a = -Math.PI / 2 + ((i + 0.5) * 2 * Math.PI) / n;
        const x = c + (R + 20) * Math.cos(a); const y = c + (R + 20) * Math.sin(a);
        return (
          <g key={`l-${it.label}`}>
            <text x={x} y={y - 3} textAnchor="middle" fontSize="12" fontWeight="700" fill="#f8fafc">{it.text}</text>
            <text x={x} y={y + 9} textAnchor="middle" fontSize="8.5" fill="#94a3b8">{it.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function PlayerAnalysis({ state, p, ui }) {
  const known = isKnown(state, p);
  const club = p.clubId ? state.clubs[p.clubId] : null;
  const div = club ? (club.division || 1) : 1;
  const peers = Object.values(state.players).filter((q) => q.clubId && q.position === p.position && (state.clubs[q.clubId].division || 1) === div && q.stats && q.stats.apps >= 1);
  const per90 = (q, v) => (q.stats.apps ? v / (q.stats.apps * (85 / 90)) : 0);
  const metric = (fn) => {
    const mine = fn(p); const all = peers.map(fn).sort((a, b) => a - b);
    const below = all.filter((v) => v < mine).length; const eq = all.filter((v) => v === mine).length;
    return { v: mine, pct: all.length ? (below + eq / 2) / all.length : 0.5 };
  };
  const g90 = metric((q) => per90(q, q.stats.goals + (q.stats.cupGoals || 0)));
  const a90 = metric((q) => per90(q, q.stats.assists));
  const rat = metric((q) => (q.ratingCount ? q.avgRating : 0));
  const motm = metric((q) => (q.stats.apps ? (q.stats.motm || 0) / q.stats.apps : 0));
  const form = metric((q) => ((q.form || []).length ? q.form.reduce((a, b) => a + b, 0) / q.form.length : 0));
  const apps = metric((q) => q.stats.apps);
  const items = [
    { label: 'Goals /90', text: g90.v.toFixed(2), pct: g90.pct },
    { label: 'Assists /90', text: a90.v.toFixed(2), pct: a90.pct },
    { label: 'Avg rating', text: rat.v ? rat.v.toFixed(2) : '—', pct: rat.pct },
    { label: 'POM rate', text: `${Math.round(motm.v * 100)}%`, pct: motm.pct },
    { label: 'Form', text: form.v ? form.v.toFixed(1) : '—', pct: form.pct },
    { label: 'Appearances', text: String(apps.v), pct: apps.pct },
  ];
  const own = p.clubId === state.userClubId;
  const shots = own ? playerShotStats(state, p.id) : null;
  if (shots && shots.tracked && p.position !== 'GK') {
    items.splice(1, 0, { label: 'Shots /90', text: per90(p, shots.shots).toFixed(1), pct: clamp(per90(p, shots.shots) / 3.5, 0, 1) });
    items.splice(2, 0, { label: 'xG /90', text: per90(p, shots.xg).toFixed(2), pct: clamp(per90(p, shots.xg) / 0.6, 0, 1) });
  }
  const best = bestRoleFor(p);
  const ref = starReference(state);
  // where he ranks in his division at his position, for the coach's verdict
  const divPeers = Object.values(state.players).filter((q) => q.clubId && q.position === p.position && (state.clubs[q.clubId].division || 1) === div).sort((a, b) => b.ovr - a.ovr);
  const rank = divPeers.findIndex((q) => q.id === p.id) + 1;
  const share = divPeers.length ? rank / divPeers.length : 1;
  const verdict = !known ? 'Not enough is known about him yet.' : share <= 0.1 ? `Leading ${DIVISION_NAMES[div]} player` : share <= 0.3 ? `Very good ${DIVISION_NAMES[div]} player` : share <= 0.6 ? `Decent ${DIVISION_NAMES[div]} player` : `Squad player for ${DIVISION_NAMES[div]}`;
  const potVerdict = !known ? 'Unknown' : p.potential - p.ovr >= 12 ? 'Could become a star' : p.potential - p.ovr >= 5 ? 'Room to improve' : 'Close to full potential';
  const recentRows = [...(p.career || []).slice(-3), { season: state.calendar.season, club: club ? club.name : '—', apps: p.stats.apps, goals: p.stats.goals + (p.stats.cupGoals || 0), avgRating: p.ratingCount ? p.avgRating : 0, current: true }];
  const formList = p.form || [];
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)_minmax(0,0.9fr)]">
      <div className="space-y-3">
        <div className="rounded-xl border border-white/5 bg-slate-950/50 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Positional Ability</div>
          <div className="flex items-center gap-3">
            <SuitabilityRing size={44} rating={best.value} ovr={p.ovr} title="" />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-white">{p.dpos && DPOS[p.dpos] ? DPOS[p.dpos].name : posName(p)}</div>
              <div className="text-[12px] text-slate-400">{ROLES[best.roleId].name}</div>
            </div>
          </div>
          <div className="mt-2"><PlayerStars state={state} p={p} ui={ui} refLevel={ref} /></div>
        </div>
        <div className="rounded-xl border border-white/5 bg-slate-950/50 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Season</div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[['Apps', p.stats.apps], ['Goals', p.stats.goals + (p.stats.cupGoals || 0)], ['Assists', p.stats.assists], ['Av rating', p.ratingCount ? p.avgRating.toFixed(2) : '—'], ['POM', p.stats.motm || 0], ['Mins', `~${Math.round(p.stats.apps * 85)}`]].map(([k, v]) => (
              <div key={k}><div className="text-lg font-black tabular-nums text-white">{v}</div><div className="text-[10.5px] text-slate-400">{k}</div></div>
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-white/5 bg-slate-950/50 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Coach Report</div>
          <div className="text-[12px] text-slate-400">Current ability</div>
          <div className="text-sm font-semibold text-white">{verdict}</div>
          <div className="mt-2 text-[12px] text-slate-400">Potential ability</div>
          <div className="text-sm font-semibold text-white">{potVerdict}</div>
        </div>
      </div>
      <div className="rounded-xl border border-white/5 bg-slate-950/50 p-3">
        <div className="mb-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400"><span>Performance this season</span><span className="normal-case font-normal">vs {p.position === 'GK' ? 'keepers' : p.position === 'DEF' ? 'defenders' : p.position === 'MID' ? 'midfielders' : 'forwards'} in {DIVISION_NAMES[div]}</span></div>
        {p.stats.apps ? <div className="flex justify-center"><PerformanceRadar items={items} /></div> : <p className="py-16 text-center text-sm text-slate-500">No appearances yet this season.</p>}
        <div className="flex justify-center gap-3 text-[10.5px] text-slate-400">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-pink-400" />Top third</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-purple-400" />Middle</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-blue-400" />Bottom third</span>
        </div>
      </div>
      <div className="space-y-3">
        <div className="rounded-xl border border-white/5 bg-slate-950/50 p-3">
          <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">Attributes</div>
          {known && p.at ? <div className="flex justify-center"><AttributeHexagon p={p} /></div> : <p className="py-6 text-center text-sm text-slate-500">Scout him to see his attributes.</p>}
        </div>
        <div className="rounded-xl border border-white/5 bg-slate-950/50 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Form · last {formList.length || 0}</div>
          {formList.length ? (
            <div className="flex h-16 items-end gap-1.5">
              {formList.map((r, i) => <div key={i} className="flex flex-1 flex-col items-center gap-0.5"><span className="text-[10px] tabular-nums text-slate-300">{r.toFixed(1)}</span><div className={`w-full rounded-t ${r >= 7.5 ? 'bg-emerald-400' : r >= 6.8 ? 'bg-lime-400' : r >= 6.2 ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ height: `${Math.max(8, (r - 5) * 18)}px` }} /></div>)}
            </div>
          ) : <p className="text-sm text-slate-500">No recent matches.</p>}
        </div>
        <div className="rounded-xl border border-white/5 bg-slate-950/50 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Career Stats</div>
          <table className="w-full text-[12px]">
            <thead><tr className="text-slate-500"><th className="text-left font-normal">Year</th><th className="text-left font-normal">Team</th><th className="text-right font-normal">Apps</th><th className="text-right font-normal">Gls</th></tr></thead>
            <tbody>{recentRows.map((r, i) => <tr key={i} className="border-t border-white/5 text-slate-300"><td className="py-0.5 tabular-nums">S{r.season}</td><td className="max-w-[110px] truncate">{r.club}</td><td className="text-right tabular-nums">{r.apps}</td><td className="text-right tabular-nums">{r.goals + (r.cupGoals || 0)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ---------- FM27-style cup draw ----------
   Replays the latest round's draw ball by ball. The ties are already decided by the game; this is the show. */
export function latestDrawnRound(state) {
  if (!cupActive(state)) return null;
  const rounds = state.cup.rounds;
  for (let i = rounds.length - 1; i >= 0; i -= 1) if (rounds[i].ties.length) return { round: rounds[i], index: i };
  return null;
}

export function CupDrawModal({ state, ui, onClose }) {
  const found = latestDrawnRound(state);
  const ties = found ? found.round.ties : [];
  // the order teams come out of the pot: home side, then away side, tie by tie
  const order = ties.flatMap((t) => [t.homeId, t.awayId]);
  const [drawn, setDrawn] = useState(0);
  const [rolling, setRolling] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const drawOne = () => {
    if (drawn >= order.length || rolling) return;
    setRolling(true);
    timer.current = setTimeout(() => { setDrawn((n) => n + 1); setRolling(false); }, 650);
  };
  const drawAll = () => { clearTimeout(timer.current); setRolling(false); setDrawn(order.length); };
  const ballNo = useMemo(() => Object.fromEntries(order.slice().sort((x, y) => hashStr(x + found.round.name) - hashStr(y + found.round.name)).map((id, i) => [id, i + 1])), [order.join(',')]);
  const remaining = order.slice(drawn);
  const lastId = drawn > 0 ? order[drawn - 1] : null;
  const userId = state.userClubId;
  const host = 'Host';
  if (!found) return <Modal title={`${cupName(state)} draw`} onClose={onClose}><p className="text-sm text-slate-400">No draw has been made yet.</p></Modal>;
  const club = (id) => state.clubs[id];
  return (
    <Modal title={`${cupName(state)} · ${found.round.name} draw`} onClose={onClose} wide="xl">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="relative overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-indigo-950 via-slate-900 to-fuchsia-950 p-5">
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-fuchsia-300">Live draw</div>
          <div className="mt-1 text-2xl font-black text-white">{found.round.name}</div>
          <div className="text-[12px] text-slate-400">Ties played {gameDate(state.calendar.season, found.round.day)} · {host}: “{drawn === 0 ? 'Welcome to the draw. Let\'s get started.' : drawn >= order.length ? 'That completes the draw. Good luck to everyone.' : drawn % 2 === 1 ? 'And they will play…' : 'Next out of the pot…'}”</div>
          <div className="mt-6 flex h-36 items-center justify-center">
            {rolling ? (
              <div className="h-24 w-24 animate-spin rounded-full border-4 border-dashed border-fuchsia-300/70" />
            ) : lastId ? (
              <div className="flex flex-col items-center gap-2">
                <span className="flex h-24 w-24 items-center justify-center rounded-full bg-white text-3xl font-black text-slate-900 shadow-[0_0_40px_rgba(232,121,249,0.5)]">{ballNo[lastId]}</span>
                <span className={`text-lg font-black ${lastId === userId ? 'text-fuchsia-300' : 'text-white'}`}>{club(lastId).name}</span>
              </div>
            ) : <span className="text-sm text-slate-400">The pot holds {order.length} teams.</span>}
          </div>
          <div className="mt-4 flex flex-wrap justify-center gap-1.5">
            {remaining.slice().sort((a, b) => ballNo[a] - ballNo[b]).map((id) => (
              <span key={id} className="flex h-8 w-8 items-center justify-center rounded-full bg-white/85 text-[12px] font-bold text-slate-900" title="Still in the pot">{ballNo[id]}</span>
            ))}
          </div>
          <div className="mt-5 flex justify-center gap-2">
            <button type="button" onClick={drawOne} disabled={drawn >= order.length || rolling}
              className="rounded-md bg-gradient-to-r from-fuchsia-600 to-pink-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Draw next team</button>
            <button type="button" onClick={drawAll} disabled={drawn >= order.length}
              className="rounded-md bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/15 disabled:opacity-40">Draw all</button>
          </div>
        </div>
        <div className="rounded-xl border border-white/5 bg-slate-950/50 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Ties</div>
          <ul className="space-y-1.5">
            {ties.map((t, i) => {
              const h = drawn > i * 2 ? club(t.homeId) : null;
              const a = drawn > i * 2 + 1 ? club(t.awayId) : null;
              const mine = (h && h.id === userId) || (a && a.id === userId);
              return (
                <li key={t.id} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px] ${mine ? 'border-fuchsia-500/50 bg-fuchsia-500/10' : 'border-white/5 bg-slate-900/60'}`}>
                  <span className="w-5 text-[11px] text-slate-500">{i + 1}</span>
                  <span className="flex min-w-0 flex-1 items-center justify-end gap-1.5 truncate text-right font-semibold text-white">{h ? <>{h.name}<ClubDot color={h.primary} club={h} /></> : <span className="text-slate-600">—</span>}</span>
                  <span className="px-1 text-[11px] text-slate-500">v</span>
                  <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate font-semibold text-white">{a ? <><ClubDot color={a.primary} club={a} />{a.name}</> : <span className="text-slate-600">—</span>}</span>
                </li>
              );
            })}
          </ul>
          {drawn >= order.length && (() => {
            const t = ties.find((x) => involves(x, userId));
            if (!t) return <p className="mt-3 text-[12px] text-slate-400">You are not in this round.</p>;
            const opp = club(t.homeId === userId ? t.awayId : t.homeId);
            return <p className="mt-3 text-[12px] text-slate-300">You face <span className="font-semibold text-white">{opp.name}</span> {t.homeId === userId ? 'at home' : 'away'} on {gameDate(state.calendar.season, t.day)}.</p>;
          })()}
        </div>
      </div>
    </Modal>
  );
}

/* ---------- FM27-style competition overview ---------- */

/** Best XI (4-3-3) of the latest completed round, from each player's rating in that match. */
export function teamOfTheWeek(state, division) {
  const clubIds = new Set(Object.values(state.clubs).filter((c) => (c.division || 1) === division).map((c) => c.id));
  const played = state.fixtures.filter((f) => f.result && clubIds.has(f.homeId) && f.competition !== 'cup');
  if (!played.length) return null;
  const lastRound = Math.max(...played.map((f) => f.round));
  const round = played.filter((f) => f.round === lastRound);
  const days = new Set(round.map((f) => f.day));
  const pool = Object.values(state.players).filter((p) => p.clubId && clubIds.has(p.clubId) && days.has(p.lastPlayedDay) && p.lastMatchRating);
  const pickN = (pos, n) => pool.filter((p) => p.position === pos).sort((a, b) => b.lastMatchRating - a.lastMatchRating).slice(0, n);
  const xi = { GK: pickN('GK', 1), DEF: pickN('DEF', 4), MID: pickN('MID', 3), FWD: pickN('FWD', 3) };
  return { round: lastRound, fixtures: round, xi };
}

export function CompetitionOverview({ state, ui, division }) {
  const tow = useMemo(() => teamOfTheWeek(state, division), [state, division]);
  if (!tow) return null;
  const rows = [['FWD', 16], ['MID', 40], ['DEF', 66], ['GK', 88]];
  const best = Object.values(tow.xi).flat().sort((a, b) => b.lastMatchRating - a.lastMatchRating);
  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tow.fixtures.map((f) => {
          const h = state.clubs[f.homeId]; const a = state.clubs[f.awayId];
          return (
            <div key={f.id} className="min-w-[150px] rounded-lg border border-white/5 bg-slate-900/70 px-3 py-2 text-[12px]">
              <div className="mb-1 text-[10px] uppercase tracking-wider text-slate-500">Round {f.round} · Full time</div>
              {[[h, f.result.home], [a, f.result.away]].map(([c, g]) => (
                <div key={c.id} className={`flex items-center gap-1.5 ${c.id === state.userClubId ? 'font-semibold text-white' : 'text-slate-300'}`}>
                  <ClubDot color={c.primary} club={c} /><span className="min-w-0 flex-1 truncate">{c.name}</span><span className="font-bold tabular-nums text-white">{g}</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <section className="rounded-xl border border-white/5 bg-slate-900/70 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Team of the Week · Round {tow.round}</div>
          <div className="relative mx-auto aspect-[4/3] w-full max-w-[520px] overflow-hidden rounded-lg bg-gradient-to-b from-emerald-800/80 to-emerald-900/80">
            <div className="absolute inset-3 rounded border border-white/25" />
            <div className="absolute inset-x-3 top-1/2 h-px bg-white/25" />
            <div className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/25" />
            {rows.map(([pos, top]) => {
              const ps = tow.xi[pos];
              return ps.map((p, i) => {
                const left = ((i + 1) / (ps.length + 1)) * 100;
                const c = state.clubs[p.clubId];
                return (
                  <button key={p.id} type="button" onClick={() => ui.openPlayer(p.id)} className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center" style={{ left: `${left}%`, top: `${top}%` }}>
                    <span className="flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-black shadow ring-2 ring-white/60" style={{ backgroundColor: c.primary, color: c.secondary }}>{c.short.slice(0, 3)}</span>
                    <span className="mt-0.5 max-w-[90px] truncate rounded bg-slate-950/80 px-1 text-[10px] font-semibold text-white">{shortName(p.name)}</span>
                    <span className="rounded bg-emerald-400 px-1 text-[9.5px] font-bold text-slate-950">{p.lastMatchRating.toFixed(1)}</span>
                  </button>
                );
              });
            })}
          </div>
        </section>
        <section className="rounded-xl border border-white/5 bg-slate-900/70 p-3">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Key Players · Round {tow.round}</div>
          <table className="w-full text-[12.5px]">
            <thead><tr className="text-[11px] text-slate-500"><th className="text-left font-normal">Player</th><th className="text-left font-normal">Pos</th><th className="text-left font-normal">Club</th><th className="text-right font-normal">Rating</th></tr></thead>
            <tbody>
              {best.slice(0, 9).map((p) => { const c = state.clubs[p.clubId]; return (
                <tr key={p.id} className="cursor-pointer border-t border-white/5 text-slate-300 hover:bg-white/[0.04]" onClick={() => ui.openPlayer(p.id)}>
                  <td className="py-1 font-semibold text-white">{p.name}</td>
                  <td><PosBadge pos={p.position} dpos={p.dpos} /></td>
                  <td><span className="inline-flex items-center gap-1.5"><ClubDot color={c.primary} club={c} />{c.short}</span></td>
                  <td className="text-right"><MatchRating value={p.lastMatchRating} /></td>
                </tr>
              ); })}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}

/* ---------- FM27-style navigation: six sections, sub-menus, history and a control strip ---------- */

/** Each section's pages. A page points at an existing tab (and sub-view / anchor) so old screens keep working. */
export const NAV_SECTIONS = [
  { id: 'portal', label: 'Portal', items: [
    { id: 'portal.overview', label: 'Overview', tab: 'home' },
    { id: 'portal.messages', label: 'Messages', tab: 'messages' },
    { id: 'portal.social', label: 'Social', tab: 'social' }, // 2.51
    { id: 'portal.manager', label: 'Manager', tab: 'manager' }, // 2.32
    { id: 'portal.review', label: 'Season Review', tab: 'review' }, // 2.34
    { id: 'portal.trophies', label: 'Trophy Cabinet', tab: 'trophies' }, // 2.55
    { id: 'portal.competitions', label: 'Competitions', children: [
      { id: 'comp.league', label: 'League', tab: 'league' },
      { id: 'comp.cup', label: 'Cup', tab: 'cup' },
      { id: 'comp.more', label: 'Other Cups', tab: 'comps' }, // 2.35: league cups and super cups
      { id: 'comp.continental', label: 'Continental', tab: 'continental' }, // 2.36
      { id: 'comp.international', label: 'International', tab: 'internationals' },
    ] },
  ] },
  { id: 'squad', label: 'Squad', items: [
    { id: 'squad.overview', label: 'Overview', tab: 'squad', squadView: 'Players' },
    { id: 'squad.dynamics', label: 'Dynamics', tab: 'squad', squadView: 'Dressing Room' },
    { id: 'squad.advice', label: 'Advice', tab: 'squad', squadView: 'Assistant Report' },
    { id: 'squad.data', label: 'Data Hub', tab: 'datahub' }, // 2.50
    { id: 'squad.youth', label: 'Youth Academy', tab: 'academy', academyView: 'Youth Academy' },
  ] },
  { id: 'tactics', label: 'Tactics', items: [
    { id: 'tactics.overview', label: 'Overview', tab: 'tactics' },
    { id: 'tactics.setpieces', label: 'Set Pieces', tab: 'tactics', anchor: 'setpieces' },
    { id: 'tactics.opposition', label: 'Opposition', tab: 'tactics', anchor: 'opposition' },
    { id: 'tactics.identity', label: 'Identity', tab: 'identity' }, // 2.58
  ] },
  { id: 'recruitment', label: 'Recruitment', items: [
    { id: 'rec.overview', label: 'Overview', tab: 'recruitment' },
    { id: 'rec.database', label: 'Player Database', tab: 'search' }, // 2.33: every player in the game
    { id: 'rec.scouting', label: 'Scouting', tab: 'academy', academyView: 'Scouting Network' },
    { id: 'rec.shortlist', label: 'Shortlist', tab: 'academy', academyView: 'Scouting Network', anchor: 'shortlist' },
    { id: 'rec.transfers', label: 'Transfers', children: [
      { id: 'rec.centre', label: 'Transfer Centre', tab: 'centre' },
      { id: 'rec.buy', label: 'Transfer Market', tab: 'transfers', transferView: 'Buy' },
      { id: 'rec.sell', label: 'Sell List', tab: 'transfers', transferView: 'Sell' },
    ] },
  ] },
  { id: 'training', label: 'Training', items: [
    { id: 'training.overview', label: 'Overview', tab: 'training' },
    { id: 'training.individual', label: 'Individual Training', tab: 'training', anchor: 'individual' },
  ] },
  { id: 'club', label: 'Club', items: [
    { id: 'club.overview', label: 'Overview', tab: 'club' },
    { id: 'club.board', label: 'Board', tab: 'board' },
    { id: 'club.fans', label: 'Supporters', tab: 'fans' },
    { id: 'club.facilities', label: 'Facilities', tab: 'facilities' },
    { id: 'club.kits', label: 'Kits', tab: 'kits' }, // 2.54
    { id: 'club.finances', label: 'Finances', tab: 'finances' },
    { id: 'club.staff', label: 'Staff', tab: 'facilities', anchor: 'staff' },
  ] },
];
export const NAV_PAGES = NAV_SECTIONS.flatMap((s) => s.items.flatMap((i) => (i.children ? i.children : [i]).map((p) => ({ ...p, section: s.id }))));
export const NAV_PAGE = Object.fromEntries(NAV_PAGES.map((p) => [p.id, p]));

/** Which page a route belongs to: the most specific match wins (sub-view and anchor included). */
export function pageForRoute(r) {
  let best = null; let score = -1;
  NAV_PAGES.forEach((p) => {
    if (p.tab !== r.tab) return;
    let sc = 1;
    if (p.squadView) { if (p.squadView !== r.squadView) return; sc += 2; }
    if (p.transferView) { if (p.transferView !== r.transferView) return; sc += 2; }
    if (p.academyView) { if (p.academyView !== r.academyView) return; sc += 2; }
    if (p.anchor) { if (p.anchor !== r.anchor) return; sc += 1; } else if (r.anchor) sc -= 0.5;
    if (sc > score) { score = sc; best = p; }
  });
  return best || NAV_PAGES.find((p) => p.tab === r.tab) || NAV_PAGES[0];
}

/** Back/forward history of screens, like FM's arrow buttons. */
export function useNavHistory(initial) {
  const [hist, setHist] = useState({ stack: [initial], i: 0 });
  const route = hist.stack[hist.i];
  const push = useCallback((r) => setHist((h) => {
    const cur = h.stack[h.i];
    if (cur && cur.tab === r.tab && cur.squadView === r.squadView && cur.transferView === r.transferView && cur.academyView === r.academyView && cur.anchor === r.anchor) return h;
    const stack = [...h.stack.slice(0, h.i + 1), r].slice(-50);
    return { stack, i: stack.length - 1 };
  }), []);
  const back = useCallback(() => setHist((h) => (h.i > 0 ? { ...h, i: h.i - 1 } : h)), []);
  const forward = useCallback(() => setHist((h) => (h.i < h.stack.length - 1 ? { ...h, i: h.i + 1 } : h)), []);
  return { route, push, back, forward, canBack: hist.i > 0, canForward: hist.i < hist.stack.length - 1 };
}

/** Hover/click dropdown used by the section headings and sub-menu items. */
export function NavDropdown({ label, active, items, onPick, big = false, current }) {
  const [open, setOpen] = useState(false);
  const closeT = useRef(null);
  const enter = () => { clearTimeout(closeT.current); setOpen(true); };
  const leave = () => { closeT.current = setTimeout(() => setOpen(false), 160); };
  useEffect(() => () => clearTimeout(closeT.current), []);
  return (
    <div className="relative" onMouseEnter={enter} onMouseLeave={leave}>
      <button type="button" onClick={() => (big ? onPick(items[0]) : setOpen((o) => !o))}
        className={big
          ? `flex h-full items-center gap-1 px-3 text-[12.5px] font-semibold uppercase tracking-[0.08em] transition ${active ? 'text-white' : 'text-white/55 hover:text-white'}`
          : `flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[13px] transition ${active ? 'bg-white/[0.08] font-medium text-white' : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'}`}>
        {label}<ChevronsDown className={`h-3 w-3 opacity-60 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {big && active && <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-full" style={{ background: 'var(--club-accent, #fff)', boxShadow: '0 0 12px var(--club-accent, #fff)' }} />}
      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 min-w-[200px] rounded-xl bg-slate-900/95 p-1.5 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.85)] ring-1 ring-white/10 backdrop-blur-xl">
          {items.map((it) => (it.children ? (
            <div key={it.id} className="py-0.5">
              <div className="px-3 pb-0.5 pt-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">{it.label}</div>
              {it.children.map((c) => (
                <button key={c.id} type="button" onClick={() => { setOpen(false); onPick(c); }}
                  className={`block w-full rounded-lg px-4 py-1.5 text-left text-[13px] transition ${current === c.id ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'}`}>{c.label}</button>
              ))}
            </div>
          ) : (
            <button key={it.id} type="button" onClick={() => { setOpen(false); onPick(it); }}
              className={`block w-full rounded-lg px-3 py-1.5 text-left text-[13px] transition ${current === it.id ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'}`}>{it.label}</button>
          )))}
        </div>
      )}
    </div>
  );
}

/** One tile in the control strip under the menus: icon, title, one live line, and where it takes you. */
export function StripTile({ icon: Icon, title, line, tone = 'text-slate-400', onClick, badge }) {
  return (
    <button type="button" onClick={onClick}
      className="group flex min-w-[170px] flex-1 items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5 text-left ring-1 ring-inset ring-white/[0.06] transition duration-150 hover:-translate-y-px hover:bg-white/[0.06] hover:ring-white/[0.12]">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-white/[0.1] to-white/[0.02] ring-1 ring-inset ring-white/[0.08]"><Icon className="h-4 w-4 text-slate-100" /></span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[12px] font-medium uppercase tracking-[0.06em] text-slate-400">{title}{badge}</span>
        <span className={`block truncate text-[13px] font-medium ${tone === 'text-slate-400' ? 'text-slate-100' : tone}`}>{line}</span>
      </span>
      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-600 transition group-hover:text-slate-300" />
    </button>
  );
}

/** The FM27 control panel: the key facts and actions for the section you're in. */
export function ControlStrip({ section, state, ui }) {
  const club = getUserClub(state);
  const go = (id) => ui.navigate(id);
  const squad = getSquad(state, club.id);
  const next = getNextUserFixture(state);
  const opp = next ? state.clubs[next.homeId === club.id ? next.awayId : next.homeId] : null;
  const days = next ? next.day - state.calendar.day : null;
  const nextLine = opp ? `${next.homeId === club.id ? 'vs' : '@'} ${opp.name} · ${days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'}`}` : 'No fixtures left';
  const t = club.tactics;
  const injured = squad.filter((p) => p.injuryDays > 0).length;
  const avgMorale = squad.length ? Math.round(squad.reduce((a, p) => a + p.morale, 0) / squad.length) : 0;
  const moraleWord = avgMorale >= 75 ? 'Very good' : avgMorale >= 60 ? 'Good' : avgMorale >= 45 ? 'Average' : 'Poor';
  const unread = state.inbox.filter((m) => !m.read).length;
  const pending = state.inbox.filter((m) => m.action && m.action.status === 'pending').length;
  const advice = squadReportFor(state).recommendations;
  const expiring = squad.filter((p) => p.contractYears <= 1).length;
  const sc = state.scouting;
  const windowOpen = isTransferWindow(state.calendar.day);
  const nws = nextWindowStart(state.calendar.day);
  const [mood, moodTone] = boardMood(state.board.confidence);
  const table = computeTable(state, club.division || 1);
  const pos = table.findIndex((r) => r.clubId === club.id) + 1;
  const report = state.training.lastReport;
  let tiles = [];
  if (section === 'portal') tiles = [
    { icon: Calendar, title: 'Next Match', line: nextLine, go: 'tactics.opposition' },
    { icon: Mail, title: 'Messages', line: `${unread} unread${pending ? ` · ${pending} need a reply` : ''}`, tone: pending ? 'text-amber-300' : undefined, go: 'portal.messages' },
    { icon: Trophy, title: 'League', line: table[pos - 1] && table[pos - 1].p > 0 ? `${ordinal(pos)} in ${DIVISION_NAMES[club.division || 1]}` : `${DIVISION_NAMES[club.division || 1]} · not started`, go: 'comp.league' }, // 3.0.1: no "6th" before a ball is kicked
    { icon: Landmark, title: 'Board', line: `${mood} (${state.board.confidence})`, tone: moodTone, go: 'club.board' },
  ];
  if (section === 'squad') tiles = [
    { icon: ClipboardList, title: 'Advice', line: `Insights (${advice.length})`, go: 'squad.advice' },
    { icon: HeartPulse, title: 'Dynamics', line: `Morale: ${moraleWord}`, tone: avgMorale >= 60 ? 'text-emerald-300' : avgMorale >= 45 ? 'text-amber-300' : 'text-rose-300', go: 'squad.dynamics' },
    { icon: Stethoscope, title: 'Medical', line: injured ? `${injured} injured` : 'No injuries', tone: injured ? 'text-rose-300' : 'text-emerald-300', go: 'squad.overview' },
    { icon: FileSignature, title: 'Contracts', line: expiring ? `${expiring} expiring this season` : 'All secure', tone: expiring ? 'text-amber-300' : undefined, go: 'squad.advice' },
  ];
  if (section === 'tactics') tiles = [
    { icon: Shield, title: 'Primary Tactic', line: `${t.formation} · ${t.mentality}`, go: 'tactics.overview' },
    { icon: Gauge, title: 'Familiarity', line: `${Math.round(t.fam || 0)}%`, tone: (t.fam || 0) >= 80 ? 'text-emerald-300' : 'text-amber-300', go: 'tactics.overview' },
    { icon: Telescope, title: 'Next Opposition', line: nextLine, go: 'tactics.opposition' },
    { icon: Flag, title: 'Set Pieces', line: 'Takers and routines', go: 'tactics.setpieces' },
  ];
  if (section === 'recruitment') tiles = [
    { icon: Wallet, title: 'Transfer Budget', line: `${formatMoney(Math.max(0, club.budget))} · wages ${formatMoney(getWageBill(state, club.id))}/wk`, go: 'rec.overview' },
    { icon: Telescope, title: 'Scouting', line: `${sc.activeAssignments.length}/${sc.scouts.length} scouts on assignment`, go: 'rec.scouting' },
    { icon: BookmarkPlus, title: 'Shortlist', line: `${sc.shortlist.length} player${sc.shortlist.length === 1 ? '' : 's'}`, go: 'rec.shortlist' },
    { icon: ArrowLeftRight, title: 'Transfer Window', line: windowOpen ? 'Open' : nws ? `Opens ${gameDate(state.calendar.season, nws)}` : 'Closed', tone: windowOpen ? 'text-emerald-300' : undefined, go: 'rec.buy' },
  ];
  if (section === 'training') tiles = [
    { icon: Dumbbell, title: 'Schedule', line: `${planSchedule(state.training).name} week${planSchedule(state.training).intensity !== 'Normal' ? ` · ${planSchedule(state.training).intensity}` : ''}`, go: 'training.overview' },
    { icon: Activity, title: 'Training Performances', line: report ? `${report.improved ? report.improved.length : 0} improving` : 'No report yet', go: 'training.overview' },
    { icon: Telescope, title: 'Next Opposition', line: nextLine, go: 'tactics.opposition' },
    { icon: Users, title: 'Individual Training', line: 'Focus and development', go: 'training.individual' },
  ];
  if (section === 'club') tiles = [
    { icon: Landmark, title: 'Board', line: `${mood} · ${boardExpectation(state).text}`, tone: moodTone, go: 'club.board' },
    { icon: Wallet, title: 'Finances', line: `${formatMoney(club.budget)} balance`, tone: club.budget < 0 ? 'text-rose-300' : undefined, go: 'club.finances' },
    { icon: Building2, title: 'Facilities', line: `Stadium ${state.facilities.stadium} · Training ${state.facilities.training} · Medical ${state.facilities.medical}`, go: 'club.facilities' },
    { icon: UserCog, title: 'Staff', line: 'Coaches and scouts', go: 'club.staff' },
  ];
  if (!tiles.length) return null;
  return (
    <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
      {tiles.map((x) => <StripTile key={x.title} icon={x.icon} title={x.title} line={x.line} tone={x.tone} onClick={() => go(x.go)} />)}
    </div>
  );
}

/** 2.13: Continue, with a drop-down to keep going until something happens. Always stops early for matchday,
 * deadline day, the end of the season or a message that needs a reply. */
export function ContinueButton({ state, dispatch }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const day = state.calendar.day;
  const next = getNextUserFixture(state);
  const inWindow = isTransferWindow(day);
  const nws = nextWindowStart(day);
  const days = (n) => `${n} day${n === 1 ? '' : 's'}`;
  const items = [
    { id: 'day', label: 'Next day', sub: gameDate(state.calendar.season, day + 1), action: { type: 'ADVANCE_DAY' } },
    { id: 'week', label: 'One week', sub: 'Seven days ahead', action: { type: 'ADVANCE_UNTIL', payload: { until: 'week' } } },
    next && { id: 'match', label: 'Next match', sub: `${state.clubs[next.homeId === state.userClubId ? next.awayId : next.homeId].name} · in ${days(next.day - day)}`, action: { type: 'ADVANCE_UNTIL', payload: { until: 'match' } } },
    inWindow ? { id: 'window', label: 'Transfer window closes', sub: 'Stops on the first day after', action: { type: 'ADVANCE_UNTIL', payload: { until: 'window' } } }
      : nws ? { id: 'window', label: 'Transfer window opens', sub: gameDate(state.calendar.season, nws), action: { type: 'ADVANCE_UNTIL', payload: { until: 'window' } } } : null,
  ].filter(Boolean);
  const go = (a) => { setOpen(false); dispatch(a); };
  return (
    <div ref={ref} className="relative my-2 mr-3 flex">
      <button type="button" onClick={() => go({ type: 'ADVANCE_DAY' })} className="flex items-center gap-2 rounded-l-lg bg-gradient-to-r from-fuchsia-500 to-pink-500 pl-5 pr-3 text-[13px] font-semibold text-white shadow-[0_8px_24px_-8px_rgba(236,72,153,0.75)] ring-1 ring-inset ring-white/20 transition hover:brightness-110 active:scale-[0.98]">Continue <ChevronRight className="h-4 w-4" /></button>
      <button type="button" aria-label="Continue until" title="Continue until…" onClick={() => setOpen((o) => !o)} className={`flex items-center rounded-r-lg border-l border-white/25 bg-pink-500 px-1.5 text-white ring-1 ring-inset ring-white/20 transition hover:brightness-110 ${open ? 'brightness-110' : ''}`}><ChevronsDown className={`h-3.5 w-3.5 transition ${open ? 'rotate-180' : ''}`} /></button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-1.5 w-64 rounded-xl bg-slate-900/95 p-1.5 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.85)] ring-1 ring-white/10 backdrop-blur-xl">
          <div className="px-2.5 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Continue until</div>
          {items.map((it) => (
            <button key={it.id} type="button" role="menuitem" onClick={() => go(it.action)} className="block w-full rounded-lg px-2.5 py-1.5 text-left transition hover:bg-white/[0.06]">
              <span className="block text-[13px] font-medium text-slate-100">{it.label}</span>
              <span className="block truncate text-[11px] text-slate-500">{it.sub}</span>
            </button>
          ))}
          <div className="mt-1 border-t border-white/[0.06] px-2.5 pb-1 pt-1.5 text-[11px] leading-snug text-slate-500">Stops early for matchday, deadline day, or a message that needs a reply.</div>
        </div>
      )}
    </div>
  );
}

/** 2.13: the weekly autosaves and the pre-match save, newest first. */
export function AutosavesModal({ dispatch, notify, onClose }) {
  const [saves, setSaves] = useState(null);
  useEffect(() => { let live = true; listAutosaves().then((x) => { if (live) setSaves(x); }); return () => { live = false; }; }, []);
  const when = (iso) => { try { return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
  const load = async (key) => {
    const s = await loadAutosave(key);
    if (!s) { notify('That autosave could not be read.', 'error'); return; }
    dispatch({ type: 'LOAD_STATE', payload: { state: s } });
    notify('Autosave loaded.', 'success');
    onClose();
  };
  return (
    <Modal title="Autosaves" onClose={onClose}>
      <p className="mb-3 text-[13px] text-slate-400">A save every in-game week (the last 3 are kept) and one before each match. Loading one replaces your current game, so save first if you want to keep it.</p>
      {saves === null ? <p className="py-6 text-center text-sm text-slate-500">Loading…</p> : saves.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">No autosaves yet. They appear as you play.</p> : (
        <ul className="space-y-1.5">
          {saves.map((e) => (
            <li key={e.key} className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2 ring-1 ring-inset ring-white/[0.06]">
              <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase ${e.kind === 'prematch' ? 'bg-amber-400/10 text-amber-300 ring-1 ring-inset ring-amber-400/20' : 'bg-sky-400/10 text-sky-300 ring-1 ring-inset ring-sky-400/20'}`}>{e.kind === 'prematch' ? 'Match' : 'Weekly'}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-100">{e.label} · {gameDate(e.season, e.day)}</span>
                <span className="block truncate text-[11px] text-slate-500">{e.club} · Season {e.season} · saved {when(e.savedAt)}</span>
              </span>
              <Btn size="sm" onClick={() => load(e.key)}>Load</Btn>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

/** Desktop header in the FM27 layout: section bar (club colours), sub-menu bar, quick buttons. */
export function FMNav({ state, dispatch, ui, nav, unread }) {
  const club = getUserClub(state);
  const page = pageForRoute(nav.route);
  // 2.34.1: the Cup menu item carries the real cup's name (FA Cup, Copa del Rey…)
  const sections = NAV_SECTIONS.map((s) => ({ ...s, items: s.items.map((it) => (it.children ? { ...it, children: it.children.map((c) => (c.id === 'comp.cup' ? { ...c, label: cupName(state) } : c)) } : it)) }));
  const section = sections.find((s) => s.id === page.section) || sections[0];
  const today = getTodayUserFixture(state);
  const seasonOver = isSeasonOver(state);
  let primary;
  const issues = today ? prematchChecks(state).filter((c) => c.level !== 'info').length : 0;
  if (today) primary = <button type="button" onClick={ui.openPreMatch} title={issues ? `${issues} pre-match warning${issues === 1 ? '' : 's'}` : 'Team ready'} className="relative my-2 mr-3 flex items-center gap-2 rounded-lg bg-gradient-to-b from-amber-300 to-amber-400 px-4 text-[13px] font-semibold text-amber-950 shadow-[0_8px_22px_-8px_rgba(251,191,36,0.7)] transition hover:from-amber-200 hover:to-amber-300 active:scale-[0.98]"><Play className="h-4 w-4" /> Play Match{issues > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-[#0a0d17]">{issues}</span>}</button>;
  else if (seasonOver) primary = <button type="button" onClick={() => dispatch({ type: 'START_NEW_SEASON' })} className="my-2 mr-3 flex items-center gap-2 rounded-lg bg-gradient-to-b from-emerald-300 to-emerald-400 px-4 text-[13px] font-semibold text-emerald-950 shadow-[0_8px_22px_-8px_rgba(16,185,129,0.7)] transition hover:from-emerald-200 hover:to-emerald-300 active:scale-[0.98]"><Repeat className="h-4 w-4" /> New Season</button>;
  else primary = <ContinueButton state={state} dispatch={dispatch} />;
  const arrow = 'flex h-7 w-7 items-center justify-center rounded-md text-white/60 transition hover:bg-white/10 hover:text-white disabled:opacity-25';
  return (
    <header className="sticky top-0 z-30 hidden md:block" style={{ '--club-accent': club.primary }}>
      {/* section bar: dark glass with a soft wash and a thin line in the club's colours */}
      <div className="relative z-20 flex h-[52px] items-stretch border-b border-white/[0.06] bg-[#0a0d17]/85 backdrop-blur-xl">
        <div className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(600px 120px at 0% 0%, ${club.primary}55, transparent 70%)` }} />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px]" style={{ background: `linear-gradient(90deg, ${club.primary}, ${club.secondary || club.primary} 35%, transparent 75%)` }} />
        <div className="relative flex items-center gap-1.5 pl-3 pr-2">
          <button type="button" className={arrow} onClick={nav.back} disabled={!nav.canBack} title="Back"><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" className={arrow} onClick={nav.forward} disabled={!nav.canForward} title="Forward"><ChevronRight className="h-4 w-4" /></button>
          <button type="button" onClick={() => ui.navigate('club.overview')} title={club.name} className="ml-1.5 mr-2 transition hover:scale-105">
            <Crest club={club} className="h-9 w-9 drop-shadow"><span className="flex h-8 w-8 items-center justify-center rounded-lg text-[10.5px] font-extrabold shadow-[0_4px_14px_-4px_rgba(0,0,0,0.7)] ring-1 ring-white/20" style={{ backgroundColor: club.primary, color: club.secondary }}>{club.short}</span></Crest>
          </button>
        </div>
        <nav className="relative flex items-stretch" data-tour="nav">
          {sections.map((s) => (
            <NavDropdown key={s.id} big label={s.label} active={s.id === section.id} items={s.items} current={page.id}
              onPick={(it) => ui.navigate(it.children ? it.children[0].id : it.id)} />
          ))}
        </nav>
        <div className="relative ml-auto flex items-center gap-2 pr-0">
          <div className="w-40 2xl:w-60" data-tour="search"><GlobalSearch state={state} ui={ui} /></div>
          {state.deadline && !state.deadline.done && state.deadline.day === state.calendar.day && ui.openDeadline && (
            <button type="button" onClick={ui.openDeadline} className="flex shrink-0 animate-pulse items-center gap-1.5 rounded-md bg-amber-500 px-2.5 py-1.5 text-[11px] font-black uppercase text-slate-950">
              <Timer className="h-3.5 w-3.5" /> Deadline {String(Math.min(state.deadline.hour, DEADLINE_CLOSE)).padStart(2, '0')}:00
            </button>
          )}
          <div data-tour="menu"><GameMenu actions={ui.saveActions || []} dispatch={dispatch} prefs={ui.prefs} setPrefs={ui.setPrefs} /></div>
          <div className="whitespace-nowrap pl-2 text-right leading-tight">
            <div className="text-[12.5px] font-semibold tabular-nums text-white">{gameDate(state.calendar.season, state.calendar.day)}</div>
            <div className="hidden text-[10.5px] text-white/45 2xl:block">Season {state.calendar.season} · {DIVISION_NAMES[club.division || 1]}</div>
          </div>
          <span data-tour="continue" className="flex">{primary}</span>
        </div>
      </div>
      {/* sub-menu bar */}
      <div className="relative z-10 flex items-center gap-1 border-b border-white/[0.05] bg-[#0a0d17]/70 px-4 py-1.5 backdrop-blur-xl">
        <span className="mr-3 text-[15px] font-semibold tracking-tight text-white">{section.label}</span>
        {section.items.map((it) => (it.children ? (
          <NavDropdown key={it.id} label={it.label} active={it.children.some((c) => c.id === page.id)} items={it.children} current={page.id} onPick={(c) => ui.navigate(c.id)} />
        ) : (
          <button key={it.id} type="button" onClick={() => ui.navigate(it.id)}
            className={`rounded-md px-2.5 py-1.5 text-[13px] transition ${page.id === it.id ? 'bg-white/[0.08] font-medium text-white' : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'}`}>{it.label}</button>
        )))}
        <div className="ml-auto flex items-center gap-1.5 py-1">
          <span data-tour="budget" className="mr-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-400/[0.08] px-3 py-1 text-[12px] tabular-nums ring-1 ring-inset ring-emerald-400/15">
            <Wallet className="h-3.5 w-3.5 text-emerald-400" /><span className={club.budget < 0 ? 'font-semibold text-rose-400' : 'font-semibold text-slate-100'}>{formatMoney(club.budget)}</span>
          </span>
          <button type="button" data-tour="messages" onClick={() => ui.navigate('portal.messages')} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] text-slate-300 ring-1 ring-inset ring-white/[0.07] transition hover:bg-white/[0.06] hover:text-white">
            <Mail className="h-3.5 w-3.5" /> Messages{unread > 0 && <span className="rounded-full bg-fuchsia-500 px-1.5 text-[10px] font-semibold text-white">{unread}</span>}
          </button>
          <button type="button" onClick={() => ui.navigate('squad.overview')} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] text-slate-300 ring-1 ring-inset ring-white/[0.07] transition hover:bg-white/[0.06] hover:text-white"><Users className="h-3.5 w-3.5" /> First Team</button>
          <button type="button" onClick={() => ui.navigate('rec.database')} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] text-slate-300 ring-1 ring-inset ring-white/[0.07] transition hover:bg-white/[0.06] hover:text-white"><Search className="h-3.5 w-3.5" /> Player Database</button>
        </div>
      </div>
      {ui.prefs && (ui.prefs.bookmarks || []).length > 0 && (
        <div className="border-b border-white/[0.04] bg-[#0a0d17]/60 px-4 py-1 backdrop-blur-xl"><BookmarksStrip prefs={ui.prefs} setPrefs={ui.setPrefs} ui={ui} /></div>
      )}
    </header>
  );
}

/* ---------- FM27-style Messages screen ---------- */

/** Who a message comes from, worked out from its topic (messages don't store a sender). */
export function messageSender(state, msg) {
  const lead = (role) => (state.people ? staffInRole(state, state.userClubId, role)[0] : null);
  const st = { coach: lead('coach'), physio: lead('physio'), youth: lead('youth'), assistant: lead('assistant') };
  const nm = (s, role) => (s && s.name ? { name: s.name, role } : { name: role, role: '' });
  switch (msg.category) {
    case 'match': case 'training': return nm(st.coach, 'First-Team Coach');
    case 'medical': return nm(st.physio, 'Head Physio');
    case 'academy': return nm(st.youth, 'Head of Youth Development');
    case 'scouting': return nm(state.scouting && state.scouting.scouts[0], 'Chief Scout');
    case 'transfer': case 'contract': return { name: 'Director of Football', role: '' };
    case 'finance': case 'facilities': return { name: 'Club Secretary', role: '' };
    case 'board': return { name: 'Chairman', role: '' };
    case 'press': return { name: 'Media Officer', role: '' };
    case 'news': return { name: 'FM-Lite News', role: '' };
    case 'cup': return { name: 'Competitions', role: '' };
    case 'achievement': return { name: 'Club Historian', role: '' };
    default: return nm(st.assistant, 'Assistant Manager');
  }
}
/** A steady, believable time of day for each message (purely cosmetic). */
export function messageTime(msg) {
  let h = 0;
  for (let i = 0; i < msg.id.length; i += 1) h = (h * 31 + msg.id.charCodeAt(i)) >>> 0;
  const mins = 8 * 60 + (h % (14 * 60));
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}
/** Extra topic tags shown on the right of a message, like FM27's "Match · Tactics". */
export function messageTags(msg) {
  const tags = [inboxCat(msg).label];
  const a = msg.action;
  if (a && a.kind === 'transferOffer') tags.push('Offer');
  if (a && a.kind === 'negotiation') tags.push('Talks');
  if (a && a.kind === 'contractDemand') tags.push('Contract');
  if (msg.category === 'match' && /prepar|opposition|preview|matchday/i.test(msg.title)) tags.push('Tactics');
  if (msg.ref && msg.ref.playerId && !tags.includes('Player')) tags.push('Player');
  return [...new Set(tags)].slice(0, 2);
}

export const MESSAGE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'unread', label: 'Unread' },
];

export function InboxScreen({ state, dispatch, ui }) {
  const [filter, setFilter] = useState('all');
  const [group, setGroup] = useState('all');
  const [selectedId, setSelectedId] = useState(ui.focusMessageId || null);
  useEffect(() => { if (ui.focusMessageId) setSelectedId(ui.focusMessageId); }, [ui.focusMessageId]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const isPhone = useMediaQuery('(max-width: 767px)');
  const isTask = (m) => m.action && m.action.status === 'pending';
  const lastDay = state.calendar.day;
  const counts = {
    all: state.inbox.length,
    new: state.inbox.filter((m) => m.season === state.calendar.season && m.day >= lastDay - 1).length,
    tasks: state.inbox.filter(isTask).length,
    unread: state.inbox.filter((m) => !m.read).length,
  };
  let shown = state.inbox;
  if (filter === 'new') shown = shown.filter((m) => m.season === state.calendar.season && m.day >= lastDay - 1);
  if (filter === 'tasks') shown = shown.filter(isTask);
  if (filter === 'unread') shown = shown.filter((m) => !m.read);
  if (group !== 'all') shown = shown.filter((m) => inboxCat(m).group === group);
  const selected = state.inbox.find((m) => m.id === selectedId) || shown[0] || null;
  const open = (m) => {
    setSelectedId(m.id);
    setSheetOpen(true);
    if (!m.read) dispatch({ type: 'MARK_READ', payload: { messageId: m.id } });
  };
  // group by day, newest first, like FM27's date headings
  const byDay = [];
  shown.forEach((m) => {
    const key = `${m.season || state.calendar.season}-${m.day}`;
    const last = byDay[byDay.length - 1];
    if (last && last.key === key) last.items.push(m);
    else byDay.push({ key, label: gameDate(m.season || state.calendar.season, m.day), items: [m] });
  });

  return (
    <div className="grid gap-4 md:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
      <section className="flex min-h-[60vh] flex-col overflow-hidden rounded-xl border border-white/5 bg-slate-900/70">
        <div className="flex items-center justify-between px-3 pb-2 pt-3">
          <h2 className="text-[13px] font-black uppercase tracking-wide text-white">Messages</h2>
          <div className="flex items-center gap-1">
            <select value={group} onChange={(e) => setGroup(e.target.value)} title="Filter by topic"
              className="rounded-md border border-white/10 bg-slate-950 px-1.5 py-1 text-[11px] text-slate-300">
              {INBOX_FILTERS.map((g) => <option key={g} value={g}>{g === 'all' ? 'All topics' : INBOX_GROUPS[g].label}</option>)}
            </select>
            <button type="button" onClick={() => dispatch({ type: 'MARK_ALL_READ' })} title="Mark all as read"
              className="rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"><MailOpen className="h-4 w-4" /></button>
          </div>
        </div>
        <div className="flex gap-1 px-3 pb-2" role="tablist" aria-label="Message filters">
          {MESSAGE_FILTERS.map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
              className={`rounded-md border px-2.5 py-1 text-[12px] font-semibold transition ${filter === f.id ? 'border-fuchsia-500 bg-fuchsia-600 text-white' : 'border-white/10 bg-slate-950/60 text-slate-300 hover:bg-white/5'}`}>
              {f.label}{(f.id === 'tasks' || f.id === 'unread') && ` (${counts[f.id]})`}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto md:max-h-[calc(100vh-260px)]">
          {byDay.map((d) => (
            <div key={d.key}>
              <div className="sticky top-0 z-10 border-y border-white/5 bg-slate-950/90 px-3 py-1 text-[11px] font-semibold text-slate-400 backdrop-blur">{d.label}</div>
              {d.items.map((m) => {
                const cat = inboxCat(m);
                const from = messageSender(state, m);
                const active = selected && selected.id === m.id;
                return (
                  <button key={m.id} type="button" onClick={() => open(m)}
                    className={`flex w-full gap-2.5 border-b border-l-[3px] border-b-white/5 px-3 py-2 text-left transition ${cat.style.border} ${active ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]'}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] text-slate-400">{from.name}</span>
                      <span className={`block truncate text-[13.5px] ${m.read ? 'text-slate-400' : 'font-semibold text-white'}`}>{m.title}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="flex gap-1">
                        {isTask(m) && <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">Task</span>}
                        {messageTags(m).map((tg) => <span key={tg} className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">{tg}</span>)}
                      </span>
                      <span className="text-[10.5px] text-slate-500">{messageTime(m)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
          {!shown.length && <p className="px-3 py-6 text-sm text-slate-500">No messages here.</p>}
        </div>
      </section>
      <section className="hidden min-w-0 rounded-xl border border-white/5 bg-slate-900/70 p-4 md:block">
        {selected ? (
          <>
            <div className="mb-2 flex items-center justify-between gap-3 text-[11px] text-slate-400">
              <span>From <span className="font-semibold text-slate-200">{messageSender(state, selected).name}</span>{messageSender(state, selected).role ? ` · ${messageSender(state, selected).role}` : ''}</span>
              <span>{messageTime(selected)}</span>
            </div>
            {selected.category === 'cup' && /draw/i.test(selected.title) && latestDrawnRound(state) && ui.openCupDraw && (
              <button type="button" onClick={ui.openCupDraw} className="mb-3 inline-flex items-center gap-1.5 rounded-md bg-gradient-to-r from-fuchsia-600 to-pink-500 px-3 py-1.5 text-[12px] font-bold text-white"><Play className="h-3.5 w-3.5" /> Watch the draw</button>
            )}
            <MessageDetail key={selected.id} msg={selected} state={state} dispatch={dispatch} ui={ui} />
          </>
        ) : <p className="text-sm text-slate-500">No messages.</p>}
      </section>
      {isPhone && sheetOpen && selected && (
        <Modal title={selected.title} onClose={() => setSheetOpen(false)}>
          <MessageDetail key={selected.id} msg={selected} state={state} dispatch={dispatch} ui={ui} />
        </Modal>
      )}
    </div>
  );
}

export const TABS = [
  { id: 'home', label: 'Home', icon: Home, Component: HomeTab },
  { id: 'messages', label: 'Messages', icon: Mail, Component: InboxScreen },
  { id: 'recruitment', label: 'Recruitment', icon: Telescope, Component: RecruitmentOverview },
  { id: 'squad', label: 'Squad', icon: Users, Component: SquadTab },
  { id: 'tactics', label: 'Tactics', icon: Shield, Component: TacticsTab },
  { id: 'training', label: 'Training', icon: Dumbbell, Component: TrainingTab },
  { id: 'league', label: 'League', icon: Trophy, Component: LeagueTab },
  { id: 'cup', label: 'Cup', icon: Medal, Component: CupTab },
  { id: 'transfers', label: 'Transfers', icon: ArrowLeftRight, Component: TransfersTab },
  { id: 'centre', label: 'Transfer Centre', icon: Handshake, Component: TransferCentreTab },
  { id: 'finances', label: 'Finances', icon: Wallet, Component: FinancesTab },
  { id: 'academy', label: 'Academy', icon: GraduationCap, Component: AcademyTab },
  { id: 'facilities', label: 'Facilities', icon: Building2, Component: FacilitiesTab },
  { id: 'internationals', label: 'International', icon: Globe, Component: InternationalsTab },
  { id: 'club', label: 'Club', icon: Landmark, Component: ClubTab },
  { id: 'board', label: 'Board', icon: Landmark, Component: BoardTab },
  { id: 'fans', label: 'Supporters', icon: Landmark, Component: SupportersTab },
  { id: 'manager', label: 'Manager', icon: Landmark, Component: ManagerTab },
  { id: 'search', label: 'Player Database', icon: Telescope, Component: SearchTab },
  { id: 'review', label: 'Season Review', icon: Landmark, Component: ReviewTab },
  { id: 'comps', label: 'Other Cups', icon: Medal, Component: CompsTab },
  { id: 'continental', label: 'Continental', icon: Medal, Component: ContinentalTab },
  { id: 'datahub', label: 'Data Hub', icon: Telescope, Component: DataHubTab }, // 2.50
  { id: 'social', label: 'Social', icon: Mail, Component: SocialTab }, // 2.51
  { id: 'kits', label: 'Kits', icon: Landmark, Component: KitsTab }, // 2.54
  { id: 'trophies', label: 'Trophy Cabinet', icon: Trophy, Component: TrophiesTab }, // 2.55
  { id: 'identity', label: 'Identity', icon: Shield, Component: IdentityTab }, // 2.58
];

export default function FootballManagerGame() {
  const [state, baseDispatch] = useReducer(gameReducer, null, () => {
    const s = Persistence.load(CONFIG.SAVE_KEY_AUTO);
    return s ? produce(s, (d) => tidyUserLineup(d)) : s;
  });
  // 2.6: transfer windows and cup dates on screen follow this career's calendar.
  applySeasonCalendar(state);
  setMoneyScale(state); // 2.40: amounts on screen use this career's money scale
  // Slow actions (Continue, quick-sim, new season) run in a background worker so the screen never freezes.
  // While one runs, the game shows "Processing" and ignores other clicks, so nothing can change the world mid-way.
  const stateRef = useRef(state);
  stateRef.current = state;
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [titleOpen, setTitleOpen] = useState(() => !!state); // 2.53: the title screen greets you when the game opens with a career
  const titleFileRef = useRef(null);
  const dispatch = useCallback((action) => {
    if (busyRef.current) return;
    if (!stateRef.current || !BACKGROUND_ACTIONS.has(action.type)) { baseDispatch(action); return; }
    busyRef.current = true;
    const timer = setTimeout(() => setBusy(true), 120); // quick days don't flash the overlay
    runInBackground(stateRef.current, action)
      .then((next) => { if (next !== stateRef.current) baseDispatch({ type: 'REPLACE_STATE', payload: { state: next } }); })
      .catch((err) => { console.error(err); baseDispatch(action); })
      .finally(() => { clearTimeout(timer); busyRef.current = false; setBusy(false); });
  }, []);
  const nav = useNavHistory({ tab: 'home' });
  const tab = nav.route.tab;
  const navPush = nav.push;
  const setTab = useCallback((t) => navPush({ tab: t }), [navPush]);
  const [squadView, setSquadViewRaw] = useState('Players');
  const [transferView, setTransferViewRaw] = useState('Buy');
  const [academyView, setAcademyViewRaw] = useState('Youth Academy');
  const setSquadView = useCallback((v) => { setSquadViewRaw(v); navPush({ tab: 'squad', squadView: v }); }, [navPush]);
  const setTransferView = useCallback((v) => { setTransferViewRaw(v); navPush({ tab: 'transfers', transferView: v }); }, [navPush]);
  const setAcademyView = useCallback((v) => { setAcademyViewRaw(v); navPush({ tab: 'academy', academyView: v }); }, [navPush]);
  const navigate = useCallback((id) => {
    const p = NAV_PAGE[id];
    if (p) navPush({ tab: p.tab, squadView: p.squadView, transferView: p.transferView, academyView: p.academyView, anchor: p.anchor });
  }, [navPush]);
  useEffect(() => { if (typeof window !== 'undefined' && window.FM_TEST) window.__fmNav = navigate; }, [navigate]); // test hook (3.0.1)
  // Apply a route (also when going back/forward): sub-views, then scroll to the anchor or the top.
  useEffect(() => {
    const r = nav.route;
    if (r.squadView) setSquadViewRaw(r.squadView);
    if (r.transferView) setTransferViewRaw(r.transferView);
    if (r.academyView) setAcademyViewRaw(r.academyView);
    if (r.anchor) setTimeout(() => { const el = document.getElementById(`anchor-${r.anchor}`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
    else window.scrollTo({ top: 0 });
  }, [nav.route]);
  const navFileRef = useRef(null);
  const [focusMessageId, setFocusMessageId] = useState(null);
  const [cupDrawOpen, setCupDrawOpen] = useState(false);
  const openMessage = useCallback((id) => { setFocusMessageId(id); navPush({ tab: 'messages' }); }, [navPush]);
  const [clubViewId, setClubViewId] = useState(null);
  const [prefs, setPrefs] = useUiPrefs();
  setAttrScale(prefs); // 2.42: attributes on 1–100 (or 1–20)
  useEffect(() => { loadGraphics(); }, []); // 2.47: your own badges, faces and logos (desktop app)
  const [liveMatch, setLiveMatch] = useState(null);
  const [liveVenue, setLiveVenue] = useState(null); // 2.11: the ground for the 3D view
  const [liveBroadcast, setLiveBroadcast] = useState(null); // 2.48: TV presentation
  const [preMatchOpen, setPreMatchOpen] = useState(false);
  const [negotiatingId, setNegotiatingId] = useState(null);
  const [profileId, setProfileId] = useState(null);
  const [dealId, setDealId] = useState(null);
  const [termsId, setTermsId] = useState(null);
  const [saleId, setSaleId] = useState(null);
  const [loanReq, setLoanReq] = useState(null);
  const [talkId, setTalkId] = useState(null); // 2.26
  const [editorOpen, setEditorOpen] = useState(false);
  const [staffId, setStaffId] = useState(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [autosavesOpen, setAutosavesOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const notify = useCallback((text, tone = 'info') => setToast({ text, tone, id: Date.now() }), []);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);
  const cloud = useCloudSave(state, notify);
  const lastNegId = state && state.contracts && state.contracts.lastResult ? state.contracts.lastResult.id : null;
  const seenNeg = useRef(lastNegId);
  useEffect(() => {
    if (!lastNegId || seenNeg.current === lastNegId) return;
    seenNeg.current = lastNegId;
    const r = state.contracts.lastResult;
    if (r.kind === 'transfer') setToast({ text: r.text, tone: r.outcome === 'accepted' ? 'success' : 'error', id: Date.now() });
  }, [lastNegId, state]);
  // Browsers only allow about 5 MB of storage; a Big world can outgrow that (the desktop app has no limit).
  const warnedFull = useRef(false);
  const unsaved = useRef(null); // a state still waiting for its autosave, written straight away if the app closes
  useEffect(() => {
    const flush = () => { if (unsaved.current) { Persistence.save(CONFIG.SAVE_KEY_AUTO, unsaved.current); unsaved.current = null; } };
    window.addEventListener('beforeunload', flush);
    return () => window.removeEventListener('beforeunload', flush);
  }, []);
  useEffect(() => {
    if (!state) return undefined;
    // 3.0.3: a big world is ~12 MB of save text, so wait until clicking stops and the browser is idle before writing it.
    let idle = null;
    unsaved.current = state;
    const t = setTimeout(() => {
      const run = () => {
      unsaved.current = null;
      const ok = Persistence.save(CONFIG.SAVE_KEY_AUTO, state);
      runAutosaves(state); // 2.13: weekly rolling slots + a save before each match (IndexedDB / desktop database)
      if (!ok && !warnedFull.current) {
        warnedFull.current = true;
        setToast({ text: 'Autosave failed: this world is too big for browser storage. Use Game menu → Export to keep your career, or play in the desktop app (no size limit).', tone: 'error', id: Date.now() });
      }
      };
      if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(run, { timeout: 3000 });
      else run();
    }, 1200);
    return () => { clearTimeout(t); if (idle !== null && window.cancelIdleCallback) window.cancelIdleCallback(idle); };
  }, [state]);

  const jump = useCallback((key) => {
    const b = BOOKMARK_TARGETS[key];
    if (!b) return;
    navPush({ tab: b.tab, squadView: b.squadView, transferView: b.transferView, academyView: b.academyView, anchor: b.anchor });
  }, [navPush]);
  // Deadline day: open the screen automatically the first time the day comes round.
  const [deadlineOpen, setDeadlineOpen] = useState(false);
  const deadlineKey = state && state.deadline && !state.deadline.done && state.deadline.day === state.calendar.day ? `${state.deadline.season}-${state.deadline.day}` : null;
  const seenDeadline = useRef(null);
  useEffect(() => {
    if (!deadlineKey || seenDeadline.current === deadlineKey) return;
    seenDeadline.current = deadlineKey;
    setDeadlineOpen(true);
  }, [deadlineKey]);
  // Achievement toasts.
  const achCount = state && state.achievements ? Object.keys(state.achievements.unlocked).length : 0;
  const seenAch = useRef(null);
  const [achPopup, setAchPopup] = useState(null);
  useEffect(() => {
    if (!state || !state.achievements) return;
    if (seenAch.current === null) { seenAch.current = achCount; return; }
    if (achCount > seenAch.current) {
      const latest = Object.entries(state.achievements.unlocked).sort((a, b) => (b[1].season - a[1].season) || (b[1].day - a[1].day))[0];
      const a = latest && ACH[latest[0]];
      if (a) setAchPopup({ a, count: achCount, key: Date.now() }); // 2.55: the tiered pop-up
    }
    seenAch.current = achCount;
  }, [achCount, state]);
  const ui = useMemo(() => ({
    openDeadline: () => setDeadlineOpen(true),
    openAutosaves: () => setAutosavesOpen(true),
    notify, goTo: setTab, openPreMatch: () => setPreMatchOpen(true), openNegotiation: (id) => setNegotiatingId(id), openPlayer: (id) => setProfileId(id), openDeal: (id) => setDealId(id), openTerms: (playerId) => { setDealId(null); setTermsId(playerId); }, openSale: (messageId) => setSaleId(messageId), openLoan: (req) => setLoanReq(req), openTalk: (id) => setTalkId(id), openEditor: () => setEditorOpen(true), openLeagueDetail: () => setDetailOpen(true), openStaff: (id) => setStaffId(id), squadView, setSquadView, transferView, setTransferView, cloud,
    academyView, setAcademyView, openClub: (id) => setClubViewId(id), jump, prefs, setPrefs, navigate, openMessage, focusMessageId, openCupDraw: () => setCupDrawOpen(true),
  }), [notify, setTab, openMessage, focusMessageId, squadView, transferView, academyView, setSquadView, setTransferView, setAcademyView, cloud, jump, prefs, setPrefs, navigate]);

  if (!state) {
    return (
      <>
        <NewGameScreen dispatch={dispatch} notify={notify} cloud={cloud} />
        <Toast toast={toast} />
      </>
    );
  }

  const todayFixture = getTodayUserFixture(state);
  const unread = state.inbox.filter((m) => !m.read).length;
  const Active = (TABS.find((t) => t.id === tab) || TABS[0]).Component;

  return (
    <div className={`min-h-screen bg-slate-950 text-slate-100 ${prefs.density === 'compact' ? 'density-compact' : ''}`}>
      <style>{DENSITY_CSS}</style>
      <div className="md:hidden"><TopBar state={state} dispatch={dispatch} ui={ui} /></div>
      <input ref={navFileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => importSaveFile(e, dispatch, ui)} />
      <FMNav state={state} dispatch={dispatch} unread={unread} nav={nav}
        ui={{ ...ui, saveActions: makeSaveActions(state, dispatch, ui, () => navFileRef.current && navFileRef.current.click()) }} />
      <main className="mx-auto max-w-[1600px] px-3 pb-28 pt-3 md:px-5 md:py-4">
        <div className="hidden md:block"><ControlStrip section={pageForRoute(nav.route).section} state={state} ui={ui} /></div>
        <div className="mb-3 flex items-center gap-2 md:hidden">
          {(() => { const t = TABS.find((x) => x.id === tab) || TABS[0]; const Icon = t.icon; return <><Icon className="h-5 w-5 text-emerald-400" /><h1 className="text-lg font-semibold">{t.label}</h1></>; })()}
        </div>
        <TabErrorBoundary tab={tab} onHome={() => setTab('home')}>
          <div key={tab} className="fm-page-in"><Active state={state} dispatch={dispatch} ui={ui} /></div>
        </TabErrorBoundary>
      </main>
      <MobileNav tab={tab} setTab={setTab} unread={unread} />

      {negotiatingId && (
        <NegotiationModal key={negotiatingId} state={state} playerId={negotiatingId} dispatch={dispatch} onClose={() => setNegotiatingId(null)} />
      )}
      {state.manager && state.manager.sacked && !liveMatch && <SackedModal state={state} dispatch={dispatch} />}
      {staffId && !liveMatch && <StaffProfileModal key={staffId} state={state} personId={staffId} ui={ui} onClose={() => setStaffId(null)} />}
      {autosavesOpen && !liveMatch && <AutosavesModal dispatch={dispatch} notify={notify} onClose={() => setAutosavesOpen(false)} />}
      {detailOpen && !liveMatch && <LeagueDetailModal state={state} dispatch={dispatch} onClose={() => setDetailOpen(false)} />}
      {editorOpen && !liveMatch && <EditorModal state={state} dispatch={dispatch} ui={ui} onClose={() => setEditorOpen(false)} />}
      {cupDrawOpen && !liveMatch && <CupDrawModal state={state} ui={ui} onClose={() => setCupDrawOpen(false)} />}
      {clubViewId && !liveMatch && <ClubQuickView key={clubViewId} state={state} clubId={clubViewId} ui={ui} onClose={() => setClubViewId(null)} />}
      {talkId && !liveMatch && <TalkModal key={talkId} state={state} playerId={talkId} dispatch={dispatch} ui={ui} onClose={() => setTalkId(null)} />}
      {loanReq && !liveMatch && <LoanModal key={`${loanReq.playerId}-${loanReq.dir}`} state={state} playerId={loanReq.playerId} dir={loanReq.dir} clubId={loanReq.clubId} dispatch={dispatch} ui={ui} onClose={() => setLoanReq(null)} />}
      {saleId && !liveMatch && <SaleCounterModal key={saleId} state={state} messageId={saleId} dispatch={dispatch} ui={ui} onClose={() => setSaleId(null)} />}
      {termsId && !liveMatch && <PersonalTermsModal key={termsId} state={state} playerId={termsId} dispatch={dispatch} ui={ui} onClose={() => setTermsId(null)} />}
      {dealId && !liveMatch && <DealModal key={dealId} state={state} playerId={dealId} dispatch={dispatch} ui={ui} onClose={() => setDealId(null)} />}
      {state.reviewPending && !liveMatch && !state.press.pending && <SeasonReviewModal state={state} dispatch={dispatch} ui={ui} />}
      {state.awards && state.awards.ceremony && !state.reviewPending && !liveMatch && !state.press.pending && <AwardsCeremonyModal state={state} dispatch={dispatch} ui={ui} />}
      {cloud.conflict && !liveMatch && <CloudConflictModal state={state} cloud={cloud} dispatch={dispatch} notify={notify} />}
      {profileId && !liveMatch && (
        <PlayerProfileModal key={profileId} state={state} playerId={profileId} dispatch={dispatch} ui={ui} onClose={() => setProfileId(null)} />
      )}
      {state.press.pending && !liveMatch && !preMatchOpen && <PressConferenceModal state={state} dispatch={dispatch} ui={ui} />}
      {deadlineOpen && deadlineKey && !liveMatch && !state.press.pending && <DeadlineDayModal state={state} dispatch={dispatch} ui={ui} onClose={() => setDeadlineOpen(false)} />}
      {preMatchOpen && todayFixture && (
        <PreMatchModal
          state={state}
          fixture={todayFixture}
          onClose={() => setPreMatchOpen(false)}
          onEditTactics={() => { setPreMatchOpen(false); setTab('tactics'); }}
          onQuickSim={() => { setPreMatchOpen(false); dispatch({ type: 'QUICK_SIM_MATCH' }); setTab('home'); notify('Match simulated — see your inbox for the report.', 'success'); }}
          onPlayLive={() => { setPreMatchOpen(false); const v = matchVenue(state, todayFixture); setLiveVenue(v); setLiveBroadcast({ ...broadcastInfo(state, todayFixture, v), stakes: matchStakes(state, todayFixture) }); setLiveMatch(createMatch(state, todayFixture)); }}
          onPress={() => { setPreMatchOpen(false); dispatch({ type: 'START_PRE_MATCH_PRESS' }); }}
          dispatch={dispatch}
          ui={ui}
        />
      )}
      {liveMatch && (
        <MatchScreen
          initialMatch={liveMatch}
          venue={liveVenue}
          broadcast={liveBroadcast}
          onFinish={(m) => { dispatch({ type: 'COMMIT_MATCH', payload: { match: m } }); setLiveMatch(null); setTab('home'); }}
        />
      )}
      {!liveMatch && <CompareTray state={state} dispatch={dispatch} ui={ui} />}
      <Toast toast={toast} />
      <MomentsHost state={state} blocked={!!liveMatch || busy || titleOpen} ui={ui} />
      {state && <Welcome3 blocked={!!liveMatch || busy || titleOpen || preMatchOpen} />}
      {/* 3.1.1: after the 3.0 card has been seen (it takes priority) */}
      {state && <WhatsNew blocked={!!liveMatch || busy || titleOpen || preMatchOpen || (() => { try { return localStorage.getItem('fmlite.seen3') !== '1'; } catch { return false; } })()} />}
      <TutorialHost state={state} tab={tab} navigate={navigate} blocked={!!liveMatch || busy || titleOpen || preMatchOpen || !!state.reviewPending || !!(state.press && state.press.pending)} />
      {achPopup && !liveMatch && !titleOpen && <AchievementPopup key={achPopup.key} achievement={achPopup.a} count={achPopup.count} onClose={() => setAchPopup(null)} onOpen={() => { setAchPopup(null); navigate('portal.trophies'); }} />}
      {titleOpen && !liveMatch && (
        <>
          <input ref={titleFileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => {
            const file = e.target.files && e.target.files[0]; e.target.value = '';
            if (file) Persistence.readFile(file).then((s) => { dispatch({ type: 'LOAD_STATE', payload: { state: s } }); setTitleOpen(false); notify('Save imported.', 'success'); }).catch((err) => notify(err.message || 'Could not read that file.', 'error'));
          }} />
          <TitleScreen state={state} onContinue={() => setTitleOpen(false)}
            onNew={() => { setTitleOpen(false); dispatch({ type: 'QUIT_TO_MENU' }); }}
            onLoad={Persistence.has(CONFIG.SAVE_KEY_MANUAL) ? () => { const s = Persistence.load(CONFIG.SAVE_KEY_MANUAL); if (s) { dispatch({ type: 'LOAD_STATE', payload: { state: s } }); setTitleOpen(false); } } : null}
            onImport={() => titleFileRef.current && titleFileRef.current.click()} />
        </>
      )}
      {busy && <ProcessingOverlay state={state} />}
    </div>
  );
}

/** FM-style "Processing" bar while the world is simulated in the background. Blocks clicks until it's done. */
function ProcessingOverlay({ state }) {
  return (
    <div className="fixed inset-0 z-[200] cursor-wait" role="status" aria-live="polite">
      <div className="absolute inset-x-0 top-0 h-1 overflow-hidden bg-slate-800">
        <div className="h-full w-1/3 animate-[fmproc_1.1s_ease-in-out_infinite] bg-gradient-to-r from-fuchsia-500 to-pink-400" />
      </div>
      <div className="absolute right-4 top-14 rounded-md border border-slate-700 bg-slate-900/95 px-4 py-2 text-sm font-semibold text-slate-200 shadow-xl">
        Processing… <span className="font-normal text-slate-400">{state ? `Season ${state.calendar.season}` : ''}</span>
      </div>
      <style>{'@keyframes fmproc{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}'}</style>
    </div>
  );
}
