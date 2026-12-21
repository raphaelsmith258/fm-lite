// FM-Lite · ui/match/Pitch3D.jsx — 3D match view (2.7, step 1). See ARCHITECTURE.md "3D match view".
// Draws the same match-director state as PitchCanvas (2D), so results, highlights and timing are identical.
// Loaded on demand (React.lazy) so three.js only downloads when the 3D view is picked.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GK_KITS, PITCH, VIS, createPitchVisual, revealedView, updatePitchVisual } from '../../game/matchDirector.js';
import { surname } from '../../game/utils.js';

const LEN = PITCH.LEN; // metres
const WID = PITCH.WID;
const ASPECT = PITCH.W / PITCH.H; // same shape as the 2D pitch, so the screen layout doesn't move
const FIG = 1.35; // players are drawn a little bigger than life so they read at broadcast distance
const BALL_R = 0.11 * 2.2;
const SKIN = ['#f1c7a5', '#e0ac85', '#c68a5f', '#9b6a43', '#6f4a2e', '#4b2f1d'];

/** Pitch position (0–1 from the director) → world metres. x runs goal to goal, z across, y up. */
const wx = (x) => (x - 0.5) * LEN;
const wz = (y) => (y - 0.5) * WID;

function pitchTexture(renderer) {
  const S = 20; // pixels per metre
  const pad = 4; // metres of grass outside the lines inside the texture
  const W = Math.round((LEN + pad * 2) * S);
  const H = Math.round((WID + pad * 2) * S);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#14532d';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 14; i += 1) {
    g.fillStyle = i % 2 ? '#1a7a3c' : '#166a34';
    g.fillRect((pad + (i * LEN) / 14) * S, 0, (LEN / 14) * S + 1, H);
  }
  const X = (m) => (pad + m) * S; // metres from the left goal line
  const Y = (m) => (pad + m) * S; // metres from the far touchline
  g.strokeStyle = 'rgba(255,255,255,0.92)';
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.lineWidth = 0.12 * S;
  g.strokeRect(X(0), Y(0), LEN * S, WID * S);
  g.beginPath(); g.moveTo(X(LEN / 2), Y(0)); g.lineTo(X(LEN / 2), Y(WID)); g.stroke();
  g.beginPath(); g.arc(X(LEN / 2), Y(WID / 2), 9.15 * S, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(X(LEN / 2), Y(WID / 2), 0.25 * S, 0, Math.PI * 2); g.fill();
  const arcA = Math.acos((16.5 - 11) / 9.15);
  [0, 1].forEach((end) => {
    const gx = end === 0 ? 0 : LEN;
    const dir = end === 0 ? 1 : -1;
    const boxX = end === 0 ? gx : gx - 16.5;
    const sixX = end === 0 ? gx : gx - 5.5;
    g.strokeRect(X(boxX), Y((WID - 40.32) / 2), 16.5 * S, 40.32 * S);
    g.strokeRect(X(sixX), Y((WID - 18.32) / 2), 5.5 * S, 18.32 * S);
    const spot = gx + dir * 11;
    g.beginPath(); g.arc(X(spot), Y(WID / 2), 0.22 * S, 0, Math.PI * 2); g.fill();
    g.beginPath();
    if (end === 0) g.arc(X(spot), Y(WID / 2), 9.15 * S, -arcA, arcA);
    else g.arc(X(spot), Y(WID / 2), 9.15 * S, Math.PI - arcA, Math.PI + arcA);
    g.stroke();
  });
  [[0, 0, 0, Math.PI / 2], [LEN, 0, Math.PI / 2, Math.PI], [0, WID, -Math.PI / 2, 0], [LEN, WID, Math.PI, Math.PI * 1.5]].forEach(([cx, cy, a0, a1]) => {
    g.beginPath(); g.arc(X(cx), Y(cy), 1 * S, a0, a1); g.stroke();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return { tex, w: LEN + pad * 2, h: WID + pad * 2 };
}

function makeGoal(side) {
  const goal = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 });
  const post = new THREE.CylinderGeometry(0.07, 0.07, 2.44, 10);
  const bar = new THREE.CylinderGeometry(0.07, 0.07, 7.32 + 0.14, 10);
  [-3.66, 3.66].forEach((z) => { const p = new THREE.Mesh(post, white); p.position.set(0, 1.22, z); goal.add(p); });
  const cross = new THREE.Mesh(bar, white); cross.rotation.x = Math.PI / 2; cross.position.set(0, 2.44, 0); goal.add(cross);
  // Net: a grid of lines over the roof, back and sides (2 m deep, sloping to 1.6 m at the back).
  const d = 2;
  const pts = [];
  const step = 0.35;
  const back = (z) => [-d, 0, z];
  for (let z = -3.66; z <= 3.661; z += step) { pts.push(0, 2.44, z, -d, 1.6, z, -d, 1.6, z, ...back(z)); }
  for (let h = 0; h <= 1.6; h += step) { pts.push(-d, h, -3.66, -d, h, 3.66); }
  for (let t = 0; t <= 1.001; t += step / d) {
    const x = -d * t; const top = 2.44 - 0.84 * t;
    pts.push(x, top, -3.66, -d * t, top, 3.66);
    [-3.66, 3.66].forEach((z) => pts.push(x, 0, z, x, top, z));
  }
  [-3.66, 3.66].forEach((z) => { for (let h = 0; h <= 2.44; h += step) pts.push(0, h, z, -d, Math.min(h, 1.6), z); });
  const net = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)),
    new THREE.LineBasicMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.35 }));
  goal.add(net);
  goal.position.set(side === 'left' ? -LEN / 2 : LEN / 2, 0, 0);
  if (side === 'right') goal.rotation.y = Math.PI;
  return goal;
}

/** A simple footballer: legs and arms swing from hips and shoulders; kit colours come from the match. */
function makeFigure(shared) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const shirt = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75 });
  const shorts = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
  const socks = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
  const skin = new THREE.MeshStandardMaterial({ color: '#e0ac85', roughness: 0.7 });
  const legs = [-0.1, 0.1].map((x) => {
    const hip = new THREE.Group(); hip.position.set(x, 0.92, 0);
    const thigh = new THREE.Mesh(shared.leg, shorts); thigh.position.y = -0.18; hip.add(thigh);
    const shin = new THREE.Mesh(shared.leg, socks); shin.position.y = -0.62; shin.scale.set(0.85, 1.15, 0.85); hip.add(shin);
    const boot = new THREE.Mesh(shared.boot, shared.bootMat); boot.position.set(0, -0.9, 0.05); hip.add(boot);
    body.add(hip);
    return hip;
  });
  const torso = new THREE.Mesh(shared.torso, shirt); torso.position.y = 1.22; body.add(torso);
  const arms = [-0.29, 0.29].map((x) => {
    const sh = new THREE.Group(); sh.position.set(x, 1.45, 0);
    const arm = new THREE.Mesh(shared.arm, shirt); arm.position.y = -0.2; sh.add(arm);
    const hand = new THREE.Mesh(shared.hand, skin); hand.position.y = -0.48; sh.add(hand);
    body.add(sh);
    return sh;
  });
  const head = new THREE.Mesh(shared.head, skin); head.position.y = 1.68; body.add(head);
  body.scale.setScalar(FIG);
  const shadow = new THREE.Mesh(shared.shadow, shared.shadowMat); shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; root.add(shadow);
  const ring = new THREE.Mesh(shared.ring, shared.ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.visible = false; root.add(ring);
  // Shirt numbers and the name label are HTML on top of the 3D view (sharp text, and canvas sprites drew a blank
  // white frame on some graphics drivers).
  const tag = document.createElement('div');
  tag.style.cssText = 'position:absolute;left:0;top:0;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:9999px;border:2px solid;font:700 9px/14px ui-sans-serif,system-ui,sans-serif;text-align:center;pointer-events:none;will-change:transform';
  shared.tags.appendChild(tag);
  const mats = [shirt, shorts, socks, skin];
  return { root, body, legs, arms, mats, shirt, shorts, socks, skin, ring, tag, kitKey: '', heading: 0, phase: Math.random() * 6, px: null, pz: null, speed: 0 };
}

/** Places a figure and its limbs. The same numbers are recorded for replays, so a replay looks exactly like play. */
function applyPose(f, x, z, rot, phase, run, opacity) {
  f.root.position.set(x, 0, z);
  f.root.rotation.y = rot;
  const swing = Math.sin(phase) * 0.75 * run;
  f.legs[0].rotation.x = swing; f.legs[1].rotation.x = -swing;
  f.arms[0].rotation.x = -swing * 0.8; f.arms[1].rotation.x = swing * 0.8;
  f.body.position.y = Math.abs(Math.cos(phase)) * 0.06 * run;
  f.body.rotation.x = 0.12 * run;
  if (f.opacity !== opacity) {
    f.opacity = opacity;
    f.mats.forEach((mat) => { mat.transparent = opacity < 1; mat.opacity = opacity; });
  }
}

/** Cameras (2.7 step 2). Labels are what the buttons show. */
export const CAMERAS = [
  { id: 'tv', label: 'TV', title: 'Broadcast camera on the touchline' },
  { id: 'close', label: 'Close', title: 'Low camera close to the ball' },
  { id: 'tactical', label: 'Tactical', title: 'High camera showing the whole pitch' },
  { id: 'goal', label: 'Behind goal', title: 'Behind the goal being attacked' },
];
const CAM_KEY = 'fmlite.camera3d';
const REPLAY_KEY = 'fmlite.replays3d';
const readPref = (key, fallback) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
const savePref = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage off: lasts this match */ } };
const REPLAY_RATE = 0.4; // replay speed (slow motion)
const REPLAY_BEFORE = 6; // seconds of play shown before the ball goes in
const REPLAY_AFTER = 1.4; // and after

/**
 * 3D pitch. Same props and director loop as PitchCanvas. `visualRef` shares the director state with the 2D view so
 * switching views mid-match keeps pending highlights. `onFail` is called if WebGL isn't available.
 */
export default function Pitch3D({ matchRef, speedRef, pausedRef, directorRef, onReveal, visualRef, onFail }) {
  const hostRef = useRef(null);
  const pillRef = useRef(null);
  const flashRef = useRef(null);
  const bannerRef = useRef(null);
  const tagsRef = useRef(null);
  const nameRef = useRef(null);
  const replayBarRef = useRef(null);
  const [camMode, setCamMode] = useState(() => { const v = readPref(CAM_KEY, 'tv'); return CAMERAS.some((c) => c.id === v) ? v : 'tv'; });
  const [replaysOn, setReplaysOn] = useState(() => readPref(REPLAY_KEY, 'on') !== 'off');
  const camModeRef = useRef(camMode);
  const replaysRef = useRef(replaysOn);
  const skipRef = useRef(false);
  useEffect(() => { camModeRef.current = camMode; savePref(CAM_KEY, camMode); }, [camMode]);
  useEffect(() => { replaysRef.current = replaysOn; savePref(REPLAY_KEY, replaysOn ? 'on' : 'off'); }, [replaysOn]);
  const onRevealRef = useRef(onReveal);
  useEffect(() => { onRevealRef.current = onReveal; }, [onReveal]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!window.FM3D_CAPTURE });
    } catch (err) {
      if (onFail) onFail(err);
      return undefined;
    }
    renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.position = 'absolute';
    renderer.domElement.style.inset = '0';
    host.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b1a2e');
    scene.fog = new THREE.Fog('#0b1a2e', 120, 260);
    scene.add(new THREE.HemisphereLight('#dbeafe', '#14532d', 1.1));
    const sun = new THREE.DirectionalLight('#ffffff', 1.6);
    sun.position.set(-30, 60, 40);
    scene.add(sun);

    const disposables = [];
    const keep = (x) => { disposables.push(x); return x; };

    const surround = new THREE.Mesh(keep(new THREE.PlaneGeometry(260, 200)), keep(new THREE.MeshStandardMaterial({ color: '#0f3d22', roughness: 1 })));
    surround.rotation.x = -Math.PI / 2; surround.position.y = -0.02; scene.add(surround);
    const pt = pitchTexture(renderer); keep(pt.tex);
    const pitch = new THREE.Mesh(keep(new THREE.PlaneGeometry(pt.w, pt.h)), keep(new THREE.MeshStandardMaterial({ map: pt.tex, roughness: 0.95 })));
    pitch.rotation.x = -Math.PI / 2; scene.add(pitch);
    scene.add(makeGoal('left'), makeGoal('right'));

    // Advertising boards round the pitch, in the home club's colours (a cue for depth; stadiums come later).
    const m0 = matchRef.current;
    const boardMat = keep(new THREE.MeshStandardMaterial({ color: m0.kits.home.primary, roughness: 0.6 }));
    const boardMat2 = keep(new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.6 }));
    const board = keep(new THREE.BoxGeometry(6, 0.9, 0.15));
    const addBoard = (x, z, rot, i) => { const b = new THREE.Mesh(board, i % 2 ? boardMat : boardMat2); b.position.set(x, 0.45, z); b.rotation.y = rot; scene.add(b); };
    let bi = 0;
    for (let x = -LEN / 2 + 3; x <= LEN / 2 - 3; x += 6.2) { addBoard(x, -WID / 2 - 5, 0, bi += 1); addBoard(x, WID / 2 + 6, 0, bi += 1); }
    for (let z = -WID / 2 + 3; z <= WID / 2 - 3; z += 6.2) {
      if (Math.abs(z) < 6) continue;
      addBoard(-LEN / 2 - 5, z, Math.PI / 2, bi += 1); addBoard(LEN / 2 + 5, z, Math.PI / 2, bi += 1);
    }

    const shared = {
      leg: keep(new THREE.CylinderGeometry(0.075, 0.065, 0.42, 8)),
      boot: keep(new THREE.BoxGeometry(0.11, 0.08, 0.26)),
      bootMat: keep(new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.5 })),
      torso: keep(new THREE.CylinderGeometry(0.23, 0.18, 0.62, 10)),
      arm: keep(new THREE.CylinderGeometry(0.055, 0.05, 0.5, 6)),
      hand: keep(new THREE.SphereGeometry(0.055, 6, 6)),
      head: keep(new THREE.SphereGeometry(0.13, 12, 10)),
      shadow: keep(new THREE.CircleGeometry(0.55, 16)),
      shadowMat: keep(new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.28, depthWrite: false })),
      ring: keep(new THREE.RingGeometry(0.75, 0.95, 28)),
      ringMat: keep(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false })),
    };
    shared.tags = tagsRef.current;
    const figures = new Map();
    const nameTag = nameRef.current;
    const proj = new THREE.Vector3();
    const toScreen = (x, y, z) => {
      proj.set(x, y, z).project(camera);
      return { sx: ((proj.x + 1) / 2) * host.clientWidth, sy: ((1 - proj.y) / 2) * host.clientHeight, ok: proj.z < 1 };
    };
    const removeFigure = (f) => { scene.remove(f.root); f.mats.forEach((mat) => mat.dispose()); f.tag.remove(); };

    const ball = new THREE.Mesh(keep(new THREE.IcosahedronGeometry(BALL_R, 2)), keep(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, flatShading: true })));
    scene.add(ball);
    const ballShadow = new THREE.Mesh(keep(new THREE.CircleGeometry(BALL_R * 1.2, 14)), shared.shadowMat);
    ballShadow.rotation.x = -Math.PI / 2; ballShadow.position.y = 0.025; scene.add(ballShadow);

    const camera = new THREE.PerspectiveCamera(38, ASPECT, 0.5, 600);
    if (window.FM3D_CAPTURE) window.__fm3d = { renderer, scene, camera };
    const cam = { x: 0, z: 0 }; // where the TV camera is pointing (lags the ball)
    const rig = { pos: new THREE.Vector3(0, 21, 47), look: new THREE.Vector3(0, 0, -3), goalEnd: 1, ready: false };
    const want = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
    const clampX = (x, edge) => Math.max(-LEN / 2 + edge, Math.min(LEN / 2 - edge, x));
    /** Where camera `mode` wants to be for a ball at (bx, by, bz); `end` = which goal (+1 right, -1 left). */
    const aim = (mode, bx, by, bz, end) => {
      if (mode === 'close') {
        want.pos.set(clampX(bx, 6), 9.5, bz + 21);
        want.look.set(clampX(bx, 2), by * 0.4, bz - 1.5);
      } else if (mode === 'tactical') {
        want.pos.set(0, 106, 47);
        want.look.set(0, 0, 3.5);
      } else if (mode === 'goal') {
        want.pos.set(end * (LEN / 2 + 13), 9, bz * 0.3);
        want.look.set(bx, by * 0.4, bz * 0.85);
      } else {
        want.pos.set(cam.x * 0.9, 21, 47 + cam.z * 0.25);
        want.look.set(cam.x, 0, cam.z * 0.6 - 3);
      }
    };

    // Replays: while a highlight plays, every frame's pose is recorded; after a goal's celebration the build-up and
    // the goal play again in slow motion from another angle. The director is frozen meanwhile (the match clock keeps
    // its highlight pace, as during any highlight), then carries on where it stopped.
    const rec = { frames: [], t: 0, goalT: null, side: null, scorer: '' };
    const replay = { active: false, t: 0, end: 0, i: 0, cam: 'goal', hidden: [] };
    const resetRec = () => { rec.frames = []; rec.t = 0; rec.goalT = null; rec.side = null; rec.scorer = ''; };

    const resize = () => {
      const w = host.clientWidth || PITCH.W;
      const h = Math.round(w / ASPECT);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    const visual = (visualRef && visualRef.current) || createPitchVisual(matchRef.current);
    if (visualRef) visualRef.current = visual;
    const flightArc = { ref: null, fromX: 0, fromZ: 0, total: 1, peak: 0 };
    let raf;
    let last = performance.now();
    let lastReveal = -1;
    const shown = { pill: null, flash: null, banner: null };

    const setText = (el, key, text, style) => {
      if (!el || shown[key] === text) return;
      shown[key] = text;
      el.style.display = text ? '' : 'none';
      if (text) { el.innerHTML = text; if (style) Object.assign(el.style, style); }
    };
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    const frame = (now) => {
      const real = Math.min(0.05, (now - last) / 1000);
      last = now;
      const m = matchRef.current;
      const paused = !!pausedRef.current;
      const animate = !paused && m.phase !== 'pre';
      let named = null;
      let bx; let by; let bz;

      if (replay.active && (skipRef.current || replay.t >= replay.end)) {
        replay.active = false;
        skipRef.current = false;
        replay.hidden.forEach((f) => { f.root.visible = true; });
        replay.hidden = [];
        resetRec();
      }

      if (replay.active) {
        // Replay: play recorded frames back, slowly.
        if (!paused) replay.t += real * REPLAY_RATE;
        while (replay.i < rec.frames.length - 1 && rec.frames[replay.i + 1].t <= replay.t) replay.i += 1;
        const fr = rec.frames[replay.i];
        figures.forEach((f, key) => {
          const pose = fr.figs[key];
          if (!pose) { if (f.root.visible) { f.root.visible = false; replay.hidden.push(f); } return; }
          if (!f.root.visible) f.root.visible = true;
          applyPose(f, pose[0], pose[1], pose[2], pose[3], pose[4], pose[5]);
          f.ring.visible = key === fr.carrier;
          if (key === fr.named) named = { f, name: fr.name };
        });
        [bx, by, bz] = fr.ball;
        ball.position.set(bx, by, bz);
        ball.rotation.set(fr.ball[3], 0, fr.ball[4]);
      } else {
        updatePitchVisual(visual, m, animate ? real : 0, speedRef.current);

        // Players
        const live = new Set();
        Object.values(visual.players).forEach((p) => {
          live.add(p.key);
          let f = figures.get(p.key);
          if (!f) { f = makeFigure(shared); figures.set(p.key, f); scene.add(f.root); }
          const kit = p.role === 'GK' ? GK_KITS[p.side] : m.kits[p.side];
          const info = m.playerInfo[p.pid] || {};
          const kitKey = `${kit.primary}|${kit.secondary}|${p.pid}`;
          if (f.kitKey !== kitKey) {
            f.kitKey = kitKey;
            f.shirt.color.set(kit.primary);
            f.shorts.color.set(kit.secondary);
            f.socks.color.set(kit.primary);
            let h = 0; String(p.pid).split('').forEach((ch) => { h = (h * 31 + ch.charCodeAt(0)) % 997; });
            f.skin.color.set(SKIN[h % SKIN.length]);
            f.tag.textContent = String(info.number ?? '');
            f.tag.style.background = kit.primary;
            f.tag.style.color = kit.secondary;
            f.tag.style.borderColor = kit.secondary;
          }
          const x = wx(p.x); const z = wz(p.y);
          if (f.px === null) { f.px = x; f.pz = z; }
          const dx = x - f.px; const dz = z - f.pz;
          const moved = Math.hypot(dx, dz);
          const inst = real > 0 ? moved / Math.max(real, 1e-3) : 0;
          f.speed += (inst - f.speed) * Math.min(1, real * 8);
          if (moved > 0.01) f.heading = Math.atan2(dx, dz);
          else if (f.speed < 0.5) f.heading = Math.atan2(wx(visual.ball.x) - x, wz(visual.ball.y) - z);
          let diff = f.heading - f.root.rotation.y;
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          f.px = x; f.pz = z;
          f.phase += real * (4 + f.speed * 1.6);
          applyPose(f, x, z, f.root.rotation.y + diff * Math.min(1, real * 10), f.phase, Math.min(1, f.speed / 6), p.leaving ? 0.5 : 1);
          const isCarrier = p.key === visual.carrier;
          f.ring.visible = isCarrier;
          if (isCarrier) shared.ringMat.color.set(visual.hl ? '#fde047' : '#ffffff');
          if (isCarrier || (visual.hl && p.key === visual.hl.celebrateKey)) named = { f, name: surname(info.name || ''), key: p.key };
        });
        figures.forEach((f, key) => { if (!live.has(key)) { removeFigure(f); figures.delete(key); } });

        // Ball: long passes and crosses lift off the ground (shots stay low and fast).
        bx = wx(visual.ball.x); bz = wz(visual.ball.y);
        let height = BALL_R;
        const fl = visual.flight;
        if (fl && fl !== flightArc.ref) {
          flightArc.ref = fl;
          flightArc.fromX = bx; flightArc.fromZ = bz;
          const tgt = fl.toKey ? visual.players[fl.toKey] : fl;
          flightArc.total = Math.max(0.5, tgt ? Math.hypot(wx(tgt.x) - bx, wz(tgt.y) - bz) : 1);
          const shot = fl.speed >= VIS.SHOT * 0.8;
          flightArc.peak = shot ? Math.min(1.2, flightArc.total / 25) : Math.max(0, Math.min(7, (flightArc.total - 14) * 0.22));
        }
        if (fl && flightArc.peak > 0) {
          const t = Math.min(1, Math.hypot(bx - flightArc.fromX, bz - flightArc.fromZ) / flightArc.total);
          height += 4 * flightArc.peak * t * (1 - t);
        }
        if (!fl) flightArc.ref = null;
        by = height;
        const bdx = bx - ball.position.x; const bdz = bz - ball.position.z;
        ball.rotation.x += bdz / BALL_R; ball.rotation.z -= bdx / BALL_R;
        ball.position.set(bx, height, bz);

        // Record highlights for replays.
        const hl = visual.hl;
        if (hl && animate && real > 0) {
          rec.t += real;
          const figs = {};
          figures.forEach((f, key) => { figs[key] = [f.root.position.x, f.root.position.z, f.root.rotation.y, f.phase, Math.min(1, f.speed / 6), f.opacity]; });
          rec.frames.push({ t: rec.t, figs, ball: [bx, by, bz, ball.rotation.x, ball.rotation.z], carrier: visual.carrier, named: named && named.key, name: named && named.name });
          if (rec.frames.length > 2400) rec.frames.splice(0, 600); // very long highlight: keep the last ~30 s
          if (hl.phase === 'celebrate' && rec.goalT === null) {
            // The ball went in just before the celebration starts.
            rec.goalT = rec.t;
            rec.side = hl.side;
          }
        }
        if (rec.goalT !== null && (!hl || hl.phase !== 'celebrate') && !replay.active) {
          if (replaysRef.current && rec.frames.length > 10 && m.phase !== 'ft' && (speedRef.current || 1) < 4) {
            replay.active = true;
            replay.t = Math.max(rec.frames[0].t, rec.goalT - REPLAY_BEFORE);
            replay.end = Math.min(rec.t, rec.goalT + REPLAY_AFTER);
            replay.i = 0;
            replay.cam = camModeRef.current === 'goal' ? 'close' : 'goal';
            rig.goalEnd = rec.side === 'home' ? 1 : -1;
          } else resetRec();
        }
        if (!hl && !replay.active && rec.frames.length) resetRec();
      }
      ballShadow.position.set(bx + by * 0.15, 0.025, bz + by * 0.1);
      ballShadow.scale.setScalar(1 + by * 0.08);

      // Cameras: each mode aims at the ball; the rig glides there, so switching is smooth.
      const mode = replay.active ? replay.cam : camModeRef.current;
      const follow = Math.min(1, real * 1.6 + (m.phase === 'pre' ? 1 : 0));
      cam.x += (clampX(bx, 22) - cam.x) * follow;
      cam.z += (bz * 0.35 - cam.z) * follow;
      if (!replay.active) {
        if (visual.hl) rig.goalEnd = visual.hl.side === 'home' ? 1 : -1;
        else if (Math.abs(bx) > 12) rig.goalEnd = Math.sign(bx);
      }
      aim(mode, bx, by, bz, rig.goalEnd);
      const k = rig.ready ? 1 - Math.exp(-real * (mode === 'tv' ? 6 : 3.2)) : 1;
      rig.ready = true;
      rig.pos.lerp(want.pos, k);
      rig.look.lerp(want.look, k);
      camera.position.copy(rig.pos);
      camera.lookAt(rig.look);
      camera.updateMatrixWorld();

      renderer.render(scene, camera);

      // Number tags above heads, and the name of the player on the ball.
      figures.forEach((f) => {
        const s = toScreen(f.root.position.x, 1.95 * FIG + 0.35, f.root.position.z);
        f.tag.style.display = s.ok && f.root.visible ? '' : 'none';
        f.tag.style.transform = `translate(${s.sx.toFixed(1)}px,${s.sy.toFixed(1)}px)`;
        f.tag.style.opacity = f.mats[0].opacity < 1 ? '0.5' : '1';
      });
      if (named && nameTag) {
        const s = toScreen(named.f.root.position.x, 1.95 * FIG + 0.35, named.f.root.position.z);
        if (nameTag.textContent !== named.name) nameTag.textContent = named.name;
        nameTag.style.display = s.ok && named.name ? '' : 'none';
        nameTag.style.transform = `translate(-50%,-100%) translate(${s.sx.toFixed(1)}px,${(s.sy - 12).toFixed(1)}px)`;
      } else if (nameTag) nameTag.style.display = 'none';

      // Text overlays (sharp HTML on top of the 3D view), same rules as the 2D view. Hidden during a replay.
      const revealed = revealedView(m, visual.cursor);
      if (replayBarRef.current) replayBarRef.current.style.display = replay.active ? 'flex' : 'none';
      const livePhase = !replay.active && (m.phase === 'first' || m.phase === 'second');
      const pill = replay.active ? '' : visual.hl ? `<span class="fm3d-dot"></span>KEY HIGHLIGHT · ${esc(visual.hl.label)}` : livePhase ? esc(visual.status || '') : '';
      setText(pillRef.current, 'pill', pill, { background: visual.hl ? 'rgba(153,27,27,0.92)' : 'rgba(2,6,23,0.72)' });
      const fla = !replay.active && visual.flash && !visual.banner ? `<div style="font-weight:800;font-size:clamp(16px,3.2vw,26px);color:${visual.flash.color || '#f8fafc'}">${esc(visual.flash.text)}</div>${visual.flash.sub ? `<div style="font-size:13px;color:#e2e8f0;margin-top:2px">${esc(visual.flash.sub)}</div>` : ''}` : '';
      setText(flashRef.current, 'flash', fla);
      if (flashRef.current && fla) flashRef.current.style.opacity = String(Math.max(0, Math.min(1, visual.flash.timer / 0.4)));
      const score = revealed.score || m.score;
      let ban = null;
      if (replay.active) ban = null;
      else if (visual.banner) ban = [visual.banner.title, visual.banner.subtitle, visual.banner.color];
      else if (!visual.hl && m.phase === 'pre') ban = ['KICK-OFF', 'Press Kick Off to start the match'];
      else if (!visual.hl && m.phase === 'ht') ban = ['HALF-TIME', `${m.shorts.home} ${score.home} – ${score.away} ${m.shorts.away}`];
      else if (!visual.hl && m.phase === 'ft') {
        const pens = m.shootout ? ` (${m.shootout.home}–${m.shootout.away} pens)` : m.endMinute === 120 ? ' (a.e.t.)' : '';
        ban = ['FULL-TIME', `${m.shorts.home} ${score.home} – ${score.away} ${m.shorts.away}${pens}`];
      }
      setText(bannerRef.current, 'banner', ban ? `<div style="height:4px;background:${ban[2] || '#34d399'}"></div><div style="padding:14px 18px"><div style="font-weight:800;font-size:clamp(22px,4.5vw,38px);line-height:1.1">${esc(ban[0])}</div>${ban[1] ? `<div style="margin-top:6px;font-size:clamp(11px,2vw,15px);color:#cbd5e1">${esc(ban[1])}</div>` : ''}</div>` : '');

      // During a replay the match clock keeps its highlight pace (it doesn't race ahead of what you've seen).
      directorRef.current = { highlight: !!visual.hl || replay.active };
      if (visual.cursor !== lastReveal) {
        lastReveal = visual.cursor;
        if (onRevealRef.current) onRevealRef.current(visual.cursor);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      directorRef.current = { highlight: false };
      figures.forEach((f) => removeFigure(f));
      disposables.forEach((d) => d.dispose());
      scene.traverse((o) => { if (o.isMesh && o.material && !disposables.includes(o.material) && o.material.dispose) o.material.dispose(); if (o.isLineSegments) { o.geometry.dispose(); o.material.dispose(); } });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [matchRef, speedRef, pausedRef, directorRef, visualRef, onFail]);

  return (
    <div ref={hostRef} style={{ position: 'relative', width: '100%', aspectRatio: `${PITCH.W} / ${PITCH.H}`, overflow: 'hidden', borderRadius: 8, background: '#020617', boxShadow: '0 0 0 1px #1e293b' }}>
      <style>{'.fm3d-dot{display:inline-block;width:8px;height:8px;border-radius:9999px;background:#fecaca;margin-right:8px;animation:fm3dPulse .8s ease-in-out infinite alternate}@keyframes fm3dPulse{from{opacity:.55}to{opacity:1}}'}</style>
      <div ref={tagsRef} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }} />
      <div ref={nameRef} style={{ display: 'none', position: 'absolute', left: 0, top: 0, background: 'rgba(2,6,23,0.78)', color: '#f8fafc', font: '600 11px ui-sans-serif, system-ui, sans-serif', padding: '1px 6px', whiteSpace: 'nowrap', pointerEvents: 'none', willChange: 'transform' }} />
      <div ref={replayBarRef} style={{ display: 'none', position: 'absolute', left: 8, top: 8, alignItems: 'center', gap: 8, zIndex: 2 }}>
        <span style={{ background: '#b91c1c', color: '#fff', font: '800 11px ui-sans-serif, system-ui, sans-serif', letterSpacing: 1, padding: '3px 8px', borderRadius: 4 }}>REPLAY</span>
        <button type="button" onClick={() => { skipRef.current = true; }} style={{ background: 'rgba(2,6,23,0.8)', color: '#e2e8f0', font: '600 11px ui-sans-serif, system-ui, sans-serif', padding: '3px 8px', borderRadius: 4, border: '1px solid #334155', cursor: 'pointer' }}>Skip ▸</button>
      </div>
      <div style={{ position: 'absolute', right: 8, bottom: 8, display: 'flex', gap: 4, zIndex: 2, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        {CAMERAS.map((c) => (
          <button key={c.id} type="button" title={c.title} onClick={() => setCamMode(c.id)}
            style={{ background: camMode === c.id ? '#10b981' : 'rgba(2,6,23,0.72)', color: camMode === c.id ? '#022c22' : '#e2e8f0', font: '600 11px ui-sans-serif, system-ui, sans-serif', padding: '3px 8px', borderRadius: 4, border: '1px solid rgba(148,163,184,0.25)', cursor: 'pointer' }}>{c.label}</button>
        ))}
        <button type="button" title="Slow-motion replay after every goal" onClick={() => setReplaysOn((v) => !v)}
          style={{ background: 'rgba(2,6,23,0.72)', color: replaysOn ? '#fde68a' : '#64748b', font: '600 11px ui-sans-serif, system-ui, sans-serif', padding: '3px 8px', borderRadius: 4, border: '1px solid rgba(148,163,184,0.25)', cursor: 'pointer' }}>Replays {replaysOn ? 'on' : 'off'}</button>
      </div>
      <div ref={pillRef} style={{ display: 'none', position: 'absolute', left: '50%', top: 4, transform: 'translateX(-50%)', maxWidth: '95%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', borderRadius: 9999, padding: '2px 12px', fontSize: 12, fontWeight: 600, color: '#f8fafc', pointerEvents: 'none' }} />
      <div ref={flashRef} style={{ display: 'none', position: 'absolute', left: '50%', top: 36, transform: 'translateX(-50%)', borderRadius: 10, background: 'rgba(2,6,23,0.8)', padding: '8px 20px', textAlign: 'center', pointerEvents: 'none' }} />
      <div ref={bannerRef} style={{ display: 'none', position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 'min(380px, 90%)', overflow: 'hidden', background: 'rgba(2,6,23,0.75)', textAlign: 'center', color: '#f8fafc', pointerEvents: 'none' }} />
    </div>
  );
}
