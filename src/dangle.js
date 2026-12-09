// Physics bits taken from the skin: ears on springs, and hoodie strings as hanging 3D ropes.
// detectEars / detectRopes are pure (pixels in, description out); Dangles builds the meshes and simulates them.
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

const STEP = 1 / 120, GRAVITY = 260, ROPE_T = 0.8, CHEST = 2 + ROPE_T / 2 + 0.03;   // px units
const EAR_K = 420, EAR_C = 9, EAR_LEN = 3;
const DOWN = new THREE.Vector3(0, -1, 0);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _inv = new THREE.Matrix4(), _n = new THREE.Vector3(), _ap = new THREE.Vector3();

export class Dangles {
  constructor() { this.ears = []; this.ropes = []; }

  clear() {
    for (const m of [...this.ears.map((e) => e.mesh), ...this.ropes.flatMap((r) => r.segs)]) { m.geometry.dispose(); m.removeFromParent(); }
    this.ears = []; this.ropes = [];
  }

  get meshes() { return [...this.ears.map((e) => e.mesh), ...this.ropes.flatMap((r) => r.segs)]; }

  /** ears / ropes: results of the detectors (or null / []). t: hat layer thickness (px). */
  build({ ears, ropes, head, body, t, ropeLength, material }) {
    this.clear();
    const mk = (geo, parent) => { const m = new THREE.Mesh(geo, material); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; parent.add(m); return m; };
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
      // A hidden root inside the hat (inset so it stays inside), so a flopped ear never shows a gap at its base.
      for (const b of list.filter((x) => x.lo[1] < 0.01)) list.push({ lo: [b.lo[0] + 0.3, -0.5, b.lo[2] + 0.3], hi: [b.hi[0] - 0.3, 0.1, b.hi[2] - 0.3], colors: b.colors });
      const mesh = mk(boxes(list), head); mesh.position.copy(pivot);
      this.ears.push({ mesh, head, pivot, p: null, v: new THREE.Vector3() });
    }
    for (const r of ropes || []) {
      const n = Math.max(2, Math.round(r.colors.length * ropeLength)), len = r.colors.length * ropeLength / n;
      const segs = Array.from({ length: n }, (_, i) => {
        const c = r.colors[Math.min(r.colors.length - 1, Math.floor(i * r.colors.length / n))], h = ROPE_T / 2 + (i === n - 1 ? 0.06 : 0);   // tip a bit thicker
        return mk(boxes([{ lo: [-h, -len / 2 - 0.06, -h], hi: [h, len / 2 + 0.06, h], colors: Array(6).fill(c) }]), body);
      });
      this.ropes.push({ segs, body, len, anchor: new THREE.Vector3(r.col - 3.5, 12 - r.row, CHEST), pts: null, prev: null, aw: new THREE.Vector3() });
    }
  }

  /** Call after the pose is set. dt in seconds, scale = world units per pixel; earSwing / ropeSwing 0 = stiff, 1 = normal. */
  update(dt, root, scale, earSwing, ropeSwing) {
    if (!this.ears.length && !this.ropes.length) return;
    root.updateMatrixWorld(true);
    const n = Math.min(12, Math.ceil(dt / STEP)), h = n ? dt / n : 0;
    for (const e of this.ears) this.ear(e, n, h, scale, earSwing);
    for (const r of this.ropes) this.rope(r, n, h, scale, ropeSwing);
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
    const o = _v.subVectors(e.p, tip).applyQuaternion(e.head.getWorldQuaternion(_q).invert()).multiplyScalar(2 * swing / (scale * EAR_LEN));
    const soft = (x, m) => m * Math.tanh(x / m);
    // Forward flop has room; backwards the ear would sink into the head, so it barely leans and squashes instead.
    e.mesh.rotation.set(o.z > 0 ? soft(o.z, 0.6) : soft(o.z, 0.08), 0, soft(-o.x, 0.5));
    const sy = 1 + soft(o.y + Math.min(0, o.z) * 0.5, 0.22);
    e.mesh.scale.set(1 + (1 - sy) * 0.3, sy, 1);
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
        const depth = _w.subVectors(p, r.pts[0]).dot(_n);
        if (depth < 0) {
          p.addScaledVector(_n, -depth);
          const back = _w.subVectors(r.prev[i], r.pts[0]).dot(_n);   // no bounce off the chest
          if (back < 0) r.prev[i].addScaledVector(_n, -back);
        }
      }
    }
    r.aw.copy(a);
    _inv.copy(B.matrixWorld).invert();
    for (let i = 0; i < N; i++) {
      const u = _v.copy(r.pts[i]).applyMatrix4(_inv), p = _w.copy(r.pts[i + 1]).applyMatrix4(_inv), m = r.segs[i];
      if (swing <= 0) { u.copy(r.anchor); u.y -= i * r.len; p.copy(u); p.y -= r.len; }
      m.position.addVectors(u, p).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(DOWN, p.sub(u).normalize());
    }
  }
}
