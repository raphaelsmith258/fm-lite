// 3.0: 3D graphics step 6 — weather and time of day effects on top of the stadium's sky, fog and light:
// the sun (low and golden at dusk), raindrops on the camera lens, splashes on the pitch, snow settling as the
// match goes on, drifting mist, and players' breath on cold nights. Visual only.
import * as THREE from 'three';

const rand = (i, s) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };

function softDot(size = 64, inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas'); c.width = size; c.height = size;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Patchy white cover for snow (alpha from soft blotches), tiled over the pitch. */
function snowTexture() {
  const W = 512; const H = 340;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  for (let i = 0; i < 1400; i += 1) {
    const x = rand(i, 1) * W; const y = rand(i, 2) * H; const r = 4 + rand(i, 3) * 22;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(255,255,255,${0.25 + rand(i, 4) * 0.4})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Soft cloudy mist sheet, tileable enough when scrolled slowly. */
function mistTexture() {
  const S = 256;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const g = c.getContext('2d');
  for (let i = 0; i < 90; i += 1) {
    const x = rand(i, 7) * S; const y = rand(i, 8) * S; const r = 20 + rand(i, 9) * 60;
    [0, S, -S].forEach((ox) => [0, S, -S].forEach((oy) => {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x + ox, y + oy, r, 0, Math.PI * 2); g.fill();
    }));
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Points that fade one by one (breath puffs). */
function puffMaterial(map) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map } },
    vertexShader: 'attribute float alpha; attribute float psize; varying float vA; void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = psize * (320.0 / -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D map; varying float vA; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vec3(0.94), t.a * vA * 0.8); }',
    transparent: true, depthWrite: false,
  });
}

/**
 * venue: { weather, time ('day' | 'dusk' | 'evening'), cold }. host: the 3D view's element (for the lens overlay).
 * Returns { update(real, ctx) } with ctx { camera, mode, figures (Map), minute, replay }.
 */
export function buildWeatherFx(scene, host, keep, { weather, time, cold, L, W, sunDir }) {
  const fx = {};
  const vtmp = new THREE.Vector3();

  // The sun: a glowing disc far away along the light direction (it sets behind the stands' roofs).
  if ((time === 'dusk' || time === 'day') && (weather === 'clear' || weather === 'cloudy')) {
    const sunTex = keep(softDot(128, time === 'dusk' ? 'rgba(255,236,200,1)' : 'rgba(255,255,240,1)', time === 'dusk' ? 'rgba(255,140,60,0)' : 'rgba(255,250,220,0)'));
    const mat = keep(new THREE.SpriteMaterial({ map: sunTex, fog: false, depthWrite: false, transparent: true, opacity: weather === 'cloudy' ? 0.35 : 1, blending: THREE.AdditiveBlending }));
    fx.sun = new THREE.Sprite(mat);
    const s = time === 'dusk' ? 70 : 45;
    fx.sun.scale.set(s, s, 1);
    fx.sunDir = sunDir.clone().normalize();
    scene.add(fx.sun);
  }

  // Rain: splashes on the grass near play, and drops on the lens.
  if (weather === 'rain') {
    const ring = keep(new THREE.RingGeometry(0.05, 0.11, 10)); ring.rotateX(-Math.PI / 2);
    const mat = keep(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const N = 90;
    fx.splash = new THREE.InstancedMesh(ring, mat, N);
    fx.splash.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
    fx.splashLife = Array.from({ length: N }, (_, i) => rand(i, 5) * 0.4);
    fx.splashPos = Array.from({ length: N }, () => new THREE.Vector3());
    fx.splash.frustumCulled = false;
    scene.add(fx.splash);

    const lens = document.createElement('canvas');
    lens.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1';
    host.appendChild(lens);
    fx.lens = lens;
    fx.drops = Array.from({ length: 26 }, (_, i) => ({ x: rand(i, 1), y: rand(i, 2), r: 2 + rand(i, 3) * 7, v: 0, life: rand(i, 4) * 8 }));
  }

  // Snow settles: a patchy white layer on the pitch that thickens as the match goes on.
  if (weather === 'snow') {
    const tex = keep(snowTexture());
    fx.snowMat = keep(new THREE.MeshStandardMaterial({ color: '#ffffff', map: tex, transparent: true, opacity: 0.32, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    const plane = new THREE.Mesh(keep(new THREE.PlaneGeometry(L + 8, W + 8)), fx.snowMat);
    plane.rotation.x = -Math.PI / 2; plane.position.y = 0.012; plane.receiveShadow = true;
    scene.add(plane);
  }

  // Mist: slow-drifting sheets just above the grass.
  if (weather === 'fog') {
    const tex = keep(mistTexture());
    fx.mist = [1.2, 2.6, 4.4].map((y, i) => {
      const t = tex.clone(); keep(t); t.needsUpdate = true; t.repeat.set(2.5, 1.8); t.offset.set(i * 0.3, i * 0.17);
      const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(L + 40, W + 40)), keep(new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.55 - i * 0.12, depthWrite: false, color: time === 'evening' ? '#9aa5b5' : '#ffffff' })));
      m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = 3;
      scene.add(m);
      return { m, t, speed: 0.004 + i * 0.002 };
    });
  }

  // Breath on cold nights: each player puffs every second or so.
  if (cold) {
    const N = 160;
    const geo = keep(new THREE.BufferGeometry());
    fx.puffPos = new Float32Array(N * 3); fx.puffA = new Float32Array(N); fx.puffS = new Float32Array(N);
    geo.setAttribute('position', new THREE.BufferAttribute(fx.puffPos, 3));
    geo.setAttribute('alpha', new THREE.BufferAttribute(fx.puffA, 1));
    geo.setAttribute('psize', new THREE.BufferAttribute(fx.puffS, 1));
    fx.puffs = new THREE.Points(geo, keep(puffMaterial(keep(softDot(64)))));
    fx.puffs.frustumCulled = false;
    fx.puffLife = new Float32Array(N); fx.puffVel = new Float32Array(N * 3); fx.puffNext = 0;
    fx.breathT = new Map();
    scene.add(fx.puffs);
  }

  const update = (real, ctx) => {
    const { camera } = ctx;
    if (fx.sun) fx.sun.position.copy(camera.position).addScaledVector(fx.sunDir, 380);

    if (fx.splash) {
      const col = new THREE.Color(); const m4 = new THREE.Matrix4();
      const cx = ctx.centre ? ctx.centre.x : 0; const cz = ctx.centre ? ctx.centre.z : 0;
      for (let i = 0; i < fx.splashLife.length; i += 1) {
        fx.splashLife[i] += real;
        if (fx.splashLife[i] > 0.4) {
          fx.splashLife[i] = 0;
          fx.splashPos[i].set(Math.max(-L / 2, Math.min(L / 2, cx + (Math.random() - 0.5) * 60)), 0.02, Math.max(-W / 2, Math.min(W / 2, cz + (Math.random() - 0.5) * 40)));
        }
        const k = fx.splashLife[i] / 0.4;
        const s = 0.4 + k * 1.3;
        m4.makeScale(s, 1, s).setPosition(fx.splashPos[i]);
        fx.splash.setMatrixAt(i, m4);
        fx.splash.setColorAt(i, col.setScalar((1 - k) * 0.18));
      }
      fx.splash.instanceMatrix.needsUpdate = true; fx.splash.instanceColor.needsUpdate = true;
    }

    if (fx.lens) {
      const c = fx.lens;
      const w = host.clientWidth; const h = host.clientHeight;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const g = c.getContext('2d');
      g.clearRect(0, 0, w, h);
      // Low and close cameras get wetter; the high broadcast cameras only catch the odd drop.
      const heavy = ctx.mode === 'player' || ctx.mode === 'net' || ctx.mode === 'pitchside' || ctx.mode === 'close' || ctx.mode === 'goal';
      const count = heavy ? fx.drops.length : 7;
      for (let i = 0; i < count; i += 1) {
        const d = fx.drops[i];
        d.life -= real;
        if (d.life <= 0) { d.x = Math.random(); d.y = Math.random() * 0.8; d.r = 2 + Math.random() * 7; d.v = 0; d.life = 3 + Math.random() * 6; }
        if (d.r > 6) { d.v += real * 0.02; d.y += d.v * real * 3; } // big drops run down the lens
        const x = d.x * w; const y = d.y * h; const r = d.r * (w / 900);
        const a = Math.min(1, d.life);
        g.fillStyle = `rgba(200,215,230,${0.1 * a})`;
        g.beginPath(); g.ellipse(x, y, r, r * 1.1, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = `rgba(255,255,255,${0.32 * a})`; g.lineWidth = Math.max(1, r * 0.18);
        g.beginPath(); g.arc(x, y, r * 0.95, Math.PI * 0.15, Math.PI * 0.85); g.stroke(); // lit lower rim
        g.fillStyle = `rgba(255,255,255,${0.55 * a})`;
        g.beginPath(); g.arc(x - r * 0.35, y - r * 0.4, Math.max(0.8, r * 0.2), 0, Math.PI * 2); g.fill(); // highlight
        if (d.v > 0) { g.strokeStyle = `rgba(210,225,240,${0.12 * a})`; g.lineWidth = r * 0.8; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x, y - r - 40 * d.v * 20); g.stroke(); }
      }
    }

    if (fx.snowMat) {
      const want = 0.32 + 0.45 * Math.min(1, (ctx.minute || 0) / 90); // some already lying at kick-off
      fx.snowMat.opacity += (want - fx.snowMat.opacity) * Math.min(1, real);
    }

    if (fx.mist) fx.mist.forEach((s) => { s.t.offset.x += s.speed * real; s.t.offset.y += s.speed * 0.4 * real; });

    if (fx.puffs) {
      const N = fx.puffLife.length;
      if (real > 0 && ctx.figures) {
        ctx.figures.forEach((f, key) => {
          if (!f.root.visible) return;
          const t = (fx.breathT.get(key) || rand(key.length, key.charCodeAt(0)) * 1.4) - real;
          if (t > 0) { fx.breathT.set(key, t); return; }
          fx.breathT.set(key, 0.9 + Math.random() * 0.8 - Math.min(0.4, (f.speed || 0) * 0.05)); // faster when running
          f.head.getWorldPosition(vtmp);
          const i = fx.puffNext; fx.puffNext = (fx.puffNext + 1) % N;
          const yaw = f.root.rotation.y;
          fx.puffPos.set([vtmp.x + Math.sin(yaw) * 0.18, vtmp.y - 0.05, vtmp.z + Math.cos(yaw) * 0.18], i * 3);
          fx.puffVel.set([Math.sin(yaw) * 0.5, 0.25, Math.cos(yaw) * 0.5], i * 3);
          fx.puffLife[i] = 1;
        });
      }
      for (let i = 0; i < N; i += 1) {
        if (fx.puffLife[i] <= 0) { fx.puffA[i] = 0; continue; }
        fx.puffLife[i] -= real * 0.9;
        const o = i * 3;
        fx.puffPos[o] += fx.puffVel[o] * real; fx.puffPos[o + 1] += fx.puffVel[o + 1] * real; fx.puffPos[o + 2] += fx.puffVel[o + 2] * real;
        fx.puffVel[o] *= 0.96; fx.puffVel[o + 2] *= 0.96;
        const k = Math.max(0, fx.puffLife[i]);
        fx.puffA[i] = k * (1 - k) * 4 * 0.9;
        fx.puffS[i] = 0.3 + (1 - k) * 1.1;
      }
      const ga = fx.puffs.geometry.attributes;
      ga.position.needsUpdate = true; ga.alpha.needsUpdate = true; ga.psize.needsUpdate = true;
    }
  };
  const dispose = () => { if (fx.lens && fx.lens.parentNode) fx.lens.parentNode.removeChild(fx.lens); };
  return { update, dispose };
}
