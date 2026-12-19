// scene3d.js — Three.js stage for Z-Swarm: living environment (sky, ground, sun/moon), the Zcash pool,
// packet flights, camera director helpers, and the shared node logic. Each use case lives in its own
// module (scene_home.js, scene_warehouse.js, scene_greenhouse.js).
//
// API (same shape as the 2D fallback in index.html):
//   setScenario(name, state) · update(state) · packet(outboxRecord) · intentAck(rid, task)
//   auditFocus(rid, ok) · setAutoOrbit(on) · flyTo(view, sec) · focusNode(rid, view, sec) · overview(sec)
//   setDayNight(k) · project(rid) · resize() · advance(sec) · destroy()

import { C, makeKit } from '/scene_kit.js';
import { buildHome } from '/scene_home.js';
import { buildWarehouse } from '/scene_warehouse.js';
import { buildGreenhouse } from '/scene_greenhouse.js';

const BUILDERS = { home: buildHome, warehouse: buildWarehouse, greenhouse: buildGreenhouse };

export function createScene3D(THREE, container, { onGroundClick, describe, quality = 'high', autoLoop = true } = {}) {
  const K = makeKit(THREE);
  const { toWorld, toMap, mat, glow, cyl, at, glowSprite, glowTex, makeLabel, makeBadge, disposeTree } = K;
  const low = quality === 'low';

  // ------------------------------------------------------------------ renderer / scene
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !autoLoop });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = !low;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = 'gl';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xcfe8f7, 0.0045);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 1400);

  const hemi = new THREE.HemisphereLight(0xdff1ff, 0x6b7f5a, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
  sun.position.set(40, 70, 25);
  sun.castShadow = !low;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 220 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target);

  // ------------------------------------------------------------------ sky dome, stars, ground
  const skyCanvas = document.createElement('canvas'); skyCanvas.width = 8; skyCanvas.height = 512;
  const skyTex = new THREE.CanvasTexture(skyCanvas); skyTex.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 24), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10; scene.add(sky);
  const starGeo = new THREE.BufferGeometry(); const starPos = [];
  for (let i = 0; i < 900; i++) {
    const a = Math.random() * Math.PI * 2, e = Math.asin(0.08 + Math.random() * 0.92);
    starPos.push(Math.cos(a) * Math.cos(e) * 850, Math.sin(e) * 850, Math.sin(a) * Math.cos(e) * 850);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  scene.add(stars);
  const orb = glowSprite(0xfff1c4, 90, 0.9); scene.add(orb);           // sun / moon disc
  const orbCore = glowSprite(0xffffff, 30, 0.9); scene.add(orbCore);

  const groundMat = mat(0xffffff, { map: K.tex.grass(0x5f9e47, 120, 120), roughness: 1, metalness: 0 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true;
  scene.add(ground);

  const ENV = {
    day:     { sky: ['#3f8fd8', '#8cc4ee', '#e4f2fb', '#cfe3d2'], fog: 0.0042, hemi: [0xdff1ff, 0x6b7f5a, 1.15], sun: [0xfff4e0, 2.6], sunPos: [45, 70, 30], exposure: 0.95, stars: 0, orb: [0xfff1c4, 0.95], ground: 0xe4efd6 },
    sunny:   { sky: ['#2f7fd0', '#7fbdf0', '#eaf5fc', '#d6e7cf'], fog: 0.0040, hemi: [0xe8f6ff, 0x6f8a4f, 1.2], sun: [0xfff1d6, 2.8], sunPos: [-35, 75, 40], exposure: 0.95, stars: 0, orb: [0xfff1c4, 0.95], ground: 0xe8f3da },
    evening: { sky: ['#283a78', '#7d5d9e', '#f39a6b', '#d98a6a'], fog: 0.0050, hemi: [0xffd7b8, 0x3b3326, 0.72], sun: [0xffa860, 1.5], sunPos: [-70, 20, -25], exposure: 1.0, stars: 0.12, orb: [0xffb070, 1.0], ground: 0xb9ab8c },
    night:   { sky: ['#030713', '#0b1634', '#22325f', '#141c33'], fog: 0.0055, hemi: [0x7f96d4, 0x141824, 0.6], sun: [0xa9bfff, 0.75], sunPos: [30, 65, -35], exposure: 1.15, stars: 1, orb: [0xdfe8ff, 0.55], ground: 0x55657c },
  };
  let envA = ENV.day, envB = ENV.day, envK = 0, lastSkyKey = '';
  const lerpC = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);
  function applyEnv() {
    const A = envA, B = envB, k = envK;
    const skyCols = A.sky.map((c, i) => '#' + lerpC(c, B.sky[i], k).getHexString());
    const key = skyCols.join();
    if (key !== lastSkyKey) {
      lastSkyKey = key;
      const g = skyCanvas.getContext('2d');
      const gr = g.createLinearGradient(0, 0, 0, 512);
      gr.addColorStop(0, skyCols[0]); gr.addColorStop(0.3, skyCols[1]); gr.addColorStop(0.495, skyCols[2]); gr.addColorStop(0.52, skyCols[3]); gr.addColorStop(1, skyCols[3]);
      g.fillStyle = gr; g.fillRect(0, 0, 8, 512);
      skyTex.needsUpdate = true;
      scene.fog.color.set(skyCols[2]).lerp(new THREE.Color(skyCols[3]), 0.35);
    }
    scene.fog.density = A.fog + (B.fog - A.fog) * k;
    hemi.color.copy(lerpC(A.hemi[0], B.hemi[0], k)); hemi.groundColor.copy(lerpC(A.hemi[1], B.hemi[1], k)); hemi.intensity = A.hemi[2] + (B.hemi[2] - A.hemi[2]) * k;
    sun.color.copy(lerpC(A.sun[0], B.sun[0], k)); sun.intensity = A.sun[1] + (B.sun[1] - A.sun[1]) * k;
    const sp = new THREE.Vector3(...A.sunPos).lerp(new THREE.Vector3(...B.sunPos), k);
    sun.position.copy(sp);
    const dir = sp.clone().normalize();
    orb.position.copy(dir.clone().multiplyScalar(820)); orbCore.position.copy(orb.position);
    orb.material.color.copy(lerpC(A.orb[0], B.orb[0], k)); orb.material.opacity = (A.orb[1] + (B.orb[1] - A.orb[1]) * k) * 0.8;
    orbCore.material.opacity = orb.material.opacity;
    stars.material.opacity = A.stars + (B.stars - A.stars) * k;
    groundMat.color.copy(lerpC(A.ground, B.ground, k));
    renderer.toneMappingExposure = A.exposure + (B.exposure - A.exposure) * k;
    if (S && S.onDayNight) S.onDayNight(scenario === 'home' ? envK : 0);
  }
  function setEnv(a, b = a, k = 0) { envA = ENV[a]; envB = ENV[b]; envK = k; applyEnv(); }

  // ------------------------------------------------------------------ the Zcash shielded pool (Layer 2)
  const POOL = new THREE.Vector3(0, 17, 0);
  const pool = new THREE.Group(); pool.position.copy(POOL); scene.add(pool);
  const poolCore = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 1), mat(C.gold, { emissive: C.gold, emissiveIntensity: 0.75, metalness: 0.55, roughness: 0.25, flatShading: true }));
  pool.add(poolCore);
  const poolShell = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6, 1), new THREE.MeshBasicMaterial({ color: C.gold, wireframe: true, transparent: true, opacity: 0.35, fog: false }));
  pool.add(poolShell);
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.06, 8, 120), glow(C.gold, 0.9)); ringA.rotation.x = Math.PI / 2; pool.add(ringA);
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(4.3, 0.04, 8, 120), glow(C.cyan, 0.7)); pool.add(ringB);
  const poolGlow = glowSprite(C.gold, 11, 0.55); pool.add(poolGlow);
  const poolLabel = makeLabel('ZCASH · SHIELDED POOL', 'Layer 2 · 512 B memos · local adapter', '#f4b728', 1.0);
  poolLabel.sprite.position.set(0, 5.0, 0); pool.add(poolLabel.sprite);
  let poolFlash = 0; const poolFlashCol = new THREE.Color(C.gold);

  // ------------------------------------------------------------------ camera: orbit + director tweens
  const orbit = { theta: 0.5, phi: 0.85, radius: 46, vt: 0, vp: 0, auto: false, target: new THREE.Vector3(0, 1, 0) };
  let tween = null;
  const easeIO = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  function applyCamera(t) {
    let phi = orbit.phi, r = orbit.radius;
    if (orbit.auto && !tween) { phi += Math.sin(t * 0.21) * 0.04; r += Math.sin(t * 0.17) * 2.5; }
    const sp = Math.sin(phi);
    camera.position.set(orbit.target.x + r * sp * Math.sin(orbit.theta), orbit.target.y + r * Math.cos(phi), orbit.target.z + r * sp * Math.cos(orbit.theta));
    camera.lookAt(orbit.target);
  }
  function flyTo(view = {}, sec = 2.5) {
    const from = { theta: orbit.theta, phi: orbit.phi, radius: orbit.radius, target: orbit.target.clone() };
    let toTheta = view.theta ?? orbit.theta;
    while (toTheta - from.theta > Math.PI) toTheta -= Math.PI * 2;
    while (toTheta - from.theta < -Math.PI) toTheta += Math.PI * 2;
    const to = {
      theta: toTheta, phi: view.phi ?? orbit.phi, radius: view.radius ?? orbit.radius,
      target: view.target ? new THREE.Vector3(...view.target) : orbit.target.clone(),
    };
    if (sec <= 0) { Object.assign(orbit, { theta: to.theta, phi: to.phi, radius: to.radius }); orbit.target.copy(to.target); tween = null; return; }
    tween = { from, to, start: performance.now(), dur: sec };
  }
  function stepTween(dt) {
    if (!tween) return;
    const el = (performance.now() - tween.start) / 1000; const k = easeIO(Math.min(1, el / tween.dur));
    orbit.theta = tween.from.theta + (tween.to.theta - tween.from.theta) * k;
    orbit.phi = tween.from.phi + (tween.to.phi - tween.from.phi) * k;
    orbit.radius = tween.from.radius + (tween.to.radius - tween.from.radius) * k;
    orbit.target.lerpVectors(tween.from.target, tween.to.target, k);
    if (el >= tween.dur) tween = null;
  }

  const el = renderer.domElement;
  let drag = null;
  el.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: 0 }; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy));
    if (drag.moved > 5) { tween = null; orbit.vt = -dx * 0.0055; orbit.vp = -dy * 0.0045; orbit.theta += orbit.vt; orbit.phi += orbit.vp; }
  });
  el.addEventListener('pointerup', (e) => { if (drag && drag.moved <= 5) pick(e); drag = null; });
  el.addEventListener('wheel', (e) => { e.preventDefault(); tween = null; orbit.radius = Math.min(110, Math.max(8, orbit.radius * (1 + e.deltaY * 0.0011))); }, { passive: false });

  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function pick(e) {
    const rect = el.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(groundPlane, hit)) return;
    const m = toMap(hit);
    if (m.x < 0 || m.x > 100 || m.y < 0 || m.y > 100) return;
    spawnRing(new THREE.Vector3(hit.x, 0.06, hit.z), C.gold, 2.2, 0.6);
    onGroundClick && onGroundClick(m.x, m.y);
  }

  // ------------------------------------------------------------------ transient effects
  const fx = [];
  const scaled = [];   // sprites kept at a steady on-screen size
  function track(sprite, ref = 44) { sprite.userData.base = sprite.scale.clone(); sprite.userData.ref = ref; scaled.push(sprite); return sprite; }
  track(poolLabel.sprite, 40);
  function addFx(obj, update) { scene.add(obj); fx.push({ obj, update }); }
  function spawnRing(pos, color, maxScale = 5, dur = 1.2, delay = 0) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 64), glow(color, 0));
    m.rotation.x = -Math.PI / 2; m.position.copy(pos);
    let t = -delay;
    addFx(m, (dt) => {
      t += dt; if (t < 0) return true;
      const k = t / dur; if (k >= 1) return false;
      m.scale.setScalar(0.4 + k * maxScale); m.material.opacity = (1 - k) * 0.95;
      return true;
    });
  }
  function floatText(pos, title, sub, color = '#ef4444', dur = 3.2, scale = 0.9) {
    const l = makeLabel(title, sub, color, scale);
    l.sprite.position.copy(pos); track(l.sprite, 40);
    let t = 0;
    addFx(l.sprite, (dt) => {
      t += dt; const k = t / dur;
      l.sprite.position.y = pos.y + Math.min(1, k * 3) * 1.4;
      l.sprite.material.opacity = k < 0.8 ? 1 : Math.max(0, (1 - k) * 5);
      return k < 1;
    });
  }
  const ATTACKER = new THREE.Vector3(-34, 9, -30);
  function nodeAnchor(rid) {
    const n = nodes[rid];
    if (!n) return POOL.clone();
    return n.pos.clone().add(new THREE.Vector3(0, n.anchorY + (n.bob || 0), 0));
  }
  function spawnPacket(rec) {
    if (!S) return;
    const note = rec.note || '';
    const hostile = note === 'replay' || note === 'forged' || note === 'cover-up';
    const color = hostile ? C.red : rec.kind === 'COMMIT' ? C.cyan : C.gold;
    const text = note === 'replay' ? `REPLAY #${rec.seq}` : note === 'forged' ? 'FORGED COMMIT' : note === 'cover-up' ? 'COVER-UP COMMIT' : `${rec.kind} #${rec.seq}`;
    let hops;
    if (rec.kind === 'INTENT') hops = [note === 'replay' ? () => ATTACKER : () => S.gw, () => POOL, () => nodeAnchor(rec.segment)];
    else hops = [note === 'forged' ? () => ATTACKER : () => nodeAnchor(rec.segment), () => POOL];
    const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.5, 4, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
    head.add(glowSprite(color, 2.8, 0.95));
    const N = 22;
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
    const trail = new THREE.Points(trailGeo, new THREE.PointsMaterial({ map: glowTex, color, size: 0.8, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    const label = makeLabel(text, '512 B · sealed', K.css(color), 0.5); track(label.sprite, 40);
    const grp = new THREE.Group(); grp.add(head); grp.add(trail); grp.add(label.sprite);
    const legDur = hops.length === 3 ? 0.85 : 1.15;
    let t = 0, leg = 0, legStart = hops[0]();
    const hist = []; const p = new THREE.Vector3(); const prev = new THREE.Vector3();
    addFx(grp, (dt) => {
      t += dt / legDur;
      const a = leg === 0 ? legStart : hops[leg](), b = hops[leg + 1]();
      const k = Math.min(1, t), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const ctrl = a.clone().lerp(b, 0.5); ctrl.y += 2 + a.distanceTo(b) * 0.18;
      prev.copy(p);
      p.copy(a).multiplyScalar((1 - e) * (1 - e)).addScaledVector(ctrl, 2 * (1 - e) * e).addScaledVector(b, e * e);
      head.position.copy(p);
      if (prev.lengthSq() > 0) head.lookAt(prev); head.rotateX(Math.PI / 2);
      label.sprite.position.copy(p).add(new THREE.Vector3(0, 1.2, 0));
      hist.unshift(p.clone()); if (hist.length > N) hist.length = N;
      const arr = trailGeo.attributes.position.array;
      for (let i = 0; i < N; i++) { const q = hist[Math.min(i, hist.length - 1)]; arr[i * 3] = q.x; arr[i * 3 + 1] = q.y; arr[i * 3 + 2] = q.z; }
      trailGeo.attributes.position.needsUpdate = true;
      if (k >= 1) {
        if (b === POOL || hops[leg + 1]() === POOL) { poolFlash = 1; poolFlashCol.setHex(color); }
        leg += 1; t = 0;
        if (leg >= hops.length - 1) {
          if (hops[leg]() !== POOL) spawnRing(new THREE.Vector3(b.x, 0.06, b.z), color, 2.6, 0.9);
          else spawnPoolRing(color);
          return false;
        }
        legStart = b.clone();
      }
      return true;
    });
  }
  function spawnPoolRing(color) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(3, 0.08, 8, 80), glow(color, 0.9));
    m.position.copy(POOL); m.rotation.x = Math.PI / 2;
    let t = 0;
    addFx(m, (dt) => { t += dt; const k = t / 0.9; m.scale.setScalar(1 + k * 1.2); m.material.opacity = 0.9 * (1 - k); return k < 1; });
  }

  // ------------------------------------------------------------------ nodes (shared parts)
  let nodes = {};
  let world = null, scenario = null, S = null;
  let seenPulses = new Set(), seenEvents = new Set();

  function makeNodeBase(rid, r) {
    const group = new THREE.Group();
    const ringMat = glow(C.green, 0.9);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.38, 48), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; group.add(ring);
    const beamMat = glow(C.red, 0);
    group.add(at(cyl(0.8, 0.8, 30, beamMat, 24, true), 0, 15, 0));
    const keyMat = glow(C.cyan, 0);
    group.add(at(cyl(0.5, 0.5, 30, keyMat, 24, true), 0, 15, 0));
    const alarm = new THREE.PointLight(C.red, 0, 14, 2); alarm.position.y = 2.5; group.add(alarm);
    const lock = makeBadge(0.9); lock.set('SEALED', 'no key for this segment', '#94a3b8', 'lock'); group.add(lock.sprite);
    const label = makeLabel(rid, '', '#38bdf8', 0.82);
    group.add(label.sprite); track(label.sprite); track(lock.sprite);
    const pos = toWorld(r.x, r.y);
    group.position.copy(pos);
    world.add(group);
    return {
      rid, group, ring, ringMat, beamMat, keyMat, alarm, lock: lock.sprite, label,
      pos, target: pos.clone(), anchorY: 2.2, labelY: 4.4, bob: 0, tints: [], state: r,
      auditUntil: 0, auditOk: true, lockUntil: 0, heading: 0, yaw: 0, compact: false, animate: null,
    };
  }

  // ------------------------------------------------------------------ scenario switch
  const fadeWalls = [];
  const trees = [];
  function clearWorld() {
    for (let i = scaled.length - 1; i >= 0; i--) if (scaled[i] !== poolLabel.sprite) scaled.splice(i, 1);
    for (const f of fx) { scene.remove(f.obj); disposeTree(f.obj); }
    fx.length = 0;
    if (world) { scene.remove(world); disposeTree(world); }
    nodes = {}; fadeWalls.length = 0; trees.length = 0;
    seenPulses = new Set(); seenEvents = new Set();
    S = null;
  }

  function setScenario(name, state) {
    clearWorld();
    scenario = name;
    world = new THREE.Group(); scene.add(world);
    const ctx = { ...K, C, THREE, world, nodes, addFx, spawnRing, floatText, fadeWalls, trees, POOL, camera, track };
    S = BUILDERS[name](ctx);
    const robots = state ? state.robots : [];
    robots.forEach((r, i) => {
      const n = makeNodeBase(r.id, r);
      S.buildNode(n, r, i);
      n.label.sprite.position.y = n.labelY;
      n.lock.position.y = n.labelY + 1.5;
      nodes[r.id] = n;
    });
    if (S.gwLabel) {
      const gl = makeLabel(S.gwLabel[0], S.gwLabel[1], '#f4b728', 0.7);
      gl.sprite.position.copy(S.gw).add(new THREE.Vector3(0, S.gwLabelDy ?? 2.2, 0)); world.add(gl.sprite); track(gl.sprite);
    }
    POOL.set(...(S.pool ? S.pool.pos : [0, 17, 0])); pool.position.copy(POOL); pool.scale.setScalar(S.pool ? S.pool.scale : 1);
    // shadows: every opaque standard mesh casts and receives
    world.traverse((o) => {
      if (o.isMesh && o.material && o.material.isMeshStandardMaterial && !o.material.transparent) { o.castShadow = !o.userData.noCast; o.receiveShadow = true; }
    });
    setEnv(S.env[0], S.env[1] || S.env[0], S.env[2] || 0);
    flyTo(S.camera, 0);
  }

  // ------------------------------------------------------------------ state update
  let latest = null;
  function update(state) {
    latest = state;
    if (!world || !S) return;
    for (const r of state.robots) {
      const n = nodes[r.id]; if (!n) continue;
      n.state = r;
      n.tampered = !!(state.tampered && state.tampered[r.id]);
      n.target.copy(toWorld(r.x, r.y));
      const d = describe ? describe(r, state.scenario) : { title: r.id, sub: r.status };
      const accent = n.tampered ? '#ef4444' : ['EXECUTING', 'PICKING', 'DROPPING', 'SCANNING'].includes(r.status) ? '#f4b728' : '#38bdf8';
      n.label.set(d.title, n.tampered ? (state.attack[r.id] === 'coverup' ? 'COVER-UP · history rewritten' : 'TAMPERED · journal ≠ chain') : d.sub, accent);
    }
    S.sync && S.sync(state);
    for (const p of state.pulses || []) {
      const k = p.robot_id + ':' + p.born;
      if (seenPulses.has(k)) continue;
      seenPulses.add(k);
      const v = toWorld(p.to_x, p.to_y, 0.06);
      spawnRing(v, C.cyan, 3.2, 1.1);
    }
    for (const e of state.events || []) {
      if (seenEvents.has(e.id)) continue;
      seenEvents.add(e.id);
      if (e.type === 'reject') {
        const a = nodeAnchor(e.rid);
        spawnRing(new THREE.Vector3(a.x, 0.06, a.z), C.red, 4.5, 1.2); spawnRing(new THREE.Vector3(a.x, 0.06, a.z), C.red, 4.5, 1.2, 0.3);
        floatText(a.clone().add(new THREE.Vector3(0, 3.2, 0)), e.reason === 'REPLAY' ? 'REPLAY REJECTED' : 'BAD SIGNATURE', e.reason === 'REPLAY' ? `seq ${e.seq} ≤ last ${e.last} · nothing moved` : 'not signed by the gateway', '#ef4444', 4.2);
      } else if (e.type === 'forge') {
        floatText(POOL.clone().add(new THREE.Vector3(0, -3.5, 0)), 'FORGED COMMIT', 'bad signature · ignored by audit', '#ef4444', 4.2);
      }
      S.onEvent && S.onEvent(e);
    }
    if (seenPulses.size > 200) seenPulses = new Set([...seenPulses].slice(-50));
  }

  function intentAck(rid, task) { S && S.ack && S.ack(rid, task); }

  function auditFocus(rid, ok) {
    const now = performance.now() / 1000;
    for (const id in nodes) {
      const n = nodes[id];
      if (id === rid) { n.auditUntil = now + 9; n.auditOk = ok; n.lockUntil = 0; }
      else { n.lockUntil = now + 9; n.auditUntil = 0; }
    }
  }

  // ------------------------------------------------------------------ frame loop
  const clock = new THREE.Clock();
  const colGreen = new THREE.Color(C.green), colGold = new THREE.Color(C.gold), colRed = new THREE.Color(C.red), colCyan = new THREE.Color(C.cyan);
  let simT = 0;
  const camDir = new THREE.Vector3();
  function step(dt) {
    simT += dt;
    const t = simT;
    const now = performance.now() / 1000;
    if (!drag) { orbit.theta += orbit.vt; orbit.phi += orbit.vp; orbit.vt *= 0.9; orbit.vp *= 0.9; }
    stepTween(dt);
    if (orbit.auto && !tween) orbit.theta += dt * 0.1;
    orbit.phi = Math.min(1.45, Math.max(0.18, orbit.phi));
    applyCamera(t);

    // pool
    poolCore.rotation.y += dt * 0.6; poolCore.rotation.x = Math.sin(t * 0.5) * 0.3;
    poolShell.rotation.y -= dt * 0.15;
    ringA.rotation.z += dt * 0.5; ringB.rotation.x = t * 0.6; ringB.rotation.y = t * 0.4;
    const pd = camera.position.distanceTo(POOL);
    pool.scale.setScalar((S && S.pool ? S.pool.scale : 1) * Math.max(0.3, Math.min(1, pd / 38)));
    poolFlash = Math.max(0, poolFlash - dt * 1.4);
    poolGlow.scale.setScalar(11 + poolFlash * 7 + Math.sin(t * 2) * 0.5);
    poolGlow.material.color.copy(colGold).lerp(poolFlashCol, poolFlash);
    poolCore.material.emissiveIntensity = 0.75 + poolFlash * 1.5;

    for (const id in nodes) {
      const n = nodes[id];
      const before = n.pos.clone();
      n.pos.lerp(n.target, 1 - Math.exp(-dt * 7));
      n.group.position.copy(n.pos);
      const v = n.pos.clone().sub(before);
      const moving = v.length() > dt * 0.4;
      if (moving) n.heading = Math.atan2(-v.z, v.x);
      if (n.animate) n.animate(dt, t, moving);
      const st = n.state || {};
      const busy = ['EXECUTING', 'PICKING', 'DROPPING', 'SCANNING', 'TO_SHELF', 'TO_PACK', 'TO_AISLE', 'MOVING'].includes(st.status);
      const col = n.tampered ? colRed : busy ? colGold : colGreen;
      n.ringMat.color.copy(col);
      n.ringMat.opacity = n.tampered ? 0.6 + Math.sin(t * 8) * 0.35 : 0.85;
      n.ring.scale.setScalar(busy ? 1 + Math.sin(t * 7) * 0.08 : 1);
      for (const m of n.tints) m.color.copy(col);
      const auditing = n.auditUntil > now;
      n.beamMat.opacity = n.tampered ? 0.12 + Math.abs(Math.sin(t * 4)) * 0.14 : 0;
      n.alarm.intensity = n.tampered ? 40 + Math.sin(t * 8) * 30 : 0;
      n.keyMat.color.copy(n.auditOk ? colCyan : colRed);
      n.keyMat.opacity = auditing ? Math.min(0.24, (n.auditUntil - now) * 0.1) * (0.8 + Math.sin(t * 5) * 0.2) : 0;
      n.lock.visible = n.lockUntil > now;
      if (n.compact) { n.beamMat.opacity = 0; n.keyMat.opacity = 0; n.lock.visible = false; n.ring.visible = false; n.alarm.intensity = n.tampered ? 18 + Math.sin(t * 8) * 10 : 0; }
    }
    S && S.animate && S.animate(dt, t, now);

    // dollhouse walls: fade the walls between the camera and the scene centre
    camDir.copy(camera.position);
    for (const w of fadeWalls) {
      const outside = (camDir.x - w.cx) * w.nx + (camDir.z - w.cz) * w.nz > 0;
      const want = outside ? (w.min ?? 0.12) : 1;
      w.o = (w.o ?? 1) + (want - (w.o ?? 1)) * Math.min(1, dt * 5);
      for (const m of w.mats) m.opacity = w.o;
    }
    for (const tr of trees) { const s = tr.userData.sway; s.rotation.z = Math.sin(t * 1.3 + tr.userData.ph) * 0.035; s.rotation.x = Math.cos(t * 1.1 + tr.userData.ph) * 0.025; }

    const wp = new THREE.Vector3();
    for (const s of scaled) {
      s.getWorldPosition(wp);
      const k = Math.max(0.42, Math.min(1.2, camera.position.distanceTo(wp) / s.userData.ref));
      s.scale.set(s.userData.base.x * k, s.userData.base.y * k, 1);
    }
    for (let i = fx.length - 1; i >= 0; i--) {
      if (!fx[i].update(dt)) { const o = fx[i].obj; o.traverse((c) => { const j = scaled.indexOf(c); if (j >= 0) scaled.splice(j, 1); }); scene.remove(o); disposeTree(o); fx.splice(i, 1); }
    }
  }
  function render() { renderer.render(scene, camera); }
  function frame() {
    const dt = Math.min(0.05, clock.getDelta());
    step(dt); render();
    raf = requestAnimationFrame(frame);
  }

  function resize() {
    const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(container);
  resize();
  setEnv('day');
  let raf = autoLoop ? requestAnimationFrame(frame) : 0;

  const viewOf = () => ({ theta: orbit.theta, phi: orbit.phi, radius: orbit.radius, target: orbit.target.toArray() });
  return {
    kind: '3d',
    setScenario,
    update,
    packet: spawnPacket,
    intentAck,
    auditFocus,
    setAutoOrbit(on) { orbit.auto = !!on; },
    get autoOrbit() { return orbit.auto; },
    flyTo,
    overview(sec = 2.5) { if (S) flyTo(S.camera, sec); },
    focusNode(rid, view = {}, sec = 2.5) {
      const n = nodes[rid]; if (!n) return;
      const p = (S.focus && S.focus[rid]) || n.pos.toArray();
      flyTo({ ...view, target: view.target || [p[0], (view.y ?? 1), p[2]] }, sec);
    },
    setDayNight(k) { if (scenario === 'home') { envA = ENV.evening; envB = ENV.night; envK = Math.max(0, Math.min(1, k)); applyEnv(); } },
    get dayNight() { return envK; },
    project(rid) {
      const a = rid === 'pool' ? POOL.clone() : nodeAnchor(rid);
      a.project(camera);
      const r = el.getBoundingClientRect();
      return { x: r.left + (a.x + 1) / 2 * r.width, y: r.top + (1 - a.y) / 2 * r.height, visible: a.z < 1 };
    },
    view: viewOf,
    resize,
    advance(sec, fps = 30) { const n = Math.max(1, Math.round(sec * fps)); for (let i = 0; i < n; i++) step(1 / fps); render(); },
    renderNow() { render(); },
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); clearWorld(); renderer.dispose(); renderer.domElement.remove(); },
    get latest() { return latest; },
  };
}
