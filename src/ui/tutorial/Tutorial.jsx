// FM-Lite · ui/tutorial/Tutorial.jsx — guided tour, Getting started checklist, screen tips and the ? help button
// (2.56). See ARCHITECTURE.md and tutorial.js.
import { Check, ChevronDown, ChevronUp, CircleHelp, Compass, GraduationCap, Lightbulb, ListChecks, X } from 'lucide-react';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { CHECKLIST, SCREEN_TIPS, TOUR, markTipSeen, resetTips, setTipsOn, tipsSettings, tutorialFor, updateTutorial } from './tutorial.js';

const CSS = '@keyframes fmuIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}.fmu-in{animation:fmuIn .3s ease-out both}';

/** The visible element for a tour step (several copies exist for phone and desktop layouts). */
function findTarget(name) {
  if (!name) return null;
  return [...document.querySelectorAll(`[data-tour="${name}"]`)].find((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }) || null;
}

function Tour({ onDone }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState(null);
  const step = TOUR[i];
  const measure = useCallback(() => {
    const el = findTarget(step.target);
    if (!el) { setRect(null); return; }
    const r = el.getBoundingClientRect();
    setRect({ x: r.left, y: r.top, w: r.width, h: r.height });
  }, [step]);
  useLayoutEffect(() => { measure(); }, [measure]);
  useEffect(() => { window.addEventListener('resize', measure); const t = setInterval(measure, 500); return () => { window.removeEventListener('resize', measure); clearInterval(t); }; }, [measure]);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onDone(); if (e.key === 'ArrowRight' || e.key === 'Enter') next(); if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1)); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });
  const next = () => { if (i >= TOUR.length - 1) onDone(); else setI(i + 1); };
  const pad = 6;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const cardW = Math.min(340, vw - 24);
  let pos = { left: vw / 2 - cardW / 2, top: vh / 2 - 110 };
  if (rect) {
    const below = rect.y + rect.h + pad + 12;
    const top = below + 190 < vh ? below : Math.max(12, rect.y - pad - 12 - 190);
    pos = { left: Math.max(12, Math.min(vw - cardW - 12, rect.x + rect.w / 2 - cardW / 2)), top };
  }
  return (
    <div className="fixed inset-0 z-[280]" role="dialog" aria-label="Tour" data-testid="tour">
      <style>{CSS}</style>
      {rect ? (
        <div className="pointer-events-none fixed rounded-xl border-2 border-emerald-400 transition-all duration-300" style={{ left: rect.x - pad, top: rect.y - pad, width: rect.w + pad * 2, height: rect.h + pad * 2, boxShadow: '0 0 0 9999px rgba(2,6,23,0.78), 0 0 30px 6px rgba(16,185,129,0.45)' }} />
      ) : <div className="fixed inset-0 bg-slate-950/80" />}
      <div key={i} className="fmu-in fixed rounded-2xl bg-slate-900 p-4 shadow-2xl ring-1 ring-white/10" style={{ ...pos, width: cardW }}>
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300"><Compass className="h-4 w-4" /> Tour · {i + 1} of {TOUR.length}</div>
        <h3 className="mt-1 text-lg font-black text-white">{step.title}</h3>
        <p className="mt-1 text-[13.5px] leading-snug text-slate-300">{step.text}</p>
        <div className="mt-3 flex items-center gap-2">
          <div className="flex gap-1">{TOUR.map((_, n) => <span key={n} className={`h-1.5 rounded-full ${n === i ? 'w-4 bg-emerald-400' : 'w-1.5 bg-white/20'}`} />)}</div>
          <button type="button" onClick={onDone} className="ml-auto rounded-md px-2 py-1 text-xs text-slate-400 hover:text-white">Skip</button>
          {i > 0 && <button type="button" onClick={() => setI(i - 1)} className="rounded-md bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.12]">Back</button>}
          <button type="button" onClick={next} className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-bold text-emerald-950 hover:bg-emerald-400" data-testid="tour-next">{i >= TOUR.length - 1 ? 'Finish' : 'Next'}</button>
        </div>
      </div>
    </div>
  );
}

function Checklist({ state, visits, navigate, onClose }) {
  const [open, setOpen] = useState(true);
  const items = CHECKLIST.map((c) => ({ ...c, ok: !!c.done(state, visits) }));
  const n = items.filter((c) => c.ok).length;
  const all = n === items.length;
  return (
    <div className="fixed bottom-20 left-3 z-[90] w-[300px] max-w-[calc(100vw-24px)] md:bottom-4" data-testid="checklist">
      <style>{CSS}</style>
      <div className="fmu-in overflow-hidden rounded-2xl bg-slate-900/95 shadow-2xl ring-1 ring-white/10 backdrop-blur">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left">
          <GraduationCap className="h-4 w-4 text-emerald-300" />
          <span className="flex-1 text-[13px] font-bold text-white">Getting started</span>
          <span className="text-[11px] tabular-nums text-slate-400">{n}/{items.length}</span>
          {open ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronUp className="h-4 w-4 text-slate-400" />}
        </button>
        <div className="h-1 bg-white/[0.06]"><div className="h-full bg-emerald-400 transition-all" style={{ width: `${(n / items.length) * 100}%` }} /></div>
        {open && (
          <div className="p-2">
            {all ? (
              <div className="px-2 py-3 text-center">
                <div className="text-2xl">🎉</div>
                <div className="text-sm font-bold text-white">You're all set, gaffer</div>
                <p className="text-[12px] text-slate-400">The ? button (bottom right) has tips whenever you need them.</p>
                <button type="button" onClick={onClose} className="mt-2 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-emerald-950">Close</button>
              </div>
            ) : (
              <ul className="space-y-0.5">
                {items.map((c) => (
                  <li key={c.id}>
                    <button type="button" disabled={!c.page} onClick={() => c.page && navigate(c.page)} className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-white/[0.05] disabled:cursor-default disabled:hover:bg-transparent">
                      <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${c.ok ? 'bg-emerald-400 text-emerald-950' : 'ring-1 ring-slate-500'}`}>{c.ok && <Check className="h-3 w-3" />}</span>
                      <span className="min-w-0">
                        <span className={`block text-[12.5px] ${c.ok ? 'text-slate-500 line-through' : 'font-semibold text-slate-100'}`}>{c.title}</span>
                        {!c.ok && <span className="block text-[11px] text-slate-500">{c.hint}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!all && <button type="button" onClick={onClose} className="mt-1 w-full rounded-lg py-1 text-[11px] text-slate-500 hover:text-slate-300">Hide checklist</button>}
          </div>
        )}
      </div>
    </div>
  );
}

function ScreenTip({ tip, onClose, onOff }) {
  return (
    <div className="fixed bottom-36 right-3 z-[90] w-[320px] max-w-[calc(100vw-24px)] md:bottom-16" data-testid="screen-tip">
      <style>{CSS}</style>
      <div className="fmu-in rounded-2xl bg-slate-900/95 p-3.5 shadow-2xl ring-1 ring-amber-400/30 backdrop-blur">
        <div className="flex items-center gap-2"><Lightbulb className="h-4 w-4 text-amber-300" /><span className="flex-1 text-[13px] font-bold text-white">{tip.title}</span><button type="button" onClick={onClose} className="text-slate-400 hover:text-white" aria-label="Close tips"><X className="h-4 w-4" /></button></div>
        <ul className="mt-2 space-y-1.5">{tip.tips.map((t) => <li key={t} className="flex gap-2 text-[12.5px] leading-snug text-slate-300"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-amber-300" />{t}</li>)}</ul>
        <div className="mt-3 flex items-center gap-2">
          <button type="button" onClick={onClose} className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-amber-950 hover:bg-amber-300">Got it</button>
          <button type="button" onClick={onOff} className="text-[11px] text-slate-500 hover:text-slate-300">Turn off screen tips</button>
        </div>
      </div>
    </div>
  );
}

/** Tour, checklist, screen tips and the ? button. `tab` = the screen on show; `blocked` while a match or big modal is up. */
export function TutorialHost({ state, tab, navigate, blocked }) {
  const gameId = (state.meta && state.meta.gameId) || 'game';
  const [tut, setTut] = useState(() => tutorialFor(gameId));
  const [tips, setTips] = useState(tipsSettings);
  const [tipFor, setTipFor] = useState(null); // a screen whose tips were asked for from the ? menu
  const [menu, setMenu] = useState(false);
  const [touring, setTouring] = useState(() => tutorialFor(gameId).tour);
  useEffect(() => { const t = tutorialFor(gameId); setTut(t); setTouring(t.tour); }, [gameId]);
  // Remember which screens you've opened (for the checklist).
  useEffect(() => {
    if (!tab || tut.visits[tab]) return;
    setTut(updateTutorial(gameId, { visits: { ...tut.visits, [tab]: true } }));
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const finishTour = () => { setTouring(false); setTut(updateTutorial(gameId, { tour: false })); };
  const tip = SCREEN_TIPS[tab];
  const autoTip = tips.on && tip && !tips.seen[tab] && !touring;
  const showTip = !blocked && tip && (tipFor === tab || autoTip);
  const closeTip = () => { markTipSeen(tab); setTips(tipsSettings()); setTipFor(null); };
  const showList = !blocked && tut.checklist && !tut.closed && !touring;
  const helpItems = useMemo(() => [
    tip && { icon: Lightbulb, label: 'Tips for this screen', run: () => setTipFor(tab) },
    { icon: ListChecks, label: tut.checklist && !tut.closed ? 'Hide the Getting started checklist' : 'Show the Getting started checklist', run: () => setTut(updateTutorial(gameId, tut.checklist && !tut.closed ? { closed: true } : { checklist: true, closed: false })) },
    { icon: Compass, label: 'Take the tour', run: () => setTouring(true) },
    { icon: CircleHelp, label: tips.on ? 'Turn off screen tips' : 'Turn on screen tips (and show them again)', run: () => { if (tips.on) setTipsOn(false); else resetTips(); setTips(tipsSettings()); } },
  ].filter(Boolean), [tip, tab, tut, tips, gameId]);
  return (
    <>
      {touring && !blocked && <Tour onDone={finishTour} />}
      {showList && <Checklist state={state} visits={tut.visits} navigate={navigate} onClose={() => setTut(updateTutorial(gameId, { closed: true }))} />}
      {showTip && <ScreenTip tip={tip} onClose={closeTip} onOff={() => { setTipsOn(false); markTipSeen(tab); setTips(tipsSettings()); setTipFor(null); }} />}
      {!blocked && (
        <div className="fixed bottom-20 right-3 z-[95] md:bottom-4">
          {menu && (
            <div className="absolute bottom-12 right-0 w-72 overflow-hidden rounded-xl bg-slate-900 shadow-2xl ring-1 ring-white/10" data-testid="help-menu">
              <div className="border-b border-white/[0.06] px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Help</div>
              {helpItems.map((h) => (
                <button key={h.label} type="button" onClick={() => { setMenu(false); h.run(); }} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] text-slate-200 hover:bg-white/[0.06]"><h.icon className="h-4 w-4 text-slate-400" />{h.label}</button>
              ))}
            </div>
          )}
          <button type="button" onClick={() => setMenu((m) => !m)} data-tour="help" aria-label="Help" data-testid="help-button"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-800 text-slate-100 shadow-xl ring-1 ring-white/15 transition hover:bg-slate-700">
            <CircleHelp className="h-5 w-5" />
          </button>
        </div>
      )}
    </>
  );
}
