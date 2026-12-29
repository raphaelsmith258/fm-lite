// FM-Lite 3.0: a one-time card that introduces the new match graphics. Shown once per computer.
import { useState } from 'react';
import { CloudRain, Clapperboard, Gauge, PartyPopper, Shirt, Sparkles, Users, X } from 'lucide-react';

const KEY = 'fmlite.seen3';
const seen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } };
const markSeen = () => { try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ } };

const ITEMS = [
  [Sparkles, 'Lighting and grass', 'Real shadows, mowing stripes, TV colour, floodlight glow'],
  [Shirt, 'Players', 'Shaped bodies, faces, kit detail and smoother running'],
  [Users, 'Matchday', 'Officials, dugouts, managers, LED boards and a big screen'],
  [PartyPopper, 'Celebrations', 'Knee slides, pile-ons and a beaten keeper on the grass'],
  [Clapperboard, 'Cameras', 'Broadcast TV camera, Player cam, Skycam and multi-angle replays'],
  [CloudRain, 'Weather', 'Golden dusk, rain on the lens, settling snow, mist and cold breath'],
];

export default function Welcome3({ blocked, onTry }) {
  const [open, setOpen] = useState(() => !seen());
  if (!open || blocked) return null;
  const close = () => { markSeen(); setOpen(false); };
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm fm-page-in">
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl bg-slate-900 shadow-2xl ring-1 ring-slate-700">
        <div className="relative bg-gradient-to-br from-emerald-500/25 via-sky-500/10 to-transparent px-6 pb-4 pt-6">
          <button type="button" onClick={close} aria-label="Close" className="absolute right-3 top-3 rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"><X className="h-4 w-4" /></button>
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-emerald-300">Welcome to</div>
          <div className="mt-1 text-4xl font-black tracking-tight text-white">FM-Lite <span className="text-emerald-400">3.0</span></div>
          <p className="mt-2 text-sm text-slate-300">The match engine looks brand new. Here's what changed in the 3D view:</p>
        </div>
        <ul className="grid gap-2 px-6 py-4 sm:grid-cols-2">
          {ITEMS.map(([Icon, title, text]) => (
            <li key={title} className="flex gap-2.5 rounded-lg bg-slate-800/50 p-2.5 ring-1 ring-slate-700/60">
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div><div className="text-sm font-semibold text-slate-100">{title}</div><div className="text-xs leading-snug text-slate-400">{text}</div></div>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-3 border-t border-slate-800 px-6 py-3">
          <span className="flex items-center gap-1.5 text-xs text-slate-400"><Gauge className="h-3.5 w-3.5" />Pick Low, Medium or High under Graphics in a 3D match.</span>
          <button type="button" onClick={() => { close(); if (onTry) onTry(); }} className="shrink-0 rounded-lg bg-emerald-500 px-4 py-1.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-400">Let's go</button>
        </div>
      </div>
    </div>
  );
}
