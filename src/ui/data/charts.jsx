// FM-Lite · ui/data/charts.jsx — small SVG charts for the Data Hub (2.50). See ARCHITECTURE.md.
// Colours: validated dark-mode slots (blue, orange, aqua) on the app's dark surface; grey for context marks.
import React, { useRef, useState } from 'react';

export const C = { us: '#338ced', them: '#e76624', third: '#00a888', context: '#64748b', grid: 'rgba(148,163,184,0.12)', axis: '#64748b' };

export const Legend = ({ items }) => (
  <div className="mb-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-300">
    {items.map((it) => (
      <span key={it.name} className="inline-flex items-center gap-1.5">
        {it.dash ? <svg width="16" height="4"><line x1="0" y1="2" x2="16" y2="2" stroke={it.color} strokeWidth="2" strokeDasharray="4 2" /></svg> : <span className="h-0.5 w-4 rounded-full" style={{ backgroundColor: it.color, height: it.dot ? 8 : 2, width: it.dot ? 8 : 16, borderRadius: 9999 }} />}
        {it.name}
      </span>
    ))}
  </div>
);

const niceTicks = (min, max, n = 4) => {
  const span = max - min || 1;
  const step0 = span / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= step0) || step0;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
};

/**
 * Line chart with a crosshair tooltip. series: [{ name, color, values, dash }], labels: one per x position.
 * invert = smaller numbers at the top (league position).
 */
export function LineChart({ series, labels, height = 190, yMin, yMax, invert = false, yFmt = (v) => v, ticks, tipTitle = (i) => labels[i], tipExtra = null }) {
  const W = 640; const H = height; const L = 34; const R = 10; const T = 10; const B = 22;
  const all = series.flatMap((s) => s.values.filter((v) => v !== null && v !== undefined));
  const lo = yMin !== undefined ? yMin : Math.min(0, ...all);
  const hi = yMax !== undefined ? yMax : Math.max(1, ...all) * 1.08;
  const n = labels.length;
  const X = (i) => L + (n <= 1 ? (W - L - R) / 2 : (i / (n - 1)) * (W - L - R));
  const Y = (v) => (invert ? T + ((v - lo) / (hi - lo || 1)) * (H - T - B) : H - B - ((v - lo) / (hi - lo || 1)) * (H - T - B));
  const tk = ticks || niceTicks(lo, hi);
  const [hov, setHov] = useState(null);
  const ref = useRef(null);
  const onMove = (ev) => {
    const box = ref.current.getBoundingClientRect();
    const x = ((ev.clientX - box.left) / box.width) * W;
    const i = Math.round(((x - L) / (W - L - R)) * (n - 1));
    setHov(Math.max(0, Math.min(n - 1, i)));
  };
  const path = (vals) => vals.map((v, i) => (v === null || v === undefined ? null : `${X(i).toFixed(1)},${Y(v).toFixed(1)}`)).filter(Boolean).map((p, k) => `${k ? 'L' : 'M'}${p}`).join(' ');
  const xEvery = Math.max(1, Math.ceil(n / 10));
  return (
    <div className="relative">
      {series.length > 1 && <Legend items={series} />}
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full touch-none select-none" onMouseMove={onMove} onMouseLeave={() => setHov(null)} role="img">
        {tk.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={C.grid} />
            <text x={L - 6} y={Y(v) + 3.5} fontSize="10" fill={C.axis} textAnchor="end">{yFmt(v)}</text>
          </g>
        ))}
        {labels.map((lab, i) => ((i % xEvery === 0 && (n - 1 - i >= xEvery / 2 || i === n - 1)) || i === n - 1 ? <text key={i} x={X(i)} y={H - 6} fontSize="10" fill={C.axis} textAnchor="middle">{lab}</text> : null))}
        {series.map((s) => <path key={s.name} d={path(s.values)} fill="none" stroke={s.color} strokeWidth="2" strokeDasharray={s.dash ? '5 3' : undefined} strokeLinejoin="round" strokeLinecap="round" />)}
        {hov !== null && (
          <g>
            <line x1={X(hov)} x2={X(hov)} y1={T} y2={H - B} stroke="#94a3b8" strokeWidth="1" strokeDasharray="3 3" />
            {series.map((s) => (s.values[hov] === null || s.values[hov] === undefined ? null : <circle key={s.name} cx={X(hov)} cy={Y(s.values[hov])} r="4.5" fill={s.color} stroke="#0f172a" strokeWidth="2" />))}
          </g>
        )}
      </svg>
      {hov !== null && (
        <div className="pointer-events-none absolute top-6 z-10 min-w-[140px] rounded-lg border border-slate-700 bg-slate-950/95 px-2.5 py-1.5 text-[11px] shadow-xl"
          style={{ left: `${(X(hov) / W) * 100}%`, transform: X(hov) > W * 0.6 ? 'translateX(calc(-100% - 10px))' : 'translateX(10px)' }}>
          <div className="mb-0.5 font-semibold text-slate-100">{tipTitle(hov)}</div>
          {series.map((s) => (
            <div key={s.name} className="flex items-center gap-1.5 text-slate-300">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />{s.name}
              <span className="ml-auto pl-3 font-semibold tabular-nums text-slate-100">{s.values[hov] === null || s.values[hov] === undefined ? '—' : yFmt(s.values[hov])}</span>
            </div>
          ))}
          {tipExtra && tipExtra(hov)}
        </div>
      )}
    </div>
  );
}

/**
 * Scatter plot. points: [{ id, x, y, label, highlight, color }]. invertY = lower values at the top (e.g. xG against).
 * Average lines split the plot into quadrants, each with a short label.
 */
export function ScatterChart({ points, xLabel, yLabel, xFmt = (v) => v.toFixed(2), yFmt = (v) => v.toFixed(2), invertY = false, quadrants = null, labelAll = false, height = 420, onPick }) {
  const W = 900; const H = height; const L = 42; const R = 14; const T = 14; const B = 34;
  const xs = points.map((p) => p.x); const ys = points.map((p) => p.y);
  const pad = (lo, hi) => { const s = (hi - lo) || 1; return [lo - s * 0.08, hi + s * 0.08]; };
  const [x0, x1] = pad(Math.min(...xs, 0), Math.max(...xs, 0.01));
  const [y0, y1] = pad(Math.min(...ys, 0), Math.max(...ys, 0.01));
  const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const Y = (v) => (invertY ? T + ((v - y0) / (y1 - y0)) * (H - T - B) : H - B - ((v - y0) / (y1 - y0)) * (H - T - B));
  const avg = (a) => (a.length ? a.reduce((t, v) => t + v, 0) / a.length : 0);
  const ax = avg(xs); const ay = avg(ys);
  const [hov, setHov] = useState(null);
  const sorted = points.slice().sort((a, b) => (a.highlight ? 1 : 0) - (b.highlight ? 1 : 0));
  // Labels: try right, left, above, below each dot; leave a label out rather than overlap another (hover still shows it).
  const placed = [];
  const labelPos = {};
  points.slice().sort((a, b) => (b.highlight ? 1 : 0) - (a.highlight ? 1 : 0)).forEach((p) => {
    if (!(labelAll || p.highlight) || !p.label) return;
    const w = p.label.length * 6.3 + 2; const h = 12; const cx = X(p.x); const cy = Y(p.y);
    const opts = [[cx + 9, cy - 6, 'start'], [cx - 9 - w, cy - 6, 'start'], [cx - w / 2, cy - 21, 'start'], [cx - w / 2, cy + 9, 'start']];
    const dots = points.map((q) => [X(q.x), Y(q.y)]);
    const hit = (x, y) => placed.some((b) => x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + h > b[1])
      || dots.some(([dx, dy]) => dx > x - 4 && dx < x + w + 4 && dy > y - 3 && dy < y + h + 3)
      || x < L || x + w > W - R || y < T || y + h > H - B;
    const ok = opts.find(([x, y]) => !hit(x, y)) || (p.highlight ? opts[0] : null);
    if (ok) { placed.push([ok[0], ok[1], w, h]); labelPos[p.id] = ok; }
  });
  return (
    <div className="relative mx-auto max-w-[900px]">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img">
        {niceTicks(x0, x1, 5).map((v) => <g key={`x${v}`}><line x1={X(v)} x2={X(v)} y1={T} y2={H - B} stroke={C.grid} /><text x={X(v)} y={H - B + 13} fontSize="10" fill={C.axis} textAnchor="middle">{xFmt(v)}</text></g>)}
        {niceTicks(y0, y1, 5).map((v) => <g key={`y${v}`}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={C.grid} /><text x={L - 6} y={Y(v) + 3.5} fontSize="10" fill={C.axis} textAnchor="end">{yFmt(v)}</text></g>)}
        <line x1={X(ax)} x2={X(ax)} y1={T} y2={H - B} stroke="#94a3b8" strokeOpacity="0.45" strokeDasharray="4 4" />
        <line x1={L} x2={W - R} y1={Y(ay)} y2={Y(ay)} stroke="#94a3b8" strokeOpacity="0.45" strokeDasharray="4 4" />
        {quadrants && [
          [W - R - 4, T + 12, 'end', quadrants.tr], [L + 4, T + 12, 'start', quadrants.tl],
          [W - R - 4, H - B - 6, 'end', quadrants.br], [L + 4, H - B - 6, 'start', quadrants.bl],
        ].map(([x, y, a, t]) => t && <text key={t} x={x} y={y} fontSize="10.5" fill="#94a3b8" fillOpacity="0.8" textAnchor={a} fontWeight="600">{t}</text>)}
        <text x={(L + W - R) / 2} y={H - 4} fontSize="10.5" fill="#94a3b8" textAnchor="middle">{xLabel} →</text>
        <text x={11} y={(T + H - B) / 2} fontSize="10.5" fill="#94a3b8" textAnchor="middle" transform={`rotate(-90 11 ${(T + H - B) / 2})`}>{invertY ? `↑ ${yLabel} (lower is better)` : `${yLabel} →`}</text>
        {sorted.map((p) => (
          <g key={p.id} onMouseEnter={() => setHov(p)} onMouseLeave={() => setHov(null)} onClick={() => onPick && onPick(p)} style={{ cursor: onPick ? 'pointer' : 'default' }}>
            <circle cx={X(p.x)} cy={Y(p.y)} r="12" fill="transparent" />
            <circle cx={X(p.x)} cy={Y(p.y)} r={p.highlight ? 6.5 : 5} fill={p.color || (p.highlight ? C.us : C.context)} stroke="#0f172a" strokeWidth="2" />
            {labelPos[p.id] && <text x={labelPos[p.id][0]} y={labelPos[p.id][1] + 9.5} fontSize="10.5" fill={p.highlight ? '#f8fafc' : '#cbd5e1'} fontWeight={p.highlight ? 700 : 500}>{p.label}</text>}
          </g>
        ))}
      </svg>
      {hov && (
        <div className="pointer-events-none absolute z-10 rounded-lg border border-slate-700 bg-slate-950/95 px-2.5 py-1.5 text-[11px] shadow-xl"
          style={{ left: `${(X(hov.x) / W) * 100}%`, top: `${(Y(hov.y) / H) * 100}%`, transform: `translate(${X(hov.x) > W * 0.6 ? 'calc(-100% - 12px)' : '12px'}, -50%)` }}>
          <div className="font-semibold text-slate-100">{hov.name || hov.label}</div>
          <div className="text-slate-300">{xLabel}: <span className="font-semibold tabular-nums text-slate-100">{xFmt(hov.x)}</span></div>
          <div className="text-slate-300">{yLabel}: <span className="font-semibold tabular-nums text-slate-100">{yFmt(hov.y)}</span></div>
          {hov.extra && <div className="text-slate-400">{hov.extra}</div>}
        </div>
      )}
    </div>
  );
}
