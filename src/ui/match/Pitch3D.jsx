// FM-Lite · ui/match/Pitch3D.jsx — 3D match view (2.7, step 1). See ARCHITECTURE.md "3D match view".
// Draws the same match-director state as PitchCanvas (2D), so results, highlights and timing are identical.
// Loaded on demand (React.lazy) so three.js only downloads when the 3D view is picked.
import { defaultShorts } from '../../game/kits.js';
import { buildWeatherFx } from './weather3d.js';
import { buildMatchday } from './matchday3d.js';
import { faceTexture, playerGeometries, torsoCanvas } from './players3d.js';
import { PRESETS, grassDetail, loadGfx, makeComposer, pitchTexture, setupRenderer, setupSunShadow } from './graphics3d.js';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GK_KITS, PITCH, VIS, createPitchVisual, revealedView, updatePitchVisual, attackDir } from '../../game/matchDirector.js';
import { surname } from '../../game/utils.js';
import { SUN_POS, buildStadium } from './stadium3d.js';

const LEN = PITCH.LEN; // metres
const WID = PITCH.WID;
const ASPECT = PITCH.W / PITCH.H; // same shape as the 2D pitch, so the screen layout doesn't move
const FIG = 1.35; // players are drawn a little bigger than life so they read at broadcast distance
const BALL_R = 0.11 * 1.9; // a little bigger than life so it reads at broadcast distance
const SKIN = ['#f1c7a5', '#e0ac85', '#c68a5f', '#9b6a43', '#6f4a2e', '#4b2f1d'];

/** Pitch position (0–1 from the director) → world metres. x runs goal to goal, z across, y up. */
const wx = (x) => (x - 0.5) * LEN;
const wz = (y) => (y - 0.5) * WID;

// 2.59: the pitch canvas is costly to paint, so it's kept for the session (per quality, wet or dry, and ground).
const PITCH_CACHE = new Map();
function cachedPitch(renderer, preset, opts) {
  const key = `${preset.texScale}|${opts.wet}|${opts.seed}`;
  if (!PITCH_CACHE.has(key)) {
    if (PITCH_CACHE.size > 3) PITCH_CACHE.clear();
    const made = pitchTexture(renderer, LEN, WID, preset, opts).tex;
    PITCH_CACHE.set(key, made.image);
    made.dispose();
  }
  const tex = new THREE.CanvasTexture(PITCH_CACHE.get(key));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(preset.aniso, renderer.capabilities.getMaxAnisotropy());
  return { tex, w: LEN + 8, h: WID + 8 };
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
    new THREE.LineBasicMaterial({ color: '#f1f5f9', transparent: true, opacity: 0.5 }));
  goal.add(net);
  goal.userData = { net, base: Float32Array.from(pts) };
  goal.position.set(side === 'left' ? -LEN / 2 : LEN / 2, 0, 0);
  if (side === 'right') goal.rotation.y = Math.PI;
  return goal;
}

/* ---------- players (2.10: jointed bodies with variety and procedural animation) ---------- */

const HAIR_COLOURS = ['#111111', '#1f140d', '#3b2416', '#5a3a22', '#8a5a2b', '#c89b5a', '#e5c07b', '#7c2d12', '#6b7280'];
const BOOT_COLOURS = ['#111827', '#111827', '#f8fafc', '#facc15', '#22d3ee', '#f97316', '#ef4444', '#a3e635', '#e879f9'];
/** A stable 0–1 number from a player id and a salt, so a player always looks the same. */
const pidHash = (pid, salt) => {
  let h = 2166136261 ^ salt;
  const str = String(pid);
  for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10007) / 10007;
};

/** Pose numbers, recorded for replays: */
// [x, z, rot, phase, run, opacity, roll, lift, arms, kick, mood, crouch, bank, cel, ct]
// cel/ct (2.62): for the scorer (mood 1) the celebration style and seconds since the goal; for teammates (mood 2)
// how wrapped up in the pile-on they are (0–1); for the beaten side (mood 3) 0 hands on head, 1 hands on knees,
// 2 the keeper sat on the grass.
// bank (2.60): lean into a turn; missing in older recordings (counts as 0).
// kick: 0 none, else 0–1 progress of a kick (negative = a harder shot); mood: 0 play, 1 scorer, 2 teammate, 3 dejected.

/** Builds a footballer: hips → legs (knee, foot) and spine → chest, head, arms (elbow, hand). */
function makeFigure(shared) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // tips over for dives; lifts for jumps
  root.add(body);
  const mat = (c, r = 0.75) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const shirt = mat('#ffffff'); const shorts = mat('#ffffff', 0.8); const socks = mat('#ffffff', 0.8);
  const skin = mat('#e0ac85', 0.7); const hair = mat('#111111', 0.9); const boots = mat('#111827', 0.45); const gloves = mat('#e0ac85', 0.6);
  const face = new THREE.MeshStandardMaterial({ color: '#e0ac85', roughness: 0.68, map: shared.faceTex }); // 2.60: eyes, brows, nose, mouth
  const trim = mat('#ffffff', 0.7); // collar and sock tops, in the kit's second colour
  const mesh = (geo, m, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = !!shared.castShadow; parent.add(o); return o; };

  const hips = new THREE.Group(); hips.position.y = 0.93; body.add(hips);
  mesh(shared.pelvis, shorts, hips, 0, 0.02, 0);
  const legs = [-0.095, 0.095].map((x) => {
    const hip = new THREE.Group(); hip.position.set(x, -0.04, 0); hips.add(hip);
    mesh(shared.shortsLeg, shorts, hip, 0, -0.1, 0);
    mesh(shared.thigh, skin, hip, 0, -0.035, 0);
    const knee = new THREE.Group(); knee.position.y = -0.44; hip.add(knee);
    mesh(shared.shin, socks, knee, 0, 0, 0);
    if (shared.detail) mesh(shared.sockBand, trim, knee, 0, -0.06, 0);
    const foot = new THREE.Group(); foot.position.y = -0.43; knee.add(foot);
    mesh(shared.boot, boots, foot, 0, -0.02, 0.05);
    return { hip, knee, foot };
  });
  const spine = new THREE.Group(); spine.position.y = 0.06; hips.add(spine);
  mesh(shared.chest, shirt, spine, 0, 0, 0);
  if (shared.detail) mesh(shared.collar, trim, spine, 0, 0.575, 0);
  const back = mesh(shared.numberPlane, null, spine, 0, 0.31, -0.134); // shirt number (material set per player)
  back.rotation.y = Math.PI;
  mesh(shared.neck, skin, spine, 0, 0.55, 0);
  const head = new THREE.Group(); head.position.y = 0.68; spine.add(head);
  mesh(shared.head, face, head, 0, 0, 0.005);
  const hairMeshes = shared.hairs.map((g) => { const h = mesh(g.geo, hair, head, 0, g.y || 0, g.z || 0); if (g.sx) h.scale.set(g.sx, g.sy, g.sz); h.visible = false; return h; });
  const arms = [-1, 1].map((side) => {
    const shoulder = new THREE.Group(); shoulder.position.set(side * 0.215, 0.47, 0); spine.add(shoulder);
    mesh(shared.upperArm, shirt, shoulder, 0, -0.13, 0);
    const elbow = new THREE.Group(); elbow.position.y = -0.27; shoulder.add(elbow);
    mesh(shared.forearm, skin, elbow, 0, -0.12, 0);
    const hand = mesh(shared.hand, gloves, elbow, 0, -0.26, 0);
    return { shoulder, elbow, side, hand };
  });
  body.scale.setScalar(FIG);
  const shadow = new THREE.Mesh(shared.shadow, shared.shadowMat); shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; root.add(shadow);
  const ring = new THREE.Mesh(shared.ring, shared.ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.visible = false; root.add(ring);
  // Shirt numbers and the name label are HTML on top of the 3D view (sharp text, and canvas sprites drew a blank
  // white frame on some graphics drivers).
  const tag = document.createElement('div');
  tag.style.cssText = 'position:absolute;left:0;top:0;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:9999px;border:2px solid;font:700 9px/14px ui-sans-serif,system-ui,sans-serif;text-align:center;pointer-events:none;will-change:transform';
  shared.tags.appendChild(tag);
  const mats = [shirt, shorts, socks, skin, hair, boots, gloves, face, trim];
  return { root, body, hips, spine, head, legs, arms, back, hairMeshes, mats, shirt, shorts, socks, skin, hair, boots, gloves, face, trim, ring, tag, kitKey: '', heading: 0, phase: Math.random() * 6, px: null, pz: null, speed: 0, opacity: 1, kickT: 0, kickHard: false, jumpT: 0 };
}

/** Gives a figure its looks from the player id: height, build, skin, hair, boots. */
function styleFigure(f, pid, isGK) {
  const r = (salt) => pidHash(pid, salt);
  const height = 0.94 + r(1) * 0.12;
  f.body.scale.set(FIG * (0.96 + r(2) * 0.08), FIG * height, FIG * (0.96 + r(2) * 0.08));
  f.skin.color.set(SKIN[Math.floor(r(3) * SKIN.length)]);
  const dark = SKIN.indexOf(`#${f.skin.color.getHexString()}`) >= 3;
  const hc = dark ? HAIR_COLOURS[Math.floor(r(4) * 3)] : HAIR_COLOURS[Math.floor(r(4) * HAIR_COLOURS.length)];
  f.hair.color.set(hc);
  const style = Math.floor(r(5) * f.hairMeshes.length + (r(6) < 0.08 ? f.hairMeshes.length : 0)); // a few are bald
  f.hairMeshes.forEach((h, i) => { h.visible = i === style; });
  f.boots.color.set(BOOT_COLOURS[Math.floor(r(7) * BOOT_COLOURS.length)]);
  f.face.color.copy(f.skin.color);
  if (!isGK) f.gloves.color.copy(f.skin.color);
  f.arms.forEach((a) => a.hand.scale.setScalar(isGK ? 1.45 : 1)); // keeper's gloves
}

const smooth = (t) => t * t * (3 - 2 * t);
/** Sets every joint from a pose (see the pose numbers above). Shared by live play and replays. */
function applyPose(f, P) {
  const [x, z, rot, phase, run, opacity, roll, lift, arms, kick, mood, crouch, bank = 0, cel = -1, ct = 0] = P;
  f.root.position.set(x, 0, z);
  f.root.rotation.y = rot;
  const [L, R] = f.legs; const [AL, AR] = f.arms;
  const busy = Math.min(1, Math.abs(roll) + arms + lift * 2);
  const g = run * (1 - busy); // how much of the running gait shows
  const s = Math.sin(phase); const c = Math.cos(phase);
  // Running gait (forward swing is negative x rotation here). 2.60: a walk at low speed (straighter legs and arms),
  // a longer, higher-kneed stride when sprinting; the trailing foot points its toe; arms counter-swing.
  const sprint = g * g;
  const swing = 0.42 * g + 0.4 * sprint;
  L.hip.rotation.x = -swing * s; R.hip.rotation.x = swing * s;
  L.knee.rotation.x = (0.18 * g + (0.45 * g + 0.75 * sprint) * Math.max(0, -c)) + 0.05;
  R.knee.rotation.x = (0.18 * g + (0.45 * g + 0.75 * sprint) * Math.max(0, c)) + 0.05;
  L.foot.rotation.x = (-0.12 + 0.75 * Math.max(0, -c) * Math.max(0, s)) * g;
  R.foot.rotation.x = (-0.12 + 0.75 * Math.max(0, c) * Math.max(0, -s)) * g;
  const armSwing = 0.35 * g + 0.45 * sprint;
  AL.shoulder.rotation.set(armSwing * s, 0, -0.1 - 0.06 * g); AR.shoulder.rotation.set(-armSwing * s, 0, 0.1 + 0.06 * g);
  AL.elbow.rotation.x = -0.2 - 0.6 * g - 0.55 * sprint - 0.15 * Math.max(0, -s) * g;
  AR.elbow.rotation.x = -0.2 - 0.6 * g - 0.55 * sprint - 0.15 * Math.max(0, s) * g;
  f.hips.rotation.y = -0.1 * s * g; f.spine.rotation.y = 0.18 * s * g; // shoulders turn against the hips
  f.hips.rotation.z = 0.035 * c * g; // weight shifts onto the standing leg
  let lean = 0.05 + 0.1 * g + 0.14 * sprint;
  let hipsY = 0.93 + Math.abs(c) * (0.025 * g + 0.035 * sprint) - 0.02 * sprint;
  // Standing still: slow breathing and a little weight shift.
  if (g < 0.2) { const idle = 1 - g / 0.2; f.spine.rotation.z = 0.015 * Math.sin(phase * 0.5) * idle; hipsY += 0.006 * Math.sin(phase) * idle; } else f.spine.rotation.z = 0;
  f.head.rotation.x = 0;
  // Idle breathing / keeper's ready stance.
  if (crouch > 0) {
    L.hip.rotation.x += -0.45 * crouch; R.hip.rotation.x += -0.45 * crouch;
    L.knee.rotation.x += 0.85 * crouch; R.knee.rotation.x += 0.85 * crouch;
    L.foot.rotation.x += -0.4 * crouch; R.foot.rotation.x += -0.4 * crouch;
    L.hip.rotation.z = -0.15 * crouch; R.hip.rotation.z = 0.15 * crouch;
    AL.shoulder.rotation.x += -0.7 * crouch; AR.shoulder.rotation.x += -0.7 * crouch;
    AL.shoulder.rotation.z += -0.35 * crouch; AR.shoulder.rotation.z += 0.35 * crouch;
    lean += 0.35 * crouch; hipsY -= 0.12 * crouch; f.head.rotation.x = -0.3 * crouch;
  } else { L.hip.rotation.z = 0; R.hip.rotation.z = 0; }
  // Kick with the right foot: wind back, strike through, follow through.
  if (kick) {
    const k = Math.abs(kick); const hard = kick < 0 ? 1.25 : 1;
    let thigh; let knee;
    if (k < 0.4) { const t = smooth(k / 0.4); thigh = 0.75 * t * hard; knee = 0.3 + 1.2 * t; }
    else if (k < 0.65) { const t = smooth((k - 0.4) / 0.25); thigh = 0.75 * hard - (0.75 * hard + 1.25 * hard) * t; knee = 1.5 - 1.4 * t; }
    else { const t = smooth((k - 0.65) / 0.35); thigh = -1.25 * hard * (1 - t); knee = 0.1 + 0.2 * t; }
    R.hip.rotation.x = thigh; R.knee.rotation.x = knee; R.foot.rotation.x = 0.3;
    L.hip.rotation.x = 0.1; L.knee.rotation.x = 0.25;
    AL.shoulder.rotation.set(-0.3, 0, -0.9); AR.shoulder.rotation.set(0.3, 0, 0.7); AL.elbow.rotation.x = -0.4; AR.elbow.rotation.x = -0.4;
    lean = 0.05 - 0.15 * (hard - 1) * 4 * (k > 0.4 && k < 0.8 ? 1 : 0);
  }
  // Raised arms: a header, a catch, a dive.
  const up = Math.max(arms, Math.min(1, Math.abs(roll) * 1.2), lift * 1.6);
  if (up > 0.01) {
    [AL, AR].forEach((a) => {
      a.shoulder.rotation.x = a.shoulder.rotation.x * (1 - up) - 2.85 * up;
      a.shoulder.rotation.z = a.shoulder.rotation.z * (1 - up) + a.side * 0.25 * up;
      a.elbow.rotation.x = a.elbow.rotation.x * (1 - up) - 0.15 * up;
    });
    if (lift > 0.05) { f.head.rotation.x = 0.35; lean += 0.15; L.knee.rotation.x = 0.9; R.knee.rotation.x = 0.4; } // heading: neck snaps forward
  }
  // Celebrations (2.62). Scorer styles: 0 knee slide, 1 aeroplane, 2 kiss the badge then point to the fans,
  // 3 leaping fist punches, 4 both arms to the sky, 5 hand cupped to the ear. Older recordings (cel -1) use the
  // aeroplane / fist-pump celebration.
  const setArm = (a, x, zOut, elbow) => { a.shoulder.rotation.set(x, 0, a.side * zOut); a.elbow.rotation.x = elbow; };
  if (mood === 1) {
    const style = cel < 0 ? 1 : cel;
    const running = run > 0.35;
    const air = Math.min(1, run * 1.5);
    if (style === 0 && ct > 1.1) {
      // Knee slide: kneeling, leaning back, arms flung wide and up, chin to the sky.
      const k = smooth(Math.min(1, (ct - 1.1) / 0.25));
      [L, R].forEach((leg) => { leg.hip.rotation.x = leg.hip.rotation.x * (1 - k) + 0.15 * k; leg.knee.rotation.x = leg.knee.rotation.x * (1 - k) + 1.65 * k; leg.foot.rotation.x = 0.7 * k; });
      setArm(AL, -2.2, 0.75, -0.2); setArm(AR, -2.2, 0.75, -0.2);
      lean = -0.45 * k + lean * (1 - k); hipsY = 0.93 - 0.42 * k; f.head.rotation.x = -0.45 * k;
    } else if (style === 2 && !running) {
      // Kiss the badge, then point at the fans.
      if (ct < 2.3) { setArm(AR, -1.15, -0.55, -2.0); setArm(AL, -0.3, 0.3, -0.5); f.head.rotation.x = 0.35; lean = 0.15; }
      else { setArm(AR, -2.4, 0.15, -0.05); setArm(AL, -0.2, 0.35, -0.4); lean = -0.05; f.head.rotation.x = -0.2; }
    } else if (style === 3 && !running) {
      // Leaps with a fist punched at the sky.
      const hop = Math.max(0, Math.sin(phase * 1.6));
      setArm(AR, -3.0, 0.1, -0.05); setArm(AL, -0.6, 0.45, -1.6);
      hipsY += hop * 0.32; lean = -0.1; f.head.rotation.x = -0.3;
      L.knee.rotation.x = 0.3 + 0.6 * (1 - hop); R.knee.rotation.x = 0.3 + 0.6 * (1 - hop);
    } else if (style === 4 && !running) {
      // Both arms to the sky.
      setArm(AL, -2.95, 0.22, -0.05); setArm(AR, -2.95, 0.22, -0.05); lean = -0.15; f.head.rotation.x = -0.45;
    } else if (style === 5 && !running) {
      // Hand cupped to the ear, other arm out wide.
      setArm(AR, -1.3, 0.95, -2.25); setArm(AL, -0.15, 1.35, -0.1); lean = -0.05; f.head.rotation.x = -0.1;
    } else if (style === 2 || style === 5) {
      // Running away with one arm raised, finger pointing.
      setArm(AR, -2.7, 0.15, -0.1);
    } else {
      // Aeroplane while running; fist pumps when stopped.
      AL.shoulder.rotation.set(-0.2 * (1 - air) - 2.6 * (1 - air), 0, -1.45 * air - 0.2); AR.shoulder.rotation.set(-2.6 * (1 - air), 0, 1.45 * air + 0.2);
      AL.elbow.rotation.x = -0.1 - 1.2 * (1 - air) * (0.5 + 0.5 * Math.sin(phase * 2)); AR.elbow.rotation.x = -0.1;
      lean = 0.1 - 0.25 * (1 - air);
      hipsY += (1 - air) * Math.max(0, Math.sin(phase * 1.4)) * 0.25;
    }
  } else if (mood === 2) {
    // Teammates: arms up as they run in, then wrap the scorer up (arms forward and round, leaning in, bouncing).
    const hug = Math.max(0, cel);
    const w = 0.3 * Math.sin(phase * 1.5);
    AL.shoulder.rotation.set((-2.7 + w) * (1 - hug) - 1.45 * hug, 0, -0.35 * (1 - hug) + 0.4 * hug);
    AR.shoulder.rotation.set((-2.7 - w) * (1 - hug) - 1.45 * hug, 0, 0.35 * (1 - hug) - 0.4 * hug);
    AL.elbow.rotation.x = -0.3 - 0.7 * hug; AR.elbow.rotation.x = -0.3 - 0.7 * hug;
    lean = lean * (1 - hug) + 0.3 * hug;
    hipsY += hug * Math.max(0, Math.sin(phase * 2.2)) * 0.12;
  } else if (mood === 3) {
    if (cel === 2) {
      // The beaten keeper sits on the grass, forearms on his knees.
      [L, R].forEach((leg, i) => { leg.hip.rotation.x = -1.45; leg.hip.rotation.z = (i ? 1 : -1) * 0.18; leg.knee.rotation.x = 0.55; leg.foot.rotation.x = 0.1; });
      setArm(AL, -0.9, 0.25, -0.5); setArm(AR, -0.9, 0.25, -0.5);
      lean = 0.35; hipsY = 0.24; f.head.rotation.x = 0.45;
    } else if (cel === 1) {
      // Hands on knees.
      L.hip.rotation.x = -0.45; R.hip.rotation.x = -0.45; L.knee.rotation.x = 0.55; R.knee.rotation.x = 0.55;
      setArm(AL, -0.85, 0.12, -0.15); setArm(AR, -0.85, 0.12, -0.15);
      lean = 0.85; hipsY -= 0.12; f.head.rotation.x = 0.1;
    } else {
      // Hands on heads.
      AL.shoulder.rotation.set(-2.5, 0, -0.75); AR.shoulder.rotation.set(-2.5, 0, 0.75);
      AL.elbow.rotation.x = -2.2; AR.elbow.rotation.x = -2.2;
      lean = 0.25; f.head.rotation.x = 0.35;
    }
  }
  f.spine.rotation.x = lean;
  if (!mood && !crouch && !(lift > 0.05)) f.head.rotation.x = -lean * 0.55; // eyes stay up when leaning into a run
  f.hips.position.y = hipsY;
  // Dives: the whole body tips sideways; jumps lift it.
  f.body.position.y = lift + Math.abs(roll) * 0.32;
  f.body.rotation.z = roll + bank * (1 - busy);
  if (Math.abs(roll) > 0.05) { L.hip.rotation.x = 0.1; R.hip.rotation.x = -0.1; L.knee.rotation.x = 0.2; R.knee.rotation.x = 0.35; }
  if (f.opacity !== opacity) {
    f.opacity = opacity;
    f.mats.forEach((m) => { m.transparent = opacity < 1; m.opacity = opacity; });
  }
}

/** Cameras (2.7 step 2). Labels are what the buttons show. */
export const CAMERAS = [
  { id: 'tv', label: 'TV', title: 'Broadcast camera on the touchline' },
  { id: 'close', label: 'Close', title: 'Low camera close to the ball' },
  { id: 'tactical', label: 'Tactical', title: 'High camera showing the whole pitch' },
  { id: 'goal', label: 'Behind goal', title: 'Behind the goal being attacked' },
  { id: 'player', label: 'Player', title: 'Low camera behind the player on the ball' },
  { id: 'spider', label: 'Skycam', title: 'Cable camera flying above and behind play' },
];

/** Critically damped spring (no overshoot): eases in and out like a camera operator. Works on numbers. */
function smoothDamp(cur, target, state, key, smoothTime, dt) {
  const st = Math.max(0.0001, smoothTime);
  const omega = 2 / st; const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - target;
  const v = state[key] || 0;
  const temp = (v + omega * change) * dt;
  state[key] = (v - omega * temp) * exp;
  return target + (change + temp) * exp;
}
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
export default function Pitch3D({ matchRef, speedRef, pausedRef, directorRef, onReveal, visualRef, onFail, venue, quality }) {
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
  const letterTopRef = useRef(null); const letterBotRef = useRef(null); const wipeRef = useRef(null);
  const letterRef = useRef(null);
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
    // 2.59: quality level (Low / Medium / High): resolution, tone mapping, shadows, bloom.
    if (typeof window !== 'undefined' && window.FM3D_VENUE) venue = { ...(venue || {}), ...window.FM3D_VENUE }; // test hook: force time of day / weather
    const gfx = loadGfx();
    const preset = PRESETS[quality || gfx.quality] || PRESETS.Medium;
    const evening = !!(venue && venue.evening);
    const weather = (venue && venue.weather) || 'clear';
    const timeOfDay = (venue && venue.time) || (evening ? 'evening' : 'day');
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    setupRenderer(renderer, preset, evening);
    if (timeOfDay === 'dusk') renderer.toneMappingExposure = 1.12;
    if (weather === 'fog') renderer.toneMappingExposure *= 1.05;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.position = 'absolute';
    renderer.domElement.style.inset = '0';
    host.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b1a2e');
    scene.fog = new THREE.Fog('#0b1a2e', 120, 260);
    const hemi = new THREE.HemisphereLight('#dbeafe', '#14532d', 1.1);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#ffffff', 1.6);
    sun.position.set(-30, 60, 40);
    scene.add(sun);

    const disposables = [];
    const keep = (x) => { disposables.push(x); return x; };

    const surround = new THREE.Mesh(keep(new THREE.PlaneGeometry(260, 200)), keep(new THREE.MeshStandardMaterial({ color: '#0f3d22', roughness: 1 })));
    surround.rotation.x = -Math.PI / 2; surround.position.y = -0.02; scene.add(surround);
    surround.receiveShadow = preset.shadows;
    // 2.59: the new pitch (stripes, grain, wear; wet in rain or snow) and blades of grass catching the light.
    const wet = weather === 'rain' || weather === 'snow';
    const groundSeed = [...String((venue && venue.ground) || 'ground')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
    const pt = cachedPitch(renderer, preset, { wet, seed: groundSeed }); keep(pt.tex);
    const pitchMat = new THREE.MeshStandardMaterial({ map: pt.tex, roughness: wet ? 0.58 : 0.93, metalness: 0 });
    if (preset.detail) {
      const detail = keep(grassDetail(renderer));
      detail.repeat.set(pt.w / 1.6, pt.h / 1.6);
      pitchMat.bumpMap = detail; pitchMat.bumpScale = wet ? 0.6 : 1.1;
    }
    const pitch = new THREE.Mesh(keep(new THREE.PlaneGeometry(pt.w, pt.h)), keep(pitchMat));
    pitch.rotation.x = -Math.PI / 2; pitch.receiveShadow = preset.shadows; scene.add(pitch);
    const goals = [makeGoal('left'), makeGoal('right')];
    goals.forEach((gl) => gl.traverse((o) => { if (o.isMesh) o.castShadow = preset.shadows; }));
    scene.add(goals[0], goals[1]);

    // The ground (2.11): stands from capacity, crowd from attendance, sky, floodlights and weather.
    const stadium = buildStadium(scene, { ...(venue || { capacity: 15000, attendance: 11000, home: matchRef.current.kits.home, away: matchRef.current.kits.away }), homeShort: matchRef.current.shorts && matchRef.current.shorts.home }, keep, { hemi, sun, detail: preset.detail });
    setupSunShadow(sun, preset); scene.add(sun.target);
    // 3.0: the sun disc, rain on the lens and splashes, settling snow, mist, breath on cold nights.
    const wfx = buildWeatherFx(scene, host, keep, { weather, time: timeOfDay, cold: !!(venue && venue.cold), L: LEN, W: WID, sunDir: new THREE.Vector3(...(SUN_POS[timeOfDay] || SUN_POS.day)) });
    if (window.FM3D_CAPTURE) window.__fm3dStadium = stadium.info;

    // 2.61: LED boards, dugouts, managers, fourth official, ball boys, photographers, corner flags.
    const m0 = matchRef.current;
    const matchday = buildMatchday(scene, keep, { L: LEN, W: WID, home: m0.kits.home, away: m0.kits.away, homeShort: m0.shorts && m0.shorts.home, awayShort: m0.shorts && m0.shorts.away, evening, shadows: preset.shadows });

    const cap = (r, len, seg = 6) => keep(new THREE.CapsuleGeometry(r, len, 3, seg));
    const body3d = playerGeometries(keep, preset.detail); // 2.60: shaped torso, thighs, calves, boots, trims
    const shared = {
      detail: preset.detail,
      faceTex: faceTexture(),
      collar: body3d.collar,
      sockBand: body3d.sockBand,
      pelvis: keep(new THREE.CylinderGeometry(0.16, 0.15, 0.2, 10)),
      shortsLeg: keep(new THREE.CylinderGeometry(0.085, 0.08, 0.18, 8)),
      thigh: body3d.thigh,
      shin: body3d.calf,
      boot: body3d.boot,
      chest: body3d.torso,
      numberPlane: keep(new THREE.PlaneGeometry(0.2, 0.2)),
      neck: keep(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 8)),
      head: body3d.head,
      upperArm: cap(0.052, 0.18),
      forearm: cap(0.042, 0.18),
      hand: keep(new THREE.SphereGeometry(0.045, 8, 6)),
      // Hair styles: short crop, buzz cut, afro, curly top, long. (Some players are bald: no hair shown.)
      hairs: [
        { geo: keep(new THREE.SphereGeometry(0.112, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.45)), y: 0.01, z: -0.005 },
        { geo: keep(new THREE.SphereGeometry(0.108, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)), y: 0, z: -0.002 },
        { geo: keep(new THREE.SphereGeometry(0.15, 14, 10)), y: 0.045, z: -0.02 },
        { geo: keep(new THREE.IcosahedronGeometry(0.105, 1)), y: 0.05, z: 0, sx: 1.05, sy: 0.75, sz: 1.05 },
        { geo: keep(new THREE.SphereGeometry(0.118, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62)), y: -0.005, z: -0.03, sx: 1, sy: 1.25, sz: 1.05 },
      ],
      shadow: keep(new THREE.CircleGeometry(0.55, 16)),
      shadowMat: keep(new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: preset.shadows ? 0.16 : 0.28, depthWrite: false })), // with real shadows this is just the contact shadow
      castShadow: preset.shadows,
      ring: keep(new THREE.RingGeometry(0.75, 0.95, 28)),
      ringMat: keep(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false })),
    };
    // Shirt numbers on the back: a small canvas texture per number and kit (cached; textures on meshes are fine,
    // it was sprites that misbehaved).
    const numberMats = new Map();
    const shirtTextures = new Map();
    const shirtTexture = (kit) => {
      const key = `${kit.pattern}|${kit.primary}|${kit.alt}|${kit.secondary}`;
      if (!shirtTextures.has(key)) {
        const t = new THREE.CanvasTexture(torsoCanvas(kit, preset.detail));
        t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = THREE.RepeatWrapping;
        shirtTextures.set(key, keep(t));
      }
      return shirtTextures.get(key);
    };
    const numberMat = (num, kit) => {
      const key = `${num}|${kit.primary}|${kit.secondary}`;
      if (numberMats.has(key)) return numberMats.get(key);
      const c = document.createElement('canvas'); c.width = 64; c.height = 64;
      const g2 = c.getContext('2d');
      g2.fillStyle = kit.secondary; g2.font = 'bold 44px ui-sans-serif, system-ui, sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
      g2.fillText(String(num ?? ''), 32, 35);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const m2 = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
      numberMats.set(key, m2);
      return m2;
    };
    shared.tags = tagsRef.current;
    const figures = new Map();
    const celeb = { hl: null, t: 0, style: 1 }; // 2.62: the goal celebration in progress
    const nameTag = nameRef.current;
    const proj = new THREE.Vector3();
    const toScreen = (x, y, z) => {
      proj.set(x, y, z).project(camera);
      return { sx: ((proj.x + 1) / 2) * host.clientWidth, sy: ((1 - proj.y) / 2) * host.clientHeight, ok: proj.z < 1 };
    };
    // 2.61: match officials — a referee who keeps a diagonal view of play, and two assistants who hold the
    // offside line on opposite touchlines (with flags). The kit colour is the one that clashes least with both teams.
    const officials = (() => {
      const kitsSeen = [m0.kits.home.primary, m0.kits.away.primary, GK_KITS.home.primary, GK_KITS.away.primary].map((h) => new THREE.Color(h));
      const options = ['#111827', '#facc15', '#22d3ee', '#ec4899', '#a3e635', '#f97316'];
      let best = options[0]; let bestD = -1;
      options.forEach((o) => { const c = new THREE.Color(o); const d = Math.min(...kitsSeen.map((k) => Math.hypot(k.r - c.r, k.g - c.g, k.b - c.b))); if (d > bestD) { bestD = d; best = o; } });
      const kit = { primary: best, secondary: best === '#111827' ? '#e5e7eb' : '#111827', pattern: 'plain' };
      const flagMat = keep(new THREE.MeshStandardMaterial({ color: '#facc15', side: THREE.DoubleSide, roughness: 0.7 }));
      const flagGeo = keep(new THREE.PlaneGeometry(0.32, 0.26)); flagGeo.translate(0.16, -0.1, 0);
      const stick = keep(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 5));
      return ['ref', 'arFar', 'arNear'].map((key, i) => {
        const f = makeFigure(shared);
        f.tag.remove(); f.back.visible = false;
        styleFigure(f, `official-${i}`, false);
        f.shirt.map = shirtTexture(kit); f.shirt.color.set('#ffffff'); f.trim.color.set(kit.secondary);
        f.shorts.color.set('#111827'); f.socks.color.set(best === '#111827' ? '#111827' : best);
        if (key !== 'ref') {
          const hand = f.arms[0].elbow; // right hand
          const s = new THREE.Mesh(stick, shared.poleMat || (shared.poleMat = keep(new THREE.MeshStandardMaterial({ color: '#e5e7eb' })))); s.position.set(0, -0.36, 0.05); hand.add(s);
          const fl = new THREE.Mesh(flagGeo, flagMat); fl.position.set(0, -0.12, 0.05); fl.rotation.y = Math.PI / 2; s.add(fl);
        }
        const x0 = key === 'ref' ? -4 : 0; const z0 = key === 'ref' ? 6 : key === 'arFar' ? -WID / 2 - 1 : WID / 2 + 1;
        f.px = x0; f.pz = z0; f.root.position.set(x0, 0, z0);
        scene.add(f.root);
        return { key, f };
      });
    })();
    const moveOfficials = (real, bx0, bz0, players) => {
      // Who defends which end (their keeper's half), and each side's second-last defender.
      const right = { home: [], away: [] };
      let rightSide = 'away';
      players.forEach((p) => { right[p.side].push(wx(p.x)); if (p.role === 'GK' && p.x > 0.5) rightSide = p.side; });
      const leftSide = rightSide === 'home' ? 'away' : 'home';
      const xsR = right[rightSide].sort((a, b) => b - a); const xsL = right[leftSide].sort((a, b) => a - b);
      const lineR = xsR.length > 1 ? xsR[1] : 0; const lineL = xsL.length > 1 ? xsL[1] : 0;
      officials.forEach(({ key, f }) => {
        let tx; let tz; let face = null;
        if (key === 'ref') {
          tx = Math.max(-LEN / 2 + 12, Math.min(LEN / 2 - 12, bx0 - Math.sign(bx0 || 1) * 7));
          tz = Math.max(-WID / 2 + 4, Math.min(WID / 2 - 4, bz0 * 0.4 + (bz0 > 0 ? -9 : 9)));
        } else if (key === 'arFar') { tx = Math.max(0, Math.min(LEN / 2, Math.max(lineR, bx0))); tz = -WID / 2 - 1; face = 0; }
        else { tx = Math.min(0, Math.max(-LEN / 2, Math.min(lineL, bx0))); tz = WID / 2 + 1; face = Math.PI; }
        const dx = tx - f.px; const dz = tz - f.pz; const dist = Math.hypot(dx, dz);
        const maxStep = (key === 'ref' ? 6.5 : 7.5) * real;
        const step = dist > 0.25 ? Math.min(dist * Math.min(1, real * 1.8), maxStep) : 0;
        const nx = f.px + (dist ? (dx / dist) * step : 0); const nz = f.pz + (dist ? (dz / dist) * step : 0);
        const moved = Math.hypot(nx - f.px, nz - f.pz);
        const inst = real > 0 ? moved / real : 0;
        f.speed += (inst - f.speed) * Math.min(1, real * 6);
        // Assistants side-step facing the pitch when jogging; turn and run when sprinting. The referee faces play.
        let heading = Math.atan2(bx0 - nx, bz0 - nz);
        if (face !== null) heading = f.speed > 5 ? Math.atan2(nx - f.px, nz - f.pz) : face;
        else if (f.speed > 2.5 && moved > 0.001) heading = Math.atan2(nx - f.px, nz - f.pz);
        let diff = heading - f.root.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        const rot = f.root.rotation.y + diff * Math.min(1, real * 6);
        f.px = nx; f.pz = nz;
        const cycleLen = (1.5 + 0.3 * Math.min(f.speed, 8)) * FIG;
        f.phase += (Math.PI * 2 * moved) / cycleLen + real * (f.speed < 0.5 ? 1.6 : 0);
        f.pose = [nx, nz, rot, f.phase, Math.min(1, f.speed / 6), 1, 0, 0, 0, 0, 0, 0, 0];
        applyPose(f, f.pose);
      });
    };
    const removeFigure = (f) => { scene.remove(f.root); f.mats.forEach((mat) => mat.dispose()); f.tag.remove(); };

    const ball = new THREE.Mesh(keep(new THREE.IcosahedronGeometry(BALL_R, 2)), keep(new THREE.MeshStandardMaterial({ color: weather === 'snow' ? '#f97316' : '#ffffff', roughness: 0.35, flatShading: true }))); // the orange winter ball in snow
    ball.castShadow = preset.shadows;
    scene.add(ball);
    const ballShadow = new THREE.Mesh(keep(new THREE.CircleGeometry(BALL_R * 1.2, 14)), shared.shadowMat);
    ballShadow.rotation.x = -Math.PI / 2; ballShadow.position.y = 0.025; scene.add(ballShadow);

    const camera = new THREE.PerspectiveCamera(38, ASPECT, 0.5, 600);
    if (window.FM3D_CAPTURE) window.__fm3d = { renderer, scene, camera };
    const cam = { x: 0, z: 0, lead: 0 }; // where the TV camera is pointing (lags the ball); lead = room ahead of play
    const rig = { pos: new THREE.Vector3(0, 21, 47), look: new THREE.Vector3(0, 0, -3), goalEnd: 1, ready: false };
    const want = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 38 };
    const spring = {}; // velocities for the camera spring
    const camFx = { mode: null, shake: 0, clock: 0, fov: 38 };
    const clampX = (x, edge) => Math.max(-LEN / 2 + edge, Math.min(LEN / 2 - edge, x));
    /** Where camera `mode` wants to be for a ball at (bx, by, bz); `end` = which goal (+1 right, -1 left). */
    // 2.63 cameras. Each mode sets a wanted position, look-at point and field of view; a damped spring glides the
    // rig there. Changing mode cuts (like a TV director) instead of flying across the stadium.
    want.fov = 38;
    const aim = (mode, bx, by, bz, end, ctx = {}) => {
      const dir = ctx.dir || end || 1; // which way play is going (+1 = towards the right goal)
      if (mode === 'close') {
        want.pos.set(clampX(bx, 6), 9.5, Math.min(bz + 21, 43)); // never inside the near stand
        want.look.set(clampX(bx, 2), by * 0.4, bz - 1.5);
        want.fov = 36;
      } else if (mode === 'tactical') {
        want.pos.set(0, 106, 47);
        want.look.set(0, 0, 3.5);
        want.fov = 38;
      } else if (mode === 'goal') {
        // Stop aiming once the ball is in the goal mouth, so the whole goal stays in shot.
        const lookX = end > 0 ? Math.min(bx, LEN / 2 - 7) : Math.max(bx, -LEN / 2 + 7);
        want.pos.set(end * (LEN / 2 + 13), 10, bz * 0.3);
        want.look.set(lookX, Math.min(by, 2) * 0.4, bz * 0.6);
        want.fov = 40;
      } else if (mode === 'net') {
        // Replay angle: low behind the goal, looking out at the shooter through the net.
        want.pos.set(end * (LEN / 2 + 3.4), 1.25, Math.max(-2.2, Math.min(2.2, bz * 0.12)));
        want.look.set(bx, Math.max(0.6, by * 0.8), bz);
        want.fov = 52;
      } else if (mode === 'pitchside') {
        // Replay angle: low on the far touchline, the reverse of the broadcast view.
        want.pos.set(clampX(bx - dir * 6, 4), 2.4, -WID / 2 - 3.5);
        want.look.set(bx + dir * 3, Math.max(0.8, by * 0.5), bz);
        want.fov = 34;
      } else if (mode === 'player') {
        // Behind the player on the ball (or the ball), looking up the pitch the way they attack.
        const px = ctx.carrierX !== undefined ? ctx.carrierX : bx; const pz = ctx.carrierZ !== undefined ? ctx.carrierZ : bz;
        want.pos.set(px - dir * 11.5, 5.2, pz + 3);
        want.look.set(px + dir * 10, 0.4, pz * 0.85);
        want.fov = 54;
      } else if (mode === 'spider') {
        // Cable camera above and behind play.
        want.pos.set(clampX(bx - dir * 20, -6), 17, Math.max(-WID / 2, Math.min(WID / 2, bz * 0.5)) + 15);
        want.look.set(bx + dir * 7, 0, bz * 0.85);
        want.fov = 46;
      } else {
        // Broadcast camera: a fixed gantry high on the halfway line that pans and zooms (a slight track only),
        // keeps room ahead of play, and goes a little tighter when an attack reaches the final third.
        want.pos.set(cam.x * 0.25, 21, 50);
        want.look.set(cam.x + cam.lead, 0, cam.z * 0.6 - 3);
        const d = want.pos.distanceTo(want.look);
        const width = ctx.tight ? 42 : 52; // metres of pitch across the shot
        want.fov = THREE.MathUtils.radToDeg(2 * Math.atan(width / 2 / d / camera.aspect)); // vertical FOV for that width
      }
    };

    // Replays: while a highlight plays, every frame's pose is recorded; after a goal's celebration the build-up and
    // the goal play again in slow motion from another angle. The director is frozen meanwhile (the match clock keeps
    // its highlight pace, as during any highlight), then carries on where it stopped.
    const rec = { frames: [], t: 0, goalT: null, side: null, scorer: '' };
    const replay = { active: false, t: 0, end: 0, i: 0, cam: 'goal', hidden: [] };
    const resetRec = () => { rec.frames = []; rec.t = 0; rec.goalT = null; rec.side = null; rec.scorer = ''; rec.impact = null; };

    const resize = () => {
      const w = host.clientWidth || PITCH.W;
      const h = Math.round(w / ASPECT);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (comp) comp.setSize(w, h);
    };
    let comp = null; // set just below (needs the camera); resize runs again then
    comp = makeComposer(renderer, scene, camera, preset, evening);
    resize();
    const ro = new ResizeObserver(resize);
    // FPS counter (2.59, Graphics → Show FPS).
    let fpsEl = null; let fpsN = 0; let fpsT = performance.now();
    if (gfx.fps) {
      fpsEl = document.createElement('div');
      fpsEl.style.cssText = 'position:absolute;right:8px;top:40px;z-index:6;padding:2px 6px;border-radius:6px;background:rgba(2,6,23,0.7);color:#a7f3d0;font:600 11px ui-monospace,monospace;pointer-events:none';
      host.appendChild(fpsEl);
    }
    ro.observe(host);

    const visual = (visualRef && visualRef.current) || createPitchVisual(matchRef.current);
    if (visualRef) visualRef.current = visual;
    // Ball flight (2.9): the director moves the ball along the ground in a straight line; the 3D view adds height,
    // curl and bounce from the flight's kind (pass, loose, cross, shot, header, curler, pen) and outcome.
    const SHOTS = new Set(['shot', 'header', 'curler', 'pen']);
    const rnd = (a, b) => a + Math.random() * (b - a); // view-only randomness: never touches the match
    const fly = { ref: null, fromX: 0, fromZ: 0, total: 1, kind: 'pass', outcome: null, startH: BALL_R, endH: BALL_R, peak: 0, bounces: 0, curve: 0, px: 0, pz: 0, lastH: BALL_R, lastX: 0, lastZ: 0, toKey: null };
    const ballSim = { h: BALL_R, vy: 0 };
    let lastCarrier = null; // who had the ball last frame (they kick it when a flight starts)
    const lastBall = { x: 0, z: 0 }; // where the ball was last frame (by now a fast ball has already moved on)
    const startFly = (fl, bx, bz) => {
      fly.ref = fl;
      fly.kind = fl.kind || 'pass';
      fly.outcome = fl.outcome || null;
      fly.toKey = fl.toKey || null;
      fly.fromX = bx; fly.fromZ = bz;
      const tgt = fl.toKey ? visual.players[fl.toKey] : fl;
      const tx = tgt ? wx(tgt.x) : bx; const tz = tgt ? wz(tgt.y) : bz;
      fly.total = Math.max(0.5, Math.hypot(tx - bx, tz - bz));
      fly.px = -(tz - bz) / fly.total; fly.pz = (tx - bx) / fly.total; // sideways, for curl
      fly.startH = ballSim.h; fly.peak = 0; fly.curve = 0; fly.bounces = 0;
      const shotEnd = () => (fly.outcome === 'goal' ? rnd(0.25, 2.1) : fly.outcome === 'save' ? rnd(0.3, 1.7) : fly.outcome === 'post' ? rnd(0.5, 2.3) : Math.random() < 0.4 ? rnd(2.6, 4.2) : rnd(0.2, 2));
      if (fly.kind === 'cross') { fly.peak = rnd(3.5, 6); fly.endH = rnd(1.9, 2.4); }
      else if (fly.kind === 'header') { fly.startH = 2.25; fly.endH = Math.min(1.6, shotEnd()); }
      else if (fly.kind === 'curler') { fly.peak = rnd(1.8, 2.8); fly.endH = Math.min(2.2, shotEnd()); fly.curve = (Math.random() < 0.5 ? -1 : 1) * rnd(1.2, 2.6); }
      else if (fly.kind === 'pen') { fly.endH = Math.min(2, shotEnd()); fly.peak = rnd(0, 0.3); }
      else if (fly.kind === 'shot') { fly.endH = shotEnd(); fly.peak = Math.random() < 0.35 ? rnd(0.3, Math.min(1.5, fly.total / 18)) : 0; fly.curve = Math.random() < 0.3 ? rnd(-0.8, 0.8) : 0; }
      else if (fly.kind === 'loose') { fly.endH = BALL_R; fly.peak = Math.min(2.4, fly.total * 0.08); fly.bounces = fly.total > 8 ? 2 : 1; }
      else { fly.endH = BALL_R; fly.peak = fly.total < 20 ? 0 : Math.min(7, (fly.total - 18) * 0.28); } // pass: short ones roll
    };
    // Goal nets bulge where the ball hits them.
    const netHits = [];
    let netClock = 0;
    const hitNet = (x, y, z) => {
      const idx = x < 0 ? 0 : 1;
      netHits.push({ goal: goals[idx], zl: idx === 0 ? z : -z, y: Math.min(2.3, Math.max(0.2, y)), t0: netClock });
    };
    const updateNets = () => {
      goals.forEach((g) => {
        const { net, base } = g.userData;
        const live = netHits.filter((h) => h.goal === g && netClock - h.t0 < 2.4);
        if (!live.length && !g.userData.bent) return;
        const pos = net.geometry.attributes.position;
        const arr = pos.array;
        arr.set(base);
        live.forEach((h) => {
          const age = netClock - h.t0;
          const amp = 1.25 * Math.exp(-age * 1.7) * (0.7 + 0.3 * Math.cos(age * 11));
          for (let i = 0; i < arr.length; i += 3) {
            if (base[i] > -0.05) continue; // the frame (posts and bar) doesn't move
            const w = Math.exp(-(((base[i + 2] - h.zl) ** 2) + ((base[i + 1] - h.y) ** 2)) / 2.6);
            arr[i] -= amp * w;
          }
        });
        pos.needsUpdate = true;
        g.userData.bent = live.length > 0;
      });
      for (let i = netHits.length - 1; i >= 0; i -= 1) if (netClock - netHits[i].t0 >= 2.4) netHits.splice(i, 1);
    };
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

    if (window.FM3D_CAPTURE) Object.assign(window.__fm3d, { rec, replay, rig, fly, ballSim, figures, applyPose, aim, want }); // test-page hooks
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
        if (!paused) replay.t += real * (rec.goalT - replay.t > 1.7 ? 0.7 : REPLAY_RATE); // 2.63: brisk build-up, slow-motion finish
        while (replay.i < rec.frames.length - 1 && rec.frames[replay.i + 1].t <= replay.t) replay.i += 1;
        const fr = rec.frames[replay.i];
        figures.forEach((f, key) => {
          const pose = fr.figs[key];
          if (!pose) { if (f.root.visible) { f.root.visible = false; replay.hidden.push(f); } return; }
          if (!f.root.visible) f.root.visible = true;
          applyPose(f, pose);
          f.ring.visible = key === fr.carrier;
          if (key === fr.named) named = { f, name: fr.name };
        });
        if (fr.offs) officials.forEach((o, i) => { if (fr.offs[i]) applyPose(o.f, fr.offs[i]); });
        [bx, by, bz] = fr.ball;
        ball.position.set(bx, by, bz);
        if (rec.impact && !replay.netDone && replay.t >= rec.impact.t) { replay.netDone = true; hitNet(rec.impact.x, rec.impact.y, rec.impact.z); }
        ball.rotation.set(fr.ball[3], 0, fr.ball[4]);
      } else {
        updatePitchVisual(visual, m, animate ? real : 0, speedRef.current);

        const bx0 = wx(visual.ball.x); const bz0 = wz(visual.ball.y);
        // 2.62: one celebration style per goal (fixed by the scorer and the minute, so a replay or a reload matches).
        const hlc = visual.hl && visual.hl.phase === 'celebrate' ? visual.hl : null;
        if (hlc && celeb.hl !== hlc) {
          const sp = visual.players[hlc.celebrateKey];
          celeb.hl = hlc; celeb.t = 0;
          celeb.style = Math.floor(pidHash(`${sp ? sp.pid : ''}|${m.minute || 0}`, 41) * 6);
        } else if (!hlc) celeb.hl = null;
        if (hlc) celeb.t += real;
        const scorerFig = hlc ? figures.get(hlc.celebrateKey) : null;
        // Players
        const live = new Set();
        Object.values(visual.players).forEach((p) => {
          live.add(p.key);
          let f = figures.get(p.key);
          if (!f) { f = makeFigure(shared); figures.set(p.key, f); scene.add(f.root); }
          const kit = p.role === 'GK' ? GK_KITS[p.side] : m.kits[p.side];
          const info = m.playerInfo[p.pid] || {};
          const kitKey = `${kit.primary}|${kit.secondary}|${kit.pattern || ''}|${kit.alt || ''}|${kit.shorts || ''}|${kit.socks || ''}|${p.pid}`;
          if (f.kitKey !== kitKey) {
            f.kitKey = kitKey;
            const tex = shirtTexture(kit); // 2.54 designed kits; 2.60 every shirt gets panels, badge and fabric shading
            if (f.shirt.map !== tex) { f.shirt.map = tex; f.shirt.needsUpdate = true; }
            f.shirt.color.set('#ffffff');
            f.trim.color.set(kit.secondary || '#ffffff');
            f.shorts.color.set(kit.shorts || defaultShorts(kit.primary, kit.secondary));
            f.socks.color.set(kit.socks || kit.primary);
            styleFigure(f, p.pid, p.role === 'GK');
            if (p.role === 'GK') f.gloves.color.set('#f8fafc');
            f.back.material = numberMat(info.number, kit);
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
          // 2.60: the legs cycle with distance covered (longer strides when faster), so feet don't skate.
          const cycleLen = (1.5 + 0.3 * Math.min(f.speed, 8)) * FIG;
          f.phase += (Math.PI * 2 * Math.min(moved, 3)) / cycleLen + real * (f.speed < 0.5 ? 1.6 : 0);
          const rot = f.root.rotation.y + diff * Math.min(1, real * 10);
          const bankT = Math.max(-0.2, Math.min(0.2, -diff * Math.min(f.speed, 8) * 0.045));
          f.bank = (f.bank || 0) + (bankT - (f.bank || 0)) * Math.min(1, real * 6);
          // Keepers dive across the goal at a shot (and stay down a moment), or raise their hands if it's at them.
          let rollT = 0; let armsT = 0;
          if (p.role === 'GK') {
            const ov = visual.hl && visual.hl.overrides[p.key];
            const atGoal = visual.flight && SHOTS.has(visual.flight.kind) && fly.ref === visual.flight;
            if (ov && ov.dive && atGoal) {
              const prog = Math.min(1, Math.hypot(bx0 - fly.fromX, bz0 - fly.fromZ) / fly.total);
              const lat = wz(ov.y) - z;
              const lz = -Math.sin(rot); // z part of the figure's local x axis (positive roll tips it towards local -x)
              if (prog > 0.2) {
                if (Math.abs(lat) < 0.35) { armsT = 1; f.diveRoll = 0; f.diveArms = 1; }
                else { f.diveRoll = -Math.sign(lat * lz) * 1.3; f.diveArms = 0; rollT = f.diveRoll; } // falls towards the shot
                f.diveHold = 1.1;
              }
            } else if (f.diveHold > 0) {
              f.diveHold -= real; rollT = f.diveRoll || 0; armsT = f.diveArms || 0;
            }
          }
          f.roll = (f.roll || 0) + (rollT - (f.roll || 0)) * Math.min(1, real * (rollT ? 11 : 2.5));
          f.armsUp = (f.armsUp || 0) + (armsT - (f.armsUp || 0)) * Math.min(1, real * (armsT ? 10 : 3));
          if (f.jumpT > 0) f.jumpT = Math.max(0, f.jumpT - real);
          f.lift = f.jumpT > 0 ? Math.sin(Math.PI * (1 - f.jumpT / 0.6)) * 0.55 : 0;
          // Kicks (started when the ball leaves this player), celebrations, and the keeper's ready stance.
          if (f.kickT > 0) f.kickT = Math.max(0, f.kickT - real * (speedRef.current > 1 ? 1.5 : 1));
          const kick = f.kickT > 0 ? (0.3 + 0.7 * (1 - f.kickT / 0.45)) * (f.kickHard ? -1 : 1) : 0; // starts late in the wind-up: the ball has just left
          const hl = visual.hl;
          let mood = 0;
          let cel = -1;
          if (hl && hl.phase === 'celebrate') {
            mood = p.key === hl.celebrateKey ? 1 : p.side === hl.side ? 2 : 3;
            if (mood === 1) cel = celeb.style;
            else if (mood === 2) {
              const near = scorerFig && p.role !== 'GK' && Math.hypot(scorerFig.root.position.x - x, scorerFig.root.position.z - z) < 2.6 ? 1 : 0;
              f.hug = (f.hug || 0) + (near - (f.hug || 0)) * Math.min(1, real * 5);
              cel = f.hug;
            } else cel = p.role === 'GK' ? 2 : pidHash(p.pid, 9) < 0.35 ? 1 : 0;
          } else f.hug = 0;
          const ownGoalX = p.side === 'home' ? -LEN / 2 : LEN / 2;
          const crouchT = p.role === 'GK' && f.speed < 2 && !rollT && !mood ? (Math.abs(bx0 - ownGoalX) < 35 ? 1 : 0.35) : 0;
          f.crouch = (f.crouch || 0) + (crouchT - (f.crouch || 0)) * Math.min(1, real * 4);
          f.pose = [x, z, rot, f.phase, Math.min(1, f.speed / 6), p.leaving ? 0.5 : 1, f.roll, f.lift, f.armsUp, kick, mood, f.crouch, f.bank, cel, celeb.t];
          applyPose(f, f.pose);
          const isCarrier = p.key === visual.carrier;
          f.ring.visible = isCarrier;
          if (isCarrier) shared.ringMat.color.set(visual.hl ? '#fde047' : '#ffffff');
          if (isCarrier || (visual.hl && p.key === visual.hl.celebrateKey)) named = { f, name: surname(info.name || ''), key: p.key };
        });
        figures.forEach((f, key) => { if (!live.has(key)) { removeFigure(f); figures.delete(key); } });
        moveOfficials(real, bx0, bz0, Object.values(visual.players));

        // Ball: height, curl and bounce on top of the director's path.
        const fl = visual.flight;
        if (fl && fl !== fly.ref) {
          startFly(fl, bx0, bz0);
          const kicker = lastCarrier && figures.get(lastCarrier);
          if (kicker && fly.kind !== 'header' && Math.hypot(kicker.root.position.x - lastBall.x, kicker.root.position.z - lastBall.z) < 3) {
            kicker.kickT = 0.45; kicker.kickHard = SHOTS.has(fly.kind);
          }
        }
        if (!fl && fly.ref) {
          // Flight over: a goal hits the net; a cross is met with a jump; the ball then drops and bounces.
          if (fly.outcome === 'goal' && SHOTS.has(fly.kind)) {
            hitNet(fly.lastX, fly.lastH, fly.lastZ);
            if (visual.hl) rec.impact = { t: rec.t, x: fly.lastX, y: fly.lastH, z: fly.lastZ };
            camFx.shake = 1;
          }
          if (fly.kind === 'cross' && fly.toKey && figures.get(fly.toKey)) figures.get(fly.toKey).jumpT = 0.6;
          ballSim.h = fly.lastH; ballSim.vy = fly.kind === 'header' || fly.kind === 'shot' ? -1 : 0;
          fly.ref = null;
        }
        bx = bx0; bz = bz0;
        if (fl && fly.ref === fl) {
          const t = Math.min(1, Math.hypot(bx0 - fly.fromX, bz0 - fly.fromZ) / fly.total);
          let h = fly.startH * (1 - t) + fly.endH * t + 4 * fly.peak * t * (1 - t);
          if (fly.bounces) h = fly.startH * (1 - t) + BALL_R + fly.peak * Math.abs(Math.sin(Math.PI * fly.bounces * t)) * (1 - t * 0.6);
          const off = fly.curve * Math.sin(Math.PI * t);
          bx = bx0 + fly.px * off; bz = bz0 + fly.pz * off;
          ballSim.h = Math.max(BALL_R, h); ballSim.vy = 0;
          fly.lastH = ballSim.h; fly.lastX = bx; fly.lastZ = bz;
        } else if (visual.carrier) {
          ballSim.h += (BALL_R - ballSim.h) * Math.min(1, real * 12); ballSim.vy = 0;
        } else if (animate) {
          const g = real * Math.min(2, speedRef.current || 1);
          ballSim.vy -= 9.8 * g; ballSim.h += ballSim.vy * g;
          if (ballSim.h <= BALL_R) { ballSim.h = BALL_R; ballSim.vy = Math.abs(ballSim.vy) > 0.8 ? -ballSim.vy * 0.45 : 0; }
        }
        by = ballSim.h;
        lastCarrier = visual.carrier;
        lastBall.x = bx0; lastBall.z = bz0;
        const bdx = bx - ball.position.x; const bdz = bz - ball.position.z;
        ball.rotation.x += bdz / BALL_R; ball.rotation.z -= bdx / BALL_R;
        ball.position.set(bx, by, bz);

        // Record highlights for replays.
        const hl = visual.hl;
        if (hl && animate && real > 0) {
          rec.t += real;
          const figs = {};
          figures.forEach((f, key) => { if (f.pose) figs[key] = f.pose; });
          const offs = officials.map((o) => o.f.pose);
          rec.frames.push({ t: rec.t, figs, offs, ball: [bx, by, bz, ball.rotation.x, ball.rotation.z], carrier: visual.carrier, named: named && named.key, name: named && named.name });
          if (rec.frames.length > 2400) rec.frames.splice(0, 600); // very long highlight: keep the last ~30 s
          if (hl.phase === 'celebrate' && rec.goalT === null) {
            // The ball went in just before the celebration starts.
            rec.goalT = rec.t;
            rec.side = hl.side;
            rec.dir = attackDir(hl.side); // 3.0.1: which goal it went in, after any change of ends
          }
        }
        if (rec.goalT !== null && (!hl || hl.phase !== 'celebrate') && !replay.active) {
          if (replaysRef.current && rec.frames.length > 10 && m.phase !== 'ft' && (speedRef.current || 1) < 4) {
            replay.active = true;
            replay.t = Math.max(rec.frames[0].t, rec.goalT - REPLAY_BEFORE);
            replay.end = Math.min(rec.t, rec.goalT + REPLAY_AFTER);
            replay.i = 0;
            replay.netDone = false;
            replay.cam = 'spider'; // 2.63: the replay director cuts between angles (see replayCam)
            rig.goalEnd = rec.dir || (rec.side === 'home' ? 1 : -1);
          } else resetRec();
        }
        if (!hl && !replay.active && rec.frames.length) resetRec();
      }
      ballShadow.position.set(bx + by * 0.15, 0.025, bz + by * 0.1);
      ballShadow.scale.setScalar(1 + by * 0.08);

      // Cameras (2.63). Live: the chosen camera (TV cuts tight for celebrations). Replays: build-up from the skycam,
      // the finish from behind the net or the touchline, then the scorer close up. A change of camera is a cut.
      const celebratingNow = !replay.active && visual.hl && visual.hl.phase === 'celebrate';
      let mode = celebratingNow && (camModeRef.current === 'tv' || camModeRef.current === 'tactical') ? 'close' : camModeRef.current;
      if (replay.active) {
        const toGoal = rec.goalT - replay.t;
        mode = toGoal > 1.7 ? 'spider' : toGoal > -0.5 ? (rec.goalT % 2 < 1 ? 'net' : 'pitchside') : 'close';
        replay.cam = mode;
      }
      const follow = Math.min(1, real * 1.6 + (m.phase === 'pre' ? 1 : 0));
      // During a celebration the cameras follow the scorer rather than the ball in the net.
      let cx = bx; let cy = by; let cz = bz;
      const celebrating = !replay.active && visual.hl && visual.hl.phase === 'celebrate' ? figures.get(visual.hl.celebrateKey) : null;
      if (celebrating) { cx = celebrating.root.position.x; cz = celebrating.root.position.z; cy = 1; }
      cam.x += (clampX(cx, 22) - cam.x) * follow;
      cam.z += (cz * 0.35 - cam.z) * follow;
      if (!replay.active) {
        if (visual.hl) rig.goalEnd = attackDir(visual.hl.side);
        else if (Math.abs(cx) > 12) rig.goalEnd = Math.sign(cx);
      }
      // Which way play is going, and who has the ball (for lead room and the player camera).
      const carrierKey = replay.active ? null : visual.carrier;
      const carrierFig = carrierKey ? figures.get(carrierKey) : null;
      const carrierSide = carrierKey && visual.players[carrierKey] ? visual.players[carrierKey].side : visual.hl ? visual.hl.side : m.possession;
      const dir = replay.active ? rig.goalEnd : attackDir(carrierSide);
      camFx.dir = camFx.dir === undefined ? dir : camFx.dir + (dir - camFx.dir) * Math.min(1, real * 1.2);
      cam.lead += (camFx.dir * 6 * (m.phase === 'pre' || m.phase === 'ht' || m.phase === 'ft' ? 0.3 : 1) - cam.lead) * Math.min(1, real * 0.8);
      const tight = !!visual.hl && visual.hl.phase === 'play' && Math.abs(cx) > LEN / 2 - 34;
      aim(mode, cx, cy, cz, rig.goalEnd, { dir: camFx.dir, tight, carrierX: carrierFig ? carrierFig.root.position.x : undefined, carrierZ: carrierFig ? carrierFig.root.position.z : undefined });
      const cut = camFx.mode !== mode || !rig.ready;
      camFx.mode = mode;
      if (cut) {
        rig.pos.copy(want.pos); rig.look.copy(want.look); camFx.fov = want.fov;
        Object.keys(spring).forEach((k2) => { spring[k2] = 0; });
      } else {
        const dt = Math.max(0.0001, replay.active ? real * 0.7 : real);
        const posT = mode === 'tv' ? 0.9 : mode === 'player' ? 0.35 : mode === 'tactical' ? 1.2 : 0.55;
        const lookT = mode === 'tv' ? 0.42 : mode === 'player' ? 0.25 : 0.4;
        rig.pos.set(smoothDamp(rig.pos.x, want.pos.x, spring, 'px', posT, dt), smoothDamp(rig.pos.y, want.pos.y, spring, 'py', posT, dt), smoothDamp(rig.pos.z, want.pos.z, spring, 'pz', posT, dt));
        rig.look.set(smoothDamp(rig.look.x, want.look.x, spring, 'lx', lookT, dt), smoothDamp(rig.look.y, want.look.y, spring, 'ly', lookT, dt), smoothDamp(rig.look.z, want.look.z, spring, 'lz', lookT, dt));
        camFx.fov = smoothDamp(camFx.fov, want.fov, spring, 'fov', mode === 'tv' ? 1.1 : 0.6, dt);
      }
      rig.ready = true;
      // A jolt when the ball hits the net (close angles only) and a touch of handheld drift on the low cameras.
      camFx.clock += real;
      camFx.shake = Math.max(0, camFx.shake - real * 1.6);
      const hand = mode === 'player' || mode === 'pitchside' || mode === 'net' ? 0.04 : 0;
      const sh = mode === 'tv' || mode === 'tactical' ? 0 : camFx.shake;
      camera.position.set(
        rig.pos.x + Math.sin(camFx.clock * 1.3) * hand + (Math.random() - 0.5) * sh * 0.25,
        rig.pos.y + Math.sin(camFx.clock * 1.7 + 1) * hand * 0.7 + (Math.random() - 0.5) * sh * 0.2,
        rig.pos.z + (Math.random() - 0.5) * sh * 0.15,
      );
      camera.lookAt(rig.look);
      if (Math.abs(camera.fov - camFx.fov) > 0.01) { camera.fov = camFx.fov; camera.updateProjectionMatrix(); }
      camera.updateMatrixWorld();
      // Replay dressing: letterbox bars, and a wipe in the home colour at the start and end of each replay.
      if (replay.active !== camFx.wasReplay) {
        camFx.wasReplay = replay.active;
        if (letterRef.current) letterRef.current.forEach((el) => { el.style.height = replay.active ? '7%' : '0'; });
        const w = wipeRef.current;
        if (w && rig.wipeReady) {
          w.style.transition = 'none'; w.style.transform = 'translateX(-105%) skewX(-12deg)'; w.style.background = m.kits.home.primary;
          void w.offsetWidth; // restart the animation
          w.style.transition = 'transform 0.55s cubic-bezier(.6,.05,.3,1)'; w.style.transform = 'translateX(105%) skewX(-12deg)';
        }
        rig.wipeReady = true;
      }

      const cheer = !replay.active && visual.hl && visual.hl.phase === 'celebrate' ? visual.hl.side : null;
      stadium.update(paused ? 0 : real, cheer, camera, { x: cx, z: cz }, !replay.active && !!visual.hl && visual.hl.phase !== 'celebrate');
      matchday.update(paused ? 0 : real, { ballX: cx, scoringSide: cheer });
      wfx.update(paused ? 0 : real * (replay.active ? 0.5 : 1), { camera, mode, figures, minute: m.minute || 0, centre: { x: cx, z: cz } });
      if (!paused) netClock += real * (replay.active ? (rec.goalT - replay.t > 1.7 ? 0.7 : REPLAY_RATE) : 1);
      updateNets();
      if (comp) comp.render(); else renderer.render(scene, camera);
      if (fpsEl) { fpsN += 1; const now = performance.now(); if (now - fpsT >= 500) { fpsEl.textContent = `${Math.round((fpsN * 1000) / (now - fpsT))} fps · ${preset === PRESETS.High ? 'High' : preset === PRESETS.Low ? 'Low' : 'Medium'}`; fpsN = 0; fpsT = now; } }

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
      stadium.setScreen([`${m.shorts.home} ${score.home} - ${score.away} ${m.shorts.away}`, m.phase === 'ht' ? 'HALF-TIME' : m.phase === 'ft' ? 'FULL-TIME' : m.phase === 'pre' ? 'KICK-OFF SOON' : replay.active ? 'REPLAY' : `${Math.max(1, Math.floor(m.minute || 0))}'`]);
      let ban = null;
      if (replay.active) ban = null;
      else if (visual.banner) ban = [visual.banner.title, visual.banner.subtitle, visual.banner.color];
      else if (!visual.hl && m.phase === 'pre') ban = ['KICK-OFF', 'Press Kick Off to start the match'];
      else if (!visual.hl && m.phase === 'ht') ban = ['HALF-TIME', `${m.shorts.home} ${score.home} – ${score.away} ${m.shorts.away}`];
      else if (!visual.hl && m.phase === 'ft') {
        const pens = m.shootout ? ` (${m.shootout.home}–${m.shootout.away} pens)` : m.endMinute === 120 ? ' (a.e.t.)' : '';
        ban = ['FULL-TIME', `${m.shorts.home} ${score.home} – ${score.away} ${m.shorts.away}${pens}`];
      }
      if (bannerRef.current) {
        // GOAL! sits just under the top bar so the celebration underneath stays visible.
        const atTop = !!(visual.hl && visual.hl.phase === 'celebrate');
        bannerRef.current.style.top = atTop ? '30px' : '50%';
        bannerRef.current.style.transform = atTop ? 'translate(-50%,0) scale(0.8)' : 'translate(-50%,-50%)';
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
      if (comp) comp.dispose();
      wfx.dispose();
      officials.forEach((o) => o.f.mats.forEach((mat) => mat.dispose()));
      if (fpsEl && fpsEl.parentNode) fpsEl.parentNode.removeChild(fpsEl);
      directorRef.current = { highlight: false };
      figures.forEach((f) => removeFigure(f));
      numberMats.forEach((m2) => { m2.map.dispose(); m2.dispose(); });
      disposables.forEach((d) => d.dispose());
      scene.traverse((o) => { if (o.isMesh && o.material && !disposables.includes(o.material) && o.material.dispose) o.material.dispose(); if (o.isLineSegments) { o.geometry.dispose(); o.material.dispose(); } });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [matchRef, speedRef, pausedRef, directorRef, visualRef, onFail, venue]);

  return (
    <div ref={hostRef} style={{ position: 'relative', width: '100%', aspectRatio: `${PITCH.W} / ${PITCH.H}`, overflow: 'hidden', borderRadius: 8, background: '#020617', boxShadow: '0 0 0 1px #1e293b' }}>
      <style>{'.fm3d-dot{display:inline-block;width:8px;height:8px;border-radius:9999px;background:#fecaca;margin-right:8px;animation:fm3dPulse .8s ease-in-out infinite alternate}@keyframes fm3dPulse{from{opacity:.55}to{opacity:1}}'}</style>
      <div ref={tagsRef} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }} />
      <div ref={(el) => { letterTopRef.current = el; letterRef.current = [letterTopRef.current, letterBotRef.current].filter(Boolean); }} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 0, background: '#000', transition: 'height .35s ease', pointerEvents: 'none', zIndex: 1 }} />
      <div ref={(el) => { letterBotRef.current = el; letterRef.current = [letterTopRef.current, letterBotRef.current].filter(Boolean); }} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 0, background: '#000', transition: 'height .35s ease', pointerEvents: 'none', zIndex: 1 }} />
      <div ref={wipeRef} style={{ position: 'absolute', top: '-10%', bottom: '-10%', left: '-15%', width: '130%', transform: 'translateX(-105%) skewX(-12deg)', pointerEvents: 'none', zIndex: 5, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', font: '900 34px ui-sans-serif, system-ui, sans-serif', letterSpacing: 6, textShadow: '0 2px 8px rgba(0,0,0,.5)' }}><span style={{ transform: 'skewX(12deg)' }}>REPLAY</span></div>
      <div ref={nameRef} style={{ display: 'none', position: 'absolute', left: 0, top: 0, background: 'rgba(2,6,23,0.78)', color: '#f8fafc', font: '600 11px ui-sans-serif, system-ui, sans-serif', padding: '1px 6px', whiteSpace: 'nowrap', pointerEvents: 'none', willChange: 'transform' }} />
      <div ref={replayBarRef} style={{ display: 'none', position: 'absolute', left: 8, top: 40, alignItems: 'center', gap: 8, zIndex: 2 }}>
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
