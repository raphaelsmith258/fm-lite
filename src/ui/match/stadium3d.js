// FM-Lite · ui/match/stadium3d.js — the ground around the 3D pitch (2.11): stands sized from capacity, a crowd
// filled to the attendance, roofs, floodlights, sky and weather. Built from code (no downloaded art).
// World: metres; x along the pitch (goal lines at ±52.5), z across (touchlines at ±34), y up.
import * as THREE from 'three';

const HALF_L = 52.5;
const HALF_W = 34;
const GAP = 7.5; // from the lines to the front of the stands (the ad boards sit in between)
const ROW_D = 0.8; // row depth (m)
const SEAT_W = 0.52; // seat width (m)
const MAX_FANS = 30000; // drawn fans (each stands for a few seats in the biggest grounds)

/** A stable 0–1 number from an integer (for repeatable crowds). */
const rand01 = (i, salt) => {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(salt + 1, 0xc2b2ae35);
  h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
const shade = (hex, f) => { const c = new THREE.Color(hex); c.multiplyScalar(f); return c; };

/**
 * Tiers for a stand of `rows` rows: each tier is { rows, d0, h0, rise } in the stand's own (depth, height) plane.
 * Upper tiers start higher and further back, and are steeper.
 */
function tiersFor(rows) {
  const tiers = [];
  const n = Math.min(3, Math.ceil(rows / 32));
  const per = Math.ceil(rows / n);
  let d = 0; let h = 1.1; let left = rows;
  for (let t = 0; t < n; t += 1) {
    const r = Math.min(per, left);
    const rise = 0.4 + t * 0.12;
    tiers.push({ rows: r, d0: d, h0: h, rise });
    d += r * ROW_D + 1.5;
    h += r * rise + 3.6;
    left -= r;
  }
  return tiers;
}

/** The stepped profile of one tier as a shape in the (depth, height) plane, extruded along the stand's length. */
function tierGeometry(tier, length) {
  const s = new THREE.Shape();
  const { rows, d0, h0, rise } = tier;
  s.moveTo(d0, 0);
  s.lineTo(d0, h0);
  for (let r = 0; r < rows; r += 1) {
    s.lineTo(d0 + r * ROW_D + ROW_D, h0 + r * rise);
    s.lineTo(d0 + r * ROW_D + ROW_D, h0 + (r + 1) * rise);
  }
  s.lineTo(d0 + rows * ROW_D, 0);
  s.lineTo(d0, 0);
  return new THREE.ExtrudeGeometry(s, { depth: length, bevelEnabled: false, steps: 1 });
}

/** A radial glow texture for floodlight heads. */
function glowTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,240,1)'); grd.addColorStop(0.25, 'rgba(255,250,220,0.6)'); grd.addColorStop(1, 'rgba(255,250,220,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A vertical gradient for the sky (used as the scene background). */
function skyTexture(top, bottom) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, top); grd.addColorStop(1, bottom);
  g.fillStyle = grd; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const SKIES = {
  day: { clear: ['#3b82c4', '#b9d7ee'], cloudy: ['#6b7a8a', '#b8c2cc'], rain: ['#4b5563', '#8b95a1'], snow: ['#9aa4ae', '#d6dce2'] },
  evening: { clear: ['#020617', '#1e293b'], cloudy: ['#0b1020', '#1f2937'], rain: ['#05070d', '#1c2230'], snow: ['#111827', '#374151'] },
};

/**
 * Builds the ground into `scene`. `venue` comes from matchVenue(). `keep(x)` registers things to dispose.
 * Returns { update(real, cheerSide, camera), lights } — update animates the crowd, weather and floodlight glows.
 */
export function buildStadium(scene, venue, keep, lights) {
  const v = venue || {};
  const capacity = v.capacity || 15000;
  const fill = Math.max(0.05, Math.min(1, (v.attendance || capacity * 0.6) / capacity));
  const evening = !!v.evening;
  const weather = v.weather || 'clear';
  const home = v.home || { primary: '#334155', secondary: '#e2e8f0' };
  const away = v.away || { primary: '#64748b', secondary: '#f8fafc' };
  const root = new THREE.Group();
  scene.add(root);

  // Sky, fog and light for the time of day and the weather.
  const [skyTop, skyBottom] = SKIES[evening ? 'evening' : 'day'][weather];
  scene.background = keep(skyTexture(skyTop, skyBottom));
  scene.fog = new THREE.Fog(skyBottom, 140, 420);
  const dim = weather === 'clear' ? 1 : weather === 'cloudy' ? 0.85 : 0.72;
  lights.hemi.intensity = (evening ? 0.75 : 1.15) * dim;
  lights.hemi.color.set(evening ? '#c7d2fe' : '#e0f2fe');
  lights.sun.intensity = (evening ? 1.25 : 1.7) * dim;
  lights.sun.color.set(evening ? '#f1f5ff' : '#fff7e6');
  lights.sun.position.set(evening ? 10 : -40, evening ? 90 : 60, evening ? 10 : 45);

  // Stand sizes from capacity: seats per row ≈ stand length / seat width. Small grounds have one main stand
  // (the far side, behind play on the TV camera), a smaller stand opposite and terraces behind the goals.
  const small = capacity < 12000;
  const corners = capacity >= 30000;
  const sideLen = 2 * HALF_L + (corners ? 2 * GAP : 6);
  const endLen = 2 * HALF_W + (corners ? 0 : 4);
  const weights = small ? { far: 1, near: 0.55, end: 0.45 } : { far: 1, near: 1, end: 0.85 };
  // Rows get longer as stands rise (and corners add seats), so a row holds ~60% more than the front row.
  const seatsPerRowUnit = 1.6 * (sideLen * (weights.far + weights.near) + endLen * 2 * weights.end) / SEAT_W;
  const baseRows = Math.max(5, Math.min(96, Math.round(capacity / seatsPerRowUnit)));
  const stands = [
    { key: 'far', rows: Math.round(baseRows * weights.far), len: sideLen, rotY: Math.PI / 2, pos: [-sideLen / 2, 0, -(HALF_W + GAP)] },
    { key: 'near', rows: Math.round(baseRows * weights.near), len: sideLen, rotY: -Math.PI / 2, pos: [sideLen / 2, 0, HALF_W + GAP] },
    { key: 'right', rows: Math.round(baseRows * weights.end), len: endLen, rotY: 0, pos: [HALF_L + GAP, 0, -endLen / 2] },
    { key: 'left', rows: Math.round(baseRows * weights.end), len: endLen, rotY: Math.PI, pos: [-(HALF_L + GAP), 0, endLen / 2] },
  ];
  if (corners) {
    // Diagonal stands filling the corners. A stand's local +x points away from the pitch, so turn it to face
    // outwards along the diagonal; its length runs along local z, centred on the anchor.
    [[1, -1], [1, 1], [-1, 1], [-1, -1]].forEach(([sx, sz], i) => {
      stands.push({ key: `corner${i}`, rows: Math.round(baseRows * 0.8), len: 26, rotY: Math.atan2(-sz, sx), pos: [sx * (HALF_L + GAP + 3), 0, sz * (HALF_W + GAP + 3)], corner: true });
    });
  }

  const seatMat = keep(new THREE.MeshStandardMaterial({ color: shade(home.primary, 0.55), roughness: 0.9 }));
  const seatMatAlt = keep(new THREE.MeshStandardMaterial({ color: shade(home.secondary, 0.45), roughness: 0.9 }));
  const concrete = keep(new THREE.MeshStandardMaterial({ color: evening ? '#1f2937' : '#6b7280', roughness: 1 }));
  const roofMat = keep(new THREE.MeshStandardMaterial({ color: evening ? '#1e293b' : '#4b5563', roughness: 0.7, metalness: 0.1, side: THREE.DoubleSide })); // you mostly see the underside
  const fanSpots = []; // [x, y, z, stand]
  const totalSeats = stands.reduce((t, s) => t + s.rows * (s.len / SEAT_W), 0);
  const spacing = SEAT_W * Math.max(1, Math.sqrt(totalSeats * fill / MAX_FANS));

  stands.forEach((st) => {
    if (st.rows < 1) return;
    const g = new THREE.Group();
    g.rotation.y = st.rotY;
    if (st.corner) {
      // Centre the corner stand on its anchor: shift it half its length along the extrusion axis.
      g.position.set(st.pos[0], 0, st.pos[2]);
      g.translateZ(-st.len / 2);
    } else g.position.set(...st.pos);
    root.add(g);
    g.updateMatrixWorld(true);
    const tiers = tiersFor(st.rows);
    // Fans face the pitch: local -x of the stand, as a yaw for a plane whose front is +z.
    const facing = Math.atan2(-Math.cos(st.rotY), Math.sin(st.rotY));
    tiers.forEach((tier, ti) => {
      // ExtrudeGeometry: group 0 is the stepped end caps (concrete), group 1 the rows (seats).
      const mesh = new THREE.Mesh(keep(tierGeometry(tier, st.len)), [concrete, ti % 2 ? seatMatAlt : seatMat]);
      g.add(mesh);
      // Fans: one spot per seat (or per few seats in big grounds), on each row's step.
      const v3 = new THREE.Vector3();
      for (let r = 0; r < tier.rows; r += Math.max(1, Math.round(spacing / SEAT_W * 0.8))) {
        const d = tier.d0 + r * ROW_D + ROW_D * 0.55;
        const h = tier.h0 + (r + 1) * tier.rise;
        for (let s = spacing * 0.5; s < st.len; s += spacing) {
          v3.set(d, h, s).applyMatrix4(g.matrixWorld);
          fanSpots.push([v3.x, v3.y, v3.z, st.key, facing]);
        }
      }
    });
    // Back wall behind the top row, and a roof on bigger grounds (only over the back, so cameras see the pitch).
    const top = tiers[tiers.length - 1];
    const backD = top.d0 + top.rows * ROW_D;
    const topH = top.h0 + top.rows * top.rise;
    const wall = new THREE.Mesh(keep(new THREE.BoxGeometry(0.6, topH + 2.5, st.len)), concrete);
    wall.position.set(backD + 0.3, (topH + 2.5) / 2, st.len / 2);
    g.add(wall);
    if (!st.corner && capacity >= 12000 && (st.key === 'far' || capacity >= 20000)) {
      const roofDepth = Math.min(backD + 2, Math.max(10, backD * 0.75));
      const roof = new THREE.Mesh(keep(new THREE.BoxGeometry(roofDepth, 0.35, st.len)), roofMat);
      roof.position.set(backD - roofDepth / 2 + 1, topH + 6, st.len / 2);
      roof.rotation.z = -0.05;
      g.add(roof);
      for (let s = 4; s < st.len; s += 18) {
        const col = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.25, 0.25, topH + 6, 6)), concrete);
        col.position.set(backD + 0.6, (topH + 6) / 2, s);
        g.add(col);
      }
    }
    st.topH = topH; st.backD = backD;
  });

  // Ground outside the stands.
  const apron = new THREE.Mesh(keep(new THREE.PlaneGeometry(600, 600)), keep(new THREE.MeshStandardMaterial({ color: evening ? '#0b1220' : '#3f4a3f', roughness: 1 })));
  apron.rotation.x = -Math.PI / 2; apron.position.y = -0.05;
  root.add(apron);

  // Crowd: flat figures facing the pitch (body in clothing colours, head in a skin tone), two instanced meshes.
  // Filled to the attendance; the away fans sit in a block at the left end.
  const spots = fanSpots.filter((_, i) => rand01(i, 7) < fill).slice(0, MAX_FANS);
  const fanW = Math.min(0.62, spacing * 0.78);
  const bodyGeo = keep(new THREE.PlaneGeometry(fanW, 0.62));
  const headGeo = keep(new THREE.PlaneGeometry(fanW * 0.5, 0.26));
  const fanMat = keep(new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide }));
  const n = Math.max(1, spots.length);
  const bodies = new THREE.InstancedMesh(bodyGeo, fanMat, n);
  const heads = new THREE.InstancedMesh(headGeo, fanMat, n);
  bodies.count = spots.length; heads.count = spots.length;
  const neutral = ['#1f2937', '#111827', '#374151', '#4b5563', '#1e293b', '#0f172a', '#e5e7eb', '#9ca3af', '#78350f', '#1e3a8a'];
  const skins = ['#f1c7a5', '#e0ac85', '#c68a5f', '#9b6a43', '#6f4a2e'];
  const side = new Uint8Array(spots.length); // 0 home, 1 away
  const baseY = new Float32Array(spots.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const p3 = new THREE.Vector3();
  const col = new THREE.Color();
  const awayBlock = 0.35; // share of the left end given to away fans
  const fanDim = evening ? 0.75 : 0.95;
  const place = (i, lift) => {
    const [x, , z, , yaw] = spots[i];
    q.setFromAxisAngle(up, yaw);
    p3.set(x, baseY[i] + lift, z);
    m4.compose(p3, q, one); bodies.setMatrixAt(i, m4);
    p3.y += 0.44;
    m4.compose(p3, q, one); heads.setMatrixAt(i, m4);
  };
  spots.forEach(([, y, z, key], i) => {
    const r = rand01(i, 3);
    const isAway = key === 'left' && z > endLen / 2 - endLen * awayBlock;
    side[i] = isAway ? 1 : 0;
    const kit = isAway ? away : home;
    col.set(r < 0.3 ? kit.primary : r < 0.4 ? kit.secondary : neutral[Math.floor(rand01(i, 5) * neutral.length)]).multiplyScalar(fanDim * (0.85 + rand01(i, 6) * 0.2));
    bodies.setColorAt(i, col);
    col.set(skins[Math.floor(rand01(i, 8) * skins.length)]).multiplyScalar(fanDim);
    heads.setColorAt(i, col);
    baseY[i] = y + 0.36;
    place(i, 0);
  });
  [bodies, heads].forEach((im) => { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; root.add(im); });

  // Floodlights: four pylons behind the corners (lit in the evening).
  const pylonH = Math.max(28, Math.min(55, 22 + Math.sqrt(capacity) * 0.12));
  const glowMat = keep(new THREE.MeshBasicMaterial({ map: keep(glowTexture()), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: evening ? 1 : 0 }));
  const glowGeo = keep(new THREE.PlaneGeometry(16, 16));
  const glows = [];
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sz]) => {
    const px = sx * (HALF_L + GAP + 14); const pz = sz * (HALF_W + GAP + 14);
    const mast = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.5, 0.9, pylonH, 8)), concrete);
    mast.position.set(px, pylonH / 2, pz);
    root.add(mast);
    const head = new THREE.Mesh(keep(new THREE.BoxGeometry(6, 4, 1)), keep(new THREE.MeshStandardMaterial({ color: '#e5e7eb', emissive: evening ? '#fffbe6' : '#000000', emissiveIntensity: evening ? 1.2 : 0 })));
    head.position.set(px, pylonH + 1.5, pz);
    head.lookAt(0, 0, 0);
    root.add(head);
    if (evening) {
      const glow = new THREE.Mesh(glowGeo, glowMat);
      glow.position.copy(head.position);
      glow.renderOrder = 5;
      root.add(glow);
      glows.push(glow);
    }
  });

  // Weather particles in a box that follows the camera's view of the pitch.
  let weatherObj = null;
  const N = weather === 'rain' ? 3000 : weather === 'snow' ? 2600 : 0;
  const box = { w: 120, h: 45, d: 90 };
  let pos = null;
  if (N) {
    pos = new Float32Array(N * (weather === 'rain' ? 6 : 3));
    for (let i = 0; i < N; i += 1) {
      const x = (rand01(i, 11) - 0.5) * box.w; const y = rand01(i, 12) * box.h; const z = (rand01(i, 13) - 0.5) * box.d;
      if (weather === 'rain') pos.set([x, y, z, x + 0.15, y + 1.1, z + 0.05], i * 6);
      else pos.set([x, y, z], i * 3);
    }
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    weatherObj = weather === 'rain'
      ? new THREE.LineSegments(geo, keep(new THREE.LineBasicMaterial({ color: '#c7d2fe', transparent: true, opacity: 0.35, depthWrite: false })))
      : new THREE.Points(geo, keep(new THREE.PointsMaterial({ color: '#ffffff', size: 0.28, transparent: true, opacity: 0.9, depthWrite: false })));
    weatherObj.frustumCulled = false;
    root.add(weatherObj);
  }

  let clock = 0;
  let cheering = false;
  const update = (real, cheerSide, camera, centre) => {
    clock += real;
    glows.forEach((gl) => gl.lookAt(camera.position));
    // Fans of the scoring side jump while the goal is celebrated.
    if (cheerSide !== null && cheerSide !== undefined) {
      cheering = true;
      const want = cheerSide === 'home' ? 0 : 1;
      for (let i = 0; i < spots.length; i += 1) {
        if (side[i] === want) place(i, Math.max(0, Math.sin(clock * 9 + rand01(i, 9) * 6.28)) * 0.45);
      }
      bodies.instanceMatrix.needsUpdate = true; heads.instanceMatrix.needsUpdate = true;
    } else if (cheering) {
      cheering = false;
      for (let i = 0; i < spots.length; i += 1) place(i, 0);
      bodies.instanceMatrix.needsUpdate = true; heads.instanceMatrix.needsUpdate = true;
    }
    if (weatherObj && real > 0) {
      const fall = (weather === 'rain' ? 22 : 1.6) * real;
      const drift = weather === 'snow' ? Math.sin(clock * 0.7) * 0.4 * real : 0;
      const stride = weather === 'rain' ? 6 : 3;
      for (let i = 0; i < N; i += 1) {
        const o = i * stride;
        let y = pos[o + 1] - fall;
        let dx = drift + (weather === 'snow' ? Math.sin(clock + i) * 0.15 * real : 0);
        if (y < 0) { y += box.h; dx = 0; }
        pos[o] += dx; pos[o + 1] = y;
        if (stride === 6) { pos[o + 3] = pos[o] + 0.15; pos[o + 4] = y + 1.1; }
      }
      weatherObj.geometry.attributes.position.needsUpdate = true;
      weatherObj.position.set(centre.x, 0, centre.z * 0.5);
    }
  };
  return { update, root, info: { capacity, fill, fans: spots.length, rows: baseRows, evening, weather } };
}
