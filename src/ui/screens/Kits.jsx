// FM-Lite · ui/screens/Kits.jsx — the kit designer (2.54). See ARCHITECTURE.md and game/kits.js.
import { Check, Paintbrush, RotateCcw, Shirt, Shuffle, Swords } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { KIT_COLLARS, KIT_PATTERNS, KIT_SLOTS, defaultKits, designedMatchKits, kitsOf } from '../../game/kits.js';
import { getNextUserFixture } from '../../game/selectors.js';
import { Crest } from '../graphics.jsx';
import { KitArt } from '../kits/KitArt.jsx';
import { Btn, Panel, Segmented } from '../primitives.jsx';

const COMMON = ['#ffffff', '#0f172a', '#000000', '#dc2626', '#991b1b', '#ea580c', '#facc15', '#16a34a', '#14532d', '#0ea5e9', '#1d4ed8', '#1e3a8a', '#7c3aed', '#db2777', '#94a3b8', '#7dd3fc'];
const FIELDS = [
  ['shirt', 'Shirt'], ['alt', 'Pattern'], ['sleeves', 'Sleeves'], ['trim', 'Collar, cuffs & numbers'], ['shorts', 'Shorts'], ['socks', 'Socks'],
];
const SLOT_LABEL = { home: 'Home', away: 'Away', third: 'Third' };

function ColorRow({ label, value, onChange, club }) {
  const swatches = [...new Set([club.primary, club.secondary, ...COMMON].map((c) => String(c).toLowerCase()))];
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[12px]"><span className="font-semibold text-slate-200">{label}</span><span className="font-mono text-[11px] text-slate-500">{value}</span></div>
      <div className="flex flex-wrap items-center gap-1.5">
        {swatches.map((c) => (
          <button key={c} type="button" onClick={() => onChange(c)} aria-label={`${label} ${c}`} title={c}
            className={`h-6 w-6 rounded-md ring-1 transition ${value === c ? 'ring-2 ring-emerald-400 ring-offset-2 ring-offset-slate-900' : 'ring-white/20 hover:scale-110'}`} style={{ backgroundColor: c }} />
        ))}
        <label className="relative flex h-6 w-6 cursor-pointer items-center justify-center overflow-hidden rounded-md bg-gradient-to-br from-rose-400 via-emerald-400 to-sky-400 ring-1 ring-white/20" title="Any colour">
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
          <Paintbrush className="h-3.5 w-3.5 text-white drop-shadow" />
        </label>
      </div>
    </div>
  );
}

export function KitsTab({ state, dispatch, ui }) {
  const club = state.clubs[state.userClubId];
  const saved = useMemo(() => kitsOf(club), [club]);
  const [draft, setDraft] = useState(saved);
  const [slot, setSlot] = useState('home');
  const k = draft[slot];
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (patch) => setDraft((d) => ({ ...d, [slot]: { ...d[slot], ...patch } }));
  const next = getNextUserFixture(state);
  const opp = next ? state.clubs[next.homeId === club.id ? next.awayId : next.homeId] : null;
  const preview = useMemo(() => {
    if (!next || !opp) return null;
    const me = { ...club, kits: draft };
    const home = next.homeId === club.id ? me : opp;
    const away = next.homeId === club.id ? opp : me;
    const mk = designedMatchKits(home, away);
    const mine = next.homeId === club.id ? mk.home : mk.away;
    const theirs = next.homeId === club.id ? mk.away : mk.home;
    return { mine, theirs, home: next.homeId === club.id };
  }, [next, opp, club, draft]);
  const asKit = (m) => ({ pattern: m.pattern, shirt: m.primary, alt: m.alt, sleeves: m.sleeves || m.primary, trim: m.secondary, collar: m.collar, shorts: m.shorts, socks: m.socks });
  const save = () => { dispatch({ type: 'SET_KITS', payload: { kits: draft } }); ui.notify('Kits saved. You\'ll wear them from the next match.', 'success'); };
  const reset = () => setDraft((d) => ({ ...d, [slot]: defaultKits(club)[slot] }));
  const swap = () => set({ shirt: k.alt, alt: k.shirt, sleeves: k.alt === k.sleeves ? k.shirt : k.alt });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white">Kits</h2>
          <p className="text-xs text-slate-400">Design {club.name}'s home, away and third kits. They're worn in matches, in 2D and 3D.</p>
        </div>
        <div className="flex gap-2">
          {club.kits && <Btn variant="ghost" onClick={() => { dispatch({ type: 'RESET_KITS' }); setDraft(defaultKits(club)); ui.notify('Back to the club colours.', 'success'); }}><RotateCcw className="h-4 w-4" /> Club colours</Btn>}
          <Btn variant="primary" disabled={!dirty} onClick={save} data-testid="save-kits"><Check className="h-4 w-4" /> {dirty ? 'Save kits' : 'Saved'}</Btn>
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Panel title="Preview" icon={Shirt} right={<Segmented size="sm" options={KIT_SLOTS.map((s) => SLOT_LABEL[s])} value={SLOT_LABEL[slot]} onChange={(v) => setSlot(KIT_SLOTS.find((s) => SLOT_LABEL[s] === v))} />}>
          <div className="relative flex items-center justify-center overflow-hidden rounded-xl py-4" style={{ background: 'radial-gradient(ellipse at 50% 40%, rgba(255,255,255,0.08), transparent 70%)' }}>
            <KitArt kit={k} full className="h-80 w-56 drop-shadow-[0_20px_30px_rgba(0,0,0,0.5)]" title={`${SLOT_LABEL[slot]} kit`} />
            <div className="absolute right-3 top-3"><Crest club={club} className="h-10 w-10"><span className="flex h-10 w-10 items-center justify-center rounded-lg text-[11px] font-black" style={{ backgroundColor: club.primary, color: club.secondary }}>{club.short}</span></Crest></div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {KIT_SLOTS.map((s) => (
              <button key={s} type="button" onClick={() => setSlot(s)} className={`flex flex-col items-center rounded-xl py-2 transition ${s === slot ? 'bg-emerald-500/10 ring-2 ring-emerald-400' : 'bg-white/[0.03] ring-1 ring-white/10 hover:bg-white/[0.06]'}`}>
                <KitArt kit={draft[s]} className="h-16 w-16" />
                <span className="text-[11px] font-semibold text-slate-300">{SLOT_LABEL[s]}</span>
              </button>
            ))}
          </div>
          {preview && (
            <div className="mt-3 rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/10" data-testid="kit-clash">
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400"><Swords className="h-3.5 w-3.5" />Next match: {preview.home ? 'v' : '@'} {opp.name}</div>
              <div className="flex items-center justify-center gap-6">
                <div className="text-center"><KitArt kit={asKit(preview.mine)} className="h-16 w-16" /><div className="text-[11px] text-slate-300">You: {SLOT_LABEL[preview.mine.slot] || 'Change kit'}</div></div>
                <span className="text-sm font-black text-slate-500">VS</span>
                <div className="text-center"><KitArt kit={asKit(preview.theirs)} className="h-16 w-16" /><div className="text-[11px] text-slate-300">{opp.short}</div></div>
              </div>
              <p className="mt-1 text-center text-[11px] text-slate-500">At home you always wear the home kit. Away, you wear the first kit that doesn't clash with theirs.</p>
            </div>
          )}
        </Panel>
        <Panel title={`Design · ${SLOT_LABEL[slot]} kit`} icon={Paintbrush} right={<div className="flex gap-1"><Btn size="sm" variant="ghost" onClick={swap} title="Swap shirt and pattern colours"><Shuffle className="h-3.5 w-3.5" /> Swap</Btn><Btn size="sm" variant="ghost" onClick={reset}><RotateCcw className="h-3.5 w-3.5" /> Default</Btn></div>}>
          <div className="mb-1.5 text-[12px] font-semibold text-slate-200">Pattern</div>
          <div className="grid grid-cols-5 gap-1.5">
            {KIT_PATTERNS.map((p) => (
              <button key={p.id} type="button" onClick={() => set({ pattern: p.id })} data-testid={`pattern-${p.id}`}
                className={`flex flex-col items-center rounded-lg py-1.5 transition ${k.pattern === p.id ? 'bg-emerald-500/10 ring-2 ring-emerald-400' : 'bg-white/[0.03] ring-1 ring-white/10 hover:bg-white/[0.06]'}`}>
                <KitArt kit={{ ...k, pattern: p.id }} className="h-11 w-11" />
                <span className="text-[10.5px] text-slate-300">{p.label}</span>
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2"><span className="text-[12px] font-semibold text-slate-200">Collar</span><Segmented size="sm" options={KIT_COLLARS.map((c) => c.label)} value={(KIT_COLLARS.find((c) => c.id === k.collar) || KIT_COLLARS[0]).label} onChange={(v) => set({ collar: KIT_COLLARS.find((c) => c.label === v).id })} /></div>
          <div className="mt-3 space-y-3">
            {FIELDS.map(([f, label]) => (f === 'alt' && k.pattern === 'plain' ? null : <ColorRow key={f} label={label} value={k[f]} club={club} onChange={(c) => set({ [f]: c })} />))}
          </div>
          {dirty && <p className="mt-3 text-[11.5px] text-amber-300">Unsaved changes. Save to wear them in your next match.</p>}
        </Panel>
      </div>
    </div>
  );
}

