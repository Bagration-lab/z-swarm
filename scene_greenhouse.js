// scene_greenhouse.js — Smart Greenhouse: four crop sectors under one glasshouse.
// Each sector = one segment: drip irrigation, LED grow lights, roof vents and a shade screen.

export function buildGreenhouse(K) {
  const { THREE, world, C, mat, glow, box, cyl, at, glowSprite, glowTex, floorText, tex, nodes, addFx, spawnRing } = K;
  const W = 19, H = 5, R = 3.2;
  const SLOPE = Math.atan2(R, W);
  const RIDS = ['R-1', 'R-2', 'R-3', 'R-4'];
  const CEN = { 'R-1': [-10, -10], 'R-2': [10, -10], 'R-3': [-10, 10], 'R-4': [10, 10] };
  const CROPS = {
    'R-1': { name: 'SECTOR A · TOMATO', leaf: 0x3f9d4a, fruit: 0xe0453a, tall: 1.35 },
    'R-2': { name: 'SECTOR B · CUCUMBER', leaf: 0x2f8f3a, fruit: 0x7cc957, tall: 1.2 },
    'R-3': { name: 'SECTOR C · LETTUCE', leaf: 0x86d45a, fruit: null, tall: 0.45 },
    'R-4': { name: 'SECTOR D · PEPPER', leaf: 0x3c9a43, fruit: 0xf59e0b, tall: 0.95 },
  };
  const sectors = {};
  const add = (obj, x, y, z) => { world.add(at(obj, x, y, z)); return obj; };
  const plane = (w, d, m, x, y, z) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); p.rotation.x = -Math.PI / 2; p.position.set(x, y, z); world.add(p); return p; };

  // ================================================================ outside: fields, tank, trees
  const soilField = mat(0x8a6a48, { roughness: 1, metalness: 0 });
  const rowGreen = mat(0x4c9a3a, { roughness: 0.95, metalness: 0, flatShading: true });
  for (const zs of [-1, 1]) {
    plane(80, 18, soilField, 0, 0.006, zs * 34);
    for (let i = 0; i < 9; i++) add(box(78, 0.35, 0.9, rowGreen), 0, 0.17, zs * (26 + i * 2));
  }
  add(cyl(1.4, 1.4, 3.4, mat(0xe2e8f0, { roughness: 0.4, metalness: 0.3 }), 28), -24, 1.7, 6);
  add(cyl(1.45, 1.45, 0.25, mat(0x2563eb, { roughness: 0.4 }), 28), -24, 3.2, 6);
  add(box(4.6, 0.14, 0.14, mat(0x64748b, { metalness: 0.7 })), -21.4, 0.4, 6);
  [[-34, -18], [-36, 2], [-33, 20], [34, -16], [36, 4], [33, 22], [-48, -2], [50, -6], [-28, 48], [26, 50], [-26, -50], [28, -50]].forEach(([x, z], i) => { const t = K.tree(i % 3 ? 'round' : 'pine', 1.8 + (i % 3) * 0.25); t.position.set(x, 0, z); world.add(t); K.trees.push(t); });

  // ================================================================ floor, beds, walkway
  plane(2 * W, 2 * W, mat(0xffffff, { map: tex.gravel(10, 10), roughness: 1, metalness: 0 }), 0, 0.012, 0);
  plane(2 * W, 2.4, mat(0xc9c5bc, { roughness: 0.9 }), 0, 0.02, 0);
  plane(2.4, 2 * W, mat(0xc9c5bc, { roughness: 0.9 }), 0, 0.021, 0);

  const DRY = new THREE.Color(0x9a7a55), WET = new THREE.Color(0x3b2a1b);
  for (const rid of RIDS) {
    const [cx, cz] = CEN[rid]; const crop = CROPS[rid];
    const soil = mat(0x6b4c32, { roughness: 1, metalness: 0 });
    const s = { soil, soilK: null, soilWant: 0.4, grow: { k: null, want: 0 }, vent: { k: null, want: 0 }, shade: { k: null, want: 0 }, bars: [], barGlows: [], light: null, ventGroup: null, shadeMesh: null };
    sectors[rid] = s;
    for (const bz of [-3.6, 3.6]) {
      add(box(13.4, 0.55, 2.7, mat(0x7c5b3b, { roughness: 0.9 })), cx, 0.27, cz + bz);
      add(box(13.0, 0.06, 2.4, soil), cx, 0.56, cz + bz);
      // plants (instanced)
      const NPL = 22;
      const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 0), mat(crop.leaf, { roughness: 0.8, metalness: 0, flatShading: true }), NPL * 2);
      const fruits = crop.fruit ? new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 8, 6), mat(crop.fruit, { roughness: 0.5, emissive: crop.fruit, emissiveIntensity: 0.15 }), 60) : null;
      const m4 = new THREE.Matrix4(); let li = 0, fi = 0;
      for (let k = 0; k < NPL; k++) {
        const px = cx - 6 + (k % 11) * 1.2, pz = cz + bz + (k < 11 ? -0.6 : 0.6);
        const sc = 0.75 + Math.random() * 0.3;
        if (crop.tall > 1) add(cyl(0.025, 0.025, crop.tall + 0.5, mat(0xa3a38f)), px, 0.6 + (crop.tall + 0.5) / 2, pz);
        for (let j = 0; j < (crop.tall > 1 ? 2 : 1); j++) {
          m4.compose(new THREE.Vector3(px, 0.75 + (crop.tall > 1 ? 0.35 + j * 0.65 : crop.tall * 0.5), pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.random() * 3, 0)), new THREE.Vector3(sc, crop.tall > 1 ? sc * 1.15 : sc * (crop.tall < 0.6 ? 0.55 : 1.1), sc));
          leaves.setMatrixAt(li++, m4);
        }
        if (fruits) for (let j = 0; j < 2 && fi < 60; j++) { m4.compose(new THREE.Vector3(px + (Math.random() - 0.5) * 0.6, 0.85 + Math.random() * crop.tall, pz + (Math.random() - 0.5) * 0.6), new THREE.Quaternion(), new THREE.Vector3(1, crop.fruit === 0x7cc957 ? 1.8 : 1, 1)); fruits.setMatrixAt(fi++, m4); }
      }
      leaves.count = li; world.add(leaves);
      if (fruits) { fruits.count = fi; world.add(fruits); }
      // irrigation line + grow-light bar
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 13, 8).rotateZ(Math.PI / 2), mat(0x475569, { metalness: 0.6 })), cx, 3.95, cz + bz);
      for (let x = -6; x <= 6; x += 3) add(cyl(0.02, 0.02, 0.5, mat(0x475569)), cx + x, 3.7, cz + bz);
      add(box(12.6, 0.08, 0.26, mat(0x1f2937, { metalness: 0.6, roughness: 0.3 })), cx, 3.3, cz + bz);
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(12.4, 0.18), new THREE.MeshBasicMaterial({ color: 0x3a1030 }));
      strip.rotation.x = Math.PI / 2; strip.position.set(cx, 3.255, cz + bz); world.add(strip); s.bars.push(strip.material);
      for (const x of [-4.5, 0, 4.5]) { const g = glowSprite(C.pink, 3.4, 0); g.position.set(cx + x, 3.05, cz + bz); world.add(g); s.barGlows.push(g.material); }
    }
    s.light = new THREE.PointLight(0xff5ad8, 0, 16, 1.4); s.light.position.set(cx, 2.8, cz); world.add(s.light);
    world.add(at(floorText(crop.name, 8, 0.9, '#3f3a30', 0.55), cx, 0.03, cz + (cz < 0 ? 8.2 : -8.2)));
    // roof vent: hinged at the ridge, opens by lifting the eave-side edge
    const sgn = cz < 0 ? -1 : 1;
    const hinge = new THREE.Group(); hinge.position.set(cx, H + R + 0.04, 0); world.add(hinge);
    const flap = new THREE.Group(); hinge.add(flap);
    const vpanel = new THREE.Mesh(new THREE.PlaneGeometry(15, 2.8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xbfe3ff, transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.3, side: THREE.DoubleSide, depthWrite: false }));
    vpanel.position.set(0, 0, sgn * 1.4); flap.add(vpanel);
    for (const [w, d, x, z] of [[15, 0.08, 0, sgn * 2.8], [0.08, 2.8, -7.5, sgn * 1.4], [0.08, 2.8, 7.5, sgn * 1.4]]) flap.add(at(box(w, 0.06, d, mat(0xd1d5db, { metalness: 0.7, roughness: 0.3 })), x, 0, z));
    s.ventGroup = flap; s.sgn = sgn;
    // shade screen: slides from the outer wall towards the centre walkway
    const ox = cx < 0 ? -1 : 1;
    const sg = new THREE.PlaneGeometry(17.6, 17.6).translate(-ox * 8.8, 0, 0).rotateX(-Math.PI / 2);
    const shade = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ map: tex.stripes('#f8fafc', '#cbd5e1', 40), transparent: true, opacity: 0.62, roughness: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    shade.position.set(ox * 18.6, H - 0.2, cz); shade.scale.x = 0.02; world.add(shade);
    s.shadeMesh = shade;
  }

  // ================================================================ glasshouse frame + glass
  const alu = mat(0xd1d5db, { metalness: 0.75, roughness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xd6efff, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
  const gwall = (w, h, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glass); m.position.set(x, y, z); m.rotation.y = ry; world.add(m); };
  gwall(2 * W, H, 0, H / 2, -W); gwall(2 * W, H, 0, H / 2, W); gwall(2 * W, H, -W, H / 2, 0, Math.PI / 2); gwall(2 * W, H, W, H / 2, 0, Math.PI / 2);
  const slopeLen = Math.hypot(W, R);
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, slopeLen), glass); m.position.set(0, H + R / 2, s * W / 2); m.rotation.x = -s * Math.atan2(W, R); world.add(m); }
  const tri = (x) => { const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, H, -W), new THREE.Vector3(x, H, W), new THREE.Vector3(x, H + R, 0)]); g.computeVertexNormals(); world.add(new THREE.Mesh(g, glass)); };
  tri(-W); tri(W);
  for (let x = -W; x <= W + 0.01; x += W / 3) {
    for (const z of [-W, W]) add(box(0.14, H, 0.14, alu), x, H / 2, z);
    for (const s of [-1, 1]) { const r = box(0.1, 0.12, slopeLen, alu); r.position.set(x, H + R / 2, s * W / 2); r.rotation.x = s * SLOPE; world.add(r); }
  }
  for (let z = -W + W / 3; z < W; z += W / 3) for (const x of [-W, W]) add(box(0.14, H, 0.14, alu), x, H / 2, z);
  for (const z of [-W, W]) add(box(2 * W, 0.14, 0.14, alu), 0, H, z);
  for (const x of [-W, W]) add(box(0.14, 0.14, 2 * W, alu), x, H, 0);
  add(box(2 * W, 0.16, 0.16, alu), 0, H + R, 0);
  add(box(2 * W, 0.4, 0.2, alu), 0, 0.2, -W); add(box(2 * W, 0.4, 0.2, alu), 0, 0.2, W);
  add(box(0.2, 0.4, 2 * W, alu), -W, 0.2, 0); add(box(0.2, 0.4, 2 * W, alu), W, 0.2, 0);
  // door frame (south) and exhaust fans on both gable ends
  for (const x of [-1.3, 1.3]) add(box(0.16, 2.6, 0.2, mat(0x64748b, { metalness: 0.6 })), x, 1.3, W);
  add(box(2.76, 0.16, 0.2, mat(0x64748b, { metalness: 0.6 })), 0, 2.6, W);
  const fans = [];
  for (const x of [-W, W]) for (const z of [-7, 7]) {
    const g = new THREE.Group(); g.position.set(x + (x < 0 ? -0.15 : 0.15), 2.6, z); world.add(g);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.07, 8, 32), mat(0x94a3b8, { metalness: 0.7 })); ring.rotation.y = Math.PI / 2; g.add(ring);
    const bl = new THREE.Group(); g.add(bl);
    for (let k = 0; k < 5; k++) { const b = box(0.04, 0.75, 0.2, mat(0x475569, { metalness: 0.6 })); b.position.y = 0.38; const h = new THREE.Group(); h.rotation.x = (k * 2 * Math.PI) / 5; h.add(b); bl.add(h); }
    fans.push(bl);
  }
  // farm gateway (outside the south door)
  const GWP = new THREE.Vector3(3.2, 0, W + 2.2);
  add(cyl(0.08, 0.08, 1.8, mat(0x64748b, { metalness: 0.7 })), GWP.x, 0.9, GWP.z);
  add(box(0.7, 0.55, 0.3, mat(0xf8fafc, { roughness: 0.4 })), GWP.x, 1.9, GWP.z);
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.06), new THREE.MeshBasicMaterial({ color: C.gold })); gl.position.set(GWP.x, 1.95, GWP.z + 0.16); world.add(gl);
  const sp = box(1.0, 0.04, 0.7, mat(0x1e3a8a, { metalness: 0.8, roughness: 0.2, emissive: 0x0b1f4d, emissiveIntensity: 0.3 })); sp.position.set(GWP.x, 2.4, GWP.z); sp.rotation.x = -0.5; world.add(sp);

  // ================================================================ nodes: sensor posts
  function buildNode(n) {
    n.anchorY = 2.6; n.labelY = 4.6;
    n.group.add(at(cyl(0.07, 0.1, 2.2, mat(0xf1f5f9, { metalness: 0.4, roughness: 0.4 })), 0, 1.1, 0));
    n.group.add(at(box(0.7, 0.45, 0.4, mat(0xf8fafc, { roughness: 0.4 })), 0, 2.3, 0));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.26), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    screen.position.set(0, 2.32, 0.205); n.group.add(screen);
    const panel = box(0.9, 0.04, 0.6, mat(0x1e3a8a, { metalness: 0.9, roughness: 0.2, emissive: 0x0b1f4d, emissiveIntensity: 0.4 }));
    panel.position.set(0, 2.72, 0); panel.rotation.x = -0.45; n.group.add(panel);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), new THREE.MeshBasicMaterial({ color: C.green }));
    led.position.set(0.28, 2.6, 0.18); n.group.add(led); n.tints.push(led.material);
    for (const dz of [-0.9, 0.9]) n.group.add(at(cyl(0.02, 0.02, 0.7, mat(0xcbd5e1)), 0.3, 0.35, dz));
    n.animate = (dt, t) => { screen.material.color.setHSL(0.36, 0.7, 0.42 + Math.sin(t * 3 + n.rid.charCodeAt(2)) * 0.08); };
  }

  const sync1 = (o, v) => { o.want = v; if (o.k === null) o.k = v; };
  function sync(state) {
    for (const r of state.robots) {
      const s = sectors[r.id]; if (!s) continue;
      const tm = r.telemetry || {};
      sync1(s.grow, tm.grow === 'ON' ? 1 : 0);
      sync1(s.vent, tm.vents === 'OPEN' ? 1 : 0);
      sync1(s.shade, tm.shade === 'DEPLOYED' ? 1 : 0);
      s.soilWant = Math.max(0, Math.min(1, ((tm.soil ?? 40) - 20) / 60));
      if (s.soilK === null) s.soilK = s.soilWant;
    }
  }

  function animate(dt, t) {
    let ventAvg = 0;
    for (const s of Object.values(sectors)) {
      for (const o of [s.grow, s.vent, s.shade]) if (o.k !== null) o.k += (o.want - o.k) * Math.min(1, dt * 1.8);
      const g = s.grow.k ?? 0, v = s.vent.k ?? 0, sh = s.shade.k ?? 0;
      s.light.intensity = 26 * g;
      for (const m of s.bars) m.color.setRGB(0.23 + 0.77 * g, 0.06 + 0.25 * g, 0.19 + 0.7 * g);
      for (const m of s.barGlows) m.opacity = 0.85 * g * (0.92 + Math.sin(t * 5) * 0.08);
      s.ventGroup.rotation.x = s.sgn * (SLOPE - v * 0.55);
      s.shadeMesh.scale.x = 0.02 + 0.98 * sh;
      if (s.soilK !== null) { s.soilK += (s.soilWant - s.soilK) * Math.min(1, dt * 0.8); s.soil.color.copy(DRY).lerp(WET, s.soilK); }
      ventAvg += v / 4;
    }
    for (const f of fans) f.rotation.x += dt * (1.5 + ventAvg * 14);
  }

  function spawnWater(cx, cz) {
    const COUNT = 520;
    const pos = new Float32Array(COUNT * 3), vel = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      const bz = i % 2 ? -3.6 : 3.6;
      pos[i * 3] = cx + (Math.random() - 0.5) * 12.5; pos[i * 3 + 1] = 3.9 - Math.random() * 3.2; pos[i * 3 + 2] = cz + bz + (Math.random() - 0.5) * 1.6;
      vel[i] = 3 + Math.random() * 2.5;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTex, color: 0x7dd3fc, size: 0.3, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    let t = 0;
    addFx(pts, (dt) => {
      t += dt; const arr = g.attributes.position.array;
      for (let i = 0; i < COUNT; i++) { arr[i * 3 + 1] -= vel[i] * dt; if (arr[i * 3 + 1] < 0.65) arr[i * 3 + 1] = t < 2.6 ? 3.85 : -10; }
      g.attributes.position.needsUpdate = true;
      pts.material.opacity = t < 2.8 ? 0.95 : Math.max(0, 0.95 - (t - 2.8) * 2);
      return t < 3.4;
    });
  }

  function ack(rid, task) {
    const n = nodes[rid]; if (!n) return;
    const [cx, cz] = CEN[rid];
    if (task === 'IRRIGATE') spawnWater(cx, cz);
    const col = task === 'IRRIGATE' ? 0x7dd3fc : task === 'TOGGLE_GROW_LIGHTS' ? C.pink : task === 'TOGGLE_VENTS' ? C.green : 0xe2e8f0;
    spawnRing(new THREE.Vector3(cx, 0.06, cz), col, 7, 1.2);
  }

  return {
    env: ['sunny'],
    camera: { target: [0, 2.0, 0.5], radius: 54, phi: 0.9, theta: 0.42 },
    pool: { pos: [0, 17, -2], scale: 0.85 },
    gw: new THREE.Vector3(GWP.x, 2.0, GWP.z), gwLabel: ['FARM GATEWAY', 'signs climate commands'], gwLabelDy: 1.4,
    focus: { 'R-1': [-10, 0, -10], 'R-2': [10, 0, -10], 'R-3': [-10, 0, 10], 'R-4': [10, 0, 10] },
    buildNode, sync, animate, ack,
  };
}
