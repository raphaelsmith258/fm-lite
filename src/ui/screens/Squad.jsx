// FM-Lite · ui/screens/Squad.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import { knowledgeOf } from '../../game/systems/knowledge.js';
import { SortPicker, sortPlayers, usePlayerSort } from '../playerSort.jsx';
import { Activity, BookmarkPlus, Check, ClipboardList, FileSignature, Gauge, Lock, Plane, Shield, Tag, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CONFIG, FORMATIONS, POS_ORDER, SQUAD_ROLES, sharpOf } from '../../game/config.js';
import { DPOS, DUTY_NAMES, ROLES, ROLE_META, dposFamiliarity, famLabel, roleTag, slotDpos, slotDuty, slotRatingFor, slotRole } from '../../game/engine/tactics.js';
import { canSell, instantSaleFee } from '../../game/reducer.js';
import { getSquad, getUserClub, getWageBill, userLoanees } from '../../game/selectors.js';
import { squadReportFor } from '../../game/squadReport.js';
import { loanSummary } from '../../game/systems/career.js';
import { clubRoles } from '../../game/systems/scouting.js';
import { formatMoney, ordinal, sortByPosition } from '../../game/utils.js';
import { DressingRoomView, MatchRating, PlayerName, RatingCell } from '../panels/Features.jsx';
import { Btn, CONTRACT_STATUS_BADGE, FitnessBar, MoraleBadge, POS_STYLE, Panel, PlayerStars, PosBadge, RatingBadge, Segmented, SharpnessBadge, SuitabilityRing, bestRoleFor, starReference } from '../primitives.jsx';



/* ---------- squad ---------- */

export const SEVERITY_STYLE = {
  high: ['border-l-rose-500', 'bg-rose-500/20 text-rose-300', 'Priority'],
  medium: ['border-l-amber-400', 'bg-amber-500/20 text-amber-300', 'Important'],
  low: ['border-l-sky-400', 'bg-sky-500/20 text-sky-300', 'Suggestion'],
};

export function runReportAction(action, dispatch, ui, state) {
  switch (action.kind) {
    case 'contract': ui.openNegotiation(action.payload); break;
    case 'goto': ui.goTo(action.payload); break;
    case 'scout': dispatch({ type: 'ASSIGN_SCOUT', payload: action.payload }); ui.notify('Scout sent. His report arrives in 7 days.', 'success'); break;
    case 'focus': dispatch({ type: 'SET_PLAYER_FOCUS', payload: action.payload }); ui.notify('Training focus updated.', 'success'); break;
    case 'promote': dispatch({ type: 'PROMOTE_PROSPECT', payload: action.payload }); ui.notify('Prospect promoted to the first team.', 'success'); break;
    case 'shortlist': dispatch({ type: 'SHORTLIST_ADD', payload: { playerId: action.payload } }); ui.notify('Added to your shortlist.'); break;
    case 'loan': ui.openPlayer(action.payload); break;
    case 'sellList': if (ui.setTransferView) ui.setTransferView('Sell'); ui.goTo('transfers'); break;
    case 'sell': {
      const check = canSell(state, action.payload);
      if (!check.ok) { ui.notify(check.reason, 'error'); break; }
      dispatch({ type: 'SELL_PLAYER', payload: { playerId: action.payload } });
      ui.notify(`${state.players[action.payload].name} sold for ${formatMoney(check.fee)}.`, 'success');
      break;
    }
    default: break;
  }
}

export function RecommendationCard({ rec, state, dispatch, ui, compact = false }) {
  const [border, badge, label] = SEVERITY_STYLE[rec.severity];
  const [confirmSell, setConfirmSell] = useState(null);
  return (
    <div className={`rounded-lg border border-l-4 border-slate-800 bg-slate-950/50 p-3 ${border}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${badge}`}>{label}</span>
        <span className="text-[11px] uppercase tracking-wider text-slate-500">{rec.category}</span>
      </div>
      <h4 className="mt-1.5 font-semibold text-slate-100">{rec.title}</h4>
      {!compact && <p className="mt-1 text-sm text-slate-400">{rec.detail}</p>}
      {!compact && rec.keepable && rec.keepable.length > 0 && (
        <ul className="mt-2 space-y-1">
          {rec.keepable.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 rounded bg-slate-900/80 px-2 py-1.5 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium text-slate-100"><PlayerName p={p} ui={ui} /></span>
              <span className="text-xs text-slate-500">{p.age}y · {p.position}</span>
              <RatingBadge value={p.ovr} />
              <span className="text-xs tabular-nums text-slate-300">{formatMoney(p.wage)}/wk</span>
              <Btn size="sm" variant="ghost" title="Stop suggesting this player" onClick={() => { dispatch({ type: 'ASSISTANT_KEEP', payload: { playerId: p.id } }); ui.notify(`The assistant won't suggest selling ${p.name}.`); }}>
                <Check className="h-3.5 w-3.5" /> Keep
              </Btn>
              {confirmSell === p.id ? (
                <>
                  <Btn size="sm" variant="danger" onClick={() => { setConfirmSell(null); runReportAction({ kind: 'sell', payload: p.id }, dispatch, ui, state); }}>Confirm</Btn>
                  <Btn size="sm" variant="ghost" onClick={() => setConfirmSell(null)}>Cancel</Btn>
                </>
              ) : (
                <Btn size="sm" title="Instant sale to the richest club" onClick={() => setConfirmSell(p.id)}>Sell {formatMoney(instantSaleFee(p))}</Btn>
              )}
            </li>
          ))}
        </ul>
      )}
      {!compact && rec.targets.length > 0 && (
        <ul className="mt-2 space-y-1">
          {rec.targets.map((t) => {
            const owner = t.player.clubId ? state.clubs[t.player.clubId] : null;
            const shortlisted = state.scouting.shortlist.includes(t.player.id);
            return (
              <li key={t.player.id} className="flex flex-wrap items-center gap-2 rounded bg-slate-900/80 px-2 py-1.5 text-sm">
                <span className="flex-1 truncate font-medium text-slate-100"><PlayerName p={t.player} ui={ui} /></span>
                <span className="text-xs text-slate-500">{t.player.age}y · {owner ? owner.short : 'Free agent'}{t.listed ? ' · listed' : ''}</span>
                <RatingCell player={t.player} field="ovr" known={t.known} k={knowledgeOf(state, t.player)} />
                <span className="w-16 text-right text-xs tabular-nums text-slate-300">{formatMoney(t.fee)}</span>
                <Btn size="sm" variant="ghost" disabled={shortlisted} title={shortlisted ? 'Already shortlisted' : 'Add to shortlist'}
                  onClick={() => runReportAction({ kind: 'shortlist', payload: t.player.id }, dispatch, ui)}>
                  <BookmarkPlus className="h-3.5 w-3.5" />
                </Btn>
              </li>
            );
          })}
        </ul>
      )}
      {rec.actions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {rec.actions.map((a) => <Btn key={a.label} size="sm" variant={a.kind === 'sell' ? 'danger' : 'default'} onClick={() => runReportAction(a, dispatch, ui, state)}>{a.label}</Btn>)}
        </div>
      )}
    </div>
  );
}

export function SquadReport({ state, dispatch, ui }) {
  const report = useMemo(() => squadReportFor(state), [state]);
  const { summary, recommendations } = report;
  const [filter, setFilter] = useState('All');
  const shown = recommendations.filter((r) => filter === 'All' || r.severity === { Priority: 'high', Important: 'medium', Suggestions: 'low' }[filter]);
  const counts = { high: 0, medium: 0, low: 0 };
  recommendations.forEach((r) => { counts[r.severity] += 1; });
  return (
    <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
      <div className="space-y-4">
        <Panel title="Squad Health" icon={Activity}>
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-slate-400">Best XI average</dt><dd className="text-right font-semibold">{summary.teamAvg.toFixed(1)}</dd>
            <dt className="text-slate-400">League ranking</dt><dd className="text-right font-semibold">{ordinal(summary.xiRank)} of {summary.clubs}</dd>
            <dt className="text-slate-400">XI average age</dt><dd className="text-right font-semibold">{summary.avgAge.toFixed(1)}</dd>
            <dt className="text-slate-400">Wage bill</dt>
            <dd className={`text-right font-semibold ${summary.wageBill > summary.leagueWage * 1.15 ? 'text-amber-300' : ''}`}>{formatMoney(summary.wageBill)}/wk</dd>
            <dt className="text-slate-400">League average</dt><dd className="text-right text-slate-300">{formatMoney(summary.leagueWage)}/wk</dd>
          </dl>
          <div className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-400">Fit players vs needed ({summary.formation})</div>
          <div className="mt-2 space-y-1.5">
            {summary.depth.map((d) => (
              <div key={d.pos} className="flex items-center gap-2 text-xs">
                <PosBadge pos={d.pos} />
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                  <div className={`h-full ${d.fit >= d.needed ? 'bg-emerald-400' : d.fit >= d.starters ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ width: `${Math.min(100, (d.fit / Math.max(1, d.needed)) * 100)}%` }} />
                </div>
                <span className="w-12 text-right tabular-nums text-slate-300">{d.fit}/{d.needed}</span>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Assistant's Best XI" icon={Shield}>
          <ul className="space-y-1 text-sm">
            {summary.bestXi.map((x, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className={`w-10 rounded px-1 py-0.5 text-center text-[10px] font-bold ${POS_STYLE[x.role]}`}>{x.label}</span>
                <span className={`flex-1 truncate ${x.player ? 'text-slate-100' : 'text-rose-300'}`}>{x.player ? x.player.name : 'No fit player'}</span>
                {x.player && <RatingBadge value={x.eff} />}
              </li>
            ))}
          </ul>
          <Btn size="sm" className="mt-3 w-full" onClick={() => { dispatch({ type: 'AUTO_PICK' }); ui.notify('Lineup set to the assistant\'s best XI.', 'success'); }}>
            <Gauge className="h-3.5 w-3.5" /> Use this lineup
          </Btn>
        </Panel>
      </div>
      <Panel title={`Recommendations · ${recommendations.length}`} icon={ClipboardList}
        right={<Segmented size="sm" options={['All', 'Priority', 'Important', 'Suggestions']} value={filter} onChange={setFilter} />}>
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          <span className="rounded bg-rose-500/20 px-2 py-0.5 font-semibold text-rose-300">{counts.high} priority</span>
          <span className="rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-300">{counts.medium} important</span>
          <span className="rounded bg-sky-500/20 px-2 py-0.5 font-semibold text-sky-300">{counts.low} suggestions</span>
        </div>
        {shown.length ? (
          <div className="space-y-3">{shown.map((r) => <RecommendationCard key={r.id} rec={r} state={state} dispatch={dispatch} ui={ui} />)}</div>
        ) : (
          <p className="py-8 text-center text-sm text-slate-400">{recommendations.length ? 'Nothing in this category.' : 'No issues. The squad is balanced, settled and well covered.'}</p>
        )}
        {state.assistant.keep.length > 0 && (
          <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-sm">
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Players you've chosen to keep</div>
            <div className="flex flex-wrap gap-1.5">
              {state.assistant.keep.map((id) => state.players[id]).filter((p) => p && p.clubId === state.userClubId).map((p) => (
                <span key={p.id} className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-xs text-slate-200">
                  {p.name}
                  <button type="button" title="Allow the assistant to suggest selling him again" className="text-slate-500 hover:text-rose-300"
                    onClick={() => dispatch({ type: 'ASSISTANT_KEEP', payload: { playerId: p.id, keep: false } })}><X className="h-3 w-3" /></button>
                </span>
              ))}
            </div>
          </div>
        )}
        <p className="mt-4 text-[11px] text-slate-500">Advice updates as the season goes on. Youngsters, prospects and squad depth are never put up for sale, and you can mark anyone else as Keep. Unscouted players are judged on estimates, so scouting sharpens the recommendations.</p>
      </Panel>
    </div>
  );
}

export const SQUAD_COLUMNS = [
  { key: 'number', label: '#', get: (p) => p.number },
  { key: 'name', label: 'Name', get: (p) => p.name },
  { key: 'position', label: 'Pos', get: (p) => POS_ORDER[p.position] },
  { key: 'suit', label: 'Role Fit', get: (p) => bestRoleFor(p).value / Math.max(1, p.ovr) },
  { key: 'role', label: 'Squad Role', get: (p, roles) => SQUAD_ROLES.indexOf(roles[p.id]) },
  { key: 'age', label: 'Age', get: (p) => p.age },
  { key: 'ovr', label: 'OVR', get: (p) => p.ovr },
  { key: 'potential', label: 'POT', get: (p) => p.potential },
  { key: 'fitness', label: 'Fitness', get: (p) => p.fitness },
  { key: 'sharp', label: 'Sharpness', get: (p) => sharpOf(p) },
  { key: 'morale', label: 'Morale', get: (p) => p.morale },
  { key: 'contractYears', label: 'Contract', get: (p) => p.contractYears },
  { key: 'value', label: 'Value', get: (p) => p.value },
  { key: 'wage', label: 'Wage/wk', get: (p) => p.wage },
  { key: 'apps', label: 'Apps', get: (p) => p.stats.apps },
  { key: 'goals', label: 'G', get: (p) => p.stats.goals },
  { key: 'xg', label: 'xG', get: (p) => p.stats.xg || 0 },
  { key: 'cupGoals', label: 'Cup G', get: (p) => p.stats.cupGoals },
  { key: 'assists', label: 'A', get: (p) => p.stats.assists },
  { key: 'avgRating', label: 'Avg Rtg', get: (p) => p.avgRating },
  { key: 'motm', label: 'MOTM', get: (p) => p.stats.motm },
];

export function SquadTab({ state, dispatch, ui }) {
  const view = ui.squadView || 'Players';
  return (
    <div className="space-y-4">
      <div className="md:hidden"><Segmented options={['Players', 'Dressing Room', 'Assistant Report']} value={view} onChange={(v) => ui.setSquadView(v)} /></div>
      {view === 'Players' ? <><SquadTable state={state} dispatch={dispatch} ui={ui} /><LoansPanel state={state} dispatch={dispatch} ui={ui} /></> : view === 'Dressing Room' ? <DressingRoomView state={state} dispatch={dispatch} ui={ui} /> : <SquadReport state={state} dispatch={dispatch} ui={ui} />}
    </div>
  );
}

export function LoansPanel({ state, dispatch, ui }) {
  const [sort, setSort] = usePlayerSort('ovr'); // 3.1
  const lExtra = { growth: { label: 'Growth on loan', asc: false, get: (p) => p.ovr - (p.loan ? p.loan.startOvr : p.ovr) } };
  const list = sortPlayers(userLoanees(state), sort, { extra: lExtra });
  const squadFull = getUserClub(state).playerIds.length >= CONFIG.MAX_SQUAD;
  return (
    <Panel title={`Out on loan · ${list.length}/${CONFIG.LOAN.MAX_OUT}`} icon={Plane}
      right={list.length > 1 ? <SortPicker sort={sort} setSort={setSort} keys={['ovr', 'potential', 'age', 'growth', 'form', 'apps', 'position', 'name']} extra={lExtra} /> : null}>
      {!list.length ? (
        <p className="p-4 text-sm text-slate-400">No one is out on loan. Players aged {CONFIG.LOAN.MAX_AGE} or under can go out on loan during a transfer window: tap their name, then <span className="font-semibold text-slate-200">Loan out</span>. Loanees don't count towards your squad size, the loan club pays their wages, and regular games make them develop faster.</p>
      ) : (
        <ul className="divide-y divide-slate-800">
          {list.map((p) => {
            const x = loanSummary(state, p);
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} />
                <span className="min-w-[60%] flex-1 font-medium"><PlayerName p={p} ui={ui} /> <span className="text-xs text-slate-400">({p.age}) at {x.club.name}</span></span>
                <span className="text-xs tabular-nums text-slate-400">{x.apps} apps · {x.goals} G{p.ratingCount ? ` · ${p.avgRating.toFixed(1)}` : ''}</span>
                <span className="text-xs tabular-nums">OVR {p.loan.startOvr} → <span className={x.ovrChange > 0 ? 'font-semibold text-emerald-300' : ''}>{p.ovr}</span></span>
                <Btn size="sm" disabled={squadFull} onClick={() => { dispatch({ type: 'RECALL_LOAN', payload: { playerId: p.id } }); ui.notify(`${p.name} recalled.`); }}>Recall</Btn>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export function SquadTable({ state, dispatch, ui }) {
  const club = getUserClub(state);
  const [sort, setSort] = useState({ key: 'position', dir: 1 });
  const roles = useMemo(() => clubRoles(state, club.id), [state, club.id]);
  const squad = useMemo(() => {
    const col = SQUAD_COLUMNS.find((c) => c.key === sort.key);
    return getSquad(state, club.id).sort((a, b) => {
      const va = col.get(a, roles);
      const vb = col.get(b, roles);
      const cmp = typeof va === 'string' ? va.localeCompare(vb) : va - vb;
      return cmp * sort.dir || sortByPosition(a, b);
    });
  }, [state, club.id, sort, roles]);
  const lineupSet = new Set(club.tactics.lineup);
  const benchSet = new Set(club.tactics.bench);
  const starsMode = !(ui.prefs && ui.prefs.ratingStyle === 'numbers');
  const refLevel = useMemo(() => starReference(state), [state]);
  const columns = SQUAD_COLUMNS.filter((c) => !(starsMode && c.key === 'potential')).map((c) => (starsMode && c.key === 'ovr' ? { ...c, label: 'Ability / Potential' } : c));
  /** Role-fit ring: his XI slot and role if he's starting, otherwise his best role in his natural position. */
  const fitRing = (p, size) => {
    const t = club.tactics;
    const i = t.lineup.indexOf(p.id);
    const slots = FORMATIONS[t.formation];
    if (i >= 0 && slots[i]) {
      const f = dposFamiliarity(p, slotDpos(slots[i]));
      const r = slotRatingFor(p, slots[i], slotRole(t, i));
      return <SuitabilityRing size={size} rating={r} ovr={p.ovr} label={roleTag(t, i)} title={`Starting at ${slots[i].label} as ${ROLES[slotRole(t, i)].name} (${DUTY_NAMES[slotDuty(t, i)]}): ${Math.round(r)} · ${famLabel(f)} in the position`} />;
    }
    const b = bestRoleFor(p);
    return <SuitabilityRing size={size} rating={b.value} ovr={p.ovr} label={ROLE_META[b.roleId].abbr} title={`Best role: ${ROLES[b.roleId].name} at ${DPOS[b.dpos].name} (${Math.round(b.value)})`} />;
  };
  const transferTag = (p) => (p.transferStatus === 'listed' ? <span className="mr-1 inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300"><Tag className="h-3 w-3" />LISTED</span>
    : p.transferStatus === 'untouchable' ? <span className="mr-1 inline-flex items-center gap-0.5 rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-bold text-violet-300"><Lock className="h-3 w-3" />UNTOUCHABLE</span> : null);
  const toggleSort = (key) => setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: ['name', 'position', 'role', 'number', 'age', 'contractYears'].includes(key) ? 1 : -1 }));

  return (
    <Panel title={`First Team · ${squad.length}/${CONFIG.MAX_SQUAD} players${userLoanees(state).length ? ` (+${userLoanees(state).length} on loan)` : ''}`} icon={Users} bodyClass="overflow-x-auto"
      right={<span className="text-xs text-slate-400">Wage bill {formatMoney(getWageBill(state, club.id))}/wk</span>}>
      <div className="space-y-2 p-3 md:hidden">
        <label className="flex items-center gap-2 text-xs text-slate-400">
          Sort by
          <select value={sort.key} onChange={(e) => setSort({ key: e.target.value, dir: ['name', 'position', 'role', 'number', 'age', 'contractYears'].includes(e.target.value) ? 1 : -1 })}
            className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100">
            {columns.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
          <button type="button" className="rounded-md border border-slate-700 px-2 py-1.5 text-slate-200" onClick={() => setSort((s) => ({ ...s, dir: -s.dir }))}>{sort.dir > 0 ? '▲' : '▼'}</button>
        </label>
        {squad.map((p) => (
          <div key={p.id} className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
            <div className="flex items-center gap-2">
              <span className="w-6 text-right text-xs tabular-nums text-slate-500">{p.number}</span>
              <span className="min-w-0 flex-1 truncate font-medium text-slate-100">
                <PlayerName p={p} ui={ui} />
                {p.homegrown && <span className="ml-1.5 rounded bg-teal-500/20 px-1 text-[10px] font-bold text-teal-300">HG</span>}
              </span>
              <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} />
              {fitRing(p, 24)}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-400">
              <PlayerStars state={state} p={p} ui={ui} refLevel={refLevel} />
              <span>{roles[p.id]}</span>
              <span>Age {p.age}</span>
              <MoraleBadge value={p.morale} />
              <FitnessBar value={p.fitness} />
              <SharpnessBadge value={sharpOf(p)} showLabel />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-400">
              <span>{p.stats.apps} apps · {p.stats.goals}G · {p.stats.assists}A{p.stats.cupGoals ? ` · ${p.stats.cupGoals} cup` : ''}</span>
              <MatchRating value={p.avgRating} />
              <span className={p.contractYears <= 1 ? 'font-semibold text-amber-300' : ''}>{p.contractYears} yr · {formatMoney(p.wage)}/wk</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {transferTag(p)}
              {CONTRACT_STATUS_BADGE[p.contract.status] && (
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${CONTRACT_STATUS_BADGE[p.contract.status][0]}`}>{CONTRACT_STATUS_BADGE[p.contract.status][1]}</span>
              )}
              {p.injuryDays > 0 ? <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[11px] font-bold text-rose-300">INJ {p.injuryDays}d</span>
                : lineupSet.has(p.id) ? <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-bold text-emerald-300">XI</span>
                  : benchSet.has(p.id) ? <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[11px] font-bold text-sky-300">SUB</span> : null}
              <Btn size="sm" className="ml-auto" variant={p.contract.status !== 'content' ? 'warn' : 'default'} onClick={() => ui.openNegotiation(p.id)}>
                <FileSignature className="h-3.5 w-3.5" /> Contract
              </Btn>
            </div>
          </div>
        ))}
      </div>
      <table className="hidden w-full min-w-[1240px] text-sm md:table">
        <thead>
          <tr className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-400">
            {columns.map((c) => (
              <th key={c.key} className="cursor-pointer select-none px-3 py-2 font-semibold hover:text-slate-200" onClick={() => toggleSort(c.key)}>
                {c.label}{sort.key === c.key ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}
              </th>
            ))}
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {squad.map((p) => (
            <tr key={p.id} className="border-b border-slate-800/60 hover:bg-slate-800/40">
              <td className="px-3 py-1.5 tabular-nums text-slate-400">{p.number}</td>
              <td className="px-3 py-1.5 font-medium text-slate-100">
                <PlayerName p={p} ui={ui} />
                {p.homegrown && <span title="Academy graduate" className="ml-1.5 rounded bg-teal-500/20 px-1 text-[10px] font-bold text-teal-300">HG</span>}
              </td>
              <td className="px-3 py-1.5"><PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /></td>
              <td className="px-3 py-1">{fitRing(p, 24)}</td>
              <td className={`whitespace-nowrap px-3 py-1.5 text-xs ${p.squadRole && p.squadRole !== 'Auto' ? 'font-semibold text-slate-100' : 'text-slate-400'}`} title={p.squadRole && p.squadRole !== 'Auto' ? 'Promised in his contract' : 'Based on his standing in the squad'}>{roles[p.id]}</td>
              <td className="px-3 py-1.5 tabular-nums">{p.age}</td>
              {starsMode ? (
                <td className="px-3 py-1.5"><PlayerStars state={state} p={p} ui={ui} refLevel={refLevel} /></td>
              ) : (
                <><td className="px-3 py-1.5"><RatingBadge value={p.ovr} /></td><td className="px-3 py-1.5"><RatingBadge value={p.potential} /></td></>
              )}
              <td className="px-3 py-1.5"><FitnessBar value={p.fitness} /></td>
              <td className="px-3 py-1.5"><SharpnessBadge value={sharpOf(p)} showLabel /></td>
              <td className="px-3 py-1.5"><MoraleBadge value={p.morale} /></td>
              <td className={`px-3 py-1.5 tabular-nums ${p.contractYears <= 1 ? 'font-semibold text-amber-300' : ''}`}>{p.contractYears} yr</td>
              <td className="px-3 py-1.5 tabular-nums">{formatMoney(p.value)}</td>
              <td className="px-3 py-1.5 tabular-nums text-slate-300">{formatMoney(p.wage)}</td>
              <td className="px-3 py-1.5 tabular-nums">{p.stats.apps}</td>
              <td className="px-3 py-1.5 tabular-nums">{p.stats.goals}</td>
              <td className="px-3 py-1.5 tabular-nums text-slate-300" title={`${p.stats.sh || 0} shots`}>{(p.stats.xg || 0).toFixed(1)}</td>
              <td className="px-3 py-1.5 tabular-nums">{p.stats.cupGoals}</td>
              <td className="px-3 py-1.5 tabular-nums">{p.stats.assists}</td>
              <td className="px-3 py-1.5" title={p.lastMatchRating ? `Last match: ${p.lastMatchRating.toFixed(1)}` : 'No rated games yet'}><MatchRating value={p.avgRating} /></td>
              <td className="px-3 py-1.5 tabular-nums">{p.stats.motm}</td>
              <td className="px-3 py-1.5">
                {transferTag(p)}
                {CONTRACT_STATUS_BADGE[p.contract.status] && (
                  <span className={`mr-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${CONTRACT_STATUS_BADGE[p.contract.status][0]}`}>{CONTRACT_STATUS_BADGE[p.contract.status][1]}</span>
                )}
                {p.injuryDays > 0 ? <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[11px] font-bold text-rose-300">INJ {p.injuryDays}d</span>
                  : lineupSet.has(p.id) ? <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-bold text-emerald-300">XI</span>
                    : benchSet.has(p.id) ? <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[11px] font-bold text-sky-300">SUB</span>
                      : <span className="text-[11px] text-slate-600">—</span>}
              </td>
              <td className="px-3 py-1.5 text-right">
                <Btn size="sm" variant={p.contract.status !== 'content' ? 'warn' : 'default'} onClick={() => ui.openNegotiation(p.id)}>
                  <FileSignature className="h-3.5 w-3.5" /> Contract
                </Btn>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
