// FM-Lite · ui/screens/Club.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import { logoIcon } from '../graphics.jsx';
import { SortPicker, SortTh, sortPlayers, usePlayerSort } from '../playerSort.jsx';
import { facilityLevel } from '../../game/stadium.js';
import { knowledgeOf } from '../../game/systems/knowledge.js';
import { ArrowLeftRight, BookmarkPlus, Building2, Dumbbell, Handshake, Medal, Play, Star, Stethoscope, Ticket, Trophy, Wallet } from 'lucide-react';
import { useState } from 'react';
import { ACADEMY_LEVELS, CONFIG, FACILITIES, POSITIONS, TICKET_PRICES, isTransferWindow } from '../../game/config.js';
import { calcWage } from '../../game/factories.js';
import { canBuy, canSell, instantSaleFee } from '../../game/reducer.js';
import { cupActive, estimateRange, getSquad, getUserClub, involves, isKnown, cupName } from '../../game/selectors.js';
import { clamp, formatMoney, gameDate, sortByPosition } from '../../game/utils.js';
import { PlayerName, RatingCell } from '../panels/Features.jsx';
import { StaffPanel } from '../panels/Staff.jsx';
import { Btn, ClubDot, Panel, PosBadge, RatingBadge, Segmented } from '../primitives.jsx';
import { latestDrawnRound } from '../shell/App.jsx';



/* ---------- transfers ---------- */

/* ---------- cup ---------- */

export function CupTieCard({ tie, state, placeholder }) {
  if (!tie) {
    return <div className="rounded-lg border border-dashed border-slate-800 px-3 py-2.5 text-center text-xs text-slate-600">{placeholder}</div>;
  }
  const user = involves(tie, state.userClubId);
  const r = tie.result;
  const row = (clubId, goals, pens) => {
    const c = state.clubs[clubId];
    const won = tie.winnerId === clubId;
    const lost = tie.winnerId && !won;
    return (
      <div className={`flex items-center gap-2 ${lost ? 'text-slate-500' : 'text-slate-100'} ${won ? 'font-semibold' : ''}`}>
        <ClubDot color={c.primary} club={c} />
        <span className={`flex-1 truncate ${clubId === state.userClubId ? 'text-emerald-300' : ''}`}>{c.name}</span>
        {r && <span className="tabular-nums">{goals}{pens !== null ? <span className="ml-1 text-[11px] text-amber-300">({pens})</span> : null}</span>}
      </div>
    );
  };
  return (
    <div className={`space-y-1 rounded-lg border px-3 py-2 text-sm ${user ? 'border-emerald-500/50 bg-emerald-500/5' : 'border-slate-800 bg-slate-950/50'}`}>
      {row(tie.homeId, r ? r.home : 0, r && r.pens ? r.pens.home : null)}
      {row(tie.awayId, r ? r.away : 0, r && r.pens ? r.pens.away : null)}
      <div className="text-[10px] text-slate-500">
        {r ? (r.pens ? 'After penalties' : r.aet ? 'After extra time' : 'Full-time') : gameDate(tie.season, tie.day)}{tie.neutral ? ' · Neutral venue' : ''}
      </div>
    </div>
  );
}

export function CupTab({ state, ui }) {
  const cup = state.cup;
  const active = cupActive(state);
  const expected = (() => {
    if (!cup.rounds || !cup.rounds.length) return [];
    const first = cup.rounds[0].ties.length;
    let teams = (cup.byes || []).length + first;
    return cup.rounds.map((r, i) => { if (i === 0) return first; teams /= 2; return Math.max(1, Math.round(teams)); });
  })();
  const scorers = Object.values(state.players).filter((p) => p.clubId && p.stats.cupGoals > 0).sort((a, b) => b.stats.cupGoals - a.stats.cupGoals).slice(0, 8);
  const userAlive = active && !cup.winnerId && !cup.rounds.some((r) => r.ties.some((t) => involves(t, state.userClubId) && t.winnerId && t.winnerId !== state.userClubId));
  const drawn = latestDrawnRound(state);
  return (
    <div className="space-y-4">
      {drawn && ui.openCupDraw && (
        <button type="button" onClick={ui.openCupDraw}
          className="flex w-full items-center gap-3 rounded-xl border border-fuchsia-500/30 bg-gradient-to-r from-indigo-950 to-fuchsia-950/60 px-4 py-3 text-left hover:border-fuchsia-400/60">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-sm font-black text-slate-900">{drawn.round.ties.length * 2}</span>
          <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-white">{drawn.round.name} draw</span><span className="text-[12px] text-slate-300">Watch the draw, ball by ball</span></span>
          <Play className="h-4 w-4 text-fuchsia-300" />
        </button>
      )}
      <Panel title={`${cupName(state)} · Season ${state.calendar.season}`} icon={logoIcon([cupName(state)], Medal)}
        right={active ? (
          cup.winnerId
            ? <span className="rounded bg-amber-400 px-2 py-0.5 text-[11px] font-black text-slate-950">WINNERS: {state.clubs[cup.winnerId].name}</span>
            : <span className={`rounded px-2 py-0.5 text-[11px] font-bold ${userAlive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-300'}`}>{userAlive ? 'Still in it' : 'Eliminated'}</span>
        ) : null}
        bodyClass="overflow-x-auto p-4">
        {!active ? (
          <p className="py-6 text-center text-sm text-slate-400">The {cupName(state)} wasn't running when this save was created. It starts with next season's draw.</p>
        ) : (
          <div className="grid gap-5 md:min-w-[960px] md:gap-4 md:[grid-template-columns:repeat(var(--cup-cols),minmax(0,1fr))]" style={{ '--cup-cols': cup.rounds.length }}>
            {cup.rounds.map((round, i) => (
              <div key={round.name} className="flex flex-col">
                <div className="mb-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">{round.name}</div>
                  <div className="text-[11px] text-slate-500">{gameDate(state.calendar.season, round.day)}</div>
                </div>
                <div className="flex flex-1 flex-col justify-around gap-2">
                  {(round.ties.length ? round.ties : Array.from({ length: expected[i] }, () => null)).map((t, k) => (
                    <CupTieCard key={t ? t.id : `p${k}`} tie={t} state={state} placeholder="To be drawn" />
                  ))}
                  {i === 0 && cup.byes && cup.byes.length > 0 && (
                    <div className="rounded-lg border border-slate-800 px-3 py-2 text-[11px] text-slate-400">
                      <div className="mb-1 font-semibold uppercase tracking-wider text-slate-500">Byes to {cup.rounds[1] ? cup.rounds[1].short : 'next round'}</div>
                      {cup.byes.map((id) => <div key={id} className={id === state.userClubId ? 'text-emerald-300' : ''}>{state.clubs[id]?.name}</div>)}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-[11px] text-slate-500">
          Ties are one match, played midweek. Level after 90 minutes goes to 30 minutes of extra time, then penalties. Every club in both divisions enters; the top seeds get byes. Prize money: {formatMoney(CONFIG.CUP_PRIZES.exitEarly)} for an early exit up to {formatMoney(CONFIG.CUP_PRIZES.winner)} for the winners.
        </p>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Cup Top Scorers" icon={Star}>
          {scorers.length ? (
            <ol className="space-y-1.5 text-sm">
              {scorers.map((p, i) => (
                <li key={p.id} className="flex items-center gap-2">
                  <span className="w-5 text-right tabular-nums text-slate-500">{i + 1}</span>
                  <ClubDot color={state.clubs[p.clubId].primary} club={state.clubs[p.clubId]} />
                  <span className={`flex-1 truncate ${p.clubId === state.userClubId ? 'font-semibold text-emerald-300' : ''}`}><PlayerName p={p} ui={ui} /></span>
                  <span className="w-8 text-right font-bold tabular-nums">{p.stats.cupGoals}</span>
                </li>
              ))}
            </ol>
          ) : <p className="text-sm text-slate-500">No cup goals yet.</p>}
        </Panel>
        <Panel title="Roll of Honour" icon={Trophy}>
          {cup.history.length ? (
            <ul className="space-y-1.5 text-sm">
              {cup.history.slice().reverse().map((h) => (
                <li key={h.season} className="flex justify-between gap-2"><span className="text-slate-400">Season {h.season}</span><span><span className="font-semibold text-amber-300">{h.winner}</span><span className="text-slate-500"> beat {h.runnerUp}</span></span></li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">The first winners will be crowned this season.</p>}
        </Panel>
      </div>
    </div>
  );
}

/* ---------- facilities ---------- */

export function facilityEffect(key, level, state = null) {
  const l = state ? facilityLevel(state, key, level) : FACILITIES[key].levels[level];
  if (key === 'stadium') return `${l.capacity.toLocaleString('en-GB')} seats`;
  if (key === 'training') return `${l.devMult === 1 ? 'Standard' : `+${Math.round((l.devMult - 1) * 100)}%`} player development`;
  return `${l.injuryCut ? `-${Math.round(l.injuryCut * 100)}% injury time` : 'Standard treatment'}${l.recovery ? `, +${l.recovery} daily recovery` : ''}`;
}

export const FACILITY_ICONS = { stadium: Building2, training: Dumbbell, medical: Stethoscope };

export function FacilitiesTab({ state, dispatch, ui }) {
  const f = state.facilities;
  const club = getUserClub(state);
  const upkeep = Object.keys(FACILITIES).reduce((t, k) => t + f[k] * FACILITIES[k].upkeep, 0);
  const gate = f.lastGate;
  return (
    <div className="space-y-4">
      <span id="anchor-staff" className="block scroll-mt-40" />
      {state.people && <StaffPanel state={state} dispatch={dispatch} ui={ui} />}
      <div className="grid gap-4 lg:grid-cols-3">
        {Object.entries(FACILITIES).map(([key, def]) => {
          const level = f[key];
          const project = f.projects.find((pr) => pr.facility === key);
          const cost = def.cost[level];
          const Icon = FACILITY_ICONS[key];
          const progress = project ? clamp((state.calendar.day - project.startDay) / Math.max(1, project.completeDay - project.startDay), 0, 1) : 0;
          return (
            <Panel key={key} title={def.label} icon={Icon}>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-lg font-semibold">{facilityLevel(state, key, level).name}</div>
                  <div className="text-xs text-slate-400">{facilityEffect(key, level, state)}</div>
                </div>
                <div className="flex">{Array.from({ length: 5 }, (_, k) => <Star key={k} className={`h-4 w-4 ${k < level ? 'fill-amber-400 text-amber-400' : 'text-slate-700'}`} />)}</div>
              </div>
              <p className="mt-3 text-xs text-slate-400">{def.desc}</p>
              <div className="mt-3 text-xs text-slate-500">Running cost: {formatMoney(level * def.upkeep)}/week</div>
              {project ? (
                <div className="mt-4">
                  <div className="flex justify-between text-xs text-slate-300"><span>Building: {facilityLevel(state, key, project.toLevel).name}</span><span>{Math.max(0, project.completeDay - state.calendar.day)} days left</span></div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full bg-amber-400" style={{ width: `${progress * 100}%` }} /></div>
                </div>
              ) : cost ? (
                <div className="mt-4 space-y-2">
                  <div className="rounded-lg bg-slate-950/60 p-2 text-xs">
                    <span className="text-slate-400">Next: </span><span className="font-semibold text-slate-100">{facilityLevel(state, key, level + 1).name}</span>
                    <span className="text-slate-400"> · {facilityEffect(key, level + 1, state)}</span>
                  </div>
                  <Btn variant="primary" className="w-full" disabled={club.budget < cost}
                    onClick={() => { dispatch({ type: 'START_FACILITY_UPGRADE', payload: { facility: key } }); ui.notify(`${def.label} upgrade started.`, 'success'); }}>
                    Upgrade — {formatMoney(cost)} · {def.buildDays} days
                  </Btn>
                </div>
              ) : <p className="mt-4 rounded-lg bg-emerald-500/10 p-2 text-center text-sm text-emerald-300">Maximum level reached.</p>}
            </Panel>
          );
        })}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Matchday & Tickets" icon={Ticket}>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Ticket price</div>
          <Segmented options={Object.keys(TICKET_PRICES)} value={f.ticketPrice}
            onChange={(price) => dispatch({ type: 'SET_TICKET_PRICE', payload: { price } })} />
          <p className="mt-2 text-xs text-slate-500">
            {Object.entries(TICKET_PRICES).map(([k, t]) => `${k}: ${CONFIG.CURRENCY}${t.price}`).join(' · ')}. Cheaper tickets attract bigger crowds; expensive ones earn more per fan but put some people off.
          </p>
          {gate ? (
            <dl className="mt-4 grid grid-cols-2 gap-y-1.5 text-sm">
              <dt className="text-slate-400">Last home match</dt><dd className="text-right">vs {gate.opponent}{gate.competition ? ' (Cup)' : ''}</dd>
              <dt className="text-slate-400">Attendance</dt><dd className="text-right font-semibold">{gate.attendance.toLocaleString('en-GB')} / {gate.capacity.toLocaleString('en-GB')}</dd>
              <dt className="text-slate-400">Fan demand</dt><dd className={`text-right font-semibold ${gate.demand > gate.capacity ? 'text-amber-300' : ''}`}>{gate.demand.toLocaleString('en-GB')}{gate.demand > gate.capacity ? ' (sold out)' : ''}</dd>
              <dt className="text-slate-400">Gate receipts</dt><dd className="text-right font-semibold text-emerald-300">{formatMoney(gate.income)}</dd>
            </dl>
          ) : <p className="mt-4 text-sm text-slate-500">Attendance figures appear after our next home match.</p>}
        </Panel>
        <span id="anchor-finances" className="block scroll-mt-40" />
        <Panel title="Running costs" icon={Wallet} right={<button type="button" onClick={() => ui.navigate ? ui.navigate('club.finances') : ui.goTo('finances')} className="text-xs text-emerald-300 hover:text-emerald-200">Full finances →</button>}>
          <dl className="grid grid-cols-2 gap-y-1.5 text-sm">
            <dt className="text-slate-400">Budget</dt><dd className="text-right font-semibold">{formatMoney(club.budget)}</dd>
            <dt className="text-slate-400">Facility running costs</dt><dd className="text-right font-semibold">{formatMoney(upkeep)}/week</dd>
            <dt className="text-slate-400">Youth academy costs</dt><dd className="text-right font-semibold">{formatMoney(ACADEMY_LEVELS[state.academy.level].upkeep)}/week</dd>
            <dt className="text-slate-400">Projects in progress</dt><dd className="text-right font-semibold">{f.projects.length}</dd>
          </dl>
          <p className="mt-3 text-[11px] text-slate-500">The youth academy is upgraded from the Academy & Scouting tab. Upgrades are paid up front and finish after the build time shown.</p>
        </Panel>
      </div>
    </div>
  );
}

export function TransfersTab({ state, dispatch, ui }) {
  const [localView, setLocalView] = useState('Buy');
  const view = ui.transferView || localView;
  const setView = ui.setTransferView || setLocalView;
  const [posFilter, setPosFilter] = useState('ALL');
  const [confirmId, setConfirmId] = useState(null);
  const club = getUserClub(state);
  const listings = state.market.listings
    .map((l) => ({ ...l, player: state.players[l.playerId] }))
    .filter((l) => l.player && (posFilter === 'ALL' || l.player.position === posFilter))
    .map((l) => {
      const known = isKnown(state, l.player);
      const [lo, hi] = known ? [l.player.ovr, l.player.ovr] : estimateRange(l.player, 'ovr', knowledgeOf(state, l.player));
      return { ...l, known, sortOvr: (lo + hi) / 2, sortPot: known ? l.player.potential : (() => { const [a, b] = estimateRange(l.player, 'potential', knowledgeOf(state, l.player)); return (a + b) / 2; })() };
    });
  // 3.1: sort by any column (estimates for unscouted players, never their hidden ratings)
  const [buySort, setBuySort, toggleBuy] = usePlayerSort('ovr');
  const [sellSort, setSellSort, toggleSell] = usePlayerSort('position');
  const buyExtra = {
    ovr: { label: 'Rating', asc: false, get: (l) => l.sortOvr },
    potential: { label: 'Potential', asc: false, get: (l) => l.sortPot },
    club: { label: 'Club', asc: true, get: (l) => (l.player.clubId && state.clubs[l.player.clubId] ? state.clubs[l.player.clubId].name : 'zz Free agent') },
    asking: { label: 'Asking price', asc: true, get: (l) => l.askingPrice },
    wage: { label: 'Wage', asc: true, get: (l) => calcWage(l.player) },
  };
  const sellExtra = { offer: { label: 'Offer', asc: false, get: (p) => instantSaleFee(p) } };
  const sortedListings = sortPlayers(listings, buySort, { pick: (l) => l.player, extra: buyExtra });
  const squad = sortPlayers(getSquad(state, club.id).filter((p) => posFilter === 'ALL' || p.position === posFilter).sort(sortByPosition), sellSort, { extra: sellExtra });

  const buy = (pid) => {
    const check = canBuy(state, pid);
    if (!check.ok) { ui.notify(check.reason, 'error'); return; }
    dispatch({ type: 'BUY_PLAYER', payload: { playerId: pid } });
    ui.notify(`${state.players[pid].name} signed for ${formatMoney(check.price)}.`, 'success');
  };
  const sell = (pid) => {
    const check = canSell(state, pid);
    if (!check.ok) { ui.notify(check.reason, 'error'); setConfirmId(null); return; }
    dispatch({ type: 'SELL_PLAYER', payload: { playerId: pid } });
    ui.notify(`${state.players[pid].name} sold for ${formatMoney(check.fee)}.`, 'success');
    setConfirmId(null);
  };

  return (
    <Panel title="Transfer Market" icon={ArrowLeftRight} bodyClass="overflow-x-auto p-4"
      right={(
        <span className="text-xs text-slate-400">
          {isTransferWindow(state.calendar.day) ? <span className="mr-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300">AI window open</span> : null}
          Budget <span className="font-semibold text-slate-100">{formatMoney(club.budget)}</span> · Squad {club.playerIds.length}/{CONFIG.MAX_SQUAD}
        </span>
      )}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented options={['Buy', 'Sell']} value={view} onChange={(v) => { setView(v); setConfirmId(null); }} />
        <Segmented size="sm" options={['ALL', ...POSITIONS]} value={posFilter} onChange={setPosFilter} />
        {view === 'Buy'
          ? <SortPicker sort={buySort} setSort={setBuySort} keys={['ovr', 'potential', 'age', 'asking', 'value', 'wage', 'position', 'club', 'name']} extra={buyExtra} />
          : <SortPicker sort={sellSort} setSort={setSellSort} keys={['position', 'ovr', 'potential', 'age', 'offer', 'value', 'wage', 'contract', 'name']} extra={sellExtra} />}
        <span className="text-xs text-slate-500">{view === 'Buy' ? 'Dashed ratings are estimates — scout players to reveal exact numbers. Market refreshes weekly.' : 'Instant sales go to the richest club at 85% of market value. Better bids may arrive in your inbox.'}</span>
      </div>
      <div className="space-y-2 md:hidden">
        {view === 'Buy' ? sortedListings.map(({ player: p, askingPrice, known }) => {
          const affordable = club.budget >= askingPrice;
          const owner = p.clubId ? state.clubs[p.clubId] : null;
          return (
            <div key={p.id} className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-medium text-slate-100"><PlayerName p={p} ui={ui} />{known && <span className="ml-1.5 rounded bg-sky-500/20 px-1 text-[10px] font-bold text-sky-300">SC</span>}</span>
                <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} />
                <RatingCell player={p} field="ovr" known={known} k={knowledgeOf(state, p)} />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-400">
                <span>Age {p.age}</span>
                <span className="inline-flex items-center gap-1">POT <RatingCell player={p} field="potential" known={known} k={knowledgeOf(state, p)} /></span>
                <span>{owner ? owner.name : 'Free agent'}</span>
                <span>Wage ~{formatMoney(Math.round(calcWage(p) * 1.1 / 50) * 50)}/wk</span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <span className={`text-sm font-semibold tabular-nums ${affordable ? 'text-slate-100' : 'text-rose-400'}`}>{formatMoney(askingPrice)}</span>
                <span className="text-xs text-slate-500">value {formatMoney(p.value)}</span>
                <Btn size="sm" variant="ghost" className="ml-auto" disabled={state.scouting.shortlist.includes(p.id)}
                  onClick={() => { dispatch({ type: 'SHORTLIST_ADD', payload: { playerId: p.id } }); ui.notify(`${p.name} added to your shortlist.`); }}>
                  <BookmarkPlus className="h-4 w-4" />
                </Btn>
                <Btn size="sm" title="Build an offer with add-ons, a sell-on clause or a swap" onClick={() => ui.openDeal(p.id)}><Handshake className="h-4 w-4" /></Btn>
                <Btn size="sm" variant="primary" disabled={!affordable} onClick={() => buy(p.id)}>Buy</Btn>
              </div>
            </div>
          );
        }) : squad.map((p) => (
          <div key={p.id} className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-medium text-slate-100"><PlayerName p={p} ui={ui} /></span>
              <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} />
              <RatingBadge value={p.ovr} />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-400">
              <span>Age {p.age}</span><span>POT {p.potential}</span><span>{p.contractYears} yr</span><span>{formatMoney(p.wage)}/wk</span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="text-sm font-semibold tabular-nums text-emerald-300">{formatMoney(instantSaleFee(p))}</span>
              <span className="text-xs text-slate-500">value {formatMoney(p.value)}</span>
              {confirmId === p.id ? (
                <span className="ml-auto inline-flex gap-1">
                  <Btn size="sm" variant="danger" onClick={() => sell(p.id)}>Confirm</Btn>
                  <Btn size="sm" variant="ghost" onClick={() => setConfirmId(null)}>Cancel</Btn>
                </span>
              ) : <Btn size="sm" className="ml-auto" onClick={() => setConfirmId(p.id)}>Sell</Btn>}
            </div>
          </div>
        ))}
      </div>
      <table className="hidden w-full min-w-[860px] text-sm md:table">
        <thead>
          <tr className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-400">
            {(view === 'Buy'
              ? [['name', 'Name'], ['position', 'Pos'], ['age', 'Age'], ['ovr', 'OVR'], ['potential', 'POT'], ['club', 'Club'], ['value', 'Value'], ['asking', 'Asking'], ['wage', 'Wage/wk']]
              : [['name', 'Name'], ['position', 'Pos'], ['age', 'Age'], ['ovr', 'OVR'], ['potential', 'POT'], ['contract', 'Contract'], ['value', 'Value'], ['offer', 'Offer'], ['wage', 'Wage/wk']]
            ).map(([k, h]) => <SortTh key={k} k={k} sort={view === 'Buy' ? buySort : sellSort} onSort={view === 'Buy' ? toggleBuy : toggleSell} className="px-3 py-2 font-semibold">{h}</SortTh>)}
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {view === 'Buy' ? sortedListings.map(({ player: p, askingPrice, known }) => {
            const affordable = club.budget >= askingPrice;
            const owner = p.clubId ? state.clubs[p.clubId] : null;
            return (
              <tr key={p.id} className="border-b border-slate-800/60 hover:bg-slate-800/40">
                <td className="px-3 py-1.5 font-medium text-slate-100">
                  <PlayerName p={p} ui={ui} />
                  {known && <span title="Scouted" className="ml-1.5 rounded bg-sky-500/20 px-1 text-[10px] font-bold text-sky-300">SC</span>}
                </td>
                <td className="px-3 py-1.5"><PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /></td>
                <td className="px-3 py-1.5 tabular-nums">{p.age}</td>
                <td className="px-3 py-1.5"><RatingCell player={p} field="ovr" known={known} k={knowledgeOf(state, p)} /></td>
                <td className="px-3 py-1.5"><RatingCell player={p} field="potential" known={known} k={knowledgeOf(state, p)} /></td>
                <td className="px-3 py-1.5">{owner ? <span className="flex items-center gap-1.5"><ClubDot color={owner.primary} club={owner} />{owner.short}</span> : <span className="text-xs font-semibold text-sky-300">Free agent</span>}</td>
                <td className="px-3 py-1.5 tabular-nums text-slate-300">{formatMoney(p.value)}</td>
                <td className={`px-3 py-1.5 font-semibold tabular-nums ${affordable ? 'text-slate-100' : 'text-rose-400'}`}>{formatMoney(askingPrice)}</td>
                <td className="px-3 py-1.5 tabular-nums text-slate-300">{formatMoney(Math.round(calcWage(p) * 1.1 / 50) * 50)}</td>
                <td className="px-3 py-1.5 text-right">
                  <span className="inline-flex gap-1">
                    <Btn size="sm" variant="ghost" title="Add to shortlist" disabled={state.scouting.shortlist.includes(p.id)}
                      onClick={() => { dispatch({ type: 'SHORTLIST_ADD', payload: { playerId: p.id } }); ui.notify(`${p.name} added to your shortlist.`); }}>
                      <BookmarkPlus className="h-3.5 w-3.5" />
                    </Btn>
                    <Btn size="sm" title="Build an offer with add-ons, a sell-on clause or a swap" onClick={() => ui.openDeal(p.id)}><Handshake className="h-3.5 w-3.5" /> Offer</Btn>
                    <Btn size="sm" variant="primary" disabled={!affordable} onClick={() => buy(p.id)}>Buy</Btn>
                  </span>
                </td>
              </tr>
            );
          }) : squad.map((p) => (
            <tr key={p.id} className="border-b border-slate-800/60 hover:bg-slate-800/40">
              <td className="px-3 py-1.5 font-medium text-slate-100"><PlayerName p={p} ui={ui} /></td>
              <td className="px-3 py-1.5"><PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /></td>
              <td className="px-3 py-1.5 tabular-nums">{p.age}</td>
              <td className="px-3 py-1.5"><RatingBadge value={p.ovr} /></td>
              <td className="px-3 py-1.5"><RatingBadge value={p.potential} /></td>
              <td className="px-3 py-1.5 tabular-nums">{p.contractYears} yr</td>
              <td className="px-3 py-1.5 tabular-nums text-slate-300">{formatMoney(p.value)}</td>
              <td className="px-3 py-1.5 font-semibold tabular-nums text-emerald-300">{formatMoney(instantSaleFee(p))}</td>
              <td className="px-3 py-1.5 tabular-nums text-slate-300">{formatMoney(p.wage)}</td>
              <td className="px-3 py-1.5 text-right">
                {confirmId === p.id ? (
                  <span className="inline-flex gap-1">
                    <Btn size="sm" variant="danger" onClick={() => sell(p.id)}>Confirm</Btn>
                    <Btn size="sm" variant="ghost" onClick={() => setConfirmId(null)}>Cancel</Btn>
                  </span>
                ) : <Btn size="sm" onClick={() => setConfirmId(p.id)}>Sell</Btn>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {view === 'Buy' && listings.length === 0 && <p className="py-6 text-center text-sm text-slate-500">No players listed for this position right now.</p>}
    </Panel>
  );
}
