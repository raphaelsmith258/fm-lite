// 2.60: 3D graphics step 2 — better player bodies, faces and kit detail.
// Shapes are lathed (round, then squashed front-to-back) so torsos taper from the shoulders to the waist and
// calves bulge. The face is a texture on the head (no extra meshes); the skin colour tints it.
import * as THREE from 'three';
import { shirtCanvas } from '../kits/KitArt.jsx';

const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

/** Body geometry shared by every figure. `keep` registers it for disposal. */
export function playerGeometries(keep, detail) {
  const seg = detail ? 14 : 10;
  // Torso, waist (y = -0.05) to collar (0.58): narrow waist, broad chest and shoulders, then the neck opening.
  const torso = lathe([
    [0.001, -0.06], [0.125, -0.05], [0.132, 0.04], [0.142, 0.16], [0.162, 0.28], [0.182, 0.38],
    [0.196, 0.45], [0.192, 0.5], [0.16, 0.55], [0.095, 0.585], [0.06, 0.59], [0.001, 0.59],
  ], seg);
  torso.scale(1, 1, 0.74);
  // Lower leg, knee (0) to ankle (-0.43): the calf bulges high and tapers to the ankle.
  const calf = lathe([
    [0.001, 0.03], [0.05, 0.02], [0.058, -0.05], [0.063, -0.13], [0.058, -0.21], [0.048, -0.3],
    [0.04, -0.39], [0.038, -0.43], [0.001, -0.44],
  ], detail ? 10 : 8);
  calf.scale(1, 1, 0.92);
  // Thigh: thicker at the hip.
  const thigh = lathe([
    [0.001, 0.02], [0.07, 0.0], [0.078, -0.08], [0.074, -0.2], [0.064, -0.34], [0.056, -0.42], [0.001, -0.45],
  ], detail ? 10 : 8);
  // Boot: a rounded shoe, toe forward.
  const boot = new THREE.CapsuleGeometry(0.046, 0.15, 3, detail ? 10 : 8);
  boot.rotateX(Math.PI / 2); boot.scale(1, 0.78, 1);
  // Trims in the kit's second colour.
  const collar = new THREE.TorusGeometry(0.068, 0.014, 6, seg); collar.rotateX(Math.PI / 2); collar.scale(1, 1, 0.85);
  const sockBand = new THREE.CylinderGeometry(0.06, 0.06, 0.035, detail ? 10 : 8, 1, true);
  const head = new THREE.SphereGeometry(0.105, detail ? 18 : 14, detail ? 14 : 12);
  head.scale(0.94, 1.06, 1); // a little taller than wide
  [torso, calf, thigh, boot, collar, sockBand, head].forEach(keep);
  return { torso, calf, thigh, boot, collar, sockBand, head };
}

let FACE = null;
/** One shared face texture (white base, darker features); the head material's skin colour tints it. */
export function faceTexture() {
  if (FACE) return FACE;
  const W = 256; const H = 128;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  const fx = W * 0.25; // the face looks along +z, which is u = 0.25 on a three.js sphere
  const shade = (x, y, rx, ry, a) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
    gr.addColorStop(0, `rgba(60,35,25,${a})`); gr.addColorStop(1, 'rgba(60,35,25,0)');
    g.save(); g.translate(x, y); g.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry)); g.translate(-x, -y);
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, Math.max(rx, ry), 0, Math.PI * 2); g.fill(); g.restore();
  };
  // Eye sockets, eyes, brows.
  [-1, 1].forEach((sd) => {
    const ex = fx + sd * 11;
    shade(ex, 60, 9, 6, 0.35);
    g.fillStyle = 'rgba(25,15,10,0.9)'; g.beginPath(); g.ellipse(ex, 61, 3.4, 2.2, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(30,18,12,0.85)'; g.lineWidth = 2.6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(ex - 6, 54 - sd * 0.5); g.quadraticCurveTo(ex, 50.5, ex + 6, 54 + sd * 0.5); g.stroke();
  });
  // Nose shadow, mouth, chin, cheeks.
  shade(fx, 72, 4, 7, 0.32);
  g.strokeStyle = 'rgba(70,30,25,0.7)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(fx - 6, 84); g.quadraticCurveTo(fx, 86.5, fx + 6, 84); g.stroke();
  shade(fx, 94, 7, 3, 0.18);
  shade(fx - 15, 76, 6, 8, 0.1); shade(fx + 15, 76, 6, 8, 0.1);
  // Ears, at the sides (u = 0 and 0.5).
  [0, W * 0.5, W].forEach((x) => shade(x, 64, 5, 9, 0.3));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  FACE = tex;
  return tex;
}

/**
 * The shirt as it wraps the torso: the kit pattern, side panels and hem in the second colour, a plain club
 * badge on the left chest (a generic shield, never a real crest), and soft fabric shading.
 * On the lathed torso u = 0 is the chest, 0.25 the player's left side, 0.5 the back; v runs waist (bottom) to collar (top).
 */
export function torsoCanvas(kit, detail) {
  const S = detail ? 256 : 128;
  const patterned = kit.pattern && kit.pattern !== 'plain' && kit.alt;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  if (patterned) g.drawImage(shirtCanvas(kit, S), 0, 0); else { g.fillStyle = kit.primary; g.fillRect(0, 0, S, S); }
  const trim = kit.secondary || '#ffffff';
  g.fillStyle = trim; g.globalAlpha = 0.9;
  [0.25, 0.75].forEach((u) => g.fillRect(u * S - S * 0.012, S * 0.18, S * 0.024, S * 0.82)); // side panels
  g.fillRect(0, S * 0.965, S, S * 0.035); // hem
  g.globalAlpha = 1;
  // Badge on the left chest: a small plain shield.
  const bx = S * 0.065; const by = S * 0.3; const bw = S * 0.026;
  g.fillStyle = trim;
  g.beginPath(); g.moveTo(bx - bw, by - bw); g.lineTo(bx + bw, by - bw); g.lineTo(bx + bw, by + bw * 0.4);
  g.quadraticCurveTo(bx, by + bw * 1.6, bx - bw, by + bw * 0.4); g.closePath(); g.fill();
  // Fabric: a touch darker towards the waist and on the flanks, a few soft creases.
  const vg = g.createLinearGradient(0, 0, 0, S);
  vg.addColorStop(0, 'rgba(255,255,255,0.06)'); vg.addColorStop(0.55, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.18)');
  g.fillStyle = vg; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(0,0,0,0.07)'; g.lineWidth = S / 90;
  for (let i = 0; i < 7; i += 1) {
    const x = ((i * 0.137 + 0.03) % 1) * S; const y = S * (0.55 + (i % 3) * 0.12);
    g.beginPath(); g.moveTo(x - S * 0.05, y); g.quadraticCurveTo(x, y - S * 0.03, x + S * 0.05, y + S * 0.01); g.stroke();
  }
  return c;
}
