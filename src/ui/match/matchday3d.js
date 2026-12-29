// 2.61: 3D graphics step 3 — the matchday around the pitch: scrolling LED boards, dugouts with substitutes and
// managers, the fourth official, ball boys, photographers behind the goals and waving corner flags.
// Static people are merged geometry drawn as instanced meshes (a few draw calls for everyone).
// Board text is generic (club short names and matchday messages): no real sponsors or brands.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const FIG = 1.35;
const rand = (i, s) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };

/** A geometry with every vertex painted one colour (so merged parts keep their own shade under instance colour). */
const paint = (geo, hex) => {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
};
const part = (geo, hex, x, y, z, rx = 0) => { if (rx) geo.rotateX(rx); geo.translate(x, y, z); return paint(geo.index ? geo.toNonIndexed() : geo, hex); };

/** A simple person (facing +z) in one of three poses; clothing is white so the instance colour shows, legs grey. */
function personGeometry(pose) {
  const parts = [];
  const torsoY = pose === 'sit' ? 0.78 : pose === 'crouch' ? 0.62 : 1.18;
  parts.push(part(new THREE.CapsuleGeometry(0.17, 0.36, 2, 8), '#ffffff', 0, torsoY, 0));
  [-1, 1].forEach((s) => parts.push(part(new THREE.CapsuleGeometry(0.05, 0.42, 2, 6), '#ffffff', s * 0.22, torsoY - 0.04, pose === 'stand' ? 0 : 0.08, pose === 'stand' ? 0 : -0.4)));
  if (pose === 'stand') {
    [-1, 1].forEach((s) => parts.push(part(new THREE.CapsuleGeometry(0.07, 0.7, 2, 6), '#4b5563', s * 0.1, 0.45, 0)));
  } else if (pose === 'sit') {
    [-1, 1].forEach((s) => {
      parts.push(part(new THREE.CapsuleGeometry(0.07, 0.36, 2, 6), '#4b5563', s * 0.1, 0.5, 0.2, Math.PI / 2)); // thighs forward
      parts.push(part(new THREE.CapsuleGeometry(0.06, 0.36, 2, 6), '#4b5563', s * 0.1, 0.24, 0.42)); // shins down
    });
  } else {
    [-1, 1].forEach((s) => {
      parts.push(part(new THREE.CapsuleGeometry(0.07, 0.3, 2, 6), '#4b5563', s * 0.12, 0.34, 0.14, 1.0));
      parts.push(part(new THREE.CapsuleGeometry(0.06, 0.3, 2, 6), '#4b5563', s * 0.12, 0.2, 0.02, -0.5));
    });
  }
  const g = mergeGeometries(parts.map((p) => { p.deleteAttribute('uv'); return p; }));
  g.scale(FIG, FIG, FIG);
  return { geo: g, headY: (torsoY + 0.46) * FIG };
}

/** A crowd of static people: body (instance colour = clothing) and head (instance colour = skin). */
function people(root, keep, pose, list) {
  const { geo, headY } = personGeometry(pose);
  keep(geo);
  const head = keep(new THREE.SphereGeometry(0.115 * FIG, 10, 8));
  const bodyMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  const headMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.7 }));
  const bodies = new THREE.InstancedMesh(geo, bodyMat, list.length);
  const heads = new THREE.InstancedMesh(head, headMat, list.length);
  const SKIN = ['#f1c7a5', '#e0ac85', '#c68a5f', '#9b6a43', '#6f4a2e', '#4b2f1d'];
  const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const one = new THREE.Vector3(1, 1, 1); const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const set = (i, x, y, z, yaw) => {
    q.setFromAxisAngle(up, yaw);
    m4.compose(new THREE.Vector3(x, y, z), q, one); bodies.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(x + Math.sin(yaw) * 0.03, y + headY, z + Math.cos(yaw) * 0.03), q, one); heads.setMatrixAt(i, m4);
  };
  list.forEach((p, i) => {
    set(i, p.x, p.y || 0, p.z, p.yaw);
    bodies.setColorAt(i, col.set(p.colour));
    heads.setColorAt(i, col.set(SKIN[Math.floor(rand(i + p.x, 4) * SKIN.length)]));
  });
  [bodies, heads].forEach((im) => { im.castShadow = true; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; root.add(im); });
  return { bodies, heads, set, list };
}

/** The LED board strip: messages in the home club's colours, tiled along every board and scrolled. */
function boardTexture(home, away, homeShort, awayShort) {
  const W = 1024; const H = 64;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const msgs = [
    [home.primary, home.secondary, homeShort || 'HOME'],
    ['#0f172a', '#e2e8f0', 'MATCHDAY'],
    [home.secondary, home.primary, `${homeShort || 'HOME'} v ${awayShort || 'AWAY'}`],
    ['#0f172a', '#34d399', 'FM-LITE'],
    [home.primary, home.secondary, 'WELCOME'],
    ['#111827', '#facc15', 'RESPECT'],
  ];
  const w = W / msgs.length;
  msgs.forEach(([bg, fg, text], i) => {
    g.fillStyle = bg; g.fillRect(i * w, 0, w, H);
    g.fillStyle = fg; g.font = '800 34px ui-sans-serif, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, i * w + w / 2, H / 2 + 2, w - 16);
  });
  // LED dot grid.
  g.fillStyle = 'rgba(0,0,0,0.22)';
  for (let x = 0; x < W; x += 4) g.fillRect(x, 0, 1, H);
  for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  return t;
}

function flagTexture(colour) {
  const c = document.createElement('canvas'); c.width = 32; c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = colour; g.beginPath(); g.moveTo(0, 0); g.lineTo(32, 0); g.lineTo(32, 32); g.lineTo(0, 32); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(16, 0, 16, 16); g.fillRect(0, 16, 16, 16); // chequered
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Builds everything round the pitch. `L`/`W` are the pitch length/width (m). Returns `update(real, info)`.
 * info: { ballX, cheering, scoringSide }.
 */
export function buildMatchday(scene, keep, { L, W, home, away, homeShort, awayShort, evening, shadows }) {
  const root = new THREE.Group(); scene.add(root);
  const HL = L / 2; const HW = W / 2;

  // LED boards (same places as the old plain boards).
  const tex = keep(boardTexture(home, away, homeShort, awayShort));
  tex.repeat.set(6 / 34, 1); // each 6 m board shows a slice of the 34 m-long message strip
  const boardMat = keep(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: evening ? 0.9 : 0.45, roughness: 0.5 }));
  const frameMat = keep(new THREE.MeshStandardMaterial({ color: '#0b1220', roughness: 0.7 }));
  const face = keep(new THREE.PlaneGeometry(6, 0.85));
  const box = keep(new THREE.BoxGeometry(6, 0.95, 0.25));
  const boards = [];
  const addBoard = (x, z, rot, i) => {
    const b = new THREE.Mesh(box, frameMat); b.position.set(x, 0.475, z); b.rotation.y = rot; root.add(b);
    const f = new THREE.Mesh(face, boardMat);
    f.position.set(x + Math.sin(rot) * 0.13, 0.48, z + Math.cos(rot) * 0.13); f.rotation.y = rot; root.add(f);
    boards.push(i);
  };
  let bi = 0;
  for (let x = -HL + 3; x <= HL - 3; x += 6.2) { addBoard(x, -HW - 5, 0, bi += 1); addBoard(x, HW + 6, Math.PI, bi += 1); }
  for (let z = -HW + 3; z <= HW - 3; z += 6.2) {
    if (Math.abs(z) < 6) continue;
    addBoard(-HL - 5, z, Math.PI / 2, bi += 1); addBoard(HL + 5, z, -Math.PI / 2, bi += 1);
  }

  // Dugouts on the far touchline, either side of halfway: a curved perspex shelter, a back wall and a bench.
  const shellMat = keep(new THREE.MeshStandardMaterial({ color: '#cbd5e1', transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false }));
  const frame = keep(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6 }));
  const shellGeo = keep(new THREE.CylinderGeometry(2.0, 2.0, 8, 16, 1, true, Math.PI / 2 - 0.45, Math.PI / 2 + 0.45)); // a curved roof from the back, over the top, open to the pitch
  shellGeo.rotateZ(Math.PI / 2);
  const back = keep(new THREE.BoxGeometry(8, 2.1, 0.12));
  const bench = keep(new THREE.BoxGeometry(7.4, 0.45, 0.6));
  const subs = []; const staff = [];
  const dz = -HW - 3.2;
  [['home', -11], ['away', 11]].forEach(([side, x]) => {
    const kit = side === 'home' ? home : away;
    const shell = new THREE.Mesh(shellGeo, shellMat); shell.position.set(x, 0.05, dz); shell.scale.set(1, 1.05, 0.7); root.add(shell);
    const wall = new THREE.Mesh(back, frame); wall.position.set(x, 1.05, dz - 1.35); root.add(wall);
    const seat = new THREE.Mesh(bench, frame); seat.position.set(x, 0.3, dz - 0.85); root.add(seat);
    for (let i = 0; i < 7; i += 1) subs.push({ x: x - 3.2 + i * 1.05, y: 0.1, z: dz - 1.0, yaw: 0, colour: i < 2 ? '#334155' : kit.primary }); // coaches in dark tops, subs in bibs
    staff.push({ x: x + (side === 'home' ? 1.5 : -1.5), z: -HW - 1.3, yaw: 0, colour: '#111827', base: x }); // the managers, in the technical area
  });
  staff.push({ x: 0, z: -HW - 2.6, yaw: 0, colour: '#111827', base: 0 }); // fourth official
  const fourth = new THREE.Mesh(keep(new THREE.BoxGeometry(1.6, 0.8, 0.6)), frame); fourth.position.set(0, 0.4, -HW - 3.4); root.add(fourth);
  // Technical areas: dashed white boxes on the grass.
  const lineMat = keep(new THREE.MeshBasicMaterial({ color: '#f8fafc', transparent: true, opacity: 0.7 }));
  const dash = keep(new THREE.PlaneGeometry(0.5, 0.08));
  [-11, 11].forEach((x) => {
    for (let k = -4.5; k <= 4.5; k += 0.9) { const d = new THREE.Mesh(dash, lineMat); d.rotation.x = -Math.PI / 2; d.position.set(x + k, 0.02, -HW - 0.6); root.add(d); }
    [-5, 5].forEach((e) => { for (let zz = -HW - 0.6; zz > -HW - 2.5; zz -= 0.9) { const d = new THREE.Mesh(dash, lineMat); d.rotation.x = -Math.PI / 2; d.rotation.z = Math.PI / 2; d.position.set(x + e, 0.02, zz); root.add(d); } });
  });
  const subCrowd = people(root, keep, 'sit', subs);
  const staffCrowd = people(root, keep, 'stand', staff);

  // Ball boys (bibs) behind the boards, and photographers crouched beside each goal.
  const crouchers = [];
  [[HL + 6.3, -Math.PI / 2], [-HL - 6.3, Math.PI / 2]].forEach(([x, yaw]) => {
    [-22, 22].forEach((z) => crouchers.push({ x, z, yaw, colour: '#f97316' }));
    for (let i = 0; i < 5; i += 1) {
      const z = (i < 3 ? -1 : 1) * (6.5 + (i % 3) * 1.4 + rand(i, x) * 0.5);
      crouchers.push({ x: x > 0 ? HL + 3.2 + rand(i, 2) * 0.6 : -HL - 3.2 - rand(i, 2) * 0.6, z, yaw, colour: '#1f2937', cam: true });
    }
  });
  [[-HW - 6.3 + 0.5, 0], [HW + 7, Math.PI]].forEach(([z, yaw]) => [-30, 30].forEach((x) => crouchers.push({ x, z, yaw, colour: '#f97316' })));
  people(root, keep, 'crouch', crouchers);
  // Photographers' cameras with long lenses.
  const camMat = keep(new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4, metalness: 0.4 }));
  const lens = keep(new THREE.CylinderGeometry(0.07, 0.09, 0.55, 8)); lens.rotateX(Math.PI / 2);
  crouchers.filter((c) => c.cam).forEach((c) => {
    const l = new THREE.Mesh(lens, camMat);
    l.position.set(c.x + Math.sin(c.yaw) * 0.45, 1.0 * FIG, c.z + Math.cos(c.yaw) * 0.45); l.rotation.y = c.yaw; root.add(l);
  });

  // Corner flags.
  const poleMat = keep(new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 }));
  const pole = keep(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 6));
  const flagGeo = keep(new THREE.PlaneGeometry(0.5, 0.36, 4, 1)); flagGeo.translate(0.25, 0, 0);
  const flagMat = keep(new THREE.MeshStandardMaterial({ map: keep(flagTexture(home.secondary === '#ffffff' || home.secondary === '#f8fafc' ? home.primary : '#facc15')), side: THREE.DoubleSide, roughness: 0.8 }));
  const flags = [];
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sz]) => {
    const p = new THREE.Mesh(pole, poleMat); p.position.set(sx * HL, 0.8, sz * HW); p.castShadow = shadows; root.add(p);
    const f = new THREE.Mesh(flagGeo, flagMat); f.position.set(sx * HL, 1.42, sz * HW); root.add(f); flags.push(f);
  });

  let clock = 0;
  const update = (real, info = {}) => {
    clock += real;
    tex.offset.x = (tex.offset.x + real * 0.035) % 1;
    flags.forEach((f, i) => { f.rotation.y = 0.6 + Math.sin(clock * 2.2 + i) * 0.35; });
    // Managers pace the technical area and follow play; they leap when their side scores.
    staffCrowd.list.forEach((s, i) => {
      if (i > 1) return;
      const side = i === 0 ? 'home' : 'away';
      const want = s.base + Math.max(-4, Math.min(4, (info.ballX || 0) * 0.08)) + Math.sin(clock * 0.3 + i) * 1.2;
      s.x += (want - s.x) * Math.min(1, real * 0.8);
      const jump = info.scoringSide === side ? Math.max(0, Math.sin(clock * 8)) * 0.4 : 0;
      staffCrowd.set(i, s.x, jump, s.z, 0);
    });
    staffCrowd.bodies.instanceMatrix.needsUpdate = true; staffCrowd.heads.instanceMatrix.needsUpdate = true;
    // The bench jumps up for a goal.
    if (info.scoringSide || subCrowd.up) {
      subCrowd.up = !!info.scoringSide;
      subCrowd.list.forEach((s, i) => {
        const mine = info.scoringSide && (i < 7 ? 'home' : 'away') === info.scoringSide;
        subCrowd.set(i, s.x, s.y + (mine ? 0.3 + Math.max(0, Math.sin(clock * 7 + i)) * 0.35 : 0), s.z, 0);
      });
      subCrowd.bodies.instanceMatrix.needsUpdate = true; subCrowd.heads.instanceMatrix.needsUpdate = true;
    }
  };
  return { update, root };
}
