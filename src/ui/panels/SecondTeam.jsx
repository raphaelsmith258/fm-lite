// FM-Lite · ui/panels/SecondTeam.jsx
// 2.43: the bar above the Tactics pitch: switch between editing your First XI and your Second XI, pick a rotation
// XI in one click, choose which competitions the second XI plays, and swap today's match between the two.
import React from 'react';
import { Repeat, Shuffle } from 'lucide-react';
import { DIVISION_NAMES, divNation } from '../../game/config.js';
import { cupName, fixtureLabel, getTodayUserFixture, userDivision } from '../../game/selectors.js';
import { TEAM_KINDS, teamRules } from '../../game/systems/rotation.js';
import { Btn, InfoTip } from '../primitives.jsx';

const HELP = {
  title: 'Second XI',
  text: 'Keep a second team for rotation. Pick the competitions it plays (by default the domestic cup and the league cup): on those matchdays it is put out automatically, injured players are replaced by the best available, and your first team comes back straight after the match. Switch to "Second XI" to edit it on this pitch, exactly like your first team. Formation, roles and instructions are shared.',
};

/** Names for each kind of match in this career (null = not in this career). */
function kindNames(s) {
  const nation = divNation(userDivision(s));
  const list = (s.comps && s.comps.list) || [];
  const named = (kind) => { const c = list.find((x) => x.kind === kind && x.nation === nation); return c ? c.short || c.name : null; };
  const cont = list.filter((c) => c.kind === 'continental' || c.kind === 'world');
  return {
    league: DIVISION_NAMES[userDivision(s)] || 'League',
    cup: cupName(s),
    leaguecup: named('league'),
    super: named('super'),
    continental: cont.length ? 'Continental cups' : null,
  };
}

export function SecondTeamBar({ state, dispatch }) {
  const t = state.clubs[state.userClubId].tactics;
  const editing = t.editing === 'second';
  const rules = teamRules(t);
  const names = kindNames(state);
  const today = getTodayUserFixture(state);
  const todaySecond = today && t.teamFor === today.id;
  const seg = (on) => `rounded-md px-3 py-1 text-xs font-semibold transition ${on ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'}`;
  const chip = (on) => `rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ring-1 transition ${on ? 'bg-sky-500/20 text-sky-200 ring-sky-400/50' : 'text-slate-400 ring-slate-700 hover:text-slate-200'}`;
  return (
    <div className={`rounded-xl border p-3 ${editing ? 'border-sky-500/40 bg-sky-500/[0.06]' : 'border-white/[0.06] bg-slate-900/60'}`} data-testid="second-team-bar">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-0.5 rounded-lg border border-slate-700 bg-slate-950/60 p-0.5" role="group" aria-label="Team to edit">
          <button type="button" className={seg(!editing)} onClick={() => dispatch({ type: 'EDIT_TEAM', payload: { team: 'first' } })}>First XI</button>
          <button type="button" className={seg(editing)} onClick={() => dispatch({ type: 'EDIT_TEAM', payload: { team: 'second' } })}>Second XI</button>
        </div>
        <InfoTip {...HELP} />
        {editing && (
          <Btn size="sm" variant="ghost" onClick={() => dispatch({ type: 'PICK_ROTATION_XI' })}>
            <Shuffle className="h-3.5 w-3.5" /> Pick a rotation XI
          </Btn>
        )}
        <span className="ml-auto text-[11.5px] text-slate-400">
          {editing ? 'Editing your second XI: changes here only affect the second team.' : t.second ? 'Second XI saved.' : 'No second XI yet: switch to Second XI to make one.'}
        </span>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Second XI plays in</span>
        {TEAM_KINDS.filter((k) => names[k]).map((k) => {
          const on = rules[k] === 'second';
          return (
            <button key={k} type="button" aria-pressed={on} className={chip(on)}
              onClick={() => dispatch({ type: 'SET_TEAM_RULE', payload: { kind: k, team: on ? 'first' : 'second' } })}>
              {names[k]}
            </button>
          );
        })}
      </div>

      {today && (t.second || todaySecond) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg bg-black/20 px-2.5 py-1.5 text-[12px] ring-1 ring-inset ring-white/[0.05]">
          <Repeat className="h-3.5 w-3.5 text-sky-300" />
          <span className="text-slate-300">Today, {fixtureLabel(today, state)}: <b className={todaySecond ? 'text-sky-300' : 'text-emerald-300'}>{todaySecond ? 'Second XI' : 'First XI'}</b>{todaySecond ? ' (your first team returns after the match)' : ''}</span>
          <Btn size="sm" variant="ghost" className="ml-auto" onClick={() => dispatch({ type: 'SWAP_TODAY_TEAM', payload: { team: todaySecond ? 'first' : 'second' } })}>
            Use {todaySecond ? 'first' : 'second'} XI today
          </Btn>
        </div>
      )}
    </div>
  );
}
