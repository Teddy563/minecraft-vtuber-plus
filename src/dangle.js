// Moving / sculpted bits taken from the skin: springy ears, hoodie strings as hanging 3D ropes, and a nose.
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

const STEP = 1 / 120, CORD_Z = 0.3, CHEST = 2 + CORD_Z + 0.02, ROPE_K = 150, ROPE_C = 4.5;   // px units; rope spring and damping
const EAR_K = 400, EAR_C = 8, EAR_LEN = 3;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion();

export class Dangles {
  constructor() { this.meshes = []; this.ears = []; this.ropes = []; this.nose = null; }

  clear() {
    for (const m of this.meshes) { m.geometry.dispose(); m.removeFromParent(); }
    this.meshes = []; this.ears = []; this.ropes = []; this.nose = null;
  }

  /** ears / ropes / nose: results of the detectors (or null / []). t: hat layer thickness (px). */
  build({ ears, ropes, nose, head, body, t, ropeLength, material }) {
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
      // One straight strip as painted: one block per pixel. The top pixel is sewn to the hoodie and never moves; the rest
      // swings under it as one stiff piece, so nothing stretches, twists or gets wider.
      const rows = r.colors.length, len = ropeLength;
      const list = r.colors.map((c, i) => ({ lo: [-0.5, -i * len, -CORD_Z], hi: [0.5, (1 - i) * len, CORD_Z], colors: Array(6).fill(c) }));
      mk(boxes(list.slice(0, 1)), body).position.set(r.col - 3.5, 12 - r.row - len, CHEST);
      const below = list.slice(1); below[0].hi[1] = 0.25; for (const b of below) { b.lo[0] = -0.49; b.hi[0] = 0.49; b.lo[2] = 0.01 - CORD_Z; b.hi[2] = CORD_Z - 0.01; }   // its top hides inside the sewn pixel
      const mesh = mk(boxes(below), body);
      this.ropes.push({ mesh, body, len: (rows - 1) * len, anchor: new THREE.Vector3(r.col - 3.5, 12 - r.row - len, CHEST), p: null, v: new THREE.Vector3(), last: new THREE.Vector3() });
    }
    if (nose) {
      const list = nose.cells.map(({ i, j, c }) => ({ lo: [lo0[0] + i * size, lo0[1] + (7 - j) * size, 3.9], hi: [lo0[0] + (i + 1) * size, lo0[1] + (8 - j) * size, 4 + t + 0.12], colors: Array(6).fill(c) }));
      const mid = [0, 1].map((a) => (Math.min(...list.map((b) => b.lo[a])) + Math.max(...list.map((b) => b.hi[a]))) / 2);
      for (const b of list) for (const v of [b.lo, b.hi]) { v[0] -= mid[0]; v[1] -= mid[1]; }
      const mesh = mk(boxes(list), head);
      this.nose = { mesh, x: mid[0], y: mid[1] };
    }
  }

  /** Call after the pose is set. dt in seconds, scale = world units per pixel, m = settings.model (earSwing / ropeSwing: 0 = stiff, 1 = normal), face = { t, talk, level, wiggle }. */
  update(dt, root, scale, m, face) {
    if (this.nose) {
      // noseTalk: 'speech' bounces with every syllable (mouth level 0..2), 'lift' just rises a little while talking
      const N = this.nose, how = m.noseTalk ?? 'speech', up = how === 'speech' ? (face.level || 0) * 0.2 : how === 'lift' ? (face.talk || 0) * 0.2 : 0;
      N.up = (N.up || 0) + (up * (m.noseMove ?? 1) - (N.up || 0)) * Math.min(1, dt * (how === 'speech' ? 18 : 10));
      N.w = (N.w || 0) + ((face.wiggle || 0) - (N.w || 0)) * Math.min(1, dt * 14);   // held key: quick sniffing
      N.mesh.position.set(N.x + 0.2 * N.w * Math.sin(face.t * 17), N.y + N.up + 0.18 * N.w * Math.abs(Math.sin(face.t * 17)), 0);
    }
    if (!this.ears.length && !this.ropes.length) return;
    root.updateMatrixWorld(true);
    const n = Math.min(12, Math.ceil(dt / STEP)), h = n ? dt / n : 0;
    for (const e of this.ears) this.ear(e, n, h, scale, m.earSwing);
    for (const r of this.ropes) this.rope(r, n, h, scale, m.ropeSwing);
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
    const o = _v.subVectors(e.p, tip).applyQuaternion(e.head.getWorldQuaternion(_q).invert()).multiplyScalar(1.9 * swing / (scale * EAR_LEN));
    const soft = (x, m) => m * Math.tanh(x / m);
    // Shear, not rotation: the bottom edge stays sewn to the cap and the ear bends more the higher up it is.
    // Forward has room; backwards it would sink into the head, so it barely leans. Hardly any stretch.
    const kx = soft(o.x, 0.42), kz = o.z > 0 ? soft(o.z, 0.35) : soft(o.z, 0.05), sy = 1 + soft(o.y, 0.05), p = e.pivot;
    e.mesh.matrix.set(1, kx, 0, p.x, 0, sy, 0, p.y, 0, kz, 1, p.z, 0, 0, 0, 1);
    e.mesh.matrixWorldNeedsUpdate = true;
  }

  rope(r, n, h, scale, swing) {
    const B = r.body, A = r.anchor, L = r.len;
    const hang = B.localToWorld(_t.copy(A)); hang.y -= L * scale;   // where the end hangs: straight down, however the body leans
    if (!r.p || r.p.distanceTo(hang) > 15 * scale) { r.p = hang.clone(); r.v.set(0, 0, 0); r.last.copy(hang); }
    for (let i = 1; i <= n; i++) {
      _w.lerpVectors(r.last, hang, i / n).sub(r.p);
      r.v.addScaledVector(_w, ROPE_K * h).multiplyScalar(Math.exp(-ROPE_C * h));
      r.p.addScaledVector(r.v, h);
    }
    r.last.copy(hang);
    // Offset of the end from its painted place, in body pixels -> how far it swings.
    const o = B.worldToLocal(_v.copy(r.p)).sub(A), soft = (x, m) => m * Math.tanh(x / m), g = 1.7 * swing / L;
    const kx = soft(o.x * g, 0.28), kz = soft(Math.max(0, o.z * g), 0.45);   // never through the chest, never out to the arms
    r.mesh.position.copy(A); r.mesh.rotation.set(-Math.atan(kz), 0, Math.atan(kx));
  }
}
