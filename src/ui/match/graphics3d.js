// FM-Lite · ui/match/graphics3d.js — 3D graphics quality, the grass, shadows and post-processing (2.59).
// See ARCHITECTURE.md. Low ≈ the 3D view before 2.59; Medium adds real shadows and the detailed pitch; High adds soft
// shadows, sharper resolution and floodlight bloom.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

const KEY = 'fmlite.gfx';
export const QUALITIES = ['Low', 'Medium', 'High'];
export const PRESETS = {
  Low: { pixelRatio: 1, shadows: false, shadowSize: 0, soft: false, bloom: false, detail: false, aniso: 2, texScale: 14 },
  Medium: { pixelRatio: 1.25, shadows: true, shadowSize: 1024, soft: false, bloom: false, detail: true, aniso: 8, texScale: 20 },
  High: { pixelRatio: 1.75, shadows: true, shadowSize: 2048, soft: true, bloom: true, detail: true, aniso: 16, texScale: 26 },
};

export function loadGfx() {
  try { const v = JSON.parse(localStorage.getItem(KEY)) || {}; return { quality: QUALITIES.includes(v.quality) ? v.quality : 'Medium', fps: !!v.fps }; } catch { return { quality: 'Medium', fps: false }; }
}
export function saveGfx(g) { try { localStorage.setItem(KEY, JSON.stringify(g)); } catch { /* storage off */ } }

/* ---------- the pitch ---------- */

// Small seeded noise so the pitch looks the same every match at a ground.
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function valueNoise(w, h, cell, r) {
  const gw = Math.ceil(w / cell) + 2; const gh = Math.ceil(h / cell) + 2;
  const grid = new Float32Array(gw * gh).map(() => r());
  return (x, y) => {
    const gx = x / cell; const gy = y / cell; const x0 = Math.floor(gx); const y0 = Math.floor(gy);
    const fx = gx - x0; const fy = gy - y0; const sx = fx * fx * (3 - 2 * fx); const sy = fy * fy * (3 - 2 * fy);
    const v = (i, j) => grid[(y0 + j) * gw + (x0 + i)];
    return (v(0, 0) * (1 - sx) + v(1, 0) * sx) * (1 - sy) + (v(0, 1) * (1 - sx) + v(1, 1) * sx) * sy;
  };
}

/**
 * The pitch texture: mowing stripes (lengthways bands, a little lighter / darker), fine grass grain, gentle mottling,
 * worn goalmouths and centre spot, and the lines painted on top. Returns { tex, w, h }.
 */
export function pitchTexture(renderer, LEN, WID, preset, opts = {}) {
  const S = preset.texScale; // pixels per metre
  const pad = 4;
  const W = Math.round((LEN + pad * 2) * S);
  const H = Math.round((WID + pad * 2) * S);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const X = (m) => (pad + m) * S;
  const Y = (m) => (pad + m) * S;
  const bands = opts.bands || 18;
  const light = opts.wet ? [44, 112, 46] : [58, 128, 52];
  const dark = opts.wet ? [36, 96, 40] : [46, 108, 44];
  // Base stripes with a soft edge between bands.
  for (let i = 0; i < bands; i += 1) {
    const x0 = X((i * LEN) / bands); const x1 = X(((i + 1) * LEN) / bands);
    const col = i % 2 ? light : dark;
    g.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
    g.fillRect(x0, 0, x1 - x0 + 1, H);
  }
  g.fillStyle = `rgb(${dark[0]},${dark[1]},${dark[2]})`;
  g.fillRect(0, 0, X(0), H); g.fillRect(X(LEN), 0, W - X(LEN), H);
  // Grain, mottling and wear, pixel by pixel.
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  const r = rng(opts.seed || 7);
  const big = valueNoise(W, H, 9 * S, r); const mid = valueNoise(W, H, 2.2 * S, r);
  const wearAt = (mx, my) => {
    // goalmouths (in front of each goal), the penalty spots and the centre circle wear most
    let w = 0;
    [0, LEN].forEach((gx) => {
      const dx = Math.abs(mx - gx); const dy = Math.abs(my - WID / 2);
      if (dx < 7 && dy < 9) w = Math.max(w, (1 - dx / 7) * (1 - dy / 9) * 1.1);
      const ps = gx === 0 ? 11 : LEN - 11; const pd = Math.hypot(mx - ps, my - WID / 2);
      if (pd < 2.2) w = Math.max(w, (1 - pd / 2.2) * 0.7);
    });
    const cd = Math.hypot(mx - LEN / 2, my - WID / 2);
    if (cd < 3) w = Math.max(w, (1 - cd / 3) * 0.5);
    return w;
  };
  const wearCol = [116, 106, 64];
  for (let y = 0; y < H; y += 1) {
    const my = y / S - pad;
    for (let x = 0; x < W; x += 1) {
      const i = (y * W + x) * 4;
      const mx = x / S - pad;
      const mot = (big(x, y) - 0.5) * 18 + (mid(x, y) - 0.5) * 10;
      const grain = (r() - 0.5) * 16;
      let rr = d[i] + mot * 0.6 + grain * 0.6; let gg = d[i + 1] + mot + grain; let bb = d[i + 2] + mot * 0.4 + grain * 0.4;
      const w = mx > -1 && mx < LEN + 1 ? wearAt(mx, my) * (0.55 + mid(x, y) * 0.8) * (opts.wear ?? 1) : 0;
      if (w > 0) { const k = Math.min(0.75, w * 0.6); rr += (wearCol[0] - rr) * k; gg += (wearCol[1] - gg) * k; bb += (wearCol[2] - bb) * k; }
      d[i] = rr; d[i + 1] = gg; d[i + 2] = bb;
    }
  }
  g.putImageData(img, 0, 0);
  // The lines (slightly soft, as painted lines are).
  g.strokeStyle = 'rgba(245,248,240,0.9)';
  g.fillStyle = 'rgba(245,248,240,0.9)';
  g.lineWidth = 0.12 * S;
  g.shadowColor = 'rgba(245,248,240,0.35)'; g.shadowBlur = S * 0.08;
  g.strokeRect(X(0), Y(0), LEN * S, WID * S);
  g.beginPath(); g.moveTo(X(LEN / 2), Y(0)); g.lineTo(X(LEN / 2), Y(WID)); g.stroke();
  g.beginPath(); g.arc(X(LEN / 2), Y(WID / 2), 9.15 * S, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(X(LEN / 2), Y(WID / 2), 0.25 * S, 0, Math.PI * 2); g.fill();
  const arcA = Math.acos((16.5 - 11) / 9.15);
  [0, 1].forEach((end) => {
    const gx = end === 0 ? 0 : LEN;
    const dir = end === 0 ? 1 : -1;
    g.strokeRect(X(end === 0 ? gx : gx - 16.5), Y((WID - 40.32) / 2), 16.5 * S, 40.32 * S);
    g.strokeRect(X(end === 0 ? gx : gx - 5.5), Y((WID - 18.32) / 2), 5.5 * S, 18.32 * S);
    const spot = gx + dir * 11;
    g.beginPath(); g.arc(X(spot), Y(WID / 2), 0.22 * S, 0, Math.PI * 2); g.fill();
    g.beginPath();
    if (end === 0) g.arc(X(spot), Y(WID / 2), 9.15 * S, -arcA, arcA); else g.arc(X(spot), Y(WID / 2), 9.15 * S, Math.PI - arcA, Math.PI + arcA);
    g.stroke();
  });
  [[0, 0, 0, Math.PI / 2], [LEN, 0, Math.PI / 2, Math.PI], [0, WID, -Math.PI / 2, 0], [LEN, WID, Math.PI, Math.PI * 1.5]].forEach(([cx, cy, a0, a1]) => {
    g.beginPath(); g.arc(X(cx), Y(cy), 1 * S, a0, a1); g.stroke();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(preset.aniso, renderer.capabilities.getMaxAnisotropy());
  return { tex, w: LEN + pad * 2, h: WID + pad * 2 };
}

/** A small tiling bump texture: blades of grass catching the light. */
export function grassDetail(renderer) {
  const N = 256;
  const c = document.createElement('canvas'); c.width = N; c.height = N;
  const g = c.getContext('2d');
  const img = g.createImageData(N, N); const d = img.data;
  const r = rng(99);
  for (let i = 0; i < N * N; i += 1) { const v = 128 + (r() - 0.5) * 150; d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  // little blade strokes, mostly along the length of the pitch
  for (let k = 0; k < 2600; k += 1) {
    const x = r() * N; const y = r() * N; const l = 2 + r() * 4; const v = Math.round(90 + r() * 120);
    g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 1.5, y + l); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

/* ---------- renderer ---------- */

/** Tone mapping, pixel ratio and shadows for a quality level. */
export function setupRenderer(renderer, preset, evening) {
  renderer.setPixelRatio(Math.min(preset.pixelRatio, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = evening ? 1.28 : 1.05;
  renderer.shadowMap.enabled = preset.shadows;
  renderer.shadowMap.type = preset.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
}

/** The sun / main floodlight casts the shadows; its shadow camera covers the pitch. */
export function setupSunShadow(sun, preset) {
  if (!preset.shadows) return;
  sun.castShadow = true;
  sun.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
  const c = sun.shadow.camera;
  c.left = -64; c.right = 64; c.top = 44; c.bottom = -44; c.near = 10; c.far = 220;
  c.updateProjectionMatrix();
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = preset.soft ? 3 : 1;
  sun.target.position.set(0, 0, 0);
}

/** Bloom (High): soft glow round bright things, mainly the floodlights. Returns { render, setSize, dispose } or null. */
export function makeComposer(renderer, scene, camera, preset, evening) {
  if (!preset.bloom) return null;
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const size = renderer.getSize(new THREE.Vector2());
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), evening ? 0.55 : 0.22, 0.5, evening ? 0.8 : 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  return {
    render: () => composer.render(),
    setSize: (w, h) => { composer.setSize(w, h); bloom.resolution.set(w / 2, h / 2); },
    dispose: () => { composer.dispose(); bloom.dispose(); },
  };
}
