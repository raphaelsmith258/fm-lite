// FM-Lite · ui/front/TitleScreen.jsx — title screen and the night-stadium backdrop (2.53). See ARCHITECTURE.md.
import { ChevronRight, FolderOpen, Hourglass, PlusCircle, Power, Upload } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { DIVISION_NAMES } from '../../game/config.js';
import { clubDivision, computeTable, getNextUserFixture } from '../../game/selectors.js';
import { gameDate, ordinal } from '../../game/utils.js';
import { Crest } from '../graphics.jsx';

const CSS = `
@keyframes fmtFloat { from { transform: translateY(0) } to { transform: translateY(-110vh) } }
@keyframes fmtSweep { 0%,100% { transform: rotate(-14deg); opacity: .35 } 50% { transform: rotate(10deg); opacity: .6 } }
@keyframes fmtSweep2 { 0%,100% { transform: rotate(14deg); opacity: .35 } 50% { transform: rotate(-10deg); opacity: .6 } }
@keyframes fmtIn { from { opacity: 0; transform: translateY(14px) } to { opacity: 1; transform: none } }
@keyframes fmtPulse { 0%,100% { opacity: .75 } 50% { opacity: 1 } }
.fmt-in { animation: fmtIn .7s cubic-bezier(.2,.8,.2,1) both }
`;

/** Night stadium: floodlight beams, glowing haze, a pitch in perspective and drifting specks of light. */
export function StadiumBackdrop({ tint = '#10b981' }) {
  const specks = useMemo(() => Array.from({ length: 36 }, (_, i) => ({ left: (i * 37) % 100, delay: -((i * 7.3) % 22), dur: 16 + ((i * 5) % 14), size: 1 + (i % 3) })), []);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <style>{CSS}</style>
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 120%, #064e3b 0%, #022c22 25%, #020617 62%)' }} />
      <div className="absolute -top-24 left-[8%] h-[90vh] w-40 origin-top blur-2xl" style={{ background: 'linear-gradient(to bottom, rgba(255,255,240,0.55), transparent 80%)', animation: 'fmtSweep 14s ease-in-out infinite' }} />
      <div className="absolute -top-24 right-[8%] h-[90vh] w-40 origin-top blur-2xl" style={{ background: 'linear-gradient(to bottom, rgba(255,255,240,0.55), transparent 80%)', animation: 'fmtSweep2 16s ease-in-out infinite' }} />
      {[8, 92].map((x) => (
        <div key={x} className="absolute top-6 h-6 w-16 -translate-x-1/2 rounded-sm" style={{ left: `${x}%`, background: 'repeating-linear-gradient(90deg, #fffbe6 0 5px, #1e293b 5px 8px)', boxShadow: '0 0 60px 30px rgba(255,251,230,0.35)', animation: 'fmtPulse 4s ease-in-out infinite' }} />
      ))}
      <svg className="absolute bottom-0 left-0 h-[42vh] w-full" viewBox="0 0 1000 400" preserveAspectRatio="none">
        <defs><linearGradient id="fmtPitch" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#065f46" stopOpacity="0" /><stop offset=".35" stopColor="#047857" stopOpacity=".55" /><stop offset="1" stopColor="#065f46" stopOpacity=".9" /></linearGradient></defs>
        <polygon points="330,0 670,0 1000,400 0,400" fill="url(#fmtPitch)" />
        <g fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="2">
          <polygon points="345,10 655,10 975,400 25,400" />
          <line x1="230" y1="160" x2="770" y2="160" />
          <ellipse cx="500" cy="160" rx="95" ry="26" />
          <polygon points="440,10 560,10 575,46 425,46" />
        </g>
        {Array.from({ length: 7 }, (_, i) => <polygon key={i} points={`${330 + i * 48.6},0 ${330 + (i + 0.5) * 48.6},0 ${(i + 0.5) * 142.9},400 ${i * 142.9},400`} fill="rgba(255,255,255,0.025)" />)}
      </svg>
      {specks.map((s, i) => (
        <span key={i} className="absolute bottom-[-10px] rounded-full bg-white/60" style={{ left: `${s.left}%`, width: s.size, height: s.size, animation: `fmtFloat ${s.dur}s linear ${s.delay}s infinite` }} />
      ))}
      <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse at 50% 35%, ${tint}22, transparent 55%)` }} />
    </div>
  );
}

/** The FM-Lite wordmark. */
export function Logo({ size = 'lg' }) {
  const big = size === 'lg';
  return (
    <div className="flex items-end gap-2 select-none">
      <span className={`font-black italic leading-none tracking-tighter text-transparent ${big ? 'text-7xl sm:text-8xl' : 'text-3xl'}`} style={{ backgroundImage: 'linear-gradient(180deg, #ffffff 0%, #a7f3d0 55%, #10b981 100%)', WebkitBackgroundClip: 'text', backgroundClip: 'text', filter: 'drop-shadow(0 6px 24px rgba(16,185,129,0.35))' }}>FM</span>
      <span className={`mb-1 font-bold uppercase tracking-[0.35em] text-emerald-200/90 ${big ? 'text-xl sm:text-2xl' : 'text-xs'}`}>Lite</span>
    </div>
  );
}

function MenuButton({ icon: Icon, label, sub, onClick, primary = false, testid }) {
  return (
    <button type="button" onClick={onClick} data-testid={testid}
      className={`group flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition ${primary ? 'bg-emerald-500 text-emerald-950 shadow-[0_10px_40px_-10px_rgba(16,185,129,0.8)] hover:bg-emerald-400' : 'bg-white/[0.05] text-slate-100 ring-1 ring-inset ring-white/10 hover:bg-white/[0.1]'}`}>
      <Icon className="h-5 w-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold">{label}</span>
        {sub && <span className={`block truncate text-[12px] ${primary ? 'text-emerald-900' : 'text-slate-400'}`}>{sub}</span>}
      </span>
      <ChevronRight className="h-4 w-4 opacity-60 transition group-hover:translate-x-0.5" />
    </button>
  );
}

/** Continue card for a career in progress. */
function CareerCard({ state }) {
  const club = state.clubs[state.userClubId];
  const div = clubDivision(state, club.id);
  const table = computeTable(state, div);
  const pos = table.findIndex((r) => r.clubId === club.id) + 1;
  const next = getNextUserFixture(state);
  const opp = next ? state.clubs[next.homeId === club.id ? next.awayId : next.homeId] : null;
  return (
    <div className="overflow-hidden rounded-2xl ring-1 ring-white/10" style={{ background: `linear-gradient(115deg, ${club.primary}66, rgba(2,6,23,0.7) 60%)` }}>
      <div className="flex items-center gap-4 p-4">
        <Crest club={club} className="h-16 w-16"><span className="flex h-16 w-16 items-center justify-center rounded-2xl text-lg font-black shadow-lg ring-2 ring-white/20" style={{ backgroundColor: club.primary, color: club.secondary }}>{club.short}</span></Crest>
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/60">Career in progress{state.manager && state.manager.profile && state.manager.profile.name ? ` · ${state.manager.profile.name}` : ''}</div>
          <div className="truncate text-xl font-black text-white">{club.name}</div>
          <div className="text-[13px] text-white/75">Season {state.calendar.season} · {gameDate(state.calendar.season, state.calendar.day)}</div>
          <div className="text-[12.5px] text-white/60">{pos ? `${ordinal(pos)} in the ${DIVISION_NAMES[div]}` : DIVISION_NAMES[div]}{opp ? ` · next: ${opp.name}` : ''}</div>
        </div>
      </div>
    </div>
  );
}

/**
 * Title screen. With `state`, Continue returns to that career. Buttons: onContinue, onNew, onLoad (null = hidden),
 * onImport, onQuit (desktop only).
 */
export function TitleScreen({ state, onContinue, onNew, onLoad, onImport, cloud, onCloud }) {
  const [ask, setAsk] = useState(false); // a career is in progress: confirm before starting another
  useEffect(() => {
    const k = (e) => { if (e.key === 'Enter' && state && onContinue) onContinue(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [state, onContinue]);
  const desktop = typeof window !== 'undefined' && !!window.fmDesktop;
  const version = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';
  return (
    <div className="fixed inset-0 z-[250] overflow-y-auto bg-slate-950 text-slate-100" data-testid="title-screen">
      <StadiumBackdrop tint={state ? state.clubs[state.userClubId].primary : '#10b981'} />
      <div className="relative mx-auto flex min-h-full max-w-md flex-col justify-center px-5 py-10">
        <div className="fmt-in mb-8 flex flex-col items-center text-center">
          <Logo />
          <p className="mt-3 text-sm text-slate-300">Build a dynasty. Every decision is yours.</p>
        </div>
        <div className="space-y-2.5">
          {state && <div className="fmt-in" style={{ animationDelay: '.1s' }}><CareerCard state={state} /></div>}
          {state && <div className="fmt-in" style={{ animationDelay: '.18s' }}><MenuButton primary icon={ChevronRight} label="Continue" sub="Press Enter" onClick={onContinue} testid="title-continue" /></div>}
          {cloud && cloud.checking && <div className="fmt-in flex items-center gap-2 px-1 text-sm text-slate-400"><Hourglass className="h-4 w-4 animate-pulse" /> Checking for a cloud save…</div>}
          {cloud && cloud.available && cloud.meta && onCloud && <div className="fmt-in"><MenuButton icon={FolderOpen} label="Continue cloud save" sub={`${cloud.meta.club} · Season ${cloud.meta.season}, day ${cloud.meta.day}`} onClick={onCloud} /></div>}
          <div className="fmt-in" style={{ animationDelay: '.26s' }}><MenuButton primary={!state} icon={PlusCircle} label="New career" sub="Pick a world, a club and make your name" onClick={() => (state ? setAsk(true) : onNew())} testid="title-new" /></div>
          {ask && (
            <div className="fmt-in rounded-xl bg-rose-500/10 p-3 text-[13px] text-rose-100 ring-1 ring-rose-400/40">
              Start a new career? Your current career is kept only if you've saved it (FM menu → Save, or Export).
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={onNew} className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-400" data-testid="title-new-confirm">Start a new career</button>
                <button type="button" onClick={() => setAsk(false)} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-white/20">Cancel</button>
              </div>
            </div>
          )}
          {onLoad && <div className="fmt-in" style={{ animationDelay: '.32s' }}><MenuButton icon={FolderOpen} label="Load game" sub="Your last manual save" onClick={onLoad} /></div>}
          <div className="fmt-in" style={{ animationDelay: '.38s' }}><MenuButton icon={Upload} label="Import save file" sub="Open a .json save" onClick={onImport} /></div>
          {desktop && <div className="fmt-in" style={{ animationDelay: '.44s' }}><MenuButton icon={Power} label="Quit" onClick={() => window.close()} /></div>}
        </div>
        <div className="mt-8 text-center text-[11px] text-slate-500">{version ? `Version ${version}` : ''}</div>
      </div>
    </div>
  );
}
