// FM-Lite · ui/moments/MomentScene.jsx — full-screen scenes for big moments (2.52). See ARCHITECTURE.md.
// Trophy lifts (with confetti and the crowd), title clinched, promotion, relegation, and smaller milestone cards.
import { ArrowDown, ArrowUp, Award, Check, Trophy } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Crest } from '../graphics.jsx';
import { MatchAudio, loadSoundSettings } from '../match/sound.js';

const CSS = `
@keyframes fmmRise { from { opacity: 0; transform: translateY(40px) scale(.92) } to { opacity: 1; transform: none } }
@keyframes fmmLift { 0% { transform: translateY(0) rotate(0) } 35% { transform: translateY(-34px) rotate(-4deg) } 55% { transform: translateY(-40px) rotate(4deg) } 75% { transform: translateY(-37px) rotate(-2deg) } 100% { transform: translateY(-36px) rotate(0) } }
@keyframes fmmGlow { 0%,100% { opacity: .55 } 50% { opacity: 1 } }
@keyframes fmmShine { from { transform: translateX(-120%) skewX(-20deg) } to { transform: translateX(220%) skewX(-20deg) } }
@keyframes fmmFade { from { opacity: 0 } to { opacity: 1 } }
.fmm-rise { animation: fmmRise .8s cubic-bezier(.2,.8,.2,1) both }
.fmm-lift { animation: fmmLift 1.6s cubic-bezier(.3,.7,.2,1) forwards }
.fmm-glow { animation: fmmGlow 2.4s ease-in-out infinite }
.fmm-fade { animation: fmmFade 1.2s ease both }
`;

/** An original trophy drawing (generic cup). */
export function TrophyArt({ big = false, className = null }) {
  return (
    <svg viewBox="0 0 200 260" className={className || (big ? 'h-56 w-44 sm:h-72 sm:w-56' : 'h-48 w-36 sm:h-60 sm:w-48')} aria-hidden="true">
      <defs>
        <linearGradient id="fmmGold" x1="0" x2="1"><stop offset="0" stopColor="#8a6416" /><stop offset=".35" stopColor="#f8d66d" /><stop offset=".55" stopColor="#fff3c0" /><stop offset=".75" stopColor="#e0b13a" /><stop offset="1" stopColor="#7a5510" /></linearGradient>
        <linearGradient id="fmmBase" x1="0" x2="1"><stop offset="0" stopColor="#1f2937" /><stop offset=".5" stopColor="#4b5563" /><stop offset="1" stopColor="#111827" /></linearGradient>
      </defs>
      {big ? (
        <>
          <path d="M44 30 C22 30 12 52 18 74 C24 96 46 104 60 104" fill="none" stroke="url(#fmmGold)" strokeWidth="11" strokeLinecap="round" />
          <path d="M156 30 C178 30 188 52 182 74 C176 96 154 104 140 104" fill="none" stroke="url(#fmmGold)" strokeWidth="11" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M48 40 C26 40 22 70 34 86 C42 96 56 100 64 100" fill="none" stroke="url(#fmmGold)" strokeWidth="9" strokeLinecap="round" />
          <path d="M152 40 C174 40 178 70 166 86 C158 96 144 100 136 100" fill="none" stroke="url(#fmmGold)" strokeWidth="9" strokeLinecap="round" />
        </>
      )}
      <path d="M40 22 H160 C160 92 138 128 100 136 C62 128 40 92 40 22 Z" fill="url(#fmmGold)" />
      <ellipse cx="100" cy="22" rx="60" ry="8" fill="#fff3c0" opacity=".9" />
      <ellipse cx="100" cy="22" rx="52" ry="5" fill="#8a6416" opacity=".45" />
      <path d="M86 134 H114 L108 170 H92 Z" fill="url(#fmmGold)" />
      <ellipse cx="100" cy="172" rx="30" ry="7" fill="url(#fmmGold)" />
      <path d="M62 182 H138 L146 236 H54 Z" fill="url(#fmmBase)" />
      <rect x="50" y="234" width="100" height="14" rx="3" fill="#0b1220" />
      <rect x="78" y="198" width="44" height="18" rx="2" fill="url(#fmmGold)" opacity=".85" />
      <path d="M62 36 C66 76 78 104 96 118" fill="none" stroke="#fffbe6" strokeWidth="5" strokeLinecap="round" opacity=".55" />
    </svg>
  );
}

/** Confetti on a canvas in the club's colours plus gold. `burst` (a counter) fires a fresh explosion. */
function Confetti({ colors, burst, gentle = false }) {
  const ref = useRef(null);
  const parts = useRef([]);
  useEffect(() => {
    const c = ref.current; if (!c) return undefined;
    const ctx = c.getContext('2d');
    let raf; let w; let h;
    const size = () => { w = c.width = c.clientWidth * (window.devicePixelRatio || 1); h = c.height = c.clientHeight * (window.devicePixelRatio || 1); };
    size();
    window.addEventListener('resize', size);
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      ctx.clearRect(0, 0, w, h);
      if (!gentle && parts.current.length < 160 && Math.random() < 0.5) parts.current.push(make(Math.random() * w, -20, 0.3));
      if (gentle && parts.current.length < 70 && Math.random() < 0.25) parts.current.push(make(Math.random() * w, -20, 0.15));
      parts.current = parts.current.filter((p) => p.y < h + 40);
      parts.current.forEach((p) => {
        p.vy += 420 * dt * p.g; p.vx *= 0.99; p.x += p.vx * dt + Math.sin(now / 300 + p.s) * 0.6; p.y += p.vy * dt; p.r += p.vr * dt;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.scale(1, Math.abs(Math.cos(now / 200 + p.s)));
        ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      });
      raf = requestAnimationFrame(loop);
    };
    const dpr = window.devicePixelRatio || 1;
    function make(x, y, g, vx = (Math.random() - 0.5) * 80, vy = 60 + Math.random() * 120) {
      return { x, y, vx: vx * dpr, vy: vy * dpr, g: g * dpr * (0.6 + Math.random() * 0.8), r: Math.random() * 6, vr: (Math.random() - 0.5) * 8, w: (6 + Math.random() * 6) * dpr, h: (8 + Math.random() * 10) * dpr, s: Math.random() * 10, c: colors[Math.floor(Math.random() * colors.length)] };
    }
    parts.current.explode = (cx, cy) => { for (let i = 0; i < 220; i += 1) { const a = Math.random() * Math.PI * 2; const sp = 300 + Math.random() * 700; parts.current.push(make(cx * w, cy * h, 0.9, Math.cos(a) * sp, Math.sin(a) * sp - 400)); } };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
  }, [colors, gentle]);
  useEffect(() => { if (burst && parts.current.explode) { const ex = parts.current.explode; ex(0.5, 0.42); setTimeout(() => ex(0.25, 0.55), 250); setTimeout(() => ex(0.75, 0.55), 450); } }, [burst]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" />;
}

const BigCrest = ({ club, size = 'h-20 w-20' }) => (
  <Crest club={club} className={size}><span className={`flex ${size} items-center justify-center rounded-2xl text-xl font-black shadow-xl ring-2 ring-white/30`} style={{ backgroundColor: club.primary, color: club.secondary }}>{club.short}</span></Crest>
);

/** Full-screen trophy / title / promotion / relegation scene. */
export function MomentScene({ moment, onClose, ui }) {
  const audio = useRef(null);
  const [lifted, setLifted] = useState(false);
  const [burst, setBurst] = useState(0);
  const club = moment.club;
  const trophy = moment.type === 'trophy' || moment.type === 'title';
  const up = moment.type === 'promoted';
  const down = moment.type === 'relegated';
  useEffect(() => () => { if (audio.current) audio.current.stop(); }, []);
  const sound = () => {
    if (!audio.current) audio.current = new MatchAudio(loadSoundSettings());
    if (audio.current.start()) return audio.current;
    return null;
  };
  const lift = () => {
    setLifted(true); setBurst((b) => b + 1);
    const a = sound();
    if (a) { a.setLevel(0.9); a.roar(true); setTimeout(() => a.applause(1.6), 900); setTimeout(() => a.roar(true), 1600); }
  };
  useEffect(() => {
    if (!up) return undefined;
    const t = setTimeout(() => setBurst(1), 600);
    return () => clearTimeout(t);
  }, [up]);
  const colors = [club.primary, club.secondary || '#ffffff', '#f8d66d', '#fff3c0'];
  const bg = down
    ? 'radial-gradient(ellipse at 50% 30%, #1e293b 0%, #020617 70%)'
    : `radial-gradient(ellipse at 50% 35%, ${club.primary}cc 0%, ${club.primary}55 30%, #020617 75%)`;
  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center overflow-hidden text-center" style={{ backgroundColor: '#020617', backgroundImage: bg }} role="dialog" aria-label={moment.title} data-testid="moment-scene">
      <style>{CSS}</style>
      {!down && <div className="fmm-glow pointer-events-none absolute left-1/2 top-[30%] h-[60vmin] w-[60vmin] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: 'radial-gradient(circle, rgba(253,230,138,0.35), transparent 65%)' }} />}
      {!down && <Confetti colors={colors} burst={burst} gentle={!lifted && !up} />}
      <div className="relative z-10 flex max-w-xl flex-col items-center px-5">
        <div className="fmm-rise flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.3em] text-white/70">{moment.comp} · Season {moment.season}</div>
        {trophy && (
          <div className={`relative mt-12 ${lifted ? 'fmm-lift' : 'fmm-rise'}`} style={{ animationDelay: lifted ? '0s' : '.2s' }}>
            <TrophyArt big={moment.big} />
          </div>
        )}
        {(up || down) && (
          <div className="fmm-rise mt-6 flex flex-col items-center gap-3" style={{ animationDelay: '.2s' }}>
            <BigCrest club={club} size="h-24 w-24" />
            <span className={`flex h-14 w-14 items-center justify-center rounded-full ${up ? 'bg-emerald-400 text-emerald-950' : 'bg-rose-500/80 text-white'}`}>{up ? <ArrowUp className="h-8 w-8" /> : <ArrowDown className="h-8 w-8" />}</span>
          </div>
        )}
        <h1 className={`fmm-rise mt-4 text-4xl font-black uppercase tracking-tight sm:text-6xl ${down ? 'text-slate-200' : 'text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.6)]'}`} style={{ animationDelay: '.45s' }}>
          {moment.type === 'title' ? 'Champions!' : moment.title}
        </h1>
        <div className="fmm-rise mt-2 flex items-center gap-2 text-lg font-semibold text-white/90" style={{ animationDelay: '.6s' }}>
          {trophy && <Crest club={club} className="h-7 w-7"><span className="h-5 w-5 rounded" style={{ backgroundColor: club.primary }} /></Crest>}
          {moment.type === 'title' ? `${club.name} are ${moment.comp} champions` : up ? `${club.name} go up` : down ? `${club.name} go down` : club.name}
        </div>
        <div className="fmm-rise mt-3 space-y-1 text-sm text-white/75" style={{ animationDelay: '.75s' }}>
          {moment.tie && <div>{/final/i.test(moment.tie.round) ? 'Final' : moment.tie.round}: <span className="font-semibold text-white">{moment.tie.text}</span></div>}
          {moment.record && <div>{moment.record}</div>}
          {moment.type === 'title' && moment.early > 0 && <div className="text-amber-200">Wrapped up with {moment.early} game{moment.early === 1 ? '' : 's'} to spare.</div>}
          {down && <div className="text-slate-400">A hard day. The board want a quick return, and the fans will remember who stays to fight.</div>}
          {up && <div className="text-emerald-200">A new league, bigger crowds and a bigger budget. The board are delighted.</div>}
          {moment.scorers && moment.scorers.length > 0 && (
            <div className="pt-1 text-[12.5px] text-white/60">Top scorers: {moment.scorers.map((s) => `${s.name} (${s.goals})`).join(' · ')}</div>
          )}
        </div>
        <div className="fmm-rise mt-6 flex flex-wrap justify-center gap-2" style={{ animationDelay: '.9s' }}>
          {trophy && !lifted && (
            <button type="button" onClick={lift} className="flex items-center gap-2 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 px-6 py-3 text-base font-black uppercase tracking-wider text-amber-950 shadow-[0_10px_40px_-8px_rgba(251,191,36,0.8)] hover:from-amber-200 hover:to-amber-400" data-testid="lift-trophy">
              <Trophy className="h-5 w-5" /> Lift the trophy
            </button>
          )}
          {(!trophy || lifted) && (
            <button type="button" onClick={onClose} className={`flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold ${down ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-white text-slate-950 hover:bg-slate-200'}`} data-testid="moment-continue">
              <Check className="h-4 w-4" /> Continue
            </button>
          )}
          {trophy && !lifted && <button type="button" onClick={onClose} className="rounded-xl px-4 py-3 text-sm text-white/60 hover:text-white">Skip</button>}
        </div>
      </div>
    </div>
  );
}

/** A smaller card for milestones (games in charge, wins). */
export function MilestoneCard({ moment, onClose }) {
  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm" role="dialog" aria-label={moment.title} data-testid="moment-scene">
      <style>{CSS}</style>
      <div className="fmm-rise w-full max-w-sm overflow-hidden rounded-2xl bg-slate-900 text-center shadow-2xl ring-1 ring-white/10">
        <div className="h-1.5" style={{ background: `linear-gradient(90deg, ${moment.club.primary}, #f8d66d, ${moment.club.primary})` }} />
        <div className="p-6">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-400/15 ring-1 ring-amber-400/30"><Award className="h-7 w-7 text-amber-300" /></span>
          <div className="mt-3 text-[11px] font-bold uppercase tracking-[0.25em] text-amber-300">Milestone</div>
          <h2 className="mt-1 text-2xl font-black text-white">{moment.title}</h2>
          <p className="mt-2 text-sm text-slate-300">{moment.text}</p>
          <button type="button" onClick={onClose} className="mt-5 w-full rounded-xl bg-white py-2.5 text-sm font-bold text-slate-950 hover:bg-slate-200" data-testid="moment-continue">Continue</button>
        </div>
      </div>
    </div>
  );
}
