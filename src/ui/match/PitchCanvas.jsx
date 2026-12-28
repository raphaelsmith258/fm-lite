// FM-Lite · ui/match/PitchCanvas.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import { paintTokenPattern } from '../kits/KitArt.jsx';
import { useEffect, useRef } from 'react';
import { GK_KITS, PITCH, createPitchVisual, revealedView, updatePitchVisual } from '../../game/matchDirector.js';
import { clamp, surname } from '../../game/utils.js';



/* ---------- drawing ---------- */

export function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** k = how much the canvas is shrunk on screen (1 on desktop, ~2.2 on a phone): text and dots grow to stay readable. */
export function drawPitch(ctx, v, m, revealedScore, k = 1) {
  const kp = Math.min(1.7, Math.pow(k, 0.6));
  const { W, H, M } = PITCH;
  const PW = W - 2 * M;
  const PH = H - 2 * M;
  const X = (x) => M + x * PW;
  const Y = (y) => M + y * PH;
  const sx = PW / PITCH.LEN;
  const sy = PH / PITCH.WID;
  const font = 'ui-sans-serif, system-ui, sans-serif';

  ctx.fillStyle = '#0a2e1a';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 14; i += 1) {
    ctx.fillStyle = i % 2 ? '#15803d' : '#166534';
    ctx.fillRect(M + (i * PW) / 14, M, PW / 14 + 1, PH);
  }
  if (v.hl) {
    ctx.fillStyle = 'rgba(2,6,23,0.12)';
    ctx.fillRect(M, M, PW, PH);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.82)';
  ctx.lineWidth = 2;
  ctx.strokeRect(M, M, PW, PH);
  ctx.beginPath(); ctx.moveTo(X(0.5), M); ctx.lineTo(X(0.5), M + PH); ctx.stroke();
  ctx.beginPath(); ctx.arc(X(0.5), Y(0.5), 9.15 * sx, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(X(0.5), Y(0.5), 2.5, 0, Math.PI * 2); ctx.fill();

  const boxY = Y((PITCH.WID - 40.32) / 2 / PITCH.WID);
  const sixY = Y((PITCH.WID - 18.32) / 2 / PITCH.WID);
  const goalY = Y((PITCH.WID - 7.32) / 2 / PITCH.WID);
  const arcAngle = Math.acos((16.5 - 11) / 9.15);
  [0, 1].forEach((end) => {
    const dir = end === 0 ? 1 : -1;
    const lineX = end === 0 ? M : M + PW;
    ctx.strokeRect(end === 0 ? lineX : lineX - 16.5 * sx, boxY, 16.5 * sx, 40.32 * sy);
    ctx.strokeRect(end === 0 ? lineX : lineX - 5.5 * sx, sixY, 5.5 * sx, 18.32 * sy);
    const spotX = lineX + dir * 11 * sx;
    ctx.beginPath(); ctx.arc(spotX, Y(0.5), 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    if (end === 0) ctx.arc(spotX, Y(0.5), 9.15 * sx, -arcAngle, arcAngle);
    else ctx.arc(spotX, Y(0.5), 9.15 * sx, Math.PI - arcAngle, Math.PI + arcAngle);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(end === 0 ? lineX - 2.2 * sx : lineX, goalY, 2.2 * sx, 7.32 * sy);
    ctx.strokeRect(end === 0 ? lineX - 2.2 * sx : lineX, goalY, 2.2 * sx, 7.32 * sy);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
  });
  [[M, M, 0, Math.PI / 2], [M + PW, M, Math.PI / 2, Math.PI], [M, M + PH, -Math.PI / 2, 0], [M + PW, M + PH, Math.PI, Math.PI * 1.5]].forEach(([cx, cy, a0, a1]) => {
    ctx.beginPath(); ctx.arc(cx, cy, 1.2 * sx, a0, a1); ctx.stroke();
  });

  v.trail.forEach((t, i) => {
    ctx.fillStyle = `rgba(255,255,255,${(i + 1) / (v.trail.length * 4)})`;
    ctx.beginPath(); ctx.arc(X(t.x), Y(t.y), 3, 0, Math.PI * 2); ctx.fill();
  });

  Object.values(v.players).sort((a, b) => a.y - b.y).forEach((p) => {
    const kit = p.role === 'GK' ? GK_KITS[p.side] : m.kits[p.side];
    const px = X(p.x);
    const py = Y(p.y);
    const r = 9.5 * kp;
    ctx.globalAlpha = p.leaving ? 0.55 : 1;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(px + 1.5, py + 3, r, r * 0.75, 0, 0, Math.PI * 2); ctx.fill();
    if (p.key === v.carrier) {
      ctx.strokeStyle = v.hl ? '#fde047' : 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px, py, r + 4, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = kit.primary;
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
    if (p.role !== 'GK') { paintTokenPattern(ctx, px, py, r, kit); ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); } // 2.54: designed kits
    ctx.strokeStyle = p.leaving ? '#ef4444' : kit.secondary;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = kit.secondary;
    ctx.font = `bold ${Math.round(10 * kp)}px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(m.playerInfo[p.pid]?.number ?? ''), px, py + 0.5);
    if (p.key === v.carrier || (v.hl && p.key === v.hl.celebrateKey)) {
      const label = surname(m.playerInfo[p.pid]?.name || '');
      ctx.font = `600 ${Math.round(11 * k)}px ${font}`;
      const w = ctx.measureText(label).width + 8 * k;
      const lh = 15 * k;
      ctx.fillStyle = 'rgba(2,6,23,0.75)';
      ctx.fillRect(px - w / 2, py - r - lh - 5, w, lh);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(label, px, py - r - 5 - lh / 2);
    }
    ctx.globalAlpha = 1;
  });

  const bx = X(v.ball.x);
  const by = Y(v.ball.y);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(bx + 2, by + 3, 4.5 * kp, 3 * kp, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(bx, by, 4.6 * kp, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Status pill: quiet-play narration, or the live highlight label.
  const live = m.phase === 'first' || m.phase === 'second';
  const pillText = v.hl ? (k > 1.4 ? v.hl.label : `KEY HIGHLIGHT · ${v.hl.label}`) : live ? v.status : '';
  if (pillText) {
    let size = 12 * k;
    ctx.font = `600 ${size}px ${font}`;
    while (ctx.measureText(pillText).width + (v.hl ? 34 : 22) * k > W - 16 && size > 9) {
      size -= 1;
      ctx.font = `600 ${size}px ${font}`;
    }
    const pad = size / 12;
    const h = 19 * pad;
    const w = ctx.measureText(pillText).width + (v.hl ? 34 : 22) * pad;
    const x = W / 2 - w / 2;
    roundRectPath(ctx, x, 3, w, h, h / 2);
    ctx.fillStyle = v.hl ? 'rgba(153,27,27,0.92)' : 'rgba(2,6,23,0.72)';
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (v.hl) {
      ctx.fillStyle = `rgba(254,202,202,${0.55 + 0.45 * Math.abs(Math.sin(v.time * 4))})`;
      ctx.beginPath(); ctx.arc(x + 12 * pad, 3 + h / 2, 4 * pad, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(pillText, x + (v.hl ? 22 : 11) * pad, 3 + h / 2 + 0.5);
  }

  if (v.flash && !v.banner) {
    ctx.globalAlpha = clamp(v.flash.timer / 0.4, 0, 1);
    const kf = Math.min(k, 2);
    ctx.font = `800 ${Math.round(26 * kf)}px ${font}`;
    const w = Math.max(ctx.measureText(v.flash.text).width, 120 * kf) + 40 * kf;
    const top = 30 + 19 * k;
    roundRectPath(ctx, W / 2 - w / 2, top, w, (v.flash.sub ? 62 : 44) * kf, 10);
    ctx.fillStyle = 'rgba(2,6,23,0.78)';
    ctx.fill();
    ctx.fillStyle = v.flash.color || '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(v.flash.text, W / 2, top + 23 * kf);
    if (v.flash.sub) {
      ctx.font = `500 ${Math.round(13 * kf)}px ${font}`;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(v.flash.sub, W / 2, top + 48 * kf);
    }
    ctx.globalAlpha = 1;
  }

  const score = revealedScore || m.score;
  const overlay = (title, subtitle, color) => {
    const kb = Math.min(k, 1.8);
    const bw = Math.min(W - 40, 380 * kb);
    const bh = 104 * kb;
    ctx.fillStyle = 'rgba(2,6,23,0.72)';
    ctx.fillRect(W / 2 - bw / 2, H / 2 - bh / 2, bw, bh);
    ctx.fillStyle = color || '#34d399';
    ctx.fillRect(W / 2 - bw / 2, H / 2 - bh / 2, bw, 4 * kb);
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(38 * kb)}px ${font}`;
    ctx.fillText(title, W / 2, H / 2 - 10 * kb);
    if (subtitle) {
      let size = Math.round(15 * kb);
      ctx.font = `500 ${size}px ${font}`;
      while (ctx.measureText(subtitle).width > bw - 20 && size > 9) { size -= 1; ctx.font = `500 ${size}px ${font}`; }
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(subtitle, W / 2, H / 2 + 28 * kb);
    }
  };
  if (v.banner) overlay(v.banner.title, v.banner.subtitle, v.banner.color);
  else if (!v.hl && m.phase === 'pre') overlay('KICK-OFF', 'Press Kick Off to start the match');
  else if (!v.hl && m.phase === 'ht') overlay('HALF-TIME', `${m.shorts.home} ${score.home} – ${score.away} ${m.shorts.away}`);
  else if (!v.hl && m.phase === 'ft') {
    const pens = m.shootout ? ` (${m.shootout.home}–${m.shootout.away} pens)` : m.endMinute === 120 ? ' (a.e.t.)' : '';
    overlay('FULL-TIME', `${m.shorts.home} ${score.home} – ${score.away} ${m.shorts.away}${pens}`);
  }
}

/**
 * Canvas host. Reports to the match screen through `directorRef`
 * ({ highlight }) and `onReveal(count)`, never through the match object.
 */
export function PitchCanvas({ matchRef, speedRef, pausedRef, directorRef, onReveal, visualRef }) {
  const canvasRef = useRef(null);
  const onRevealRef = useRef(onReveal);
  useEffect(() => { onRevealRef.current = onReveal; }, [onReveal]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = PITCH.W * dpr;
    canvas.height = PITCH.H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 2.7: the director state can be shared with the 3D view, so switching views keeps pending highlights.
    const visual = (visualRef && visualRef.current) || createPitchVisual(matchRef.current);
    if (visualRef) visualRef.current = visual;
    let raf;
    let last = performance.now();
    let lastReveal = -1;
    const frame = (now) => {
      const real = Math.min(0.05, (now - last) / 1000);
      last = now;
      const m = matchRef.current;
      const animate = !pausedRef.current && m.phase !== 'pre';
      updatePitchVisual(visual, m, animate ? real : 0, speedRef.current);
      const revealed = revealedView(m, visual.cursor);
      const shown = canvas.clientWidth || PITCH.W;
      drawPitch(ctx, visual, m, revealed.score, clamp(PITCH.W / shown, 1, 2.2));
      directorRef.current = { highlight: !!visual.hl };
      if (visual.cursor !== lastReveal) {
        lastReveal = visual.cursor;
        if (onRevealRef.current) onRevealRef.current(visual.cursor);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      directorRef.current = { highlight: false };
    };
  }, [matchRef, speedRef, pausedRef, directorRef, visualRef]);
  return <canvas ref={canvasRef} style={{ aspectRatio: `${PITCH.W} / ${PITCH.H}` }} className="block h-auto w-full rounded-lg ring-1 ring-slate-800" />;
}
