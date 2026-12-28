// FM-Lite · ui/front/AchievementPopup.jsx — the achievement unlocked pop-up (2.55).
import { Trophy, X } from 'lucide-react';
import React, { useEffect } from 'react';
import { ACHIEVEMENTS } from '../../game/systems/fun.js';
import { loadSoundSettings } from '../match/sound.js';
import { ACH_ICONS } from '../panels/Features.jsx';
import { tierOf } from '../screens/Trophies.jsx';

/** A short two-note chime (respects the Sound settings). */
function chime(tier) {
  const s = loadSoundSettings();
  if (s.muted) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const notes = tier === 'platinum' ? [784, 988, 1319] : tier === 'gold' ? [659, 988] : [587, 880];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = f;
      const t = ctx.currentTime + i * 0.12;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18 * s.master, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.65);
    });
    setTimeout(() => ctx.close(), 1500);
  } catch { /* no sound available */ }
}

export function AchievementPopup({ achievement: a, count, onClose, onOpen }) {
  const t = tierOf(a);
  const Icon = ACH_ICONS[a.icon] || Trophy;
  useEffect(() => { chime(a.tier); const id = setTimeout(onClose, 7000); return () => clearTimeout(id); }, [a.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="fixed right-3 top-16 z-[260] w-[340px] max-w-[calc(100vw-24px)]" role="status" data-testid="ach-popup">
      <style>{'@keyframes fmaIn{from{opacity:0;transform:translateX(40px) scale(.96)}to{opacity:1;transform:none}}@keyframes fmaShine{from{transform:translateX(-100%) skewX(-20deg)}to{transform:translateX(320%) skewX(-20deg)}}'}</style>
      <div className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${t.bg} bg-slate-950/95 p-3 shadow-2xl ring-1 ${t.ring} backdrop-blur`} style={{ animation: 'fmaIn .45s cubic-bezier(.2,.8,.2,1) both' }}>
        <div className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent" style={{ animation: 'fmaShine 1.6s .3s ease-out both' }} />
        <button type="button" onClick={onClose} className="absolute right-2 top-2 rounded p-0.5 text-slate-400 hover:text-white" aria-label="Dismiss"><X className="h-3.5 w-3.5" /></button>
        <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 text-left">
          <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${t.icon} shadow-lg`}><Icon className="h-6 w-6" /></span>
          <span className="min-w-0">
            <span className={`block text-[10px] font-black uppercase tracking-[0.2em] ${t.text}`}>Achievement unlocked · {t.label}</span>
            <span className="block truncate text-[15px] font-black text-white">{a.title}</span>
            <span className="block text-[12px] leading-snug text-slate-300">{a.desc}</span>
            <span className="mt-0.5 block text-[10.5px] text-slate-500">{count} of {ACHIEVEMENTS.length} · +{t.points} points · click to open the Trophy Cabinet</span>
          </span>
        </button>
      </div>
    </div>
  );
}
