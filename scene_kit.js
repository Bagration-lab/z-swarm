// scene_kit.js — shared Three.js helpers for the Z-Swarm scenes (materials, procedural textures, labels).

export const C = {
  gold: 0xf4b728, cyan: 0x38bdf8, red: 0xef4444, green: 0x22c55e, violet: 0xa78bfa, pink: 0xff4fd8,
  steel: 0x1a2332, steel2: 0x263246,
};

export function makeKit(THREE) {
  const SCALE = 0.4; // map 0..100 -> world -20..20 (1 world unit = 1 m)
  const toWorld = (x, y, h = 0) => new THREE.Vector3((x - 50) * SCALE, h, (y - 50) * SCALE);
  const toMap = (v) => ({ x: v.x / SCALE + 50, y: v.z / SCALE + 50 });
  const css = (c) => '#' + new THREE.Color(c).getHexString();

  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.2, ...o });
  const glow = (color, opacity = 1, o = {}) => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, ...o,
  });
  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt, rb, h, m, seg = 20, open = false) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), m);
  const at = (obj, x, y, z) => { obj.position.set(x, y, z); return obj; };

  function lineSegs(points, color, opacity = 0.5, additive = true) {
    const g = new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p)));
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false }));
  }

  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.22, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  function glowSprite(color, size, opacity = 1) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    s.scale.set(size, size, 1);
    return s;
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  const FONT_T = '700 40px "Segoe UI", Inter, system-ui, sans-serif';
  const FONT_S = '500 27px "Cascadia Code", Consolas, ui-monospace, monospace';

  // Billboard label: dark glass plate, accent bar, title + mono subtitle. Always readable on day or night scenes.
  function makeLabel(title, sub = '', accent = '#38bdf8', scale = 1) {
    const canvas = document.createElement('canvas'); canvas.width = 720; canvas.height = 128;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
    sprite.renderOrder = 30;
    sprite.scale.set(8.4 * scale, 1.5 * scale, 1);
    let last = '';
    function draw(t, s, a) {
      const k = `${t}|${s}|${a}`; if (k === last) return; last = k;
      const g = canvas.getContext('2d');
      g.clearRect(0, 0, 720, 128);
      g.font = FONT_T; const w1 = g.measureText(t).width;
      g.font = FONT_S; const w2 = s ? g.measureText(s).width : 0;
      const w = Math.min(712, Math.max(w1, w2) + 56);
      const h = s ? 116 : 62;
      const x0 = (720 - w) / 2, y0 = s ? 6 : 33;
      g.fillStyle = 'rgba(9,13,22,0.86)'; roundRect(g, x0, y0, w, h, 16); g.fill();
      g.strokeStyle = a; g.globalAlpha = 0.9; g.lineWidth = 3; g.stroke(); g.globalAlpha = 1;
      g.fillStyle = a; g.fillRect(x0 + 15, y0 + 15, 6, h - 30);
      g.textBaseline = 'middle';
      g.fillStyle = '#f1f5f9'; g.font = FONT_T; g.fillText(t, x0 + 34, y0 + (s ? 35 : 31));
      if (s) { g.fillStyle = '#a9b8cf'; g.font = FONT_S; g.fillText(s, x0 + 34, y0 + 85); }
      tex.needsUpdate = true;
    }
    draw(title, sub, accent);
    return { sprite, set: (t, s, a) => draw(t, s || '', a || accent) };
  }

  // Small badge with an icon (lock / key / x / check).
  function makeBadge(scale = 1) {
    const c = document.createElement('canvas'); c.width = 460; c.height = 104;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
    sprite.renderOrder = 32; sprite.scale.set(4.6 * scale, 1.04 * scale, 1); sprite.visible = false;
    let last = '';
    function set(text, sub, color, icon) {
      const k = [text, sub, color, icon].join('|'); if (k === last) return; last = k;
      const g = c.getContext('2d'); g.clearRect(0, 0, 460, 104);
      g.fillStyle = 'rgba(9,13,22,0.88)'; roundRect(g, 4, 4, 452, 96, 22); g.fill();
      g.strokeStyle = color; g.lineWidth = 3; g.stroke();
      g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 6;
      if (icon === 'lock') { g.beginPath(); g.arc(54, 42, 13, Math.PI, 0); g.stroke(); roundRect(g, 34, 42, 40, 32, 5); g.fill(); }
      else if (icon === 'x') { g.beginPath(); g.moveTo(36, 30); g.lineTo(72, 70); g.moveTo(72, 30); g.lineTo(36, 70); g.stroke(); }
      else if (icon === 'check') { g.beginPath(); g.moveTo(34, 52); g.lineTo(48, 66); g.lineTo(76, 34); g.stroke(); }
      else { g.beginPath(); g.arc(46, 52, 14, 0, Math.PI * 2); g.stroke(); g.fillRect(59, 49, 30, 6); g.fillRect(77, 55, 5, 11); g.fillRect(85, 55, 4, 8); }
      g.textBaseline = 'middle';
      g.fillStyle = '#f1f5f9'; g.font = '700 30px "Segoe UI", system-ui, sans-serif'; g.fillText(text, 104, sub ? 38 : 52);
      if (sub) { g.fillStyle = '#a9b8cf'; g.font = '500 20px Consolas, ui-monospace, monospace'; g.fillText(sub, 104, 72); }
      tex.needsUpdate = true;
    }
    return { sprite, set };
  }

  function floorText(text, w, h, color = '#38bdf8', opacity = 0.55, weight = 800) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = Math.max(32, Math.round(1024 * h / w));
    const g = c.getContext('2d');
    g.fillStyle = color; g.globalAlpha = opacity;
    g.font = `${weight} ${Math.round(c.height * 0.62)}px "Segoe UI", system-ui, sans-serif`;
    g.textBaseline = 'middle'; g.textAlign = 'center';
    g.fillText(text, 512, c.height / 2);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    return m;
  }

  // ---------------------------------------------------------------- procedural textures
  function canvasTex(w, h, draw, rx = 1, ry = 1) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
    return t;
  }
  const noise = (g, w, h, n, a, light = 0.5) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = Math.random() < light ? `rgba(255,255,255,${a * Math.random()})` : `rgba(0,0,0,${a * Math.random()})`;
      const s = 1 + Math.random() * 3; g.fillRect(Math.random() * w, Math.random() * h, s, s);
    }
  };
  const tex = {
    parquet: (base, rx = 3, ry = 3) => canvasTex(512, 512, (g, w, h) => {
      const b = new THREE.Color(base);
      g.fillStyle = css(b.clone().multiplyScalar(0.55)); g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) {
        let x = -Math.random() * 220;
        while (x < w) {
          const len = 130 + Math.random() * 170;
          g.fillStyle = css(b.clone().offsetHSL(0, (Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.08));
          g.fillRect(x + 1.5, y + 1.5, len - 3, 29);
          g.globalAlpha = 0.07; g.strokeStyle = '#000';
          for (let k = 0; k < 4; k++) { const yy = y + 6 + k * 6 + Math.random() * 3; g.beginPath(); g.moveTo(x, yy); g.lineTo(x + len, yy + Math.random() * 2); g.stroke(); }
          g.globalAlpha = 1; x += len;
        }
      }
    }, rx, ry),
    tile: (base, n = 4, rx = 4, ry = 4) => canvasTex(512, 512, (g, w) => {
      const b = new THREE.Color(base), s = w / n;
      g.fillStyle = css(b.clone().multiplyScalar(0.72)); g.fillRect(0, 0, w, w);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        g.fillStyle = css(b.clone().offsetHSL(0, 0, (Math.random() - 0.5) * 0.05));
        g.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
      }
    }, rx, ry),
    rug: (bg, fg, accent) => canvasTex(512, 384, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.strokeStyle = fg; g.lineWidth = 14; g.strokeRect(22, 22, w - 44, h - 44);
      g.lineWidth = 4; g.strokeRect(50, 50, w - 100, h - 100);
      g.strokeStyle = accent; g.lineWidth = 6;
      for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(90 + i * 66, 90); g.lineTo(90 + i * 66 + 33, h / 2); g.lineTo(90 + i * 66, h - 90); g.stroke(); }
    }),
    fold: (base) => canvasTex(256, 64, (g, w, h) => {
      const b = new THREE.Color(base);
      for (let x = 0; x < w; x++) { const k = 0.82 + 0.18 * Math.sin(x / w * Math.PI * 12); g.fillStyle = css(b.clone().multiplyScalar(k)); g.fillRect(x, 0, 1, h); }
    }),
    grass: (base = 0x5f9e47, rx = 60, ry = 60) => canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = css(base); g.fillRect(0, 0, w, h);
      const b = new THREE.Color(base);
      for (let i = 0; i < 2600; i++) {
        g.fillStyle = css(b.clone().offsetHSL((Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.15, (Math.random() - 0.5) * 0.12));
        g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 2 + Math.random() * 4);
      }
    }, rx, ry),
    concrete: (base = 0xcfd3d6, rx = 4, ry = 4) => canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = css(base); g.fillRect(0, 0, w, h);
      noise(g, w, h, 9000, 0.06);
      g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 2;
      for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(i * w / 2, 0); g.lineTo(i * w / 2, h); g.moveTo(0, i * h / 2); g.lineTo(w, i * h / 2); g.stroke(); }
    }, rx, ry),
    asphalt: (rx = 10, ry = 10) => canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#4a4f57'; g.fillRect(0, 0, w, h); noise(g, w, h, 5000, 0.18); }, rx, ry),
    gravel: (rx = 8, ry = 8) => canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#b9ae96'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1800; i++) { const s = 1 + Math.random() * 3; g.fillStyle = `hsl(${35 + Math.random() * 15},${10 + Math.random() * 15}%,${50 + Math.random() * 30}%)`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, s, 0, 7); g.fill(); }
    }, rx, ry),
    panel: (base = 0xe5e7eb, rx = 8, ry = 1) => canvasTex(256, 64, (g, w, h) => {
      const b = new THREE.Color(base);
      for (let x = 0; x < w; x++) { const k = 0.9 + 0.1 * Math.sign(Math.sin(x / w * Math.PI * 16)); g.fillStyle = css(b.clone().multiplyScalar(k)); g.fillRect(x, 0, 1, h); }
    }, rx, ry),
    stripes: (a = '#f3f4f6', b = '#cbd5e1', n = 24) => canvasTex(256, 256, (g, w, h) => {
      for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(0, (i * h) / n, w, h / n); }
    }),
    belt: () => canvasTex(64, 256, (g, w, h) => {
      g.fillStyle = '#1f2328'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2d333b'; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 6);
    }, 1, 8),
  };

  function disposeTree(obj) {
    obj.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) { if (m.map && m.map !== glowTex) m.map.dispose(); m.dispose(); }
    });
  }

  // Low-poly tree (trunk + 2–3 foliage blobs). Returns a Group whose `sway` child can be animated.
  const treeMats = {
    trunk: mat(0x6b4a2f, { roughness: 0.95, metalness: 0 }),
    leaves: [0x4f8f3a, 0x3f7d33, 0x5ea54a, 0x6aa84f].map((c) => mat(c, { roughness: 0.9, metalness: 0, flatShading: true })),
    pine: mat(0x2f6b3a, { roughness: 0.9, metalness: 0, flatShading: true }),
  };
  function tree(kind = 'round', s = 1) {
    const g = new THREE.Group();
    g.add(at(cyl(0.12 * s, 0.2 * s, 1.6 * s, treeMats.trunk, 7), 0, 0.8 * s, 0));
    const sway = new THREE.Group(); sway.position.y = 1.4 * s; g.add(sway);
    if (kind === 'pine') {
      for (let i = 0; i < 3; i++) sway.add(at(new THREE.Mesh(new THREE.ConeGeometry((1.3 - i * 0.32) * s, 1.5 * s, 7), treeMats.pine), 0, (0.5 + i * 0.75) * s, 0));
    } else {
      const lm = treeMats.leaves[Math.floor(Math.random() * treeMats.leaves.length)];
      for (const [x, y, z, r] of [[0, 0.9, 0, 1.15], [0.55, 0.55, 0.2, 0.8], [-0.5, 0.65, -0.25, 0.85], [0.1, 1.55, 0.1, 0.75]]) {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 0), lm); m.position.set(x * s, y * s, z * s); m.rotation.set(Math.random(), Math.random(), 0); sway.add(m);
      }
    }
    g.userData.sway = sway; g.userData.ph = Math.random() * 6;
    return g;
  }

  return { THREE, SCALE, toWorld, toMap, css, mat, glow, box, cyl, at, lineSegs, glowTex, glowSprite, roundRect, makeLabel, makeBadge, floorText, canvasTex, tex, disposeTree, tree };
}
