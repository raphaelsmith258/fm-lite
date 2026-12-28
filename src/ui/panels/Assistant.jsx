// FM-Lite · ui/panels/Assistant.jsx (2.29): the assistant manager's team-selection advice, and a trait badge.
import { ArrowRightLeft, ClipboardList } from 'lucide-react';
import { STAFF_TRAITS, adviceQuality, assistantAdvice, staffTrait } from '../../game/systems/staffplus.js';
import { Btn, Panel } from '../primitives.jsx';

export function TraitBadge({ person }) {
  const t = staffTrait(person);
  if (!t) return null;
  return <span title={STAFF_TRAITS[t].desc} className="ml-1.5 inline-flex rounded bg-violet-500/15 px-1.5 py-px text-[10.5px] font-semibold text-violet-200">{t}</span>;
}

export function AssistantAdvice({ state, dispatch, ui, compact = false }) {
  const adv = assistantAdvice(state);
  if (!adv.assistant) return <p className="text-[12.5px] text-slate-400">No assistant manager: hire one in Club → Staff to get advice on your team.</p>;
  const [q, tone] = adviceQuality(adv.rating);
  const apply = (it) => dispatch({ type: 'SET_LINEUP_SLOT', payload: { index: it.index, playerId: it.inId } });
  return (
    <div data-testid="assistant-advice">
      <div className="mb-1.5 flex items-center gap-2 text-[12px] text-slate-400">
        <span><span className="font-semibold text-slate-200">{adv.assistant.name}</span><TraitBadge person={adv.assistant} /></span>
        <span className="ml-auto">Advice: <span className={`font-semibold ${tone}`}>{q}</span></span>
      </div>
      {adv.forSecond && <p className="mb-1.5 rounded-md bg-sky-500/10 px-2 py-1 text-[11.5px] text-sky-200 ring-1 ring-inset ring-sky-400/20" data-testid="advice-second">Advice for your Second XI: your first-team squad is being rested.</p>}
      {!adv.items.length ? <p className="text-[12.5px] text-slate-300">"I'm happy with the team, boss."</p> : (
        <ul className="space-y-1.5">
          {adv.items.map((it) => {
            const pin = state.players[it.inId]; const pout = it.outId ? state.players[it.outId] : null;
            return (
              <li key={it.index} className="flex items-start gap-2 rounded-lg bg-white/[0.03] px-2.5 py-1.5 ring-1 ring-inset ring-white/[0.06] text-[12.5px]">
                <ArrowRightLeft className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" />
                <span className="min-w-0 flex-1">
                  <span className="text-slate-100">{it.slot}: start <b>{pin.name}</b>{pout ? <> instead of {pout.name}</> : null}</span>
                  {!compact && <span className="block text-[11.5px] text-slate-400">{it.reasons.join('; ')}.</span>}
                </span>
                <Btn size="sm" onClick={() => { apply(it); ui.notify(`${pin.name} into the team at ${it.slot}.`); }}>Apply</Btn>
              </li>
            );
          })}
        </ul>
      )}
      {adv.items.length > 1 && <Btn size="sm" className="mt-1.5" onClick={() => { adv.items.forEach(apply); ui.notify(`${adv.items.length} changes made.`); }}>Apply all</Btn>}
      {!compact && <p className="mt-1.5 text-[11px] text-slate-500">Every assistant spots injuries and positions; decent ones notice fitness and sharpness; good ones read form and remember your promises. A poor one sometimes misjudges players.</p>}
    </div>
  );
}

export function AssistantPanel({ state, dispatch, ui }) {
  return <Panel title="Assistant's advice" icon={ClipboardList}><AssistantAdvice state={state} dispatch={dispatch} ui={ui} /></Panel>;
}
