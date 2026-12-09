// Moving / sculpted bits taken from the skin: springy ears, hoodie strings as hanging 3D ropes, a 3D hood and a nose.
// The detect* functions are pure (pixels in, description out); Dangles builds the meshes and simulates them.
// Everything is simulated in world space, so any motion (tracking, emotes, walking, turning) drives it.
// ponytail: 64x64 skins only (HD skins keep their painted ears / strings); ropes collide with the chest, not the arms.
import * as THREE from 'three';

const at = (img, x, y) => { const k = (y * img.width + x) * 4; return [img.data[k], img.data[k + 1], img.data[k + 2], img.data[k + 3]]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Copy of an image with some pixels changed: edits = [{ x, y, c: [r, g, b, a] }]. */
export function editPixels(img, edits) {
  const data = new Uint8ClampedArray(img.data);
  for (const { x, y, c } of edits) data.set(c, (y * img.width + x) * 4);
  return { width: img.width, height: img.height, data };
}

/**
 * Ears: hat-layer pixels in the top one or two rows of the head, left and right, with nothing between them.
 * Long hair (the gap goes further down, or the back / top is covered too) is not an ear. specs = faceSpecs(8, 8, 8).
 * -> { pixels: [[x, y]], sides: [cells, cells] } with cell = { cell: [x, y, z], faces: Map(axis*2+sign -> rgb) }
 */
export function detectEars(img, specs) {
  if (img.width !== 64) return null;
  const f = Object.fromEntries(specs.map((s) => [s.name, s]));
  const op = (s, i, j) => at(img, 32 + s.su + i, s.sv + j)[3] >= 128;
  const gap = (s, j) => !op(s, 3, j) && !op(s, 4, j);
  const row = (j) => gap(f.front, j) && gap(f.back, j) && [0, 1, 2].some((i) => op(f.front, i, j)) && [5, 6, 7].some((i) => op(f.front, i, j));
  let rows = 0;
  while (rows < 3 && row(rows)) rows++;
  if (!rows || rows > 2) return null;
  for (let j = 0; j < 8; j++) if (!gap(f.top, j)) return null;
  const pixels = [], cells = [new Map(), new Map()];
  for (const s of specs) {
    if (s.name === 'bottom') continue;
    for (let j = 0; j < (s.name === 'top' ? 8 : rows); j++) for (let i = 0; i < s.cols; i++) {
      if (!op(s, i, j)) continue;
      const cell = s.cell(i, j), x = 32 + s.su + i, y = s.sv + j, m = cells[cell[0] < 4 ? 0 : 1], key = cell.join();
      if (!m.has(key)) m.set(key, { cell, faces: new Map() });
      m.get(key).faces.set(s.axis * 2 + (s.sign > 0 ? 1 : 0), at(img, x, y));
      pixels.push([x, y]);
    }
  }
  return { pixels, sides: cells.map((m) => [...m.values()]) };
}

/**
 * Hoodie strings: on the chest, a mirrored pair of short vertical runs (2-6 px) that stand out from both neighbours.
 * -> [{ col, row, colors: [rgb], edits }] (edits paint the strings over with the cloth next to them), or [].
 */
export function detectRopes(img) {
  if (img.width !== 64) return [];
  for (const [ou, ov] of [[20, 36], [20, 20]]) {   // jacket first, then the base layer
    const px = (c, r) => at(img, ou + c, ov + r);
    const stands = (c, r) => { const p = px(c, r); if (p[3] < 128) return false;
      return [c - 1, c + 1].every((n) => { const q = px(n, r); return q[3] < 128 || dist(p, q) > 110; }); };
    for (let c = 1; c <= 2; c++) {
      const hit = (r) => stands(c, r) && stands(7 - c, r) && dist(px(c, r), px(7 - c, r)) < 40;
      for (let r = 0; r < 8; r++) {
        let n = 0;
        while (r + n < 10 && hit(r + n)) n++;
        if (n < 2) continue;
        if (n > 6) { r += n; continue; }   // a full-height stripe, not a string
        return [c, 7 - c].map((col) => {
          const rows = Array.from({ length: n }, (_, k) => r + k);
          return { col, row: r, colors: rows.map((k) => px(col, k)), edits: rows.map((k) => {
            const a = px(col - 1, k), b = px(col + 1, k);
            return { x: ou + col, y: ov + k, c: a.map((v, q) => Math.round((v + b[q]) / 2)) };
          }) };
        });
      }
    }
  }
  return [];
}

/** Nose: a small hat-layer patch in the middle of the lower face, on its own. -> { pixels: [[x, y]], cells: [{ i, j, c }] } */
export function detectNose(img) {
  if (img.width !== 64) return null;
  const px = (i, j) => at(img, 40 + i, 8 + j), cells = [];
  for (let j = 4; j < 8; j++) for (let i = 2; i < 6; i++) if (px(i, j)[3] >= 128) cells.push({ i, j, c: px(i, j) });
  const joined = cells.some(({ i, j }) => (i === 2 && px(1, j)[3] >= 128) || (i === 5 && px(6, j)[3] >= 128) || (j === 4 && px(i, 3)[3] >= 128));
  return cells.length && cells.length <= 8 && !joined ? { pixels: cells.map(({ i, j }) => [40 + i, 8 + j]), cells } : null;
}

/** Painted hood: a patch at the top of the jacket's back that is narrower than the back and tapers down. -> { rows: [[rgba x 8]], edits } */
export function detectHood(img) {
  if (img.width !== 64) return null;
  const rows = [], edits = [];
  for (let j = 0; j < 9; j++) {
    const r = Array.from({ length: 8 }, (_, i) => at(img, 32 + i, 36 + j));
    if (!r.some((c) => c[3] >= 128)) break;
    rows.push(r); r.forEach((c, i) => edits.push({ x: 32 + i, y: 36 + j, c: [0, 0, 0, 0] }));
  }
  const n = (r) => r.filter((c) => c[3] >= 128).length;
  return rows.length >= 3 && rows.length <= 8 && n(rows[0]) >= 4 && n(rows[0]) < 8 && n(rows.at(-1)) < n(rows[0]) ? { rows, edits } : null;
}

// One mesh from axis-aligned boxes: [{ lo, hi, colors: [+x, -x, +y, -y, +z, -z] as rgb 0..255 }].
function boxes(list) {
  const pos = [], nor = [], col = [], idx = [], C = new THREE.Color(), V = new THREE.Vector3();
  for (const { lo, hi, colors } of list) {
    const g = new THREE.BoxGeometry(...hi.map((h, a) => h - lo[a])), P = g.attributes.position, N = g.attributes.normal, base = pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      V.fromBufferAttribute(P, i); pos.push(V.x + (lo[0] + hi[0]) / 2, V.y + (lo[1] + hi[1]) / 2, V.z + (lo[2] + hi[2]) / 2);
      nor.push(N.getX(i), N.getY(i), N.getZ(i));
      const c = colors[i >> 2]; C.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace); col.push(C.r, C.g, C.b);
    }
    for (const k of g.index.array) idx.push(base + k);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  return out;
}

const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/** Hood as 1 px voxels hanging behind the neck: a raised rim around a dark opening, and a bag tapering down the back. */
function hoodBoxes(hood, img) {
  // c = cell centre x (-4.5..4.5), y = cell bottom, k = cells behind the back (0 touches it). The rim stays further out than the head's corners reach.
  const full = (c, y, k) => { const a = Math.abs(c);
    if (y === 12) return (a === 4.5 && (k === 2 || k === 3)) || (k === 4 && a < 4);
    if (y === 11) return (a === 4.5 && k >= 1 && k <= 3) || (k === 4 && a < 4);
    if (y === 10) return a < 4 && (k < 4 || (k === 4 && a < 3));
    if (y === 9) return a < 4 && (k < 3 || (k < 5 && a < 3));
    if (y === 8) return a < 3 && (k < 3 || (k === 3 && a < 2)) || (a < 4 && k < 1);
    if (y === 7) return a < 3 && (k < 1 || (k < 3 && a < 2));
    return y === 6 && a < 2 && k < 1; };
  const cavity = (c, y, k) => Math.abs(c) < 4 && y >= 11 && k >= 0 && k < 4;
  const color = (c, y) => {
    const r = hood.rows[Math.min(hood.rows.length - 1, Math.round((y >= 11 ? 0 : 11 - y) * (hood.rows.length - 1) / 5))], i = Math.round((4.5 - c) / 9 * 7);
    return r.filter((p) => p[3] >= 128).length ? r.map((p, q) => [p, Math.abs(q - i)]).filter(([p]) => p[3] >= 128).sort((a, b) => a[1] - b[1])[0][0] : [60, 60, 60];
  };
  const list = [];
  for (let y = 6; y <= 12; y++) for (let c = -4.5; c <= 4.5; c++) for (let k = 0; k < 5; k++) {
    if (!full(c, y, k)) continue;
    const col = color(c, y), in_ = (dc, dy, dk) => cavity(c + dc, y + dy, k + dk) && !full(c + dc, y + dy, k + dk);
    list.push({ lo: [c - 0.5, y, -3 - k], hi: [c + 0.5, y + 1, -2 - k],
      colors: [in_(1, 0, 0), in_(-1, 0, 0), in_(0, 1, 0), in_(0, -1, 0), in_(0, 0, -1), in_(0, 0, 1)].map((d) => (d ? mul(col, 0.5) : col)) });
  }
  // The hood's front edge: two lapels either side of the neck, in the hoodie's own colours.
  const px = (i, j) => at(img, 20 + i, 20 + j);
  for (const sg of [-1, 1]) for (const [a, b, y, z, i] of [[2, 3.05, 11.13, 0.5, 1], [3.05, 4, 11.4, 0.32, 0]]) {
    const x = [sg * a, sg * b].sort((p, q) => p - q);
    list.push({ lo: [x[0], y, 1.9], hi: [x[1], 12, 2 + z], colors: Array(6).fill(px(sg < 0 ? i : 7 - i, 0)) });
  }
  return list;
}

const STEP = 1 / 120, GRAVITY = 260, CORD = 0.34, HOLE_Z = 1.95, CHEST = 2 + CORD + 0.04;   // px units
const EAR_K = 420, EAR_C = 11, EAR_LEN = 3;
const DOWN = new THREE.Vector3(0, -1, 0);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _inv = new THREE.Matrix4(), _n = new THREE.Vector3(), _ap = new THREE.Vector3();

export class Dangles {
  constructor() { this.meshes = []; this.ears = []; this.ropes = []; this.nose = null; }

  clear() {
    for (const m of this.meshes) { m.geometry.dispose(); m.removeFromParent(); }
    this.meshes = []; this.ears = []; this.ropes = []; this.nose = null;
  }

  /** ears / ropes / nose / hood: results of the detectors (or null / []). img: skin image, t: hat layer thickness (px). */
  build({ img, ears, ropes, nose, hood, head, body, t, ropeLength, material }) {
    this.clear();
    const mk = (geo, parent) => { const m = new THREE.Mesh(geo, material); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; parent.add(m); this.meshes.push(m); return m; };
    const size = (8 + 2 * t) / 8, lo0 = [-4 - t, -t, -4 - t];
    for (const cells of ears?.sides || []) {
      if (!cells.length) continue;
      const list = cells.map(({ cell, faces }) => {
        const any = faces.get(5) || [...faces.values()][0], lo = cell.map((v, a) => lo0[a] + v * size);
        return { lo, hi: lo.map((v) => v + size), colors: [1, 0, 3, 2, 5, 4].map((k) => faces.get(k) || any) };
      });
      const mid = (a) => (Math.min(...list.map((b) => b.lo[a])) + Math.max(...list.map((b) => b.hi[a]))) / 2;
      const pivot = new THREE.Vector3(mid(0), Math.min(...list.map((b) => b.lo[1])), mid(2));   // bends at the bottom
      for (const b of list) for (const v of [b.lo, b.hi]) { v[0] -= pivot.x; v[1] -= pivot.y; v[2] -= pivot.z; }
      const mesh = mk(boxes(list), head); mesh.matrixAutoUpdate = false; mesh.matrix.setPosition(pivot);
      this.ears.push({ mesh, head, pivot, p: null, v: new THREE.Vector3() });
    }
    for (const r of ropes || []) {
      // The cord comes out of an eyelet in the pixel above the painted string and ends in a knot with a tip.
      const x = r.col - 3.5, y = 12.5 - r.row, total = r.colors.length * ropeLength + 0.5, n = Math.max(4, Math.round(total / 0.55)), len = total / n;
      const cord = r.colors[0], tip = r.colors.at(-1), ring = mul(tip, 0.72), all = (c) => Array(6).fill(c);
      const bar = (x0, y0, x1, y1) => ({ lo: [x + x0, y + y0, 1.95], hi: [x + x1, y + y1, 2.2], colors: all(ring) });
      mk(boxes([bar(-0.6, 0.4, 0.6, 0.6), bar(-0.6, -0.6, 0.6, -0.4), bar(-0.6, -0.4, -0.4, 0.4), bar(0.4, -0.4, 0.6, 0.4),
        { lo: [x - 0.4, y - 0.4, 1.95], hi: [x + 0.4, y + 0.4, 2.03], colors: all([14, 22, 34]) }]), body);
      const segs = Array.from({ length: n }, (_, i) => {
        const h = CORD, L = len / 2, c = mul(cord, i % 2 ? 0.9 : 1);   // alternating shade: a twisted cord
        return mk(boxes(i < n - 1 ? [{ lo: [-h, -L - 0.08, -h], hi: [h, L + 0.08, h], colors: all(c) }]
          : [{ lo: [-0.5, L - 0.45, -0.5], hi: [0.5, L + 0.1, 0.5], colors: all(cord) }, { lo: [-0.28, -L - 0.3, -0.28], hi: [0.28, L - 0.4, 0.28], colors: all(mul(tip, 0.85)) }]), body);
      });
      this.ropes.push({ segs, body, len, anchor: new THREE.Vector3(x, y, HOLE_Z), pts: null, prev: null, aw: new THREE.Vector3() });
    }
    if (hood) mk(boxes(hoodBoxes(hood, img)), body);
    if (nose) {
      const list = nose.cells.map(({ i, j, c }) => ({ lo: [lo0[0] + i * size, lo0[1] + (7 - j) * size, 3.9], hi: [lo0[0] + (i + 1) * size, lo0[1] + (8 - j) * size, 4 + t + 0.12], colors: Array(6).fill(c) }));
      const mid = [0, 1].map((a) => (Math.min(...list.map((b) => b.lo[a])) + Math.max(...list.map((b) => b.hi[a]))) / 2);
      for (const b of list) for (const v of [b.lo, b.hi]) { v[0] -= mid[0]; v[1] -= mid[1]; }
      const mesh = mk(boxes(list), head);
      this.nose = { mesh, x: mid[0], y: mid[1] };
    }
  }

  /** Call after the pose is set. dt in seconds, scale = world units per pixel, m = settings.model (earSwing / ropeSwing: 0 = stiff, 1 = normal), face = { t, talk, mood }. */
  update(dt, root, scale, m, face) {
    if (this.nose) this.sniff(m.noseMove ?? 1, face);
    if (!this.ears.length && !this.ropes.length) return;
    root.updateMatrixWorld(true);
    const n = Math.min(12, Math.ceil(dt / STEP)), h = n ? dt / n : 0;
    for (const e of this.ears) this.ear(e, n, h, scale, m.earSwing);
    for (const r of this.ropes) this.rope(r, n, h, scale, m.ropeSwing);
  }

  /** Nose: a little sniff every few seconds, a wiggle while talking, lifted by a smile. */
  sniff(k, { t, talk, mood }) {
    const { mesh, x, y } = this.nose, slot = Math.floor(t / 4.5), r = Math.abs(Math.sin(slot * 12.9898) * 43758.5) % 1;
    const u = (t - slot * 4.5 - 0.5 - r * 2.5) / 0.8;
    const s = u > 0 && u < 1 && r > 0.25 ? Math.sin(Math.PI * u) * (0.55 + 0.45 * Math.sin(u * 25)) : 0;
    this.lift = (this.lift || 0) + ((mood === 'happy' || mood === 'excited' ? 0.1 : mood === 'sad' ? -0.06 : 0) - (this.lift || 0)) * 0.1;
    mesh.position.set(x + k * 0.06 * talk * Math.sin(t * 8.3), y + k * (0.24 * s + this.lift + 0.1 * talk * Math.sin(t * 11)), 0);
    mesh.scale.set(1 + k * 0.1 * s, 1 - k * 0.08 * s, 1);
  }

  ear(e, n, h, scale, swing) {
    const tip = e.head.localToWorld(_t.set(0, EAR_LEN, 0).add(e.pivot));   // where the tip would be if it were stiff
    if (!e.p || e.p.distanceTo(tip) > 12 * scale) { e.p = tip.clone(); e.v.set(0, 0, 0); (e.last ||= new THREE.Vector3()).copy(tip); }
    for (let i = 1; i <= n; i++) {
      _w.lerpVectors(e.last, tip, i / n).sub(e.p);
      e.v.addScaledVector(_w, EAR_K * h).multiplyScalar(Math.exp(-EAR_C * h));
      e.p.addScaledVector(e.v, h);
    }
    e.last.copy(tip);
    const o = _v.subVectors(e.p, tip).applyQuaternion(e.head.getWorldQuaternion(_q).invert()).multiplyScalar(1.3 * swing / (scale * EAR_LEN));
    const soft = (x, m) => m * Math.tanh(x / m);
    // Shear, not rotation: the bottom edge stays sewn to the cap and the ear bends more the higher up it is.
    // Forward has room; backwards it would sink into the head, so it barely leans. Hardly any stretch.
    const kx = soft(o.x, 0.3), kz = o.z > 0 ? soft(o.z, 0.25) : soft(o.z, 0.05), sy = 1 + soft(o.y, 0.05), p = e.pivot;
    e.mesh.matrix.set(1, kx, 0, p.x, 0, sy, 0, p.y, 0, kz, 1, p.z, 0, 0, 0, 1);
    e.mesh.matrixWorldNeedsUpdate = true;
  }

  rope(r, n, h, scale, swing) {
    const B = r.body, N = r.segs.length, len = r.len * scale;
    const a = B.localToWorld(_ap.copy(r.anchor));
    if (!r.pts || r.aw.distanceTo(a) > 15 * scale) {
      r.pts = Array.from({ length: N + 1 }, (_, i) => a.clone().addScaledVector(DOWN, i * len));
      r.prev = r.pts.map((p) => p.clone()); r.aw.copy(a);
    }
    // Chest plane in world space: the rope's points stay in front of it.
    _n.set(0, 0, 1).transformDirection(B.matrixWorld);
    const front = (CHEST - HOLE_Z) * scale;   // the cord lies on the chest, the hole is in it
    const drag = Math.exp(-(1.5 + 2 / Math.max(0.1, swing)) * h), g = GRAVITY * scale * h * h;
    for (let s = 1; s <= n; s++) {
      r.pts[0].lerpVectors(r.aw, a, s / n);
      for (let i = 1; i <= N; i++) {
        const p = r.pts[i], q = r.prev[i];
        _d.subVectors(p, q).multiplyScalar(drag); q.copy(p); p.add(_d); p.y -= g;
      }
      for (let it = 0; it < 8; it++) for (let i = 1; i <= N; i++) {
        const p = r.pts[i], u = r.pts[i - 1], k = _d.subVectors(p, u).length() || 1e-6, f = (k - len) / k;
        if (i === 1) p.addScaledVector(_d, -f); else { p.addScaledVector(_d, -f / 2); u.addScaledVector(_d, f / 2); }
        const depth = _w.subVectors(p, r.pts[0]).dot(_n) - front;
        if (depth < 0) {
          p.addScaledVector(_n, -depth);
          const back = _w.subVectors(r.prev[i], r.pts[0]).dot(_n) - front;   // no bounce off the chest
          if (back < 0) r.prev[i].addScaledVector(_n, -back);
        }
      }
    }
    r.aw.copy(a);
    _inv.copy(B.matrixWorld).invert();
    for (let i = 0; i < N; i++) {
      const u = _v.copy(r.pts[i]).applyMatrix4(_inv), p = _w.copy(r.pts[i + 1]).applyMatrix4(_inv), m = r.segs[i];
      if (swing <= 0) { u.copy(r.anchor); u.z = CHEST; u.y -= i * r.len; p.copy(u); p.y -= r.len; }
      m.position.addVectors(u, p).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(DOWN, p.sub(u).normalize());
    }
  }
}
