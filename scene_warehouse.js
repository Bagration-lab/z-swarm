// scene_warehouse.js — Warehouse Robotics: racks, aisles, a packing conveyor, three picking robots (AMRs)
// and an inventory scout drone. Each robot = one segment with its own viewing key and signing key.

export function buildWarehouse(K) {
  const { THREE, world, C, mat, glow, box, cyl, at, glowSprite, floorText, tex, nodes, addFx, spawnRing, floatText, fadeWalls } = K;
  const X = (mx) => (mx - 50) * 0.4;
  const Z = (my) => (my - 50) * 0.4;
  const F = 18.4, WALL = 18.7, WH = 6;
  const ACCENT = { 'R-1': 0xf97316, 'R-2': 0x14b8a6, 'R-3': 0x8b5cf6, 'R-4': 0xfacc15 };
  const TOTE = [0x2563eb, 0x16a34a, 0xeab308, 0xdc2626, 0x7c3aed];
  const RACKS = [20, 40, 60, 80].map(X);
  const RZ0 = Z(12), RZ1 = Z(60), RLEN = RZ1 - RZ0, RZC = (RZ0 + RZ1) / 2;
  const LEVELS = [0.12, 1.2, 2.3, 3.4];
  const add = (obj, x, y, z) => { world.add(at(obj, x, y, z)); return obj; };
  const plane = (w, d, m, x, y, z) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); p.rotation.x = -Math.PI / 2; p.position.set(x, y, z); world.add(p); return p; };

  // ================================================================ yard, floor, markings
  plane(76, 70, mat(0xffffff, { map: K.tex.asphalt(12, 12), roughness: 0.95, metalness: 0 }), 0, 0.004, 4);
  for (let x = -30; x <= 30; x += 4) if (Math.abs(x - 13) > 5) plane(0.14, 4.5, mat(0xf3f4f6), x, 0.01, 26);
  plane(2 * F, 2 * F, mat(0xffffff, { map: tex.concrete(0xd3d7da, 4, 4), roughness: 0.75, metalness: 0.02 }), 0, 0.012, 0);
  const yellow = mat(0xfacc15, { roughness: 0.6 });
  for (const z of [Z(63), Z(75)]) plane(2 * F - 1, 0.14, yellow, 0, 0.02, z);
  for (const xr of RACKS) for (const dx of [-1.45, 1.45]) plane(0.1, RLEN + 0.4, yellow, xr + dx, 0.02, RZC);
  ['A', 'B', 'C', 'D', 'E'].forEach((a, i) => world.add(at(floorText(`AISLE ${a}`, 3.0, 0.75, '#475569', 0.7), X([10, 30, 50, 70, 90][i]), 0.025, Z(61.5))));
  world.add(at(floorText('PACKING', 4.5, 1.0, '#475569', 0.6), 2.4, 0.025, Z(77.2)));
  world.add(at(floorText('CHARGING', 4.5, 1.0, '#15803d', 0.65), X(22), 0.025, Z(91)));
  const pad = (x, z, w, d, color) => { const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false }); plane(w, d, m, x, 0.022, z); };
  for (const mx of [14, 22, 30]) { pad(X(mx), Z(80), 2.2, 2.2, 0x22c55e); }
  for (const mx of [41, 50, 59]) pad(X(mx), Z(80), 2.2, 2.0, 0x38bdf8);

  // ================================================================ walls (dollhouse: walls facing the camera fade out)
  const wallMat = () => mat(0xffffff, { map: tex.panel(0xdfe5ec, 10, 1), roughness: 0.8, metalness: 0.1, transparent: true, opacity: 1 });
  function wall(x, z, w, d, nx, nz, opts = {}) {
    const m = wallMat();
    const mesh = box(w, WH, d, m); mesh.position.set(x, WH / 2, z); world.add(mesh);
    const band = box(nx ? 0.06 : w * 0.96, 0.9, nz ? 0.06 : d * 0.96, new THREE.MeshStandardMaterial({ color: 0x9cc9ee, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 1 }));
    band.position.set(x - nx * 0.17, WH - 1.0, z - nz * 0.17); world.add(band);
    const mats = [m, band.material];
    if (opts.text) {
      const t = floorText(opts.text, opts.tw || 20, 1.6, '#1e3a8a', 0.85, 900);
      t.material.transparent = true; t.rotation.set(0, nx ? (nx > 0 ? -Math.PI / 2 : Math.PI / 2) : (nz > 0 ? Math.PI : 0), 0);
      t.position.set(x - nx * 0.18, WH - 2.4, z - nz * 0.18); world.add(t); mats.push(t.material);
    }
    fadeWalls.push({ mats, nx, nz, cx: x, cz: z, min: 0.06 });
  }
  wall(0, -WALL, 2 * WALL, 0.3, 0, -1, { text: 'Z-SWARM FULFILLMENT', tw: 22 });
  wall(-WALL, 0, 0.3, 2 * WALL, -1, 0, { text: 'ZONE A · AMBIENT', tw: 16 });
  wall(WALL, 0, 0.3, 2 * WALL, 1, 0);
  // south wall with a loading-dock opening at x ≈ 13.2
  const DOCKX = 13.2;
  const sw1 = (WALL + DOCKX - 1.8), sw2 = (WALL - DOCKX - 1.8);
  wall(-WALL + sw1 / 2, WALL, sw1, 0.3, 0, 1);
  wall(WALL - sw2 / 2, WALL, sw2, 0.3, 0, 1);
  const lintel = box(3.6, WH - 4.2, 0.3, wallMat()); lintel.position.set(DOCKX, 4.2 + (WH - 4.2) / 2, WALL); world.add(lintel);
  fadeWalls.push({ mats: [lintel.material], nx: 0, nz: 1, cx: DOCKX, cz: WALL, min: 0.06 });

  // ================================================================ racks with stock (instanced)
  const upr = mat(0x1d4ed8, { roughness: 0.45, metalness: 0.6 }), beam = mat(0xf97316, { roughness: 0.5, metalness: 0.4 }), deck = mat(0x94a3b8, { roughness: 0.6, metalness: 0.5 });
  const items = [];
  for (const xr of RACKS) {
    for (let k = 0; k <= 6; k++) for (const dx of [-1.1, 1.1]) add(box(0.12, 4.4, 0.12, upr), xr + dx, 2.2, RZ0 + k * (RLEN / 6));
    for (const y of LEVELS) {
      for (const dx of [-1.1, 1.1]) add(box(0.1, 0.12, RLEN, beam), xr + dx, y + 0.06, RZC);
      add(box(2.2, 0.03, RLEN, deck), xr, y + 0.1, RZC);
    }
    for (let b = 0; b < 6; b++) for (let L = 0; L < 4; L++) {
      let z = RZ0 + b * (RLEN / 6) + 0.25;
      const zEnd = RZ0 + (b + 1) * (RLEN / 6) - 0.2;
      while (z < zEnd - 0.5) {
        const d = 0.6 + Math.random() * 0.45, h = 0.35 + Math.random() * (L === 3 ? 0.9 : 0.55), w = 1.4 + Math.random() * 0.6;
        if (z + d > zEnd) break;
        if (Math.random() < 0.85) items.push({ x: xr + (Math.random() - 0.5) * 0.2, y: LEVELS[L] + 0.12 + h / 2, z: z + d / 2, w, h, d, c: Math.random() < 0.28 ? TOTE[Math.floor(Math.random() * 5)] : [0xc8a26b, 0xb9915a, 0xd4b483, 0xbe9a64][Math.floor(Math.random() * 4)] });
        z += d + 0.08;
      }
    }
  }
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { roughness: 0.85, metalness: 0 }), items.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  items.forEach((it, i) => { m4.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.w, it.h, it.d)); inst.setMatrixAt(i, m4); inst.setColorAt(i, col.setHex(it.c)); });
  world.add(inst);

  // ================================================================ conveyor, shipping pallet, truck
  const CZ = Z(86), CX0 = X(34), CX1 = X(78), CL = CX1 - CX0, CXC = (CX0 + CX1) / 2;
  add(box(CL, 0.16, 1.6, mat(0x475569, { metalness: 0.6, roughness: 0.4 })), CXC, 0.68, CZ);
  for (let x = CX0 + 0.5; x < CX1; x += 2.2) for (const dz of [-0.7, 0.7]) add(box(0.1, 0.68, 0.1, mat(0x334155, { metalness: 0.6 })), x, 0.34, CZ + dz);
  for (const dz of [-0.82, 0.82]) add(box(CL, 0.12, 0.08, mat(0xfacc15, { roughness: 0.5 })), CXC, 0.84, CZ + dz);
  const beltTex = K.canvasTex(256, 32, (g, w, h) => { g.fillStyle = '#1f2328'; g.fillRect(0, 0, w, h); g.fillStyle = '#39414b'; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 6, h); }, CL / 2, 1);
  plane(CL, 1.4, new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.8 }), CXC, 0.775, CZ);
  add(box(1.3, 0.14, 1.1, mat(0xa16207, { roughness: 0.9 })), CX1 + 1.4, 0.07, CZ);
  for (let i = 0; i < 7; i++) add(box(0.5, 0.42, 0.45, mat([0xc8a26b, 0xb9915a, 0xd4b483][i % 3], { roughness: 0.9 })), CX1 + 1.15 + (i % 2) * 0.55, 0.35 + Math.floor(i / 2) * 0.43, CZ - 0.25 + (i % 3) * 0.25);
  // induction screens at the drop points
  for (const mx of [41, 50, 59]) {
    add(box(0.08, 1.2, 0.08, mat(0x334155, { metalness: 0.6 })), X(mx) + 0.9, 0.6, Z(82.5));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.45), new THREE.MeshBasicMaterial({ color: 0x38bdf8 })); scr.position.set(X(mx) + 0.9, 1.35, Z(82.5) - 0.06); scr.rotation.y = Math.PI; world.add(scr);
  }
  // truck at the dock (outside the south wall)
  const truck = new THREE.Group(); truck.position.set(DOCKX, 0, WALL + 4.6); world.add(truck);
  truck.add(at(box(2.6, 2.9, 6.6, mat(0xf8fafc, { roughness: 0.6 })), 0, 2.0, 0));
  truck.add(at(box(2.62, 0.4, 6.62, mat(0x2563eb)), 0, 1.0, 0));
  truck.add(at(box(2.5, 2.2, 1.9, mat(0xdc2626, { metalness: 0.4, roughness: 0.4 })), 0, 1.5, 4.4));
  truck.add(at(box(2.3, 0.8, 0.05, new THREE.MeshStandardMaterial({ color: 0x9cc3e6, metalness: 0.4, roughness: 0.1 })), 0, 2.1, 5.36));
  for (const z of [-2.2, -1.2, 4.3]) for (const x of [-1.15, 1.15]) { const w = cyl(0.48, 0.48, 0.35, mat(0x111827, { roughness: 0.9 }), 16); w.rotation.z = Math.PI / 2; truck.add(at(w, x, 0.48, z)); }

  // ================================================================ chargers, drone pad, gateway, trees
  for (const mx of [14, 22, 30]) {
    add(box(0.7, 1.1, 0.3, mat(0x1f2937, { roughness: 0.4, metalness: 0.4 })), X(mx), 0.55, Z(84.2));
    const led = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.08), new THREE.MeshBasicMaterial({ color: C.green })); led.position.set(X(mx), 0.9, Z(84.2) - 0.16); led.rotation.y = Math.PI; world.add(led);
  }
  const dpad = new THREE.Mesh(new THREE.CircleGeometry(1.5, 40), mat(0x334155, { roughness: 0.6 })); dpad.rotation.x = -Math.PI / 2; dpad.position.set(X(88), 0.02, Z(7)); world.add(dpad);
  const dring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.45, 48), glow(0xfacc15, 0.8)); dring.rotation.x = -Math.PI / 2; dring.position.set(X(88), 0.03, Z(7)); world.add(dring);
  world.add(at(floorText('H', 1.1, 1.1, '#facc15', 0.9), X(88), 0.035, Z(7)));
  // fleet gateway cabinet (west wall, by the corridor)
  const GWP = new THREE.Vector3(X(5.5), 0, Z(69));
  add(box(0.8, 2.0, 1.1, mat(0x111827, { roughness: 0.35, metalness: 0.5 })), GWP.x, 1.0, GWP.z);
  for (let i = 0; i < 6; i++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.04), new THREE.MeshBasicMaterial({ color: i % 2 ? C.gold : C.cyan })); l.position.set(GWP.x + 0.41, 0.5 + i * 0.25, GWP.z); l.rotation.y = Math.PI / 2; world.add(l); }
  add(cyl(0.02, 0.02, 0.8, mat(0x9ca3af, { metalness: 0.8 })), GWP.x, 2.4, GWP.z - 0.3);
  [[-34, -30], [-40, -10], [-36, 14], [-30, 32], [34, -32], [40, -8], [38, 12], [-14, 40], [30, 38], [-50, 30], [52, -24], [0, -40], [-22, -40], [22, -40]].forEach(([x, z], i) => { const t = K.tree(i % 3 ? 'round' : 'pine', 1.7 + (i % 4) * 0.2); t.position.set(x, 0, z); world.add(t); K.trees.push(t); });

  // ================================================================ robots
  const routes = {};
  function routeLine(rid) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18 * 3), 3)); g.setDrawRange(0, 0);
    const line = new THREE.Line(g, new THREE.LineDashedMaterial({ color: ACCENT[rid], dashSize: 0.55, gapSize: 0.35, transparent: true, opacity: 0.95, depthWrite: false }));
    world.add(line);
    const tgt = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 32), glow(ACCENT[rid], 0.9)); tgt.rotation.x = -Math.PI / 2; tgt.visible = false; world.add(tgt);
    routes[rid] = { g, line, tgt, pts: [] };
  }

  function buildAMR(n) {
    const accent = ACCENT[n.rid];
    n.anchorY = 1.0; n.labelY = 2.9;
    const body = new THREE.Group(); n.group.add(body); n.body = body;
    body.add(at(box(1.3, 0.12, 0.95, mat(0x111827, { roughness: 0.6 })), 0, 0.09, 0));
    body.add(at(box(1.25, 0.26, 0.9, mat(accent, { roughness: 0.45, metalness: 0.2 })), 0, 0.27, 0));
    const plate = at(cyl(0.38, 0.38, 0.06, mat(0x94a3b8, { metalness: 0.7, roughness: 0.3 }), 28), 0, 0.43, 0); body.add(plate); n.plate = plate;
    body.add(at(cyl(0.09, 0.1, 0.1, mat(0x0b0f17), 16), 0.46, 0.45, 0));
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.7), new THREE.MeshBasicMaterial({ color: C.green })); led.position.set(0.64, 0.3, 0); body.add(led); n.tints.push(led.material);
    const under = glowSprite(accent, 2.0, 0.35); under.position.y = 0.05; n.group.add(under);
    const tote = box(0.62, 0.38, 0.5, mat(TOTE[0], { roughness: 0.55 })); tote.visible = false; n.group.add(tote); n.tote = tote;
    n.lift = 0;
    n.animate = (dt) => {
      const want = n.heading;
      let d = want - body.rotation.y; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      body.rotation.y += d * Math.min(1, dt * 7);
      const st = n.state || {};
      const tm = st.telemetry || {};
      n.lift += ((tm.lift === 'UP' ? 1 : 0) - n.lift) * Math.min(1, dt * 4);
      plate.position.y = 0.43 + n.lift * 0.14;
      if (st.status === 'PICKING') {
        n.anim = n.anim && n.anim.kind === 'pick' ? n.anim : { kind: 'pick', t: 0, side: (st.pick && st.pick.side) || 1 };
        n.anim.t += dt;
        const k = Math.min(1, n.anim.t / 1.3), e = k * k * (3 - 2 * k);
        tote.visible = true; tote.material.color.setHex(TOTE[(st.pick && st.pick.color) || 0]);
        tote.position.set(n.anim.side * 2.6 * (1 - e), 1.35 * (1 - e) + 0.7 * e + Math.sin(e * Math.PI) * 0.4, 0);
      } else if (st.status === 'DROPPING') {
        n.anim = n.anim && n.anim.kind === 'drop' ? n.anim : { kind: 'drop', t: 0 };
        n.anim.t += dt;
        const k = Math.min(1, n.anim.t / 1.0), e = k * k * (3 - 2 * k);
        tote.visible = k < 0.98;
        tote.position.set(0, 0.7 + Math.sin(e * Math.PI) * 0.6 + e * 0.2, e * 2.3);
      } else {
        n.anim = null;
        tote.visible = !!tm.cargo;
        if (tm.cargo) { tote.material.color.setHex(TOTE[tm.cargo.color || 0]); tote.position.set(0, 0.7 + n.lift * 0.14 - 0.14, 0); }
      }
    };
    routeLine(n.rid);
  }

  function buildDrone(n) {
    n.anchorY = 1.0; n.labelY = 2.8;
    const body = new THREE.Group(); n.group.add(body); n.body = body;
    const hull = mat(0xf8fafc, { metalness: 0.3, roughness: 0.35 });
    body.add(box(0.9, 0.24, 0.9, hull));
    body.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xfacc15, { emissive: 0xfacc15, emissiveIntensity: 0.25 })), 0, 0.12, 0));
    n.rotors = [];
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2;
      const arm = box(1.7, 0.07, 0.12, mat(0x334155)); arm.rotation.y = a; body.add(arm);
      const ex = Math.cos(a) * 0.85, ez = -Math.sin(a) * 0.85;
      body.add(at(cyl(0.09, 0.09, 0.16, mat(0x111827)), ex, 0.08, ez));
      body.add(at(cyl(0.45, 0.45, 0.015, glow(0x94a3b8, 0.25)), ex, 0.17, ez));
      const blades = new THREE.Group(); blades.position.set(ex, 0.18, ez);
      blades.add(box(0.85, 0.015, 0.07, mat(0x1f2937)));
      const b2 = box(0.85, 0.015, 0.07, mat(0x1f2937)); b2.rotation.y = Math.PI / 2; blades.add(b2);
      body.add(blades); n.rotors.push(blades);
    }
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), new THREE.MeshBasicMaterial({ color: C.green })); led.position.y = -0.17; body.add(led); n.tints.push(led.material);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.9, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.03; n.group.add(shadow);
    // laser scan fan (visible while SCANNING)
    const fanGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(-2.0, -2.0, 0), new THREE.Vector3(2.0, -2.0, 0)]);
    const fan = new THREE.Mesh(fanGeo, glow(0xff3b3b, 0.0)); body.add(fan); n.fan = fan;
    const fan2 = new THREE.Mesh(fanGeo, glow(0xff3b3b, 0.0)); fan2.rotation.y = Math.PI / 2; body.add(fan2); n.fan2 = fan2;
    n.alt = 0;
    n.animate = (dt, t) => {
      const st = n.state || {};
      const altWant = (st.telemetry && st.telemetry.alt_m) ? 5.6 : 0.25;
      n.alt += (altWant - n.alt) * Math.min(1, dt * 1.6);
      n.bob = n.alt > 1 ? Math.sin(t * 2) * 0.12 : 0;
      body.position.y = n.alt + n.bob;
      shadow.material.opacity = 0.25 * Math.max(0.2, 1 - n.alt / 9);
      n.anchorY = n.alt + 0.6; n.label.sprite.position.y = n.alt + 1.9;
      for (const r of n.rotors) r.rotation.y += dt * (n.alt > 0.5 ? 40 : 6);
      const scanning = st.status === 'SCANNING';
      const o = scanning ? 0.22 + Math.abs(Math.sin(t * 9)) * 0.12 : 0;
      n.fan.material.opacity = o; n.fan2.material.opacity = o * 0.6;
      n.fan.rotation.z = Math.sin(t * 3.2) * 0.35;
    };
    routeLine(n.rid);
  }

  function buildNode(n, r) { if (r.kind === 'drone') buildDrone(n); else buildAMR(n); }

  function sync(state) {
    for (const r of state.robots) {
      const R = routes[r.id]; if (!R) continue;
      R.pts = (r.route || []).map(([x, y]) => new THREE.Vector3(X(x), r.kind === 'drone' ? 5.0 : 0.06, Z(y)));
      const ai = (r.route || []).findIndex((p) => p[2]);
      R.goal = ai >= 0 ? R.pts[ai] : null;
    }
  }

  function animate(dt) {
    beltTex.offset.x -= dt * 0.8 / 2;
    for (const [rid, R] of Object.entries(routes)) {
      const n = nodes[rid]; if (!n) continue;
      const pts = R.pts;
      R.line.visible = pts.length > 0; R.tgt.visible = pts.length > 0;
      if (!pts.length) continue;
      const arr = R.g.attributes.position.array;
      const p0 = n.pos.clone(); p0.y = n.state && n.state.kind === 'drone' ? 5.0 : 0.06;
      const all = [p0, ...pts].slice(0, 18);
      all.forEach((p, i) => { arr[i * 3] = p.x; arr[i * 3 + 1] = p.y; arr[i * 3 + 2] = p.z; });
      R.g.setDrawRange(0, all.length); R.g.attributes.position.needsUpdate = true; R.g.computeBoundingSphere();
      R.line.computeLineDistances();
      const goal = R.goal || pts[pts.length - 1]; R.tgt.position.set(goal.x, 0.05, goal.z); R.tgt.scale.setScalar(1 + Math.sin(performance.now() / 160) * 0.12);
    }
  }

  function onEvent(e) {
    const n = nodes[e.rid];
    if (e.type === 'drop' && n) {
      const m = box(0.62, 0.38, 0.5, mat(TOTE[e.color || 0], { roughness: 0.55 }));
      const x0 = X(e.x);
      m.position.set(x0, 1.0, CZ);
      let t = 0;
      addFx(m, (dt) => {
        t += dt; m.position.x += dt * 1.8;
        if (m.position.x > CX1) { m.scale.multiplyScalar(Math.max(0, 1 - dt * 4)); }
        return t < 12 && m.scale.x > 0.05;
      });
      spawnRing(new THREE.Vector3(x0, 0.06, CZ), 0x38bdf8, 2.5, 0.9);
    } else if (e.type === 'scan' && n) {
      floatText(n.pos.clone().setY(7.8), `AISLE ${e.aisle} SCANNED`, `${e.count} locations · logged + committed`, '#facc15', 3.6, 0.8);
    }
  }

  function ack(rid) { const n = nodes[rid]; if (n) spawnRing(n.pos.clone().setY(0.06), ACCENT[rid] || C.gold, 3.5, 1.0); }

  return {
    env: ['day'],
    camera: { target: [0, 1.2, 1.5], radius: 52, phi: 0.86, theta: 0.6 },
    pool: { pos: [0, 15, -3], scale: 0.85 },
    gw: new THREE.Vector3(GWP.x, 2.1, GWP.z), gwLabel: ['FLEET GATEWAY', 'signs pick orders'], gwLabelDy: 1.6,
    focus: {},
    buildNode, sync, animate, onEvent, ack,
  };
}
