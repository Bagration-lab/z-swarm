// scene_home.js — Smart Home: a lived-in house at dusk/night with real IoT actuators.
// Rooms = segments (one viewing key each): R-1 Living Room · R-2 Front Door · R-3 Bedroom · R-4 Kitchen.
// Devices: room lights, TV, curtains, bedroom window, robot vacuum, smart lock + porch light, kitchen hood.

export function buildHome(K) {
  const { THREE, world, C, mat, glow, box, cyl, at, lineSegs, glowSprite, makeBadge, floorText, tex, nodes, addFx, spawnRing, track } = K;
  const S = 18, H = 2.4, T = 0.3;
  const NAMES = { 'R-1': 'LIVING ROOM', 'R-2': 'ENTRY', 'R-3': 'BEDROOM', 'R-4': 'KITCHEN' };
  const HUB_Y = { 'R-1': 0.46, 'R-2': 0.84, 'R-3': 0.5, 'R-4': 0.98 };
  const LIGHT_POS = { 'R-1': [-10, 2.6, -10.5], 'R-2': [10, 2.6, -11.5], 'R-3': [-12, 2.5, 10], 'R-4': [10, 2.6, 10] };
  const LIGHT_COL = { 'R-1': 0xffc58a, 'R-2': 0xffd6a0, 'R-3': 0xffad66, 'R-4': 0xfff0d8 };
  const rooms = {}, curtains = {};
  let frontDoor = null, hood = null, tv = null, sash = null, vac = null;
  const screens = [], nightGlows = [];

  const wallMat = mat(0xefe9de, { roughness: 0.92, metalness: 0 });
  const trimMat = mat(0x8a7357, { roughness: 0.7, metalness: 0.05 });
  const frameMat = mat(0xf7f4ee, { roughness: 0.55, metalness: 0 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9cc3e6, transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide });
  const wood = (c) => mat(c, { roughness: 0.78, metalness: 0.02 });
  const fabric = (c) => mat(c, { roughness: 0.96, metalness: 0 });
  const metal = (c, r = 0.3) => mat(c, { roughness: r, metalness: 0.85 });
  const plane = (w, d, m, x, y, z) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); p.rotation.x = -Math.PI / 2; p.position.set(x, y, z); world.add(p); return p; };
  const add = (obj, x, y, z) => { world.add(at(obj, x, y, z)); return obj; };

  // ================================================================ garden, street, car
  plane(200, 9, mat(0xffffff, { map: tex.asphalt(24, 1), roughness: 0.95, metalness: 0 }), 0, 0.006, -33);
  for (let x = -96; x < 100; x += 6) plane(2.6, 0.18, mat(0xf3f4f6, { roughness: 0.8 }), x, 0.012, -33);
  plane(200, 2.4, mat(0xffffff, { map: tex.tile(0xbab3a6, 2, 80, 1), roughness: 0.95, metalness: 0 }), 0, 0.009, -27.6);
  plane(3.2, 9.4, mat(0xffffff, { map: tex.tile(0x9a948a, 2, 1, 3), roughness: 0.95, metalness: 0 }), 10, 0.01, -22.4);   // front path
  plane(6.5, 8, mat(0xffffff, { map: tex.tile(0x8d8a84, 3, 2, 3), roughness: 0.95, metalness: 0 }), -10, 0.008, -22.6);   // driveway
  plane(10, 6, mat(0xffffff, { map: tex.parquet(0x9b7148, 2, 1), roughness: 0.85, metalness: 0 }), -10, 0.01, 22);        // back terrace
  // hedges with a gap for the path and the driveway
  const hedgeMat = mat(0x3f7f34, { roughness: 0.95, metalness: 0, flatShading: true });
  const hedge = (x0, z0, x1, z1) => { const len = Math.hypot(x1 - x0, z1 - z0); const m = box(x1 === x0 ? 1.1 : len, 1.1, z1 === z0 ? 1.1 : len, hedgeMat); m.position.set((x0 + x1) / 2, 0.55, (z0 + z1) / 2); world.add(m); };
  hedge(-24, 25.5, 24, 25.5); hedge(-24.5, -25.5, -24.5, 25.5); hedge(24.5, -25.5, 24.5, 25.5);
  hedge(-24, -25.5, -13.6, -25.5); hedge(-6.4, -25.5, 8, -25.5); hedge(12, -25.5, 24, -25.5);
  // car on the driveway
  const car = new THREE.Group(); car.position.set(-10, 0, -23.2); world.add(car);
  car.add(at(box(2.0, 0.75, 4.4, mat(0x2563eb, { metalness: 0.6, roughness: 0.3 })), 0, 0.68, 0));
  car.add(at(box(1.8, 0.62, 2.3, mat(0x1e3a8a, { metalness: 0.5, roughness: 0.2 })), 0, 1.36, 0.2));
  car.add(at(box(1.82, 0.5, 2.0, new THREE.MeshStandardMaterial({ color: 0x9cc3e6, roughness: 0.05, metalness: 0.4 })), 0, 1.38, 0.2));
  for (const [x, z] of [[-0.95, -1.4], [0.95, -1.4], [-0.95, 1.45], [0.95, 1.45]]) { const w = cyl(0.36, 0.36, 0.3, mat(0x111827, { roughness: 0.9 }), 16); w.rotation.z = Math.PI / 2; car.add(at(w, x, 0.36, z)); }
  for (const x of [-0.65, 0.65]) { const hl = glowSprite(0xfff4d6, 1.0, 0.6); hl.position.set(x, 0.75, -2.25); car.add(hl); nightGlows.push({ m: hl.material, base: 0.15, max: 0.8 }); }
  // trees, bollards, street lamps
  const treeSpots = [[-30, 30], [-36, 12], [-33, -8], [33, 28], [37, 8], [32, -12], [-18, 33], [6, 34], [22, 36], [-45, -40], [-22, -42], [18, -41], [44, -38], [52, 20], [-52, 0], [0, 46], [-40, 44], [40, 46]];
  treeSpots.forEach(([x, z], i) => { const t = K.tree(i % 3 === 2 ? 'pine' : 'round', 1.6 + ((i * 37) % 10) / 10); t.position.set(x, 0, z); world.add(t); K.trees.push(t); });
  const bollard = (x, z) => {
    add(cyl(0.12, 0.14, 0.8, metal(0x374151, 0.5)), x, 0.4, z);
    const g = glowSprite(0xffd08a, 1.4, 0.3); g.position.set(x, 0.85, z); world.add(g); nightGlows.push({ m: g.material, base: 0.1, max: 0.9 });
  };
  for (const z of [-20, -23.5]) { bollard(8.0, z); bollard(12.0, z); }
  for (const x of [-30, 0, 30]) {
    add(cyl(0.1, 0.14, 5.5, metal(0x334155, 0.5)), x, 2.75, -29.2);
    add(box(0.25, 0.12, 1.4, metal(0x334155, 0.5)), x, 5.5, -29.8);
    const g = glowSprite(0xffe2b0, 4, 0.2); g.position.set(x, 5.3, -30.3); world.add(g); nightGlows.push({ m: g.material, base: 0.08, max: 0.85 });
    const l = new THREE.PointLight(0xffd59a, 0, 16, 1.6); l.position.set(x, 5.0, -30.3); world.add(l); nightGlows.push({ l, max: 22 });
  }

  // ================================================================ floors
  const floorMats = {
    'R-1': mat(0xffffff, { map: tex.parquet(0xb07a45), roughness: 0.7, metalness: 0 }),
    'R-2': mat(0xffffff, { map: tex.tile(0xb9ad99, 4, 4, 4), roughness: 0.85, metalness: 0 }),
    'R-3': mat(0xffffff, { map: tex.parquet(0x8e5c36), roughness: 0.75, metalness: 0 }),
    'R-4': mat(0xffffff, { map: tex.tile(0xe7e3db, 5, 5, 5), roughness: 0.6, metalness: 0 }),
  };
  add(box(2 * S + 0.6, 0.3, 2 * S + 0.6, mat(0xb8b2a7, { roughness: 0.95 })), 0, -0.14, 0);   // plinth
  ['R-1', 'R-2', 'R-3', 'R-4'].forEach((rid) => {
    const xs = rid === 'R-1' || rid === 'R-3' ? -1 : 1, zs = rid === 'R-1' || rid === 'R-2' ? -1 : 1;
    const c = new THREE.Vector3(xs * S / 2, 0, zs * S / 2);
    plane(17.7, 17.7, floorMats[rid], c.x, 0.012, c.z);
    world.add(at(floorText(NAMES[rid], 9, 1.0, '#2b2118', 0.32), c.x - xs * 4.0, 0.02, c.z - zs * 7.6));
    const rim = new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: 0, depthWrite: false });
    for (const [w, d, x, z] of [[17.9, 0.34, c.x, c.z - 8.95], [17.9, 0.34, c.x, c.z + 8.95], [0.34, 17.9, c.x - 8.95, c.z], [0.34, 17.9, c.x + 8.95, c.z]]) {
      add(box(w, 0.06, d, rim), x, H + 0.04, z);
      add(box(w === 0.34 ? 0.16 : w - 0.3, 0.03, d === 0.34 ? 0.16 : d - 0.3, rim), x + (w === 0.34 ? (x < c.x ? 0.3 : -0.3) : 0), 0.035, z + (d === 0.34 ? (z < c.z ? 0.3 : -0.3) : 0));
    }
    const wash = plane(17.6, 17.6, new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: 0, depthWrite: false }), c.x, 0.03, c.z);
    const dim = plane(17.7, 17.7, new THREE.MeshBasicMaterial({ color: 0x05070c, transparent: true, opacity: 0, depthWrite: false }), c.x, H + 0.08, c.z);
    const lockBadge = makeBadge(1.3); lockBadge.sprite.position.set(c.x, 3.4, c.z); world.add(lockBadge.sprite); track(lockBadge.sprite);
    lockBadge.set('SEALED', 'no key for this room', '#94a3b8', 'lock');
    const keyBadge = makeBadge(1.15); world.add(keyBadge.sprite); track(keyBadge.sprite);
    rooms[rid] = { outline: rim, wash: wash.material, dim: dim.material, lockBadge, keyBadge, lights: [], glows: [], emissive: [], state: { k: null, want: 0 } };
  });
  plane(8, 8, mat(0xffffff, { map: tex.tile(0x8f8a82, 4, 2, 2), roughness: 0.9, metalness: 0 }), 0, 0.016, 0);

  // ================================================================ walls with real openings
  function wallRun(axis, fixed, from, to, openings = []) {
    let cur = from; const pieces = [];
    for (const o of [...openings].sort((p, q) => p.c - q.c)) {
      const a = o.c - o.w / 2, b = o.c + o.w / 2;
      if (a > cur) pieces.push([cur, a, 0, H]);
      if (o.sill > 0) pieces.push([a, b, 0, o.sill]);
      if (o.head < H) pieces.push([a, b, o.head, H]);
      cur = b;
      if (o.sill > 0) windowFrame(axis, fixed, o);
    }
    if (cur < to) pieces.push([cur, to, 0, H]);
    for (const [a, b, y0, y1] of pieces) {
      const len = b - a, mid = (a + b) / 2, hh = y1 - y0;
      const m = axis === 'x' ? box(len, hh, T, wallMat) : box(T, hh, len, wallMat);
      if (axis === 'x') m.position.set(mid, y0 + hh / 2, fixed); else m.position.set(fixed, y0 + hh / 2, mid);
      world.add(m);
      if (y0 === 0) { const bb = axis === 'x' ? box(len, 0.14, T + 0.05, trimMat) : box(T + 0.05, 0.14, len, trimMat); bb.position.copy(m.position).setY(0.07); world.add(bb); }
    }
  }
  function windowFrame(axis, fixed, o) {
    const P = (u, y, w, h, d = T + 0.06) => { const m = axis === 'x' ? box(w, h, d, frameMat) : box(d, h, w, frameMat); if (axis === 'x') m.position.set(u, y, fixed); else m.position.set(fixed, y, u); world.add(m); };
    const a = o.c - o.w / 2, b = o.c + o.w / 2, ym = (o.sill + o.head) / 2, hh = o.head - o.sill;
    P(a + 0.04, ym, 0.08, hh); P(b - 0.04, ym, 0.08, hh); P(o.c, o.sill + 0.03, o.w, 0.1, T + 0.22); P(o.c, o.head - 0.04, o.w, 0.08);
    if (o.sash) {   // openable casement (axis 'z' only): hinged at z = a, swings outward (-x)
      const pivot = new THREE.Group(); pivot.position.set(fixed - T / 2 - 0.02, ym, a + 0.08); world.add(pivot);
      const sw = o.w - 0.16;
      const g = new THREE.Mesh(new THREE.PlaneGeometry(sw, hh - 0.16), glassMat); g.rotation.y = Math.PI / 2; g.position.set(0, 0, sw / 2); pivot.add(g);
      for (const [y, h2, zc, w2] of [[(hh - 0.16) / 2, 0.06, sw / 2, sw], [-(hh - 0.16) / 2, 0.06, sw / 2, sw], [0, hh - 0.16, 0.03, 0.06], [0, hh - 0.16, sw - 0.03, 0.06]]) pivot.add(at(box(0.06, h2, w2, frameMat), 0, y, zc));
      pivot.add(at(box(0.05, 0.05, 0.22, metal(0xd4af37, 0.2)), 0.05, 0, sw - 0.2));
      const BN = 40, bpos = new Float32Array(BN * 3), bph = [];
      for (let k = 0; k < BN; k++) bph.push({ u: Math.random(), y: o.sill + Math.random() * hh, z: a + Math.random() * o.w });
      const bgeo = new THREE.BufferGeometry(); bgeo.setAttribute('position', new THREE.Float32BufferAttribute(bpos, 3));
      const breeze = new THREE.Points(bgeo, new THREE.PointsMaterial({ map: K.glowTex, color: 0xcfeaff, size: 0.28, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      world.add(breeze);
      sash = { pivot, breeze, bgeo, bph, x0: fixed, k: null, want: 0 };
      return;
    }
    for (let k = 1; k < Math.round(o.w / 1.8); k++) P(a + (o.w * k) / Math.round(o.w / 1.8), ym, 0.05, hh, 0.1);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(o.w, hh), glassMat);
    if (axis === 'x') g.position.set(o.c, ym, fixed); else { g.position.set(fixed, ym, o.c); g.rotation.y = Math.PI / 2; }
    world.add(g);
  }
  const E = S + T / 2;
  wallRun('x', -S, -E, E, [{ c: -10, w: 7, sill: 0.3, head: 2.15 }, { c: 10, w: 3.2, sill: 0, head: 2.2 }]);   // north: panorama + front door
  wallRun('x', S, -E, E, [{ c: 12, w: 3.6, sill: 0.95, head: 2.1 }, { c: -10, w: 3.0, sill: 0, head: 2.2 }]);  // south: kitchen window + terrace door
  wallRun('z', -S, -S + T / 2, S - T / 2, [{ c: 4, w: 3.2, sill: 0.75, head: 2.1, sash: true }]);           // west: bedroom window (opens)
  wallRun('z', S, -S + T / 2, S - T / 2);
  wallRun('z', 0, -S + T / 2, -4); wallRun('z', 0, 4, S - T / 2);
  wallRun('x', 0, -S + T / 2, -4); wallRun('x', 0, 4, S - T / 2);

  // ================================================================ lights & fixtures
  function mainLight(rid, max = 34, dist = 15) {
    const [x, y, z] = LIGHT_POS[rid];
    const l = new THREE.PointLight(LIGHT_COL[rid], 0, dist, 1.4); l.position.set(x, y, z); world.add(l);
    rooms[rid].lights.push({ l, max });
  }
  function lampGlow(rid, x, y, z, size = 2.6, max = 0.85, color = 0xffb547) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), mat(0xfff1d6, { emissive: 0xffc67a, emissiveIntensity: 0 }));
    bulb.position.set(x, y, z); world.add(bulb); rooms[rid].emissive.push({ m: bulb.material, max: 2.5 });
    const g = glowSprite(color, size, 0); g.position.set(x, y, z); world.add(g); rooms[rid].glows.push({ m: g.material, max });
  }
  function smallLight(rid, x, y, z, max = 7, dist = 6) {
    const l = new THREE.PointLight(0xffb36b, 0, dist, 1.6); l.position.set(x, y, z); world.add(l); rooms[rid].lights.push({ l, max });
  }
  function pendant(rid, x, z, shadeColor, y = 2.15) {
    world.add(lineSegs([[x, y + 0.2, z], [x, 3.2, z]], 0x2a2a2a, 0.9, false));
    const shade = cyl(0.12, 0.5, 0.36, mat(shadeColor, { roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide, emissive: 0xffb06a, emissiveIntensity: 0 }), 24, true);
    shade.position.set(x, y + 0.08, z); world.add(shade); rooms[rid].emissive.push({ m: shade.material, max: 0.35 });
    lampGlow(rid, x, y - 0.05, z, 3.2);
  }
  function makeCurtains(rid, px, pz, rotY, w, h, y0, color) {
    const g = new THREE.Group(); g.position.set(px, 0, pz); g.rotation.y = rotY; world.add(g);
    const zf = T / 2 + 0.14, hw = w / 2 + 0.25;
    const rod = cyl(0.035, 0.035, w + 0.9, metal(0xcbd5e1, 0.25)); rod.rotation.z = Math.PI / 2; rod.position.set(0, y0 + h + 0.08, zf); g.add(rod);
    const cm = mat(0xffffff, { map: tex.fold(color), roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    const L = box(hw, h, 0.06, cm), R = box(hw, h, 0.06, cm);
    for (const p of [L, R]) { p.position.set(0, y0 + h / 2, zf); g.add(p); }
    curtains[rid] = { L, R, hw, k: null, want: 0 };
  }

  // ================= R-1 · LIVING ROOM (x<0, z<0): TV, sofa, curtains, robot vacuum
  plane(6.6, 4.6, mat(0xffffff, { map: tex.rug('#3d4b63', '#c9b48a', '#9a6b4a'), roughness: 1, metalness: 0 }), -10, 0.022, -10);
  add(box(0.55, 0.5, 4.6, wood(0x3d2f24)), -17.45, 0.25, -10);
  add(box(0.08, 1.45, 3.3, metal(0x0b0f17, 0.4)), -17.42, 1.55, -10);
  const tvMat = new THREE.MeshBasicMaterial({ color: 0x06080c });
  const tvScreen = new THREE.Mesh(new THREE.PlaneGeometry(3.15, 1.33), tvMat);
  tvScreen.position.set(-17.37, 1.55, -10); tvScreen.rotation.y = Math.PI / 2; world.add(tvScreen);
  const tvGlow = glowSprite(0x4aa8ff, 5.2, 0); tvGlow.position.set(-16.6, 1.55, -10); world.add(tvGlow);
  const tvLight = new THREE.PointLight(0x5ab0ff, 0, 9, 1.6); tvLight.position.set(-16.2, 1.5, -10); world.add(tvLight);
  tv = { mat: tvMat, glow: tvGlow, light: tvLight, k: null, want: 0 };
  const sofa = fabric(0x6b7787), cush = fabric(0x8592a3);
  add(box(1.8, 0.42, 6.6, sofa), -3.9, 0.33, -10.3);
  add(box(0.45, 0.95, 6.6, sofa), -2.78, 0.62, -10.3);
  add(box(4.4, 0.42, 1.8, sofa), -6.0, 0.33, -6.1);
  add(box(5.9, 0.95, 0.45, sofa), -5.28, 0.62, -5.0);
  add(box(1.8, 0.62, 0.42, sofa), -3.9, 0.45, -13.8);
  add(box(0.42, 0.62, 1.8, sofa), -8.4, 0.45, -6.1);
  for (const z of [-12.5, -10.3, -8.1]) add(box(1.6, 0.14, 2.05, cush), -3.95, 0.61, z);
  add(box(2.2, 0.14, 1.6, cush), -6.9, 0.61, -6.1);
  for (const [x, z, col] of [[-3.2, -12.4, 0xd9a441], [-3.2, -9.0, 0xc4553b], [-6.6, -5.45, 0xe7dcc8]]) { const p = box(0.24, 0.55, 0.95, fabric(col)); p.position.set(x, 0.88, z); if (z > -6) p.rotation.y = Math.PI / 2; p.rotation.z = 0.12; world.add(p); }
  add(box(2.5, 0.08, 1.4, wood(0xc49a6c)), -10, 0.42, -10);
  for (const [dx, dz] of [[-1.1, -0.55], [1.1, -0.55], [-1.1, 0.55], [1.1, 0.55]]) add(box(0.08, 0.38, 0.08, wood(0x5a4127)), -10 + dx, 0.19, -10 + dz);
  add(box(0.5, 0.06, 0.36, fabric(0xc4553b)), -10.8, 0.49, -9.8);
  add(cyl(0.28, 0.32, 0.04, metal(0x1f2937)), -2.5, 0.02, -16.4);
  add(cyl(0.03, 0.03, 1.8, metal(0x9ca3af)), -2.5, 0.92, -16.4);
  const fl = cyl(0.3, 0.42, 0.45, mat(0xf1e3c6, { roughness: 0.9, side: THREE.DoubleSide, emissive: 0xffb06a, emissiveIntensity: 0 }), 24, true); fl.position.set(-2.5, 1.95, -16.4); world.add(fl);
  rooms['R-1'].emissive.push({ m: fl.material, max: 0.9 });
  lampGlow('R-1', -2.5, 1.85, -16.4, 3.0); smallLight('R-1', -2.5, 1.7, -16.0, 9, 7);
  pendant('R-1', -10, -10.5, 0x2b2f36);
  add(cyl(0.34, 0.26, 0.6, mat(0xd6cfc2, { roughness: 0.8 })), -17, 0.3, -17);
  for (const [dx, dy, dz] of [[0, 1.0, 0], [0.25, 1.3, 0.1], [-0.2, 1.25, -0.15], [0.05, 1.6, 0]]) add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), mat(0x3f8f4a, { flatShading: true, roughness: 0.8 })), -17 + dx, dy, -17 + dz);
  makeCurtains('R-1', -10, -S, 0, 7, 2.05, 0.12, 0xd9c6a6);
  mainLight('R-1', 36);
  // robot vacuum + dock (against the living-room side of the wall at z = 0)
  const DOCK = new THREE.Vector3(-15.5, 0, -1.0);
  add(box(0.6, 0.32, 0.22, mat(0x1f2937, { roughness: 0.4 })), DOCK.x, 0.16, DOCK.z + 0.6);
  const dockLed = new THREE.MeshBasicMaterial({ color: C.green }); add(box(0.2, 0.04, 0.02, dockLed), DOCK.x, 0.26, DOCK.z + 0.48);
  const vg = new THREE.Group(); vg.position.copy(DOCK); world.add(vg);
  vg.add(at(cyl(0.36, 0.36, 0.1, mat(0x2b2f36, { roughness: 0.35, metalness: 0.4 }), 32), 0, 0.07, 0));
  vg.add(at(cyl(0.3, 0.3, 0.02, mat(0x4b5563, { roughness: 0.3, metalness: 0.5 }), 32), 0, 0.13, 0));
  const vLed = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.015, 6, 40), new THREE.MeshBasicMaterial({ color: C.cyan })); vLed.rotation.x = Math.PI / 2; vLed.position.y = 0.125; vg.add(vLed);
  vg.add(at(cyl(0.06, 0.06, 0.05, mat(0x111827), 16), 0.18, 0.15, 0));
  const brush = new THREE.Group(); brush.position.set(0.24, 0.025, 0.24); vg.add(brush);
  for (let k = 0; k < 3; k++) { const b = box(0.22, 0.01, 0.02, mat(0x9ca3af)); b.rotation.y = (k * Math.PI * 2) / 3; b.position.set(Math.cos(k * 2.09) * 0.1, 0, -Math.sin(k * 2.09) * 0.1); brush.add(b); }
  const vGlow = glowSprite(C.cyan, 1.2, 0); vGlow.position.y = 0.2; vg.add(vGlow);
  const vpath = [[-15.5, -1.6], [-15.5, -16.2], [-13.5, -16.2], [-13.5, -2.6], [-11.5, -2.6], [-11.5, -16.2], [-9.4, -16.2], [-9.4, -2.6], [-15.5, -2.6], [-15.5, -1.0]].map(([x, z]) => new THREE.Vector3(x, 0, z));
  const vlen = vpath.slice(1).reduce((s, p, i) => s + p.distanceTo(vpath[i]), 0);
  vac = { g: vg, brush, led: vLed.material, glow: vGlow.material, dockLed, cleaning: false, u: 0, path: vpath, len: vlen, drop: 0 };

  // ================= R-2 · FRONT DOOR / ENTRY (x>0, z<0): smart lock, porch light
  for (const x of [10 - 1.6 - 0.06, 10 + 1.6 + 0.06]) add(box(0.12, 2.3, T + 0.12, frameMat), x, 1.15, -S);
  add(box(3.56, 0.14, T + 0.12, frameMat), 10, 2.27, -S);
  const pivot = new THREE.Group(); pivot.position.set(10 - 1.6, 0, -S); world.add(pivot);
  const leafMat = wood(0x6e4a2c);
  pivot.add(at(box(3.14, 2.18, 0.1, leafMat), 1.58, 1.09, 0));
  for (const y of [0.65, 1.6]) for (const dz of [-0.06, 0.06]) pivot.add(at(box(2.3, 0.7, 0.02, wood(0x5c3d24)), 1.5, y, dz));
  for (const dz of [-0.09, 0.09]) pivot.add(at(box(0.24, 0.04, 0.04, metal(0xd4af37, 0.2)), 2.82, 1.05, dz));
  pivot.add(at(box(0.13, 0.24, 0.05, metal(0x111827, 0.4)), 2.86, 1.3, 0.08));
  const ledMat = new THREE.MeshBasicMaterial({ color: C.gold });
  pivot.add(at(box(0.05, 0.05, 0.02, ledMat), 2.86, 1.36, 0.11));
  add(box(0.22, 0.34, 0.05, metal(0x111827, 0.4)), 12.25, 1.3, -S + T / 2 + 0.03);
  const kpLed = new THREE.MeshBasicMaterial({ color: C.gold }); add(box(0.16, 0.04, 0.02, kpLed), 12.25, 1.42, -S + T / 2 + 0.065);
  const ledGlow = glowSprite(C.gold, 0.9, 0.8); ledGlow.position.set(12.25, 1.42, -S + T / 2 + 0.15); world.add(ledGlow);
  frontDoor = { pivot, leafMat, ledMats: [ledMat, kpLed], ledGlow, k: null, want: 0 };
  plane(2.8, 1.3, fabric(0x4a3424), 10, 0.024, -16.5);
  plane(2.8, 1.2, fabric(0x8a6a3f), 10, 0.014, -19.0);
  add(cyl(0.95, 0.95, 0.06, wood(0x9b7148)), 10, 0.79, -10);
  add(cyl(0.12, 0.16, 0.76, wood(0x5a4127)), 10, 0.38, -10);
  add(cyl(0.45, 0.5, 0.05, wood(0x5a4127)), 10, 0.03, -10);
  add(cyl(0.13, 0.1, 0.42, mat(0xe8e2d6)), 10.55, 1.03, -10.25);
  for (const [dx, dz, col] of [[0, 0, 0xe85d75], [0.12, 0.08, 0xf4b728], [-0.1, 0.06, 0xffffff]]) add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), fabric(col)), 10.55 + dx, 1.35, -10.25 + dz);
  add(box(0.5, 0.82, 2.8, wood(0x6b4f2a)), 17.5, 0.41, -8.5);
  const mirror = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.1), metal(0xd8e2ee, 0.08)); mirror.position.set(17.82, 1.65, -8.5); mirror.rotation.y = -Math.PI / 2; world.add(mirror);
  add(box(0.06, 1.24, 1.84, frameMat), 17.84, 1.65, -8.5);
  add(cyl(0.12, 0.18, 0.35, metal(0x334155)), 17.5, 1.0, -7.6);
  const cl = cyl(0.14, 0.24, 0.26, mat(0xf1e3c6, { roughness: 0.9, side: THREE.DoubleSide, emissive: 0xffb06a, emissiveIntensity: 0 }), 20, true); cl.position.set(17.5, 1.32, -7.6); world.add(cl);
  rooms['R-2'].emissive.push({ m: cl.material, max: 0.9 });
  lampGlow('R-2', 17.5, 1.3, -7.6, 2.0);
  for (const x of [7.0, 13.2]) { add(box(0.26, 0.34, 0.12, metal(0x9ca3af)), x, 1.95, -S + T / 2 + 0.06); lampGlow('R-2', x, 1.95, -S + T / 2 + 0.2, 1.6); }
  // porch light (outside, same circuit as the entry)
  add(box(0.3, 0.42, 0.16, metal(0x1f2937, 0.4)), 12.4, 2.05, -S - T / 2 - 0.08);
  { const g = glowSprite(0xffcf8a, 2.4, 0.2); g.position.set(12.4, 2.0, -S - T / 2 - 0.25); world.add(g); nightGlows.push({ m: g.material, base: 0.15, max: 1.0 }); }
  const porch = new THREE.PointLight(0xffc98a, 0, 10, 1.4); porch.position.set(11.6, 2.0, -19.6); world.add(porch); nightGlows.push({ l: porch, max: 18 });
  add(box(0.6, 0.45, 2.6, wood(0x4a3520)), 0.62, 0.23, -14.5);
  for (const [z, col] of [[-15.4, 0x7c3aed], [-14.5, 0x0e7490], [-13.6, 0x9a3412]]) { add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), metal(0x9ca3af)), 0.2, 1.85, z); add(box(0.18, 0.9, 0.5, fabric(col)), 0.3, 1.35, z); }
  mainLight('R-2', 30, 14);

  // ================= R-3 · BEDROOM (x<0, z>0): bed, curtains, window that opens
  plane(5.8, 4.8, mat(0xffffff, { map: tex.rug('#5b4a6e', '#d8c7a8', '#8d6e9e'), roughness: 1, metalness: 0 }), -14.2, 0.022, 10);
  add(box(5.0, 0.35, 4.1, wood(0x4a3520)), -15.3, 0.28, 10);
  add(box(4.8, 0.3, 3.9, fabric(0xf1efe9)), -15.3, 0.6, 10);
  add(box(3.4, 0.14, 4.0, fabric(0x3f5f8f)), -14.35, 0.81, 10);
  add(box(0.4, 0.16, 4.02, fabric(0x9fb6d6)), -16.05, 0.82, 10);
  for (const z of [9.1, 10.9]) add(box(0.85, 0.24, 1.55, fabric(0xffffff)), -17.05, 0.88, z);
  add(box(0.2, 1.45, 4.5, fabric(0x8d7b68)), -17.78, 0.82, 10);
  for (const z of [7.1, 12.9]) {
    add(box(0.85, 0.6, 0.85, wood(0x6b4f2a)), -17.3, 0.3, z);
    add(cyl(0.08, 0.12, 0.28, metal(0xb08d57)), -17.3, 0.74, z);
    const sh = cyl(0.17, 0.26, 0.3, mat(0xf5deb3, { roughness: 0.9, side: THREE.DoubleSide, emissive: 0xff9a4a, emissiveIntensity: 0 }), 20, true); sh.position.set(-17.3, 1.02, z); world.add(sh);
    rooms['R-3'].emissive.push({ m: sh.material, max: 1.0 });
    lampGlow('R-3', -17.3, 0.98, z, 2.2, 0.9, 0xff9a4a); smallLight('R-3', -17.0, 1.0, z, 6, 5.5);
  }
  add(box(3.8, 2.2, 0.75, wood(0xa98a66)), -6, 1.1, 17.45);
  world.add(lineSegs([[-6, 0.15, 17.05], [-6, 2.1, 17.05]], 0x5a4127, 0.9, false));
  for (const x of [-6.2, -5.8]) add(box(0.04, 0.4, 0.05, metal(0xd4af37, 0.2)), x, 1.1, 17.05);
  add(cyl(0.55, 0.5, 0.48, fabric(0xc9a14a)), -10, 0.24, 10);
  makeCurtains('R-3', -S, 4, Math.PI / 2, 3.2, 1.55, 0.6, 0x6b5b95);
  pendant('R-3', -12, 10, 0x5b4a6e, 2.2);
  mainLight('R-3', 22, 13);

  // ================= R-4 · KITCHEN (x>0, z>0): counter, extractor hood, island, dining table
  add(box(1.25, 0.86, 11.5, wood(0x2f3a4a)), 17.2, 0.45, 8.25);
  add(box(1.38, 0.07, 11.6, mat(0xefede8, { roughness: 0.35 })), 17.15, 0.915, 8.25);
  add(box(0.82, 0.03, 1.1, metal(0x6b7280, 0.25)), 17.1, 0.95, 5.2);
  add(cyl(0.03, 0.03, 0.42, metal(0xd1d5db, 0.15)), 17.62, 1.15, 5.2);
  add(box(0.38, 0.03, 0.03, metal(0xd1d5db, 0.15)), 17.45, 1.35, 5.2);
  add(box(0.95, 0.02, 1.5, mat(0x05070b, { roughness: 0.2 })), 17.1, 0.96, 10.5);
  const burners = [];
  for (const [dx, dz] of [[-0.22, -0.38], [-0.22, 0.38], [0.22, -0.38], [0.22, 0.38]]) { const b = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.17, 24), glow(0xef4444, 0.06)); b.rotation.x = -Math.PI / 2; b.position.set(17.1 + dx, 0.975, 10.5 + dz); world.add(b); burners.push(b.material); }
  add(box(0.55, 0.6, 0.75, metal(0xb6bcc6, 0.25)), 17.55, 2.1, 10.5);
  add(box(1.15, 0.26, 1.6, metal(0xb6bcc6, 0.25)), 17.3, 1.72, 10.5);
  const hoodLight = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.4), glow(0xfff1c2, 0.05)); hoodLight.rotation.x = Math.PI / 2; hoodLight.position.set(17.3, 1.585, 10.5); world.add(hoodLight);
  const fan = new THREE.Group(); fan.position.set(16.71, 1.72, 10.5); world.add(fan);
  const fanRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 8, 28), glow(C.cyan, 0.15)); fanRing.rotation.y = Math.PI / 2; fan.add(fanRing);
  const blades = new THREE.Group(); fan.add(blades);
  for (let k = 0; k < 4; k++) { const bl = box(0.02, 0.32, 0.07, metal(0x374151)); bl.rotation.x = (k * Math.PI) / 4; blades.add(bl); }
  for (const [z0, z1] of [[2.6, 9.6], [11.4, 14]]) add(box(0.6, 0.7, z1 - z0, wood(0x2f3a4a)), 17.55, 1.95, (z0 + z1) / 2);
  add(box(1.1, 2.2, 1.3, metal(0xc7ccd4, 0.3)), 17.25, 1.1, 1.0);
  const STEAM = 60, steamPos = new Float32Array(STEAM * 3), steamPh = [];
  for (let k = 0; k < STEAM; k++) steamPh.push({ x: 17.1 + (Math.random() - 0.5) * 0.8, z: 10.5 + (Math.random() - 0.5) * 1.3, h: Math.random() });
  const steamGeo = new THREE.BufferGeometry(); steamGeo.setAttribute('position', new THREE.Float32BufferAttribute(steamPos, 3));
  const steam = new THREE.Points(steamGeo, new THREE.PointsMaterial({ map: K.glowTex, color: 0xe2efff, size: 0.32, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  world.add(steam);
  hood = { light: hoodLight.material, ring: fanRing.material, blades, burners, steam, steamGeo, steamPh, k: null, want: 0 };
  add(box(3.6, 0.88, 1.7, wood(0xe9e4da)), 10, 0.45, 10);
  add(box(3.85, 0.07, 1.95, mat(0x2b2f36, { roughness: 0.3 })), 10, 0.925, 10);
  for (const x of [8.8, 10, 11.2]) { add(cyl(0.24, 0.24, 0.06, wood(0x9b7148)), x, 0.72, 11.4); add(cyl(0.04, 0.05, 0.7, metal(0x374151)), x, 0.35, 11.4); }
  add(box(2.9, 0.07, 1.6, wood(0xc49a6c)), 4.3, 0.77, 14.4);
  for (const [dx, dz] of [[-1.3, -0.65], [1.3, -0.65], [-1.3, 0.65], [1.3, 0.65]]) add(box(0.07, 0.75, 0.07, wood(0x5a4127)), 4.3 + dx, 0.38, 14.4 + dz);
  for (const [dx, dz] of [[-0.75, -1.25], [0.75, -1.25], [-0.75, 1.25], [0.75, 1.25]]) { add(box(0.62, 0.06, 0.6, wood(0x6b4f2a)), 4.3 + dx, 0.48, 14.4 + dz); add(box(0.62, 0.6, 0.06, wood(0x6b4f2a)), 4.3 + dx, 0.8, 14.4 + dz + Math.sign(dz) * 0.28); }
  pendant('R-4', 4.3, 14.4, 0x1f2937, 2.1);
  pendant('R-4', 10, 10, 0xd4af37, 2.25);
  mainLight('R-4', 34);

  // ================= Home hub (owner wallet / gateway) in the hallway
  add(cyl(0.45, 0.55, 0.9, wood(0x3d2f24), 24), 0, 0.45, 0);
  add(box(0.7, 0.16, 0.48, mat(0x111827, { roughness: 0.3, metalness: 0.5 })), 0, 0.98, 0);
  const hubLed = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.02), new THREE.MeshBasicMaterial({ color: C.gold })); hubLed.position.set(0, 1.0, 0.25); world.add(hubLed);
  add(cyl(0.015, 0.015, 0.5, metal(0x9ca3af)), 0.28, 1.3, -0.15);
  const hubGlow = glowSprite(C.gold, 2.2, 0.7); hubGlow.position.set(0, 1.1, 0); world.add(hubGlow);

  // ---------------------------------------------------------------- node visuals: small hub puck per room
  function buildNode(n) {
    const y0 = HUB_Y[n.rid] ?? 0.5;
    n.compact = true; n.ring.visible = false;
    n.anchorY = y0 + 0.35; n.labelY = y0 + 2.7;
    n.group.add(at(cyl(0.3, 0.34, 0.2, mat(0x1f2937, { roughness: 0.5, metalness: 0.3 }), 28), 0, y0 + 0.1, 0));
    n.group.add(at(cyl(0.27, 0.29, 0.03, mat(0x0b0f17, { roughness: 0.3 }), 28), 0, y0 + 0.215, 0));
    const led = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.025, 8, 40), new THREE.MeshBasicMaterial({ color: C.green }));
    led.rotation.x = Math.PI / 2; led.position.y = y0 + 0.2; n.group.add(led); n.tints.push(led.material);
    const halo = glowSprite(C.green, 1.0, 0.55); halo.position.y = y0 + 0.25; n.group.add(halo); n.tints.push(halo.material);
  }

  const sync1 = (o, v) => { if (!o) return; o.want = v; if (o.k === null) o.k = v; };
  function sync(state) {
    for (const r of state.robots) {
      const tm = r.telemetry || {};
      if (curtains[r.id] && tm.curtains) sync1(curtains[r.id], tm.curtains === 'CLOSED' ? 1 : 0);
      if (tm.door) sync1(frontDoor, tm.door === 'UNLOCKED' ? 1 : 0);
      if (tm.hood) sync1(hood, tm.hood === 'ON' ? 1 : 0);
      if (tm.tv) sync1(tv, tm.tv === 'ON' ? 1 : 0);
      if (tm.window) sync1(sash, tm.window === 'OPEN' ? 1 : 0);
      if (rooms[r.id] && tm.light) sync1(rooms[r.id].state, tm.light === 'ON' ? 1 : 0);
      if (tm.vacuum) vac.cleaning = tm.vacuum === 'CLEANING';
    }
  }

  const vtmp = new THREE.Vector3();
  function animate(dt, t, now) {
    const ease = (o, speed = 2.2) => { if (o && o.k !== null) o.k += (o.want - o.k) * Math.min(1, dt * speed); };
    for (const [rid, r] of Object.entries(rooms)) {
      ease(r.state, 3);
      const k = r.state.k ?? 0;
      for (const { l, max } of r.lights) l.intensity = max * k;
      for (const { m, max } of r.glows) m.opacity = max * k;
      for (const { m, max } of r.emissive) m.emissiveIntensity = max * k;
      const n = nodes[rid]; if (!n) continue;
      const auditing = n.auditUntil > now, sealed = n.lockUntil > now;
      const fade = auditing ? Math.min(1, (n.auditUntil - now) * 0.6) : 0;
      if (n.tampered) {
        const p = 0.55 + Math.abs(Math.sin(t * 4)) * 0.45;
        r.outline.color.setHex(C.red); r.outline.opacity = p; r.wash.color.setHex(C.red); r.wash.opacity = 0.06 + p * 0.1;
      } else if (auditing) {
        const col = n.auditOk ? C.cyan : C.red;
        r.outline.color.setHex(col); r.outline.opacity = 0.95 * fade; r.wash.color.setHex(col); r.wash.opacity = 0.1 * fade;
      } else { r.outline.opacity = 0; r.wash.opacity = 0; }
      r.dim.opacity += ((sealed ? 0.42 : 0) - r.dim.opacity) * Math.min(1, dt * 4);
      r.lockBadge.sprite.visible = sealed;
      n.label.sprite.visible = !sealed;
      r.keyBadge.sprite.visible = auditing;
      if (auditing) r.keyBadge.sprite.position.copy(n.pos).add(new THREE.Vector3(0, n.labelY + 1.25 * (n.label.sprite.scale.y / 1.23), 0));
      if (auditing) r.keyBadge.set('VIEWING KEY', `${rid} · ${n.auditOk ? 'verified' : 'mismatch'}`, n.auditOk ? '#38bdf8' : '#ef4444', 'key');
    }
    for (const c of Object.values(curtains)) {
      if (c.k === null) continue;
      ease(c);
      const s = 0.16 + 0.84 * c.k;
      c.L.scale.x = s; c.R.scale.x = s;
      c.L.position.x = -c.hw + (c.hw * s) / 2; c.R.position.x = c.hw - (c.hw * s) / 2;
    }
    if (frontDoor.k !== null) {
      ease(frontDoor, 1.8);
      frontDoor.pivot.rotation.y = -1.35 * frontDoor.k;
      const tampered = nodes['R-2'] && nodes['R-2'].tampered;
      const col = tampered ? (Math.sin(t * 8) > 0 ? C.red : 0x400000) : frontDoor.want ? C.green : C.gold;
      for (const m of frontDoor.ledMats) m.color.setHex(col);
      frontDoor.ledGlow.material.color.setHex(col);
      frontDoor.ledGlow.material.opacity = 0.7 + Math.sin(t * 4) * 0.2;
      frontDoor.leafMat.emissive.setHex(tampered ? C.red : 0x000000);
      frontDoor.leafMat.emissiveIntensity = tampered ? 0.25 + Math.abs(Math.sin(t * 4)) * 0.35 : 0;
    }
    if (hood.k !== null) {
      ease(hood);
      hood.blades.rotation.x += dt * (0.4 + hood.k * 22);
      hood.light.opacity = 0.05 + hood.k * 0.55; hood.ring.opacity = 0.15 + hood.k * 0.75;
      for (const b of hood.burners) b.opacity = 0.06 + hood.k * 0.5;
      hood.steam.material.opacity = hood.k * 0.75;
      if (hood.k > 0.02) {
        const arr = hood.steamGeo.attributes.position.array;
        hood.steamPh.forEach((q, i) => { q.h = (q.h + dt * 0.9) % 1; arr[i * 3] = q.x + Math.sin(t * 3 + i) * 0.06; arr[i * 3 + 1] = 1.0 + q.h * 0.6; arr[i * 3 + 2] = q.z; });
        hood.steamGeo.attributes.position.needsUpdate = true;
      }
    }
    if (tv.k !== null) {
      ease(tv, 4);
      const on = tv.k;
      const c = new THREE.Color().setHSL((0.55 + Math.sin(t * 0.45) * 0.12 + (Math.sin(t * 2.3) > 0.85 ? 0.3 : 0)) % 1, 0.75, 0.45 + Math.sin(t * 5.3) * 0.05);
      tv.mat.color.setRGB(0.02, 0.03, 0.05).lerp(c, on);
      tv.glow.material.color.copy(c); tv.glow.material.opacity = 0.45 * on;
      tv.light.color.copy(c); tv.light.intensity = 10 * on * (0.85 + Math.sin(t * 7) * 0.15);
    }
    if (sash && sash.k !== null) {
      ease(sash, 1.6);
      sash.pivot.rotation.y = -1.15 * sash.k;
      sash.breeze.material.opacity = sash.k * 0.7;
      if (sash.k > 0.02) {
        const arr = sash.bgeo.attributes.position.array;
        sash.bph.forEach((q, i) => { q.u = (q.u + dt * 0.35) % 1; arr[i * 3] = sash.x0 + 0.3 + q.u * 4.5; arr[i * 3 + 1] = q.y + Math.sin(t * 2 + i) * 0.1; arr[i * 3 + 2] = q.z + Math.sin(q.u * 6 + i) * 0.4; });
        sash.bgeo.attributes.position.needsUpdate = true;
      }
    }
    // robot vacuum: lawn-mower pattern while CLEANING, then home to the dock
    if (vac.cleaning) {
      vac.u = Math.min(1, vac.u + dt / 16.5);
      let d = vac.u * vac.len, i = 0;
      while (i < vac.path.length - 2 && d > vac.path[i].distanceTo(vac.path[i + 1])) { d -= vac.path[i].distanceTo(vac.path[i + 1]); i++; }
      const a = vac.path[i], b = vac.path[i + 1];
      vtmp.copy(a).lerp(b, Math.min(1, d / Math.max(0.001, a.distanceTo(b))));
      const dx = vtmp.x - vac.g.position.x, dz = vtmp.z - vac.g.position.z;
      if (Math.abs(dx) + Math.abs(dz) > 1e-4) vac.g.rotation.y = Math.atan2(-dz, dx);
      vac.g.position.copy(vtmp);
      vac.brush.rotation.y += dt * 14;
      vac.drop -= dt;
      if (vac.drop <= 0) { vac.drop = 0.18; spawnRing(new THREE.Vector3(vtmp.x, 0.04, vtmp.z), 0x7dd3fc, 0.6, 2.4); }
    } else {
      vac.u = 0;
      vac.g.position.lerp(DOCK, Math.min(1, dt * 1.5));
    }
    vac.led.color.setHex(vac.cleaning ? C.cyan : C.green);
    vac.glow.opacity = vac.cleaning ? 0.6 + Math.sin(t * 6) * 0.2 : 0.15;
    hubGlow.material.opacity = 0.55 + Math.sin(t * 2.4) * 0.15;
  }

  function onDayNight(k) {
    for (const g of nightGlows) {
      if (g.l) g.l.intensity = g.max * Math.max(0, k - 0.15);
      else g.m.opacity = g.base + (g.max - g.base) * k;
    }
  }

  function ack(rid, task) {
    const n = nodes[rid]; if (!n) return;
    const c = n.pos.clone().setY(0.06);
    const col = task === 'UNLOCK_DOOR' ? C.green : task === 'TOGGLE_LIGHT' ? 0xffc58a : task === 'START_VACUUM' ? C.cyan : C.gold;
    spawnRing(c, col, 6, 1.1);
  }

  return {
    env: ['evening'],
    camera: { target: [0, 0.5, 0], radius: 47, phi: 0.78, theta: 0.52 },
    pool: { pos: [0, 13, -6], scale: 0.7 },
    gw: new THREE.Vector3(0, 1.2, 0), gwLabel: ['HOME HUB · OWNER WALLET', 'signs every command'], gwLabelDy: 2.0,
    focus: { 'R-1': [-9, 0, -9], 'R-2': [10, 0, -14.5], 'R-3': [-11, 0, 9], 'R-4': [10, 0, 9] },
    buildNode, sync, animate, onDayNight, ack,
  };
}
