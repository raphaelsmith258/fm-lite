// FM-Lite · ui/graphics.jsx
// 2.47: your own graphics. In the desktop app, images you put in Documents\FM-Lite\Graphics (Badges, Faces,
// Competitions) replace the coloured badges, initials and plain competition names. Files are matched by name
// (accents, capitals, spaces and punctuation ignored); "Name (Club).png" tells apart two players with one name.
// Nothing ships with the game, and in the browser version this does nothing.
import React, { useEffect, useState } from 'react';

const norm = (x) => String(x || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
let index = { badges: new Map(), faces: new Map(), competitions: new Map(), counts: { badges: 0, faces: 0, competitions: 0 }, dir: null, loaded: false };
const listeners = new Set();
const desktop = () => (typeof window !== 'undefined' && window.fmDesktop && window.fmDesktop.graphicsIndex ? window.fmDesktop : null);

/** Read (or re-read) the graphics folder. */
export async function loadGraphics() {
  const fm = desktop();
  if (!fm) return index;
  try {
    const raw = await fm.graphicsIndex();
    const next = { badges: new Map(), faces: new Map(), competitions: new Map(), counts: {}, dir: raw.dir, loaded: true };
    ['badges', 'faces', 'competitions'].forEach((kind) => {
      (raw[kind] || []).forEach((rel) => {
        const base = rel.split('/').pop().replace(/\.[^.]+$/, '');
        const key = norm(base);
        if (key && !next[kind].has(key)) next[kind].set(key, `fmgfx://${kind}/${rel.split('/').map(encodeURIComponent).join('/')}`);
      });
      next.counts[kind] = (raw[kind] || []).length;
    });
    index = next;
  } catch (e) { /* no folder: graphics stay off */ }
  listeners.forEach((f) => f());
  return index;
}
export const graphicsInfo = () => index;
export const openGraphicsFolder = () => { const fm = desktop(); return fm && fm.openGraphicsFolder ? fm.openGraphicsFolder() : null; };

/** Re-render when the graphics folder has been (re)loaded. */
export function useGraphics() {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN((n) => n + 1); listeners.add(f); return () => listeners.delete(f); }, []);
  return index;
}

export const badgeUrl = (club) => (club ? index.badges.get(norm(club.name)) || index.badges.get(norm(club.short)) || null : null);
export function faceUrl(p, club) {
  if (!p) return null;
  return (club && index.faces.get(norm(`${p.name} (${club.name})`))) || index.faces.get(norm(p.name)) || null;
}
export const compLogoUrl = (...names) => { for (const n of names) { const u = n && index.competitions.get(norm(n)); if (u) return u; } return null; };

/**
 * A club badge image if you have one, otherwise `children` (the coloured badge). `className` sizes the image.
 * If the image fails to load, falls back to `children` too.
 */
export function Crest({ club, className = 'h-9 w-9', children }) {
  useGraphics();
  const [bad, setBad] = useState(false);
  const url = !bad && badgeUrl(club);
  if (!url) return children || null;
  return <img src={url} alt={club.name} title={club.name} loading="lazy" draggable={false} onError={() => setBad(true)} className={`${className} shrink-0 object-contain`} />;
}

/** A player's face if you have one, otherwise `children` (initials). */
export function Face({ p, club, className = 'h-10 w-10', children }) {
  useGraphics();
  const [bad, setBad] = useState(false);
  const url = !bad && faceUrl(p, club);
  if (!url) return children || null;
  return <img src={url} alt={p.name} loading="lazy" draggable={false} onError={() => setBad(true)} className={`${className} shrink-0 rounded-full bg-slate-800 object-cover object-top`} />;
}

/** A competition logo if you have one (matched on any of `names`), otherwise `children` (or nothing). */
export function CompLogo({ names, className = 'h-6 w-6', children }) {
  useGraphics();
  const [bad, setBad] = useState(false);
  const url = !bad && compLogoUrl(...(names || []));
  if (!url) return children || null;
  return <img src={url} alt="" loading="lazy" draggable={false} onError={() => setBad(true)} className={`${className} shrink-0 object-contain`} />;
}

/** For a Panel's `icon`: the competition's logo if you have one, otherwise the usual icon. */
export const logoIcon = (names, Fallback) => function LogoIcon({ className }) {
  return <CompLogo names={names} className="-my-1 h-6 w-6"><Fallback className={className} /></CompLogo>;
};
