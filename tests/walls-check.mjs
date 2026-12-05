// Closed-slab check for the outer layer. Run in the page (never starts webcam/mic):
//   (await import('/tests/walls-check.mjs')).checkWalls(app)  ->  [] when every opaque outer pixel is a closed slab.
import { partDefs, faceSpecs } from '/src/model.js';
export function checkWalls(app) {
  const m = app.settings.model, skin = app.skin, av = app.avatar, s = skin.scale, bad = [];
  if (!m.showOuter || m.outerStyle !== 'voxel' || m.voxelSize < 0.999) return ['needs outerStyle voxel, voxelSize 1'];
  const img = skin.data, alpha = (x, y) => img.data[(y * img.width + x) * 4 + 3] >= 128;
  const defs = partDefs(av.slim);
  for (const [name, def] of Object.entries(defs)) {
    if (name === 'head') continue;   // built separately (eyes), same slab code path is covered by the other parts
    const g = av.meshes[name].geometry, p = g.attributes.position, nrm = g.attributes.normal, quads = [];
    for (let i = 0; i < p.count; i += 4) {
      const n = [nrm.getX(i), nrm.getY(i), nrm.getZ(i)], ax = n.findIndex((v) => Math.abs(v) > 0.5), bb = [[1e9, -1e9], [1e9, -1e9], [1e9, -1e9]];
      for (let k = 0; k < 4; k++) for (let a = 0; a < 3; a++) { const v = [p.getX(i + k), p.getY(i + k), p.getZ(i + k)][a]; bb[a][0] = Math.min(bb[a][0], v); bb[a][1] = Math.max(bb[a][1], v); }
      // winding: geometric normal must agree with the stored (outward) one
      const e = (k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)], A = e(0), B = e(1), C = e(2);
      const u = B.map((v, a) => v - A[a]), w = C.map((v, a) => v - A[a]);
      const cr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      if (cr[ax] * n[ax] <= 0) bad.push(`${name}: quad winding disagrees with normal ${n}`);
      quads.push({ ax, sg: Math.sign(n[ax]), plane: bb[ax][0], bb });
    }
    const has = (ax, sg, plane, pt) => quads.some((q) => q.ax === ax && q.sg === sg && Math.abs(q.plane - plane) < 2e-3 &&
      [0, 1, 2].every((a) => a === ax || (pt[a] >= q.bb[a][0] - 1e-3 && pt[a] <= q.bb[a][1] + 1e-3)));
    const [W, H, D] = def.size.map((v) => v * s), dims = def.size, P0 = def.min, lim = [W, H, D];
    const t = m.outerThickness * def.inflate, cs = (a) => (dims[a] + 2 * t) / lim[a], cLo = (a, i) => P0[a] - t + i * cs(a);
    const limb = /Arm$|Leg$/.test(name), innerSg = name.startsWith('right') ? 1 : -1;
    const [ou, ov] = def.outer.map((v) => v * s), cellsOf = new Map();
    for (const f of faceSpecs(W, H, D)) for (let j = 0; j < f.rows; j++) for (let i = 0; i < f.cols; i++) {
      if (!alpha(ou + f.su + i, ov + f.sv + j) || (name === 'body' && f.name === 'bottom')) continue;
      const cell = f.cell(i, j), key = cell.join(',');
      if (!cellsOf.has(key)) cellsOf.set(key, { cell, fk: new Set() });
      cellsOf.get(key).fk.add(f.axis * 2 + (f.sign > 0 ? 1 : 0));
    }
    for (const { cell, fk } of cellsOf.values()) for (const k of fk) {
      const a = k >> 1, sg = k & 1 ? 1 : -1;
      if (limb && a === 0 && sg === innerSg) continue;
      if (name === 'body' && m.hood3d && a === 2 && sg < 0) continue;
      const pt = [0, 1, 2].map((x) => cLo(x, cell[x]) + cs(x) / 2);
      if (limb) pt[0] = innerSg > 0 ? Math.min(pt[0], P0[0] + dims[0] - 0.05) : Math.max(pt[0], P0[0] + 0.05);
      const surf = P0[a] + (sg > 0 ? dims[a] : 0);
      pt[a] = surf + sg * t / 2;
      const tag = `${name} cell ${cell} face ${k}`;
      if (!has(a, sg, surf + sg * t, pt)) bad.push(`${tag}: outer face missing`);
      if (!has(a, -sg, surf, pt)) bad.push(`${tag}: inner face missing`);
      for (let b = 0; b < 3; b++) if (b !== a) for (const sb of [-1, 1]) {
        if (fk.has(b * 2 + (sb > 0 ? 1 : 0))) continue;
        const nb = cell.slice(); nb[b] += sb;
        if (cellsOf.get(nb.join(','))?.fk.has(k)) continue;
        let plane = sb > 0 ? cLo(b, cell[b]) + cs(b) : cLo(b, cell[b]);
        if (name !== 'head' && cell[b] + sb === (sb > 0 ? lim[b] : -1)) plane = sb > 0 ? P0[b] + dims[b] : P0[b];   // clamped to the base edge
        if (limb && b === 0) plane = innerSg > 0 ? Math.min(plane, P0[0] + dims[0]) : Math.max(plane, P0[0]);
        if (!has(b, sb, plane, pt)) bad.push(`${tag}: wall ${'xyz'[b]}${sb > 0 ? '+' : '-'} missing`);
      }
    }
  }
  return bad;
}
