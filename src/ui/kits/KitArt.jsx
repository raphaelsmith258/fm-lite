// FM-Lite · ui/kits/KitArt.jsx — draws a kit (shirt, and optionally shorts and socks) as SVG, plus helpers that
// paint the same designs in the 2D and 3D match views (2.54). See ARCHITECTURE.md.
import React, { useId } from 'react';

const TORSO = 'M60 30 L80 22 Q100 34 120 22 L140 30 L146 78 L146 176 Q100 184 54 176 L54 78 Z';
const SLEEVE_L = 'M60 30 L24 54 L38 88 L54 78 Z';
const SLEEVE_R = 'M140 30 L176 54 L162 88 L146 78 Z';

function PatternFill({ k, id }) {
  const a = k.alt;
  switch (k.pattern) {
    case 'stripes': return <g>{[61, 89, 117].map((x) => <rect key={x} x={x} y="0" width="14" height="200" fill={a} />)}</g>;
    case 'pinstripes': return <g>{Array.from({ length: 10 }, (_, i) => <rect key={i} x={58 + i * 10} y="0" width="2" height="200" fill={a} />)}</g>;
    case 'hoops': return <g>{[44, 76, 108, 140, 172].map((y) => <rect key={y} x="0" y={y} width="200" height="16" fill={a} />)}</g>;
    case 'halves': return <rect x="100" y="0" width="100" height="200" fill={a} />;
    case 'quarters': return <g><rect x="100" y="0" width="100" height="100" fill={a} /><rect x="0" y="100" width="100" height="100" fill={a} /></g>;
    case 'sash': return <polygon points="58,26 84,22 150,150 150,186 132,186" fill={a} />;
    case 'chevron': return <polyline points="50,64 100,104 150,64" fill="none" stroke={a} strokeWidth="18" strokeLinejoin="miter" />;
    case 'band': return <rect x="0" y="70" width="200" height="26" fill={a} />;
    case 'fade': return <rect x="0" y="0" width="200" height="200" fill={`url(#${id}-fade)`} />;
    default: return null;
  }
}

/** A kit drawing. `full` adds shorts and socks. */
export function KitArt({ kit: k, full = false, className = 'h-24 w-24', title }) {
  const id = useId().replace(/[:]/g, '');
  const H = full ? 300 : 200;
  return (
    <svg viewBox={`0 0 200 ${H}`} className={className} role="img" aria-label={title || 'Kit'}>
      <defs>
        <clipPath id={`${id}-torso`}><path d={TORSO} /></clipPath>
        <linearGradient id={`${id}-fade`} x1="0" y1="0" x2="0" y2="1"><stop offset=".25" stopColor={k.alt} stopOpacity="0" /><stop offset="1" stopColor={k.alt} /></linearGradient>
        <linearGradient id={`${id}-shade`} x1="0" x2="1"><stop offset="0" stopColor="#000" stopOpacity=".22" /><stop offset=".3" stopColor="#000" stopOpacity="0" /><stop offset=".7" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".25" /></linearGradient>
      </defs>
      {full && (
        <g>
          <path d="M56 182 L144 182 L152 236 L108 240 L100 214 L92 240 L48 236 Z" fill={k.shorts} />
          <path d="M56 182 L144 182 L145 190 L55 190 Z" fill={k.trim} opacity=".9" />
          <path d="M50 236 L92 240" stroke={k.trim} strokeWidth="3" /><path d="M108 240 L150 236" stroke={k.trim} strokeWidth="3" />
          <rect x="60" y="248" width="24" height="46" rx="5" fill={k.socks} />
          <rect x="116" y="248" width="24" height="46" rx="5" fill={k.socks} />
          <rect x="60" y="252" width="24" height="6" fill={k.trim} opacity=".9" /><rect x="116" y="252" width="24" height="6" fill={k.trim} opacity=".9" />
        </g>
      )}
      <path d={SLEEVE_L} fill={k.sleeves} /><path d={SLEEVE_R} fill={k.sleeves} />
      <path d="M24 54 L38 88" stroke={k.trim} strokeWidth="6" strokeLinecap="round" /><path d="M176 54 L162 88" stroke={k.trim} strokeWidth="6" strokeLinecap="round" />
      <path d={TORSO} fill={k.shirt} />
      <g clipPath={`url(#${id}-torso)`}><PatternFill k={k} id={id} /><rect x="0" y="0" width="200" height="200" fill={`url(#${id}-shade)`} /></g>
      {k.collar === 'v' && <path d="M80 22 L100 48 L120 22" fill="none" stroke={k.trim} strokeWidth="6" strokeLinejoin="round" />}
      {k.collar === 'polo' && (
        <g fill={k.trim}>
          <path d="M80 22 L100 34 L92 50 L74 30 Z" /><path d="M120 22 L100 34 L108 50 L126 30 Z" />
          <rect x="97" y="34" width="6" height="26" rx="2" />
        </g>
      )}
      {(!k.collar || k.collar === 'crew') && <path d="M80 22 Q100 40 120 22" fill="none" stroke={k.trim} strokeWidth="6" strokeLinecap="round" />}
      <path d="M118 66 l9 0 l0 9 q-4.5 6 -9 0 z" fill={k.trim} opacity=".9" />
      <path d={TORSO} fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth="1.5" />
    </svg>
  );
}

/** Paints a kit's shirt pattern inside a round token on a 2D canvas (call after filling the circle). */
export function paintTokenPattern(ctx, x, y, r, kit) {
  if (!kit || !kit.pattern || kit.pattern === 'plain' || !kit.alt) return;
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = kit.alt; ctx.strokeStyle = kit.alt;
  const p = kit.pattern;
  if (p === 'stripes') for (let i = -2; i <= 2; i += 1) ctx.fillRect(x + i * r * 0.62 - r * 0.15, y - r, r * 0.3, r * 2);
  else if (p === 'pinstripes') for (let i = -4; i <= 4; i += 1) ctx.fillRect(x + i * r * 0.28 - 0.5, y - r, 1, r * 2);
  else if (p === 'hoops') for (let i = -2; i <= 2; i += 1) ctx.fillRect(x - r, y + i * r * 0.62 - r * 0.15, r * 2, r * 0.3);
  else if (p === 'halves') ctx.fillRect(x, y - r, r, r * 2);
  else if (p === 'quarters') { ctx.fillRect(x, y - r, r, r); ctx.fillRect(x - r, y, r, r); }
  else if (p === 'sash') { ctx.lineWidth = r * 0.55; ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.stroke(); }
  else if (p === 'chevron') { ctx.lineWidth = r * 0.4; ctx.beginPath(); ctx.moveTo(x - r, y - r * 0.3); ctx.lineTo(x, y + r * 0.3); ctx.lineTo(x + r, y - r * 0.3); ctx.stroke(); }
  else if (p === 'band') ctx.fillRect(x - r, y - r * 0.2, r * 2, r * 0.45);
  else if (p === 'fade') { const g = ctx.createLinearGradient(0, y - r, 0, y + r); g.addColorStop(0.2, 'rgba(0,0,0,0)'); g.addColorStop(1, kit.alt); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
  ctx.restore();
}

/** A canvas painted with the shirt design, for a 3D shirt texture (wraps around the body). */
export function shirtCanvas(kit, size = 128) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = kit.primary; g.fillRect(0, 0, size, size);
  g.fillStyle = kit.alt; g.strokeStyle = kit.alt;
  const p = kit.pattern; const s = size;
  if (p === 'stripes') for (let i = 0; i < 8; i += 1) g.fillRect((i * s) / 8, 0, s / 16, s);
  else if (p === 'pinstripes') for (let i = 0; i < 24; i += 1) g.fillRect((i * s) / 24, 0, 1.5, s);
  else if (p === 'hoops') for (let i = 0; i < 5; i += 1) g.fillRect(0, (i * s) / 5 + s / 20, s, s / 10);
  else if (p === 'halves') g.fillRect(s / 4, 0, s / 2, s);
  else if (p === 'quarters') { g.fillRect(s / 4, 0, s / 4, s / 2); g.fillRect(s / 2, s / 2, s / 4, s / 2); g.fillRect(0, s / 2, s / 4, s / 2); g.fillRect(3 * s / 4, 0, s / 4, s / 2); }
  else if (p === 'sash') { g.lineWidth = s / 8; g.beginPath(); g.moveTo(s * 0.2, 0); g.lineTo(s * 0.55, s); g.stroke(); }
  else if (p === 'chevron') { g.lineWidth = s / 12; g.beginPath(); g.moveTo(0, s * 0.25); g.lineTo(s / 2, s * 0.45); g.lineTo(s, s * 0.25); g.stroke(); }
  else if (p === 'band') g.fillRect(0, s * 0.25, s, s * 0.16);
  else if (p === 'fade') { const gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0.3, 'rgba(0,0,0,0)'); gr.addColorStop(1, kit.alt); g.fillStyle = gr; g.fillRect(0, 0, s, s); }
  return c;
}
