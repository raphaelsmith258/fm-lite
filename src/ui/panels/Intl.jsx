// FM-Lite · ui/panels/Intl.jsx (2.31): national team job, squad picker, Nations League, summer tournament.
import { useMemo, useState } from 'react';
import { Award, Check, ListOrdered, Shield, Trophy } from 'lucide-react';
import { NATIONS } from '../../game/config.js';
import { TOURNAMENTS, autoPick, jobHeat, jobSquad, leagueTable, nationPool, orderForXi, rankOf, stageText, strengthOf, tournamentEntrants, tournamentsFor, tourneyName } from '../../game/systems/intl.js';
import { gameDate } from '../../game/utils.js';
import { Btn, Modal, Panel, PosBadge } from '../primitives.jsx';
import { NationTag } from './Editor.jsx';

const heatLabel = (h, played) => (played < 4 ? ['Settling in', 'text-slate-300'] : h >= 0.5 ? ['Federation delighted', 'text-emerald-300'] : h >= -0.8 ? ['Secure', 'text-lime-300'] : h >= -1.6 ? ['Under pressure', 'text-amber-300'] : ['Job at risk', 'text-rose-300']);

export function NationalJobPanel({ state, dispatch, ui }) {
  const intl = state.intl;
  const job = intl.job;
  const [picking, setPicking] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const rep = state.manager ? Math.round(state.manager.reputation) : 0;
  const offer = state.inbox.find((m) => m.action && m.action.kind === 'natJob' && m.action.status === 'pending');
  if (!job) {
    return (
      <Panel title="National team" icon={Shield}>
        {offer ? (
          <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="nat-offer">
            <NationTag code={offer.action.nation} /><span className="font-semibold text-slate-100">{NATIONS[offer.action.nation].name}</span><span className="text-slate-400">want you as national coach.</span>
            <span className="ml-auto flex gap-2"><Btn variant="primary" size="sm" onClick={() => dispatch({ type: 'NAT_JOB', payload: { messageId: offer.id, accept: true } })}>Accept</Btn><Btn size="sm" variant="ghost" onClick={() => dispatch({ type: 'NAT_JOB', payload: { messageId: offer.id, accept: false } })}>Decline</Btn></span>
          </div>
        ) : <p className="text-[13px] text-slate-300">You don't coach a national team. Federations with a vacancy approach managers with a reputation of 50 or more at the end of a season. Your reputation: <b className={rep >= 50 ? 'text-emerald-300' : 'text-amber-300'}>{rep}</b>.</p>}
        {(intl.pastJobs || []).length > 0 && <p className="mt-2 text-[12px] text-slate-400">Before: {intl.pastJobs.map((j) => `${NATIONS[j.nation].name} S${j.from}–S${j.to} (${j.w}W ${j.dr}D ${j.l}L${j.sacked ? ', sacked' : ''})`).join('; ')}.</p>}
      </Panel>
    );
  }
  const [hl, tone] = heatLabel(jobHeat(job), job.played);
  const squad = jobSquad(state, job.nation);
  const nextBreak = (intl.breaks || []).find((x) => x >= state.calendar.day);
  return (
    <Panel title={`National coach · ${NATIONS[job.nation].name}`} icon={Shield} right={<NationTag code={job.nation} />}>
      <div className="grid gap-3 sm:grid-cols-4" data-testid="nat-job">
        <Stat label="Record" value={`${job.w}W ${job.dr}D ${job.l}L`} />
        <Stat label="World ranking" value={`${rankOf(state, job.nation)} of ${Object.keys(state.intl.rankings).length}`} />
        <Stat label="Squad strength" value={strengthOf(squad).toFixed(1)} />
        <Stat label="Federation" value={<span className={tone}>{hl}</span>} />
      </div>
      {(job.log || []).length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1 text-[11.5px] tabular-nums">
          {job.log.slice(0, 8).map((r, i) => <span key={i} className={`rounded px-1.5 py-0.5 ${r.gf > r.ga ? 'bg-emerald-500/15 text-emerald-200' : r.gf < r.ga ? 'bg-rose-500/15 text-rose-200' : 'bg-white/[0.06] text-slate-300'}`}>{r.gf}–{r.ga} {r.vs}{r.pens != null ? (r.pens ? ' (p W)' : ' (p L)') : ''}</span>)}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Btn variant="primary" size="sm" onClick={() => setPicking(true)}>Pick squad</Btn>
        <span className="text-[12px] text-slate-400">{job.picks ? `Your squad of ${job.picks.length} is saved.` : 'Your assistant picks the best 23 until you choose.'} {nextBreak ? `Next break: ${gameDate(state.calendar.season, nextBreak)}.` : `Next: the ${tourneyName(state.calendar.season)} this summer.`}</span>
        <span className="ml-auto">{confirm ? <span className="flex gap-1"><Btn size="sm" variant="danger" onClick={() => { dispatch({ type: 'NAT_RESIGN' }); setConfirm(false); }}>Confirm resignation</Btn><Btn size="sm" variant="ghost" onClick={() => setConfirm(false)}>Cancel</Btn></span> : <Btn size="sm" variant="ghost" onClick={() => setConfirm(true)}>Resign</Btn>}</span>
      </div>
      {picking && <SquadPicker state={state} dispatch={dispatch} ui={ui} onClose={() => setPicking(false)} />}
    </Panel>
  );
}

const Stat = ({ label, value }) => (
  <div className="rounded-lg bg-white/[0.03] px-2.5 py-1.5 ring-1 ring-inset ring-white/[0.06]">
    <div className="text-[10.5px] uppercase tracking-wider text-slate-500">{label}</div>
    <div className="text-[13.5px] font-semibold text-slate-100">{value}</div>
  </div>
);

export function SquadPicker({ state, dispatch, ui, onClose }) {
  const job = state.intl.job;
  const pool = useMemo(() => nationPool(state, job.nation), [state, job.nation]);
  const [sel, setSel] = useState(() => new Set(job.picks || autoPick(pool).map((x) => x.id)));
  const [err, setErr] = useState(null);
  const byId = Object.fromEntries(pool.map((x) => [x.id, x]));
  const chosen = [...sel].map((id) => byId[id]).filter(Boolean);
  const gk = chosen.filter((x) => x.position === 'GK').length;
  const strength = strengthOf(orderForXi(chosen.slice().sort((a, b) => b.ovr - a.ovr).filter((x) => !x.injured)));
  const toggle = (id) => { const n = new Set(sel); if (n.has(id)) n.delete(id); else if (n.size < 23) n.add(id); setSel(n); };
  const save = () => {
    if (sel.size > 23) return setErr('At most 23 players.');
    if (sel.size && gk < 2) return setErr('Pick at least two goalkeepers.');
    dispatch({ type: 'NAT_PICKS', payload: { ids: [...sel] } });
    ui.notify(`${NATIONS[job.nation].name} squad saved (${sel.size}).`, 'success');
    onClose();
  };
  return (
    <Modal title={`${NATIONS[job.nation].name} squad`} onClose={onClose} wide>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm" data-testid="squad-picker">
        <span className={`font-semibold ${sel.size === 23 ? 'text-emerald-300' : 'text-slate-100'}`}>{sel.size}/23</span>
        <span className={gk >= 2 ? 'text-slate-400' : 'text-amber-300'}>· {gk} goalkeeper{gk === 1 ? '' : 's'}</span>
        <span className="text-slate-400">· best XI strength <b className="text-slate-100">{strength.toFixed(1)}</b></span>
        <span className="ml-auto flex gap-1.5">
          <Btn size="sm" onClick={() => setSel(new Set(autoPick(pool).map((x) => x.id)))}>Assistant's 23</Btn>
          <Btn size="sm" variant="ghost" onClick={() => setSel(new Set())}>Clear</Btn>
        </span>
      </div>
      {err && <p className="mb-2 text-[12.5px] text-rose-300">{err}</p>}
      <div className="max-h-[56vh] overflow-auto rounded-lg border border-slate-800">
        {['GK', 'DEF', 'MID', 'FWD'].map((pos) => (
          <div key={pos}>
            <div className="sticky top-0 bg-slate-900 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{pos === 'GK' ? 'Goalkeepers' : pos === 'DEF' ? 'Defenders' : pos === 'MID' ? 'Midfielders' : 'Forwards'}</div>
            {pool.filter((x) => x.position === pos).slice(0, pos === 'GK' ? 8 : 18).map((x) => {
              const on = sel.has(x.id);
              const club = x.clubId && state.clubs[x.clubId];
              return (
                <button type="button" key={x.id} onClick={() => !x.injured && toggle(x.id)} className={`flex w-full items-center gap-2 border-t border-slate-800/60 px-3 py-1.5 text-left text-[13px] ${on ? 'bg-emerald-500/10' : 'hover:bg-white/[0.03]'} ${x.injured ? 'opacity-50' : ''}`}>
                  <span className={`flex h-4 w-4 items-center justify-center rounded border ${on ? 'border-emerald-400 bg-emerald-500/30' : 'border-slate-600'}`}>{on && <Check className="h-3 w-3 text-emerald-200" />}</span>
                  <PosBadge pos={x.position} />
                  <span className="min-w-0 flex-1 truncate text-slate-100">{x.name}</span>
                  <span className="text-[11.5px] text-slate-400">{x.real ? (club ? club.name : '') : 'Abroad (not in the game)'}{x.injured ? ' · injured' : ''}</span>
                  <span className="w-8 text-right font-semibold tabular-nums text-slate-100">{x.ovr}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <span className="text-[11.5px] text-slate-500">Injured players can't be picked; anyone injured later is replaced by your assistant. The best keeper and best ten outfielders start.</span>
        <Btn className="ml-auto shrink-0 whitespace-nowrap" variant="primary" onClick={save}>Save squad</Btn>
      </div>
    </Modal>
  );
}

export function NationsLeaguePanel({ state }) {
  const t = leagueTable(state);
  const job = state.intl.job;
  return (
    <Panel title={`UEFA Nations League · S${state.calendar.season}`} icon={ListOrdered}>
      {!t.length ? <p className="text-sm text-slate-400">Every European international break match counts towards this season's table. In odd seasons the top four play the Nations League Finals.</p> : (
        <table className="w-full text-[13px] tabular-nums" data-testid="nations-league">
          <thead><tr className="text-[10.5px] uppercase tracking-wider text-slate-500">{['', 'Nation', 'P', 'W', 'D', 'L', 'GD', 'Pts'].map((h) => <th key={h} className={`px-1.5 py-1 ${h === 'Nation' ? 'text-left' : 'text-right'}`}>{h}</th>)}</tr></thead>
          <tbody>
            {t.map((r, i) => (
              <tr key={r.code} className={`border-t border-slate-800/60 ${job && job.nation === r.code ? 'bg-emerald-500/10' : ''}`}>
                <td className="px-1.5 py-1 text-right text-slate-500">{i + 1}</td>
                <td className="px-1.5 py-1"><span className="flex items-center gap-1.5"><NationTag code={r.code} />{NATIONS[r.code].name}</span></td>
                <td className="px-1.5 py-1 text-right">{r.p}</td><td className="px-1.5 py-1 text-right">{r.w}</td><td className="px-1.5 py-1 text-right">{r.dr}</td><td className="px-1.5 py-1 text-right">{r.l}</td>
                <td className="px-1.5 py-1 text-right">{r.gd > 0 ? `+${r.gd}` : r.gd}</td><td className="px-1.5 py-1 text-right font-semibold">{r.pts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

export function TournamentPanel({ state, ui }) {
  const list = state.intl.tournaments || [];
  const [idx, setIdx] = useState(0);
  const t = list[idx];
  const job = state.intl.job;
  const mark = (c) => (job && job.nation === c ? 'font-semibold text-emerald-300' : '');
  return (
    <Panel title={t ? `${t.name} · S${t.season}` : `${tourneyName(state.calendar.season)} · this summer`} icon={Trophy}
      right={list.length > 1 ? <span className="flex max-w-[460px] flex-wrap justify-end gap-1">{list.slice(0, 10).map((x, i) => <button type="button" key={`${x.id || 'old'}${x.season}`} onClick={() => setIdx(i)} className={`rounded px-1.5 text-[11px] ${i === idx ? 'bg-white/[0.1] text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>{(TOURNAMENTS[x.id] && (TOURNAMENTS[x.id].short || TOURNAMENTS[x.id].honour)) || x.name} S{x.season}</button>)}</span> : null}>
      {!t ? <p className="text-sm text-slate-400">Tournaments are played at the end of the season: groups, then knockouts. The World Cup comes every four years, the Euros and Copa América halfway between, and AFCON, the Gold Cup and the Nations League Finals in the other summers. Qualification comes from the world rankings.</p> : (
        <div data-testid="tournament">
          <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg bg-amber-500/[0.07] px-3 py-2 ring-1 ring-inset ring-amber-400/20">
            <Trophy className="h-5 w-5 text-amber-300" />
            <span className="text-[14px] font-semibold text-slate-100"><NationTag code={t.winner} /> {NATIONS[t.winner].name} win</span>
            <span className="text-[12.5px] text-slate-400">Final: {finalText(t)}</span>
            {t.boot && <span className="ml-auto flex items-center gap-1 text-[12.5px] text-slate-300"><Award className="h-4 w-4 text-amber-300" />Golden Boot: {t.boot.id && state.players[t.boot.id] ? <button type="button" className="font-semibold hover:text-emerald-300" onClick={() => ui.openPlayer(t.boot.id)}>{t.boot.name}</button> : t.boot.name} ({t.boot.goals})</span>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
            {t.groups.map((g) => (
              <div key={g.name}>
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Group {g.name}</div>
                {g.table.map((r, i) => (
                  <div key={r.code} className={`flex items-center gap-1.5 py-0.5 text-[12.5px] ${t.stages[r.code] !== 'Group' ? '' : 'opacity-60'}`}>
                    <span className="w-3 text-slate-500">{i + 1}</span><NationTag code={r.code} /><span className={`flex-1 truncate ${mark(r.code)}`}>{NATIONS[r.code].name}</span>
                    <span className="tabular-nums text-slate-400">{r.gf}-{r.ga}</span><span className="w-5 text-right font-semibold tabular-nums">{r.pts}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="mt-3 grid gap-3 md:[grid-template-columns:repeat(var(--ko),minmax(0,1fr))]" style={{ '--ko': t.ko.length }}>
            {t.ko.map((k) => (
              <div key={k.round}>
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{k.round}</div>
                {k.matches.map((m, i) => (
                  <div key={i} className="flex items-center gap-1.5 py-0.5 text-[12.5px] tabular-nums">
                    <span className={`flex-1 truncate text-right ${m.winner === m.home ? 'text-slate-100' : 'text-slate-500'} ${mark(m.home)}`}>{NATIONS[m.home].name}</span>
                    <span className="w-10 text-center font-semibold">{m.hg}–{m.ag}</span>
                    <span className={`flex-1 truncate ${m.winner === m.away ? 'text-slate-100' : 'text-slate-500'} ${mark(m.away)}`}>{NATIONS[m.away].name}</span>
                    {m.pens && <span className="text-[10.5px] text-slate-500">pens</span>}
                  </div>
                ))}
              </div>
            ))}
          </div>
          {job && t.stages[job.nation] && <p className="mt-2 text-[12px] text-emerald-300">{NATIONS[job.nation].name} {stageText(t.stages[job.nation])}.</p>}
          {list.length > 1 && <p className="mt-2 text-[11.5px] text-slate-500">Past winners: {list.map((x) => `${x.name} S${x.season}: ${NATIONS[x.winner].name}`).join(' · ')}</p>}
        </div>
      )}
    </Panel>
  );
}

const finalText = (t) => { const m = t.ko[t.ko.length - 1].matches[0]; return `${NATIONS[m.home].name} ${m.hg}–${m.ag} ${NATIONS[m.away].name}${m.pens ? ` (${NATIONS[m.pens].name} on penalties)` : ''}`; };

/** 2.38: the tournaments due at the end of this season, who would qualify on today's rankings, and our people in them. */
export function SummerPanel({ state }) {
  const ids = tournamentsFor(state.calendar.season);
  const job = state.intl.job;
  const ourNations = new Set(state.clubs[state.userClubId].playerIds.map((id) => state.players[id]).filter((p) => p && p.nation).map((p) => p.nation));
  return (
    <Panel title={`This summer · Season ${state.calendar.season}`} icon={Trophy}>
      <div className="space-y-3" data-testid="summer-panel">
        {ids.map((id) => {
          const T = TOURNAMENTS[id];
          const teams = tournamentEntrants(state, id);
          return (
            <div key={id}>
              <div className="flex items-baseline gap-2"><span className="text-[13.5px] font-semibold text-slate-100">{T.name}</span><span className="text-[11.5px] text-slate-500">{teams.length} teams{T.groups ? `, ${T.groups} groups` : ''}</span></div>
              <div className="mt-1 flex flex-wrap gap-1">
                {teams.map((c) => <span key={c} title={NATIONS[c].name} className={`rounded px-1.5 py-0.5 text-[11px] ${job && job.nation === c ? 'bg-emerald-500/25 text-emerald-100 ring-1 ring-emerald-400/40' : ourNations.has(c) ? 'bg-sky-500/15 text-sky-100' : 'bg-white/[0.05] text-slate-300'}`}>{NATIONS[c].flag} {c}</span>)}
              </div>
            </div>
          );
        })}
        <p className="text-[11px] text-slate-500">Who qualifies is decided by the world rankings when the season ends{job ? '; your national team is highlighted in green' : ''}. Blue: nations of players in our squad. The next World Cup: Season {state.calendar.season + ((2 - (state.calendar.season % 4) + 4) % 4)}.</p>
      </div>
    </Panel>
  );
}
