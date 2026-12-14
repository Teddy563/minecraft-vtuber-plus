// Builds a 3D Minecraft character from a skin as voxel geometry.
// Units: 1 world unit = 1 Minecraft pixel. The model faces +Z, Y is up,
// feet at y = 0. The character's right side is at -X.
import * as THREE from 'three';
import { composeState, eyeLayout, skinTone } from './faces.js';
import { EyeLayer } from './eyes.js';
import { Nametag } from './nametag.js';
import { flatArm } from './arms.js';
import { Dangles, detectEars, detectNose, detectRopes, editPixels } from './dangle.js';
import { FaceRig, rigInput, mouthRow } from './facerig.js';

/**
 * The six faces of a Minecraft "box UV" part of size W×H×D texels.
 * su/sv: offset of the face's strip inside the part's texture block.
 * cell(i, j): which grid cell (cx, cy, cz) texture pixel (i, j) of the strip belongs to.
 */
export function faceSpecs(W, H, D) {
  return [
    { name: 'right',  axis: 0, sign: -1, su: 0,         sv: D, cols: D, rows: H, cell: (i, j) => [0, H - 1 - j, i] },
    { name: 'front',  axis: 2, sign: 1,  su: D,         sv: D, cols: W, rows: H, cell: (i, j) => [i, H - 1 - j, D - 1] },
    { name: 'left',   axis: 0, sign: 1,  su: D + W,     sv: D, cols: D, rows: H, cell: (i, j) => [W - 1, H - 1 - j, D - 1 - i] },
    { name: 'back',   axis: 2, sign: -1, su: 2 * D + W, sv: D, cols: W, rows: H, cell: (i, j) => [W - 1 - i, H - 1 - j, 0] },
    { name: 'top',    axis: 1, sign: 1,  su: D,         sv: 0, cols: W, rows: D, cell: (i, j) => [i, H - 1, j] },
    { name: 'bottom', axis: 1, sign: -1, su: D + W,     sv: 0, cols: W, rows: D, cell: (i, j) => [i, 0, j] },
  ];
}

// Part layout: size in MC pixels, base/outer texture origins, and the box's
// min corner relative to its pivot group. Arms get their width at build time.
export function partDefs(slim) {
  const aw = slim ? 3 : 4;
  return {
    head:     { size: [8, 8, 8],   uv: [0, 0],   outer: [32, 0],  min: [-4, 0, -4],      inflate: 0.5 },
    body:     { size: [8, 12, 4],  uv: [16, 16], outer: [16, 32], min: [-4, 0, -2],      inflate: 0.29 },
    rightArm: { size: [aw, 12, 4], uv: [40, 16], outer: [40, 32], min: [-aw / 2, -10, -2], inflate: 0.25 },
    leftArm:  { size: [aw, 12, 4], uv: [32, 48], outer: [48, 48], min: [-aw / 2, -10, -2], inflate: 0.25 },
    rightLeg: { size: [4, 12, 4],  uv: [0, 16],  outer: [0, 32],  min: [-2, -12, -2],    inflate: 0.25 },
    leftLeg:  { size: [4, 12, 4],  uv: [16, 48], outer: [0, 48],  min: [-2, -12, -2],    inflate: 0.25 },
  };
}

const _c = new THREE.Color();
const _idleQ = new THREE.Quaternion(), _armQ = new THREE.Quaternion();
function srgb(r, g, b) { _c.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace); return [_c.r, _c.g, _c.b]; }

class GeoBuffer {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; }
  // One axis-aligned face of a box centred at c with half-sizes hs.
  boxFace(c, hs, axis, sign, color, flip = false, ao = null) {
    const a1 = (axis + 1) % 3, a2 = (axis + 2) % 3;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    if ((sign < 0) !== flip) corners.reverse();
    const base = this.pos.length / 3;
    const n = [0, 0, 0]; n[axis] = flip ? -sign : sign;
    for (const [s1, s2] of corners) {
      const p = [c[0], c[1], c[2]];
      p[axis] += sign * hs[axis];
      p[a1] += s1 * hs[a1];
      p[a2] += s2 * hs[a2];
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(n[0], n[1], n[2]);
      const k = ao ? ao(p, n) : 1;
      this.col.push(color[0] * k, color[1] * k, color[2] * k);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  box(c, hs, color) { for (let a = 0; a < 3; a++) { this.boxFace(c, hs, a, 1, color); this.boxFace(c, hs, a, -1, color); } }
  toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

function distToBox(q, b) {
  return Math.hypot(Math.max(b.min[0] - q[0], 0, q[0] - b.max[0]), Math.max(b.min[1] - q[1], 0, q[1] - b.max[1]), Math.max(b.min[2] - q[2], 0, q[2] - b.max[2]));
}

const HOOD_EX = [0.5, 0.5, 0.4, 0.3, 0.2, 0.1];   // extra depth per back row (from the top) for the 3D hood
const SINK = 0.03, MIN_GAP = 0.03;   // voxel outer sinks into the base; flat shell never closer than this

/** Builds base + outer layer geometry for one body part. */
function buildPart(def, skin, opts) {
  const s = skin.scale, e = 1 / s;               // texels per MC pixel, MC pixels per texel
  const [W, H, D] = def.size.map((v) => v * s);  // grid size in texels
  const dims = def.size;                           // size in world units
  const P0 = def.min;
  const img = skin.data;
  const px = (x, y) => { const k = (y * img.width + x) * 4; return [img.data[k], img.data[k + 1], img.data[k + 2], img.data[k + 3]]; };
  const vs = opts.voxelSize;
  const buf = new GeoBuffer();
  const specs = faceSpecs(W, H, D);
  // Baked AO: contact darkening near the other body parts (boxes in this part's local space).
  const aoBoxes = opts.aoBoxes || [];
  const ao = opts.ao > 0 && aoBoxes.length ? (p, n) => {
    const q = [p[0] + n[0] * 0.5, p[1] + n[1] * 0.5, p[2] + n[2] * 0.5];
    let o = 0;
    for (const b of aoBoxes) o += Math.max(0, 1 - distToBox(q, b) / 2.5);
    return 1 - opts.ao * Math.min(1, o) * 0.6;
  } : null;
  const aoOuter = opts.showOuter ? opts.aoOuter || 0 : 0;
  const [ou0, ov0] = def.outer.map((v) => v * s);
  const outerOpaque = (x, y) => px(x, y)[3] >= 128;

  // ---- Base layer: one voxel per surface cell, each face coloured by its own texture pixel.
  const cells = new Map();
  let avg = [0, 0, 0], n = 0;
  const [bu, bv] = def.uv.map((v) => v * s);
  for (const f of specs) {
    for (let j = 0; j < f.rows; j++) for (let i = 0; i < f.cols; i++) {
      const [r, g, b] = px(bu + f.su + i, bv + f.sv + j);
      const cell = f.cell(i, j);
      const key = cell[0] + W * (cell[1] + H * cell[2]);
      let entry = cells.get(key);
      if (!entry) cells.set(key, (entry = { cell, faces: {} }));
      const col = srgb(r, g, b);
      if (aoOuter) {   // outer-layer pixels around this one shade the base layer
        let count = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ni = i + di, nj = j + dj;
          if ((di || dj) && ni >= 0 && ni < f.cols && nj >= 0 && nj < f.rows && outerOpaque(ou0 + f.su + ni, ov0 + f.sv + nj)) count++;
        }
        const k = 1 - aoOuter * 0.07 * count;
        col[0] *= k; col[1] *= k; col[2] *= k;
      }
      entry.faces[f.axis * 2 + (f.sign > 0 ? 1 : 0)] = col;
      if (opts.showOuter && outerOpaque(ou0 + f.su + i, ov0 + f.sv + j)) (entry.cover ||= {})[f.axis * 2 + (f.sign > 0 ? 1 : 0)] = true;
      avg[0] += r; avg[1] += g; avg[2] += b; n++;
    }
  }
  const hsBase = [vs * e / 2, vs * e / 2, vs * e / 2];
  const covered = [];   // first vertex of base faces hidden under an opaque outer pixel (no edge glimmer)
  for (const { cell, faces, cover } of cells.values()) {
    const c = [0, 1, 2].map((a) => P0[a] + (cell[a] + 0.5) * e);
    const faceKeys = Object.keys(faces).map(Number);
    for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
      const fk = axis * 2 + (sign > 0 ? 1 : 0);
      if (faces[fk]) { if (cover?.[fk]) covered.push(buf.pos.length / 3); buf.boxFace(c, hsBase, axis, sign, faces[fk], false, ao); continue; }
      // solid: no inner walls, except the two faces meeting under a joint's row (a turned forearm would show a hole there)
      const atJoint = opts.splitY !== undefined && axis === 1 && Math.abs(c[1] + sign * 0.5 - (opts.splitY - 0.5)) < 0.1;
      if (vs > 0.999 && !atJoint) continue;
      if (faceKeys.some((k) => (k >> 1) === axis)) continue;      // points into the part
      const other = faceKeys.find((k) => (k >> 1) !== axis) ?? faceKeys[0];
      buf.boxFace(c, hsBase, axis, sign, faces[other], false, ao);
    }
  }
  // Dark core so gaps between voxels don't show through the part.
  if (vs < 0.999) {
    const core = srgb(avg[0] / n * 0.35, avg[1] / n * 0.35, avg[2] / n * 0.35);
    const lo = P0.map((v) => v + e * 0.5), hi = P0.map((v, a) => v + dims[a] - e * 0.5);
    // Jointed parts get two core pieces so the core bends at the elbow instead of cutting across it.
    const ranges = opts.splitY !== undefined ? [[lo[1], opts.splitY], [opts.splitY, hi[1]]] : [[lo[1], hi[1]]];
    for (const [y0, y1] of ranges) {
      const c = [(lo[0] + hi[0]) / 2, (y0 + y1) / 2, (lo[2] + hi[2]) / 2];
      const hs = [Math.max((hi[0] - lo[0]) / 2, 0.05), Math.max((y1 - y0) / 2, 0.05), Math.max((hi[2] - lo[2]) / 2, 0.05)];
      buf.box(c, hs, core);
    }
  }

  // ---- Outer layer (hat / jacket / sleeves / trousers).
  const outerStart = buf.pos.length / 3;
  if (opts.showOuter) {
    const [ou, ov] = def.outer.map((v) => v * s);
    const t = opts.outerThickness;
    const center = dims.map((d, a) => P0[a] + d / 2);
    const vox = new Map();   // voxel style: one merged cube per surface cell
    for (const f of specs) {
      const a1 = (f.axis + 1) % 3, a2 = (f.axis + 2) % 3;
      const surface = P0[f.axis] + (f.sign > 0 ? dims[f.axis] : 0);
      for (let j = 0; j < f.rows; j++) for (let i = 0; i < f.cols; i++) {
        const [r, g, b, a] = px(ou + f.su + i, ov + f.sv + j);
        if (a < 128) continue;
        const color = srgb(r, g, b);
        const cell = f.cell(i, j);
        const c = [0, 1, 2].map((ax) => P0[ax] + (cell[ax] + 0.5) * e);
        if (opts.outerStyle === 'voxel') {
          // The jacket's underside only shows as stray slabs floating between the legs once they swing: leave it out.
          if (opts.part === 'body' && f.name === 'bottom') continue;
          const key = cell[0] + W * (cell[1] + H * cell[2]);
          let v = vox.get(key);
          if (!v) vox.set(key, (v = { cell, faces: new Map(), main: color, ex: 0 }));
          v.faces.set(f.axis * 2 + (f.sign > 0 ? 1 : 0), color);
          if (opts.hood3d && opts.part === 'body' && f.name === 'back' && j < HOOD_EX.length) v.ex = HOOD_EX[j];   // hood: back-top rows get extra depth
        } else {
          // Vanilla style: a flat textured shell inflated slightly around the part.
          const inf = Math.max(MIN_GAP, def.inflate * opts.outerGap);
          const k = dims.map((d) => (d + 2 * inf) / d);
          const hs = [0, 0, 0];
          hs[a1] = vs * e / 2 * k[a1]; hs[a2] = vs * e / 2 * k[a2];
          for (const ax of [a1, a2]) c[ax] = center[ax] + (c[ax] - center[ax]) * k[ax];
          c[f.axis] = surface + f.sign * inf;
          buf.boxFace(c, hs, f.axis, f.sign, color, false, ao);
          const dark = 1 - 0.3 * aoOuter;
          buf.boxFace(c, hs, f.axis, f.sign, [color[0] * dark, color[1] * dark, color[2] * dark], true);   // inside of the shell
        }
      }
    }
    // 3D-skin-layers style: the outer layer is the part's box inflated by t on every side with the
    // outer texture mapped onto it, so each opaque pixel is one FULL cell of that inflated grid
    // (cell = (size + 2t) / n texels), extruded inward by t onto the base surface. Pixels that meet at an
    // edge / corner share cells exactly, so ears, cheeks and sleeves close with no gaps, notches or slivers.
    const lim = [W, H, D];
    const cellLo = (a, i) => P0[a] - t + i * (dims[a] + 2 * t) / lim[a], cellSz = (a) => (dims[a] + 2 * t) / lim[a];
    const emit = (lo, hi, skip, color) => {
      const c = lo.map((v, a) => (v + hi[a]) / 2), hs = lo.map((v, a) => (hi[a] - v) / 2);
      for (let a = 0; a < 3; a++) for (const sg of [-1, 1]) if (!skip(a, sg)) buf.boxFace(c, hs, a, sg, color);
    };
    // Limbs keep their full outer layer up to the joint (it hides inside the jacket); the side facing the other limb / torso
    // stays flush with the base, so legs and arms never z-fight with each other or the jacket.
    const limb = /Leg$/.test(opts.part || '');   // legs only: arms keep the inner sleeve wall (else the cuff is hollow on the body side)
    const innerSg = opts.part === 'rightArm' || opts.part === 'rightLeg' ? 1 : -1;
    for (const { cell, faces, ex } of vox.values()) {
      const has = (a, sg) => faces.has(a * 2 + (sg > 0 ? 1 : 0));
      for (const [fk, color] of faces) {
        const a = fk >> 1, sg = fk & 1 ? 1 : -1;
        if (limb && a === 0 && sg === innerSg) continue;
        const g = (x) => (1 - vs) * cellSz(x) / 2, lo = [0, 1, 2].map((x) => cellLo(x, cell[x]) + g(x)), hi = [0, 1, 2].map((x) => cellLo(x, cell[x]) + cellSz(x) - g(x));
        // Trousers sit a hair inside the jacket: where the jacket hangs over the legs both layers would share
        // the same planes (front / back / sides) and z-fight in a jagged band at the waist.
        const to = /Leg$|Arm$/.test(opts.part || '') ? t * 0.9 : t;   // sleeves too: no shared planes with the jacket where the arm meets it
        if (sg > 0) { hi[a] = P0[a] + dims[a] + to; lo[a] = P0[a] + dims[a]; } else { lo[a] = P0[a] - to; hi[a] = P0[a]; }
        if (a === 2 && sg < 0) lo[2] -= ex;
        if (opts.part !== 'head') for (const b of [0, 1, 2]) if (b !== a) {   // no overhang past the part's edge where the pixel round the corner is empty (a pocket would hang off the leg)
          if (cell[b] === 0 && !has(b, -1)) lo[b] = Math.max(lo[b], P0[b]);
          if (cell[b] === lim[b] - 1 && !has(b, 1)) hi[b] = Math.min(hi[b], P0[b] + dims[b]);
        }
        if (limb) {
          if (innerSg > 0) hi[0] = Math.min(hi[0], P0[0] + dims[0]); else lo[0] = Math.max(lo[0], P0[0]);
        }
        emit(lo, hi, (b, sb) => {
          if (b === a) return false;                                               // inner face too: backface-culled where it meets the base, but closes the slab where it overhangs a corner
          if (has(b, sb)) return true;                                             // closed by the pixel on that edge
          const nb = cell.slice(); nb[b] += sb;
          const n = vox.get(nb[0] + W * (nb[1] + H * nb[2]));
          return !!n?.faces.has(fk);                                               // wall between two neighbours (hood steps get their own slab)
        }, color);
        if (a === 2 && sg < 0 && ex > 0) for (const [b, sb] of [[0, -1], [0, 1], [1, -1], [1, 1]]) {   // hood step down to a shallower neighbour
          const nb = cell.slice(); nb[b] += sb;
          const n = vox.get(nb[0] + W * (nb[1] + H * nb[2]));
          if (!n?.faces.has(fk) || n.ex >= ex) continue;
          const l2 = lo.slice(), h2 = hi.slice();
          h2[2] = P0[2] - t - n.ex;
          emit(l2, h2, (bb, ss) => !(bb === b && ss === sb), color);
        }
      }
    }
  }
  const geo = buf.toGeometry();
  // Part-box centre / half-size per vertex: lets the shader find the box edges for the inner-edge glimmer.
  const nv = buf.pos.length / 3;
  geo.setAttribute('bcen', new THREE.Float32BufferAttribute(Array.from({ length: nv * 3 }, (_, i) => P0[i % 3] + dims[i % 3] / 2), 3));
  const bcov = new Float32Array(nv); for (const v of covered) bcov.fill(1, v, v + 4);
  for (let i = 0; i < nv; i++) {   // concave creases (next to another part): no glint
    const q = [0, 1, 2].map((a) => buf.pos[i * 3 + a] + buf.nor[i * 3 + a] * 0.5);
    let o = 0;
    for (const b of aoBoxes) o += Math.max(0, 1 - distToBox(q, b) / 2.5);
    bcov[i] = Math.max(bcov[i], Math.min(1, o * 1.5));
  }
  geo.setAttribute('bcov', new THREE.BufferAttribute(bcov, 1));
  geo.setAttribute('bhalf', new THREE.Float32BufferAttribute(Array.from({ length: nv * 3 }, (_, i) => dims[i % 3] / 2), 3));
  geo.userData.outerStart = outerStart;   // vertices from here on are the outer layer (see addHairSkin)
  return geo;
}

/**
 * Elbows and knees the Mine-imator "blocky" way: two straight blocks that meet in a mitre, like the corner of a picture
 * frame. Each half runs on past the joint by repeating its two rows next to it, so every pixel stays square, and the shader
 * drops whatever lies past the mitre plane ("mitre" = distance to it). Tighter than a right angle the corner would turn into
 * a spike: it is cut square to each half, and the joint's row stretches across as a bevel. That row does not twist with the forearm.
 */
const CORNER = 2.6;   // px the outside corner may stick out past the joint
class Joint {
  constructor(src, splitY, elbow, square) {
    const attrs = src.attributes, quads = [];   // [first vertex, bone, px up, bevel]; bones: 0 upper half, 1 lower half, 2 lower half without its twist
    for (let q = 0; q < attrs.position.count; q += 4) {   // faces are 4 vertices each
      const d = [0, 1, 2, 3].reduce((y, i) => y + attrs.position.getY(q + i) / 4, -splitY);   // 0 = the joint's row
      quads.push(...(d > -0.3 ? [[q, 0, 0]] : [[q, 1, 0]]));
      if (Math.abs(d) < 0.6) quads.push([q, 2, 0]);
      if (Math.abs(d) < 0.3 && Math.abs(attrs.normal.getY(q)) < 0.5) quads.push([q, 0, 0, true]);
      for (const n of [2, 4, 6]) {
        if (d > -0.3 && d < 1.3) quads.push([q, 0, -n]);
        if (d < 0.3 && d > -1.3) quads.push([q, 2, n]);
      }
    }
    const geo = new THREE.BufferGeometry(), n = quads.length * 4, skin = new Uint16Array(n * 4), w = new Float32Array(n * 4), idx = [];
    for (const [name, A] of Object.entries(attrs)) {
      const k = A.itemSize, out = new Float32Array(n * k);
      quads.forEach(([q, , up], f) => {
        for (let i = 0; i < 4 * k; i++) out[f * 4 * k + i] = A.array[q * k + i] + (name === 'position' && i % 3 === 1 ? up : 0);
      });
      geo.setAttribute(name, new THREE.BufferAttribute(out, k));
    }
    quads.forEach(([, bone], f) => {
      const b = f * 4;
      for (let i = 0; i < 4; i++) { skin[(b + i) * 4] = bone; w[(b + i) * 4] = 1; }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    geo.setIndex(idx);
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(skin, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4));
    geo.setAttribute('mitre', new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    Object.assign(this, { geo, splitY, elbow, square, skin, rest: geo.attributes.position.array.slice(), restN: geo.attributes.normal.array.slice(), bevel: quads.map((f) => !!f[3]), last: null });
  }
  update() {
    const q = this.elbow.quaternion;
    if (this.last && Math.abs(this.last.dot(q)) > 0.9999999) return;
    (this.last ||= new THREE.Quaternion()).copy(q);
    const d = _foldDir.copy(DOWN).applyQuaternion(q);   // where the lower half points
    this.square.quaternion.setFromUnitVectors(DOWN, d);
    _halfQ.identity().slerp(this.square.quaternion, 0.5);
    const { position: P, normal: N, mitre: M } = this.geo.attributes, R = this.rest, k = 1 / Math.max(0.05, 1 - d.y), turned = Math.abs(q.y) > 0.02;
    for (let i = 0; i < P.count; i++) {
      const x = R[i * 3], y = R[i * 3 + 1] - this.splitY, z = R[i * 3 + 2], bone = this.skin[i * 4];
      const edge = Math.max((x * d.x + z * d.z) * k, -CORNER);   // where the upper half ends (k * sin = tan(half the bend)); the lower one at -edge
      if (this.bevel[i >> 2]) {
        _bv.set(x, y > 0 ? edge : -edge, z); if (y < 0) _bv.applyQuaternion(this.square.quaternion);
        P.setXYZ(i, _bv.x, _bv.y + this.splitY, _bv.z);
        N.setXYZ(i, ..._bv.fromArray(this.restN, i * 3).applyQuaternion(_halfQ));
      } else M.array[i] = bone === 0 ? y - edge : bone === 1 && turned ? 1 : -y - edge;   // a twisted forearm is not flush with the upper arm: it just runs into it
    }
    P.needsUpdate = N.needsUpdate = M.needsUpdate = true;
  }
}
const DOWN = new THREE.Vector3(0, -1, 0), _foldDir = new THREE.Vector3(), _bv = new THREE.Vector3(), _halfQ = new THREE.Quaternion();
/** Shader hook: cut a limb off at its mitre plane. Meshes without the attribute read 0 and stay whole. */
function mitreCut(sh) {
  sh.vertexShader = 'attribute float mitre; varying float vMitre;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vMitre = mitre;');
  sh.fragmentShader = 'varying float vMitre;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n if (vMitre < -0.01) discard;');
}

/**
 * Hair: the head's base layer follows a fixed bone (0). The outer layer hangs from a chain of
 * bones that starts at the top of the head (bone 1) and goes down one pixel row per bone, each
 * vertex blended between the two nearest. Every chain bone bends a little, so the lower a
 * pixel is, the further it trails.
 */
const HAIR_ROWS = 8;
function addHairSkin(geo) {
  const pos = geo.attributes.position, start = geo.userData.outerStart;
  const idx = new Uint16Array(pos.count * 4), w = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    if (i < start) { w[i * 4] = 1; continue; }
    const r = THREE.MathUtils.clamp(HAIR_ROWS - pos.getY(i), 0, HAIR_ROWS);   // rows below the top of the head
    const k = Math.min(Math.floor(r), HAIR_ROWS - 1), f = r - k;
    idx[i * 4] = 1 + k; idx[i * 4 + 1] = 2 + k;
    w[i * 4] = 1 - f; w[i * 4 + 1] = f;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
}
// How the hair trails the head: spring stiffness (rad/s) and damping ratio (< 1 overshoots a little).
const HAIR_SPRING = 12, HAIR_DAMPING = 0.4;

/** Skins mesh to bones (children of mesh) in their current pose, which becomes the rest pose. */
function bindSkin(mesh, group, bones) {
  mesh.frustumCulled = false;
  group.add(mesh);
  group.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  group.remove(mesh);
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
const _shDir = new THREE.Vector3(), _elbowIdle = new THREE.Quaternion(), _emoQ = new THREE.Quaternion(), _emoE = new THREE.Euler();
// Moods read through eyes + head/body only (brows stay hidden). lid: top lid lowered; pupil: pupil shrink; still: no idle glances, pupils centred;
// gazeY: pupil look up/down; eyeH: white grows taller (px); noblink: suppress blinks; pitch/tilt/bob: head; torso: lean; arm: shoulders droop (+) / lift (-); bounce: upward bob.
// Eye keys (no brows: the skin-coloured lids do the brow work):
//   lid = both lids part-closed, lidL / lidR = one eye extra, lidTilt = lids slanted (+ inner corners down: angry,
//   - outer corners down: worried / sad), eyeH / eyeHL / eyeHR = eye whites taller, gazeX / gazeY = pupils pulled aside.
const _reachM = new THREE.Matrix4(), _ecV = new THREE.Vector3(), _armDir = new THREE.Vector3(), _Z_AXIS = new THREE.Vector3(0, 0, 1), _hv = new THREE.Vector3(), _hA = new THREE.Vector3(), _hB = new THREE.Vector3(), _hS = new THREE.Vector3(), _hV = new THREE.Vector3(), _hN = new THREE.Vector3();
const MOODS = {
  happy: { lid: 0.12, lidLow: 0.35, tilt: 0.06, pitch: -0.04 },   // smiling eyes: lower lids rise (no bounce: it read as a constant up-down wobble)
  sad: { lid: 0.3, lidTilt: -0.55, gazeY: -0.8, pitch: 0.2, torso: 0.06, arm: 0.07, tilt: 0.04 },
  angry: { lid: 0.22, lidTilt: 0.45, still: 1, pitch: 0.12, torso: 0.1 },
  surprised: { pupil: 0.3, still: 1, eyeH: 0.5, noblink: 1, pitch: -0.12, torso: -0.06, arm: -0.06 },
  shocked: { pupil: 0.45, still: 1, eyeH: 0.5, noblink: 1, pitch: -0.16, torso: -0.1, arm: -0.12 },
  excited: { eyeH: 0.5, lidLow: 0.2, gazeY: 0.3, pitch: -0.08, torso: -0.04, arm: -0.05 },
  curious: { eyeHL: 0.5, lidR: 0.2, gazeY: 0.25, gazeX: 0.3, tilt: 0.14, pitch: -0.04 },
  confused: { eyeHL: 0.45, lidR: 0.45, lidTilt: -0.2, gazeY: 0.35, tilt: 0.14, pitch: -0.03 },
  suspicious: { lid: 0.42, lidR: 0.15, lidLow: 0.15, gazeX: 0.75, still: 1, noblink: 0.6, pitch: 0.06, tilt: -0.05, torso: 0.03 },
  sleepy: { lid: 0.55, lidLow: 0.1, gazeY: -0.3, pitch: 0.1, tilt: 0.06, torso: 0.04, arm: 0.04 },
  smug: { lid: 0.35, lidL: 0.15, lidLow: 0.2, lidTilt: -0.15, gazeX: -0.4, tilt: -0.08, pitch: -0.05 },
};

/** The rigged avatar: pivot groups + meshes. The head is rebuilt per expression. */
export class Avatar {
  constructor() {
    this.root = new THREE.Group();
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
    this.unlitMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
    // Shared uniforms for the render look: grading (all) and fresnel rim (lit only). No post-processing.
    this.look = {
      uSat: { value: 1 }, uContrast: { value: 1 }, uRimStrength: { value: 0 }, uRimPower: { value: 3 },
      uRimDir: { value: new THREE.Vector3(0, 0, -1) }, uRimColor: { value: new THREE.Color() },
      uGlim: { value: 0 }, uGlimAmb: { value: new THREE.Color() }, uGlimW: { value: 0.06 },
    };
    const hook = (mat, key, rim) => {
      mat.customProgramCacheKey = () => key;
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, this.look);
        mitreCut(sh);
        if (rim) sh.vertexShader = 'attribute vec3 bcen; attribute vec3 bhalf; attribute float bcov; varying float vCov; varying vec3 vLoc; varying vec3 vBC; varying vec3 vBH; varying vec3 vNl;\n' + sh.vertexShader
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n vLoc = position; vBC = bcen; vBH = bhalf; vNl = normal; vCov = bcov;');
        sh.fragmentShader = 'uniform float uSat; uniform float uContrast; uniform float uRimStrength; uniform float uRimPower; uniform vec3 uRimDir; uniform vec3 uRimColor; uniform float uGlim; uniform vec3 uGlimAmb; uniform float uGlimW;\n' + (rim ? 'varying float vCov; varying vec3 vLoc; varying vec3 vBC; varying vec3 vBH; varying vec3 vNl;\n' : '') + sh.fragmentShader
          .replace('#include <opaque_fragment>', (rim ? `
            if (uGlim > 0.0 && vBH.x > 0.0 && vCov < 0.95) {
              vec3 an = abs(vNl);
              vec3 ed = vBH - abs(vLoc - vBC);
              float outer = 1.0 - step(-0.015, dot(ed, an));            // outer layer sits outside the box: no edge line
              vec3 lat = ed + 100.0 * an;
              float edgeD = max(min(lat.x, min(lat.y, lat.z)), 0.0);
              float aa = fwidth(edgeD);                                 // never wider than ~1 screen px
              float dl = dot(reflectedLight.directDiffuse, vec3(0.3333));
              float lit = smoothstep(0.1, 0.45, dl / max(dot(diffuseColor.rgb, vec3(0.3333)), 0.08));   // N.L and shadow map of this face
              float e2 = max(max(min(lat.x, lat.y), min(lat.x, lat.z)), min(lat.y, lat.z));   // distance to the next edge: small at corners
              float corner = 1.0 - smoothstep(0.0, uGlimW * 4.0, e2);
              float lw = max(uGlimW * (0.3 + 0.7 * max(corner, lit * lit * 0.6)), aa);   // hairline mid-edge, a bit thicker at corners / in strong light
              float line = (1.0 - smoothstep(lw - aa, lw, edgeD)) * (1.0 - outer) * (1.0 - smoothstep(0.3, 0.9, vCov));
              outgoingLight += (reflectedLight.directDiffuse * 1.5 + vec3(dl * 0.5) + uGlimAmb * 0.25) * line * lit * uGlim;
            }
            float fr = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), uRimPower);
            outgoingLight += uRimColor * fr * saturate(dot(normal, uRimDir)) * uRimStrength * vColor.rgb;
          ` : '') + '#include <opaque_fragment>')
          .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
            vec3 gradeC = gl_FragColor.rgb;
            #ifndef TONE_MAPPING   // room effects draw linear light first: grade it as you would see it, or the shadows crush
              gradeC = pow(max(gradeC, 0.0), vec3(1.0 / 2.2));
            #endif
            gradeC = max((mix(vec3(dot(gradeC, vec3(0.2126, 0.7152, 0.0722))), gradeC, uSat) - 0.5) * uContrast + 0.5, 0.0);
            #ifndef TONE_MAPPING
              gradeC = pow(gradeC, vec3(2.2));
            #endif
            gl_FragColor.rgb = gradeC;`);
      };
    };
    this.limbDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });   // shadows of the limbs, cut the same way
    this.limbDepth.onBeforeCompile = mitreCut;
    this.legMaterial = this.material.clone();
    this.legUnlitMaterial = this.unlitMaterial.clone();
    hook(this.material, 'mcvt-lit', true);
    hook(this.unlitMaterial, 'mcvt-unlit', false);
    hook(this.legMaterial, 'mcvt-lit-leg', true);
    hook(this.legUnlitMaterial, 'mcvt-unlit-leg', false);
    this.groups = {
      rightLeg: new THREE.Group(), leftLeg: new THREE.Group(), torso: new THREE.Group(),
      body: new THREE.Group(), rightArm: new THREE.Group(), leftArm: new THREE.Group(), head: new THREE.Group(),
    };
    const g = this.groups;
    g.rightLeg.position.set(-2, 12, 0);
    g.leftLeg.position.set(2, 12, 0);
    g.torso.position.set(0, 12, 0);
    g.head.position.set(0, 12, 0);
    this.root.add(g.rightLeg, g.leftLeg, g.torso);
    g.torso.add(g.body, g.rightArm, g.leftArm, g.head);
    this.meshes = {};
    this.faceCache = new Map();
    this.faceKey = null;
    this.desk = 0;
    // Sits in world space (added to the scene by the host), positioned each frame from the head pivot.
    this.nametag = new Nametag();
    this.dangles = new Dangles();   // springy ears, hanging hoodie strings, nose
    this.faceRig = new FaceRig();
    g.head.add(this.faceRig.mesh);
  }

  build(skin, settings) {
    const m = settings.model;
    this.skin = skin;
    this.settings = settings;
    this.slim = settings.skin.arms === 'auto' ? skin.slim : settings.skin.arms === 'slim';
    const defs = partDefs(this.slim);
    const aw = this.slim ? 3 : 4;
    this.armW = aw;
    this.groups.rightArm.position.set(-4 - aw / 2, 10, 0);
    this.armW = aw;
    this.groups.leftArm.position.set(4 + aw / 2, 10, 0);
    this.groups.rightArm.userData.rest = this.groups.rightArm.position.clone();   // shoulder lift moves from here
    this.groups.leftArm.userData.rest = this.groups.leftArm.position.clone();
    this.opts = { voxelSize: m.voxelSize, showOuter: m.showOuter, outerStyle: m.outerStyle, outerThickness: m.outerThickness, outerGap: m.outerGap, ao: m.ao, aoOuter: m.aoOuter };
    // Rest-pose boxes (avatar space) of every part, for contact AO. Pivots first, then min/size from the defs.
    const pivots = { head: [0, 24, 0], body: [0, 12, 0], rightArm: [-4 - aw / 2, 22, 0], leftArm: [4 + aw / 2, 22, 0], rightLeg: [-2, 12, 0], leftLeg: [2, 12, 0] };
    const boxes = {};
    for (const [name, d] of Object.entries(defs)) {
      boxes[name] = { min: d.min.map((v, a) => v + pivots[name][a]), max: d.min.map((v, a) => v + d.size[a] + pivots[name][a]) };
    }
    const optsFor = (name) => ({ ...this.opts, outerThickness: m.outerThickness * defs[name].inflate, part: name, hood3d: m.hood3d, aoBoxes: Object.entries(boxes).filter(([n]) => n !== name).map(([, b]) => ({
      min: b.min.map((v, a) => v - pivots[name][a]), max: b.max.map((v, a) => v - pivots[name][a]) })) });
    this.headOpts = optsFor('head');
    this.headDef = defs.head;
    // Ears and hoodie strings the skin draws become their own moving meshes: take their pixels out of the head / body.
    const ears = m.ears3d && m.showOuter && m.outerStyle === 'voxel' ? detectEars(skin.data, faceSpecs(8, 8, 8)) : null;
    const ropes = m.ropes3d ? detectRopes(skin.data) : [];
    const nose = m.nose3d && m.showOuter && m.outerStyle === 'voxel' ? detectNose(skin.data) : null;
    this.movedPixels = [...(ears?.pixels || []), ...(nose?.pixels || [])];
    const edits = ropes.flatMap((r) => r.edits);
    const bodySkin = edits.length ? { ...skin, data: editPixels(skin.data, edits) } : skin;
    this.tone = skinTone(skin, m.showOuter);   // the designed face's "cover" colour
    this.invalidateFaces();
    // Elbow joint: the row (counted from the shoulder, 0 = top) that stretches.
    // Arm groups pivot at the shoulder; the arm's top is at y = 2.
    const row = Math.max(1, Math.min(10, Math.round(m.elbowRow)));
    const armSplit = 1.5 - row;                  // middle of the joint row
    this.armSplit = armSplit;
    const kneeRow = Math.max(1, Math.min(10, Math.round(m.kneeRow)));
    const legSplit = -0.5 - kneeRow;             // legs pivot at the hip, row 0 = top
    this.joints = [];
    this.elbows = {};
    this.knees = {};
    this.hairBones = null;
    for (const [name, def] of Object.entries(defs)) {
      const old = this.meshes[name];
      if (old) { if (name !== 'head') old.geometry.dispose(); old.parent.remove(old); }
      const isArm = name === 'leftArm' || name === 'rightArm', isLeg = name.endsWith('Leg');
      const jointed = (isArm && m.elbows) || (isLeg && m.knees);
      const splitY = isArm ? armSplit : legSplit;
      const geo = name === 'head' ? new THREE.BufferGeometry()
        : buildPart(def, name === 'body' ? bodySkin : skin, jointed ? { ...optsFor(name), splitY } : optsFor(name));
      let mesh;
      if (jointed) {
        const upper = new THREE.Bone(), elbow = new THREE.Bone(), square = new THREE.Bone();   // square: the elbow without its twist
        elbow.position.y = square.position.y = splitY;
        upper.add(elbow, square);
        const joint = new Joint(geo, splitY, elbow, square);
        mesh = new THREE.SkinnedMesh(joint.geo, this.material);
        mesh.customDepthMaterial = this.limbDepth;
        mesh.add(upper);
        bindSkin(mesh, this.groups[name], [upper, elbow, square]);
        (isArm ? this.elbows : this.knees)[name.startsWith('left') ? 'left' : 'right'] = elbow;
        this.joints.push(joint);
      } else if (name === 'head' && m.hair) {
        // The head's geometry comes later (setFace), with addHairSkin's weights for these bones.
        mesh = new THREE.SkinnedMesh(geo, this.material);
        const bones = [new THREE.Bone()];
        mesh.add(bones[0]);
        for (let j = 0; j <= HAIR_ROWS; j++) {
          const b = new THREE.Bone();
          b.position.y = j ? -1 : HAIR_ROWS;    // the chain starts at the top of the head
          (j ? bones[j] : mesh).add(b);
          bones.push(b);
        }
        bindSkin(mesh, this.groups.head, bones);
        this.hairBones = bones.slice(2);        // every chain bone below the top one bends
      } else {
        mesh = new THREE.Mesh(geo, this.material);
      }
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = name;
      this.meshes[name] = mesh;
      this.groups[name].add(mesh);
    }
    this.setFace({ eyeR: false, eyeL: false, mouth: 0 });
    this.dangles.build({ ears, ropes, nose, head: this.groups.head, body: this.groups.body, t: m.outerThickness * defs.head.inflate, ropeLength: m.ropeLength, material: this.currentMaterial() });
    this.applyMaterial(settings);
    this.groups.rightLeg.visible = this.groups.leftLeg.visible = m.showLegs;
    this.root.scale.setScalar(m.scale);
  }

  applyLook(settings) {
    const L = settings.lighting, u = this.look;
    u.uSat.value = L.saturation; u.uContrast.value = L.contrast;
    u.uRimStrength.value = L.rimFresnel; u.uRimPower.value = L.rimPower;
    u.uGlimAmb.value.set(L.edgeAmbientColor || L.skyColor).multiplyScalar(L.edgeAmbient * 2.0); u.uGlim.value = L.edgeGlimmer; u.uGlimW.value = L.edgeWidth;
  }

  /** Aim the fresnel rim at the strongest non-shadowing back light (view space). Called before each render. */
  updateRim(camera, settings) {
    const L = settings.lighting;
    if (!L.rimFresnel) return;
    let best = null;
    for (const l of L.lights) if (l.type === 'directional' && l.enabled !== false && !l.castShadow && l.z < 0 && (!best || l.intensity > best.intensity)) best = l;
    if (!best) { this.look.uRimStrength.value = 0; return; }
    this.look.uRimStrength.value = L.rimFresnel;
    this.look.uRimDir.value.set(best.x, best.y - 16, best.z).normalize().transformDirection(camera.matrixWorldInverse);
    this.look.uRimColor.value.set(best.color).multiplyScalar(best.intensity);
  }

  applyMaterial(settings) {
    const m = settings.model;
    this.material.roughness = this.legMaterial.roughness = m.roughness;
    const unlit = m.shading === 'unlit', mat = unlit ? this.unlitMaterial : this.material, leg = unlit ? this.legUnlitMaterial : this.legMaterial;
    for (const [name, mesh] of Object.entries(this.meshes)) mesh.material = name.endsWith('Leg') ? leg : mat;
    this.eyes?.setMaterial(mat);
    for (const mesh of this.dangles.meshes) mesh.material = mat;
  }

  // ---- Face expressions -------------------------------------------------
  // Each combination of (right eye, left eye, mouth level) gets its own head
  // geometry, built from the skin with the painted expression faces applied.
  // Built on first use and cached, so switching is instant.

  invalidateFaces() {
    for (const geo of this.faceCache.values()) geo.dispose();
    this.faceCache.clear();
    this.faceKey = null;
    this.eyes?.dispose();
    this.eyes = null;
    if (this.skin && this.settings.face.eyeLayer) {
      const layout = eyeLayout(this.skin, this.settings);
      if (layout.eyes.length) {
        this.eyes = new EyeLayer(layout, this.settings, this.currentMaterial());
        this.groups.head.add(this.eyes.group);
      }
    }
  }

  currentMaterial() { return this.settings.model.shading === 'unlit' ? this.unlitMaterial : this.material; }

  setFace(state) {
    const mixed = !!state.designedEyes !== !!state.designedMouth;   // the face is split at the mouth's first row
    const key = `${+!!state.eyeR}${+!!state.eyeL}${state.mouth | 0}${state.lookX | 0}${state.lookY | 0}${state.brow | 0}` +
      `${+!!state.designedEyes}${+!!state.designedMouth}${mixed ? mouthRow(this.settings.face.rig) : ''}`;
    if (key === this.faceKey || !this.meshes.head) return;
    let geo = this.faceCache.get(key);
    if (!geo) {
      let data = composeState(this.skin, this.settings, state);
      if (this.movedPixels?.length) data = editPixels(data, this.movedPixels.map(([x, y]) => ({ x, y, c: [0, 0, 0, 0] })));
      geo = buildPart(this.headDef, { ...this.skin, data }, this.headOpts);
      if (this.hairBones) addHairSkin(geo);
      this.faceCache.set(key, geo);
    }
    this.meshes.head.geometry = geo;
    this.faceKey = key;
  }

  /** pose: { headYaw, headPitch, headRoll, lean, blinkL, blinkR, mouthLevel, talk, t } */
  /**
   * Feet under a turning body: they stay planted through small turns, then step round one after the other (the foot on the
   * side you turn to goes first) and end up most of the way towards where the body faces. Returns { left, right }: yaw, lift 0..1.
   */
  turnFeet(dt, bodyYaw, amount, sit) {
    const T = (this.feet ||= { left: { yaw: 0, lift: 0 }, right: { yaw: 0, lift: 0 }, step: null, wait: 0 });
    const goal = bodyYaw * 0.8 * Math.min(1, amount) * (1 - Math.min(1, sit * 2));
    const off = (f) => goal - f.yaw, far = Math.max(Math.abs(off(T.left)), Math.abs(off(T.right)));
    T.wait = far > 0.1 ? T.wait + dt : 0;
    if (!T.step && amount > 0 && (far > 0.26 || T.wait > 0.5)) {   // 15 degrees behind at once, or a little behind for a while
      const lead = off(T.left) + off(T.right) > 0 ? 'left' : 'right', other = lead === 'left' ? 'right' : 'left';
      const id = Math.abs(off(T[lead])) > 0.08 ? lead : other;
      T.step = { id, t: 0, from: T[id].yaw };
    }
    const S = T.step;
    if (S) {
      S.t += dt / 0.26;
      const u = Math.min(1, S.t), f = T[S.id];
      f.yaw = S.from + (goal - S.from) * u * u * (3 - 2 * u);
      f.lift = Math.sin(Math.PI * u);
      if (u >= 1) { f.lift = 0; T.step = null; }
    }
    if (amount <= 0) T.left.yaw = T.right.yaw = T.left.lift = T.right.lift = 0;
    return T;
  }
  /**
   * Two-bone reach: bend one arm so its hand lands on T (torso space px), blended in by c.w. Keeps the elbow on the side
   * it is tracked on. The shoulder slides up to 2.5 px towards a point the short arm can't reach.
   */
  reach(grp, side, c) {
    const bone = this.elbows?.[side], sg = side === 'left' ? 1 : -1, w = c.w;
    if (w < 0.01) return;
    if (!bone) {   // vanilla arm: one straight block pointing there; the shoulder slides a little to make up the length
      const v = _hV.set(c.x, c.y, c.z).sub(grp.position), off = Math.max(-2.5, Math.min(2.5, v.length() - 8.5 - 1.5 * c.tip));
      v.normalize(); grp.position.addScaledVector(v, off * w);
      grp.quaternion.slerp(flatArm(v, _emoQ), w);
      if (c.world) {   // on the desk: the tilted hand's lowest corner rests on the key tops instead of sinking into them
        const hw = (this.armW || 4) / 2, floor = c.y - 2;
        let low = Infinity;
        for (const x of [-hw, hw]) for (const z of [-2, 2]) low = Math.min(low, _hV.set(x, -10, z).applyQuaternion(grp.quaternion).y);
        const lift = floor - (grp.position.y + low);
        if (lift > 0) grp.position.y += Math.min(3, lift) * w;
      }
      return;
    }
    const a = -(this.armSplit ?? -3.5), b = 8.5 + 1.5 * c.tip - a, max = (a + b) * 0.99, min = Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(THREE.MathUtils.degToRad(55)));
    const T = _hB.set(c.x, c.y, c.z), v = _hV.subVectors(T, grp.position);
    const far = Math.min(2.5, v.length() - max);
    if (far > 0) { grp.position.addScaledVector(_hS.copy(v).setY(v.y * 0.4).normalize(), far * w); v.subVectors(T, grp.position); }
    const L = Math.max(min, Math.min(max, v.length()));
    v.normalize();
    // elbow side: where it is now, nudged down and outwards
    const pole = _hS.set(0, -1, 0).applyQuaternion(grp.quaternion).multiplyScalar(0.6).add(_hN.set(c.world ? 0 : sg * 0.45, -0.75, 0));   // at the desk straight down: an elbow out to the side rolls the hand onto its edge
    pole.addScaledVector(v, -pole.dot(v)); if (pole.lengthSq() < 1e-6) pole.set(sg, 0, 0); pole.normalize();
    const cos = Math.max(-1, Math.min(1, (a * a + L * L - b * b) / (2 * a * L)));
    const u = _hA.copy(v).multiplyScalar(cos).addScaledVector(pole, Math.sqrt(1 - cos * cos)).normalize();   // upper arm
    const f = _hN.copy(v).multiplyScalar(L).addScaledVector(u, -a).normalize();                               // forearm
    const bend = Math.acos(Math.max(-1, Math.min(1, u.dot(f))));
    const z = _hv.copy(f).addScaledVector(u, -f.dot(u)); if (z.lengthSq() < 1e-5) z.copy(_Z_AXIS).addScaledVector(u, -u.z); z.normalize();
    const y = u.negate(), x = _hS.crossVectors(y, z);
    grp.quaternion.slerp(_emoQ.setFromRotationMatrix(_reachM.makeBasis(x, y, z)), w);
    bone.quaternion.slerp(_emoQ.setFromAxisAngle(X_AXIS, -bend), w);
  }
  /** Hand centre in torso space (arms pivot at the shoulder; the hand is the bottom ~3 px of the 12 px arm). */
  handAt(grp, side, out) {
    const eb = this.elbows?.[side], sp = this.armSplit ?? -3.5;
    if (eb) out.set(0, -8.5 - sp, 0).applyQuaternion(eb.quaternion).add(_hv.set(0, sp, 0));
    else out.set(0, -8.5, 0);
    return out.applyQuaternion(grp.quaternion).add(grp.position);
  }
  /**
   * Hands vs head and each other (torso space, head box ±4 px around x / z, y 12..20):
   * - a hand inside the head is swung out of it: behind the head when it came from the back half, in front of the face
   *   (palm on the face) when it came from the front;
   * - two hands close together in front of the chest (a clap) are pulled the last few pixels so they really touch.
   */
  handContacts(g) {
    for (const [grp, side] of [[g.rightArm, 'right'], [g.leftArm, 'left']]) {
      let push = null;
      for (let i = 0; i < 24; i++) {
        const H = this.handAt(grp, side, _hA);
        if (!(Math.abs(H.x) < 5.6 && H.y > 10.5 && H.y < 21.5 && Math.abs(H.z) < 5.6)) break;
        // out through the nearest face of the head (decided once per frame, so it never flips): the side for a
        // head scratch, the back for hands behind the head, the front for a facepalm, the top for a hand on the head
        if (!push) {
          const px = 5.6 - Math.abs(H.x), pz = 5.6 - Math.abs(H.z) + (H.z < 0 ? -0.6 : 0), pt = 21.5 - H.y, m = Math.min(px, pz, pt);
          push = m === px ? [Math.sign(H.x) || -1, 0, 0] : m === pz ? [0, 0, H.z > 0.5 ? 1 : -1] : [0, 1, 0];
        }
        const v = _hV.subVectors(H, grp.position), n = _hN.crossVectors(v, _hS.set(...push));
        if (n.lengthSq() < 1e-6) n.set(1, 0, 0);
        grp.quaternion.premultiply(_emoQ.setFromAxisAngle(n.normalize(), 0.05));
      }
    }
    const aw = this.armW || 4, R = this.handAt(g.rightArm, 'right', _hA), L = this.handAt(g.leftArm, 'left', _hB);
    const dist = R.distanceTo(L);
    if (R.z > 2.5 && L.z > 2.5 && dist > 0.3 && dist < aw + 5) {   // closer than aw: overlapping -> pushed apart to touching
      const k = Math.min(1, (aw + 5 - dist) / 2), move = (dist - aw) * k / 2;
      for (const [grp, self, other] of [[g.rightArm, R, L], [g.leftArm, L, R]]) {
        const s = _hS.subVectors(other, self).normalize(), v = _hV.subVectors(self, grp.position), len = v.length();
        const n = _hN.crossVectors(v, s); if (n.lengthSq() < 1e-6 || len < 1) continue;
        grp.quaternion.premultiply(_emoQ.setFromAxisAngle(n.normalize(), move / len));
      }
    }
  }

  update(pose, settings) {
    const g = this.groups, a = settings.animation, tr = settings.tracking;
    const t = pose.t;
    const dt = Math.max(0, Math.min(0.1, t - (this.lastT ?? t)));
    this.lastT = t;
    const follow = tr.bodyFollow;
    const breath = Math.sin(t * 1.6) * 0.18 * a.breathing;
    const talk = pose.talk || 0;

    // Body: shoulders (roll / turn / lean / forward) plus the head-based follow. The head cancels what the
    // torso adds so it still looks where the real head looks.
    const B = pose.body, bw = B?.w || 0, bY = B?.yaw || 0, bX = 0.35 * Math.tanh((B?.fwd || 0) / 0.35), bZ = (B?.roll || 0) + (B?.lean || 0);
    const bs = a.bodySway ?? 1;
    // Sideways tilt from head follow + shoulders is soft-clamped (tanh) to settings.body.maxTilt degrees; the head cancels what remains.
    const tiltLim = THREE.MathUtils.degToRad(Math.max(0.5, settings.body.maxTilt ?? 30));
    const tilt = tiltLim * Math.tanh((pose.lean * (1 - 0.5 * bw) + pose.headRoll * 0.15 * follow + bZ - pose.headYaw * follow * 0.05 * bs) / tiltLim);
    g.torso.rotation.set(
      bX + Math.sin(t * 0.55 + 0.7) * 0.012 * bs + pose.headPitch * 0.1 * follow * bs,
      pose.headYaw * follow + bY,
      tilt + Math.sin(t * 0.7) * 0.014 * bs,
    );
    g.torso.position.y = 12 + breath * 0.35;
    // Talking without painted mouths: the head tilts, bobs and swells slightly.
    this.talkS = (this.talkS || 0) + (talk * (pose.mouthLevel === 2 ? 1 : 0.6) - (this.talkS || 0)) * Math.min(1, dt * 12);
    g.head.rotation.set(
      pose.headPitch - bX - pose.headPitch * 0.1 * follow * bs + talk * (0.04 + Math.sin(t * 14) * 0.03) * a.talkBob,
      pose.headYaw * (1 - follow) - bY,
      pose.headRoll - tilt + Math.sin(t * 5.3) * 0.03 * this.talkS * a.talkBob,
      'YXZ',
    );
    g.head.scale.setScalar(1 + a.talkScale * this.talkS);
    // Talking (mic or mouth): every phrase tilts and turns the head a little to a random side, eases back in the pauses.
    const TT = (this.tt ||= { on: false, r: 0, y: 0, roll: 0, yaw: 0 }), speaking = this.talkS > 0.25;
    if (speaking && !TT.on) { TT.r = (Math.random() < 0.5 ? -1 : 1) * (0.05 + Math.random() * 0.06); TT.y = (Math.random() - 0.5) * 0.14; }
    TT.on = speaking;
    const tk = a.talkTilt ?? 1;
    TT.roll += ((speaking ? TT.r : 0) * tk - TT.roll) * Math.min(1, dt * 3);
    TT.yaw += ((speaking ? TT.y : 0) * tk - TT.yaw) * Math.min(1, dt * 3);
    g.head.rotation.z += TT.roll; g.head.rotation.y += TT.yaw;
    const sway = a.idleSway, m = settings.model, rad = THREE.MathUtils.degToRad;
    // Idle arms: hanging, or "at the desk" (forearms forward, hands on keyboard / mouse with tiny typing motion).
    this.desk += ((a.idleArms === 'desk' ? 1 : 0) - this.desk) * Math.min(1, dt * 3);
    const dm = a.deskMotion ?? 1, dk = this.desk, ty = Math.sin(t * 17) * Math.sin(t * 2.3 + 1) ** 2 * dm, mo = Math.sin(t * 0.6) * dm;   // typing flutter in bursts, slow mouse drift
    g.rightArm.rotation.set(Math.sin(t * 0.9) * 0.05 * sway, 0, -0.06 - (Math.sin(t * 1.3) * 0.03 + breath * 0.1) * sway);
    g.leftArm.rotation.set(-Math.sin(t * 0.9) * 0.05 * sway, 0, 0.06 + (Math.sin(t * 1.3 + 1) * 0.03 + breath * 0.1) * sway);
    if (dk > 0.001) {
      // Sliders: reach = upper arms forward, spread = hands apart (+) / together (-).
      const reach = rad(a.deskReach ?? 26), spread = rad(a.deskSpread ?? 0);
      const e = this.elbows?.right ? 0 : reach;   // rigid arms can't bend: reach further forward instead
      g.rightArm.rotation.x += dk * (-reach - e + mo * 0.03 * sway);
      g.leftArm.rotation.x += dk * (-reach - e + ty * 0.012 * sway);
      g.rightArm.rotation.z += dk * (-0.08 - spread + mo * 0.02 * sway);
      g.leftArm.rotation.z += dk * (0.05 + spread);
    }
    // Idle hand life (hanging arms): every few seconds one arm makes a small natural move —
    // a forward swing, a slight outward lift, or a quick elbow bend — eased in and out.
    const life = a.armLife ?? 1, F = (this.fidget ||= { next: t + 4, t0: -9, side: 1, kind: 0 });
    if (t > F.next) { F.t0 = t; F.side = Math.random() < 0.5 ? -1 : 1; F.kind = Math.floor(Math.random() * 3); F.next = t + 5 + Math.random() * 9; }
    const fu = (t - F.t0) / 1.8, fw = (fu > 0 && fu < 1 ? Math.sin(Math.PI * fu) ** 2 : 0) * (1 - dk) * life;
    this.fidgetW = fw;
    if (fw > 0.001) {
      const arm = F.side > 0 ? g.leftArm : g.rightArm;
      if (F.kind === 0) { arm.rotation.x -= 0.22 * fw; (F.side > 0 ? g.rightArm : g.leftArm).rotation.x += 0.06 * fw; }
      else if (F.kind === 1) arm.rotation.z += F.side * 0.14 * fw;
      else arm.rotation.x -= 0.08 * fw;
    }
    g.rightLeg.rotation.set(0, 0, 0, 'YXZ');   // YXZ: a tracked pelvis turn (y) is applied outside swing / splay
    g.leftLeg.rotation.set(0, 0, 0, 'YXZ');

    // ---- Locomotion: walk / strafe / run (Fresh-Moves-like), plus a weight shift when standing.
    // Works with bendable knees (shin bones) and with rigid legs (whole-limb swing).
    // Body steps: when your real body shifts sideways, the feet take steps that way (instead of sliding). Turning: see turnFeet().
    const St = (this.steps ||= { sh: B?.shift || 0, v: 0 });
    const shNow = B?.shift || 0, inv = dt > 0 ? 1 / dt : 0;
    St.v += ((shNow - St.sh) * inv - St.v) * Math.min(1, dt * 6);
    St.sh = shNow;
    const stepAmt = settings.rig?.lock ? 0 : a.bodySteps ?? 1, dead = (v, d, k) => Math.sign(v) * Math.min(1, Math.max(0, Math.abs(v) - d) * k);
    const bodyX = stepAmt * dead(St.v, 1.5, 0.25);
    // Room scale: the feet step while the tracked body really moves, unless tracked legs are doing it for real.
    const Sp = (this.space ||= { x: B?.spaceX || 0, z: B?.spaceZ || 0, vx: 0, vz: 0 }), LG = pose.legs;
    Sp.vx += (((B?.spaceX || 0) - Sp.x) * inv - Sp.vx) * Math.min(1, dt * 6); Sp.vz += (((B?.spaceZ || 0) - Sp.z) * inv - Sp.vz) * Math.min(1, dt * 6);
    Sp.x = B?.spaceX || 0; Sp.z = B?.spaceZ || 0;
    const legsOn = Math.max(LG?.left.w || 0, LG?.right.w || 0), spaceStep = stepAmt * (1 - legsOn);   // ~20 px/s (a real 1 m/s) = full walk
    const w = pose.walk, wx = Math.max(-1, Math.min(1, (w?.x || 0) + bodyX + spaceStep * dead(Sp.vx, 2, 0.05))), wz = Math.max(-1, Math.min(1, (w?.z || 0) + spaceStep * dead(Sp.vz, 2, 0.05))), mag = Math.min(1, Math.hypot(wx, wz));
    const L = (this.loco ||= { speed: 0, run: 0, dirX: 0, dirZ: 1, phase: 0 });
    L.speed += (mag - L.speed) * Math.min(1, dt * 6);
    L.run += ((w?.run && mag > 0.01 ? 1 : 0) - L.run) * Math.min(1, dt * 4);
    if (mag > 0.01) { L.dirX += (wx / mag - L.dirX) * Math.min(1, dt * 6); L.dirZ += (wz / mag - L.dirZ) * Math.min(1, dt * 6); }
    L.phase += dt * (6.5 + 4 * L.run) * a.walkSpeed * (L.dirZ < -0.1 ? -1 : 1);
    const s = L.speed, run = L.run, ph = L.phase, sp = Math.sin(ph), cp = Math.cos(ph), az = Math.abs(L.dirZ);
    const jk = !!m.knees, je = !!m.elbows;
    const K = s * rad(35 + 35 * run), A = s * rad(40 + 15 * run) * a.stride * (jk ? 1 : 0.8);
    g.rightLeg.rotation.x += sp * A * az;
    g.leftLeg.rotation.x -= sp * A * az;
    g.rightLeg.rotation.z += sp * A * 0.45 * L.dirX;
    g.leftLeg.rotation.z += Math.sin(ph + Math.PI) * A * 0.45 * L.dirX;
    let kR = K * Math.max(0, -cp), kL = K * Math.max(0, cp);
    if (!jk) { g.rightLeg.rotation.x -= 0.3 * kR; g.leftLeg.rotation.x -= 0.3 * kL; kR = kL = 0; }
    g.rightArm.rotation.x -= g.rightLeg.rotation.x * 0.7;
    g.leftArm.rotation.x -= g.leftLeg.rotation.x * 0.7;
    const walkBob = s * (0.6 + 0.6 * run) * Math.abs(sp);
    g.torso.rotation.y += rad(6.5) * Math.cos(ph + rad(30)) * s * az;
    g.torso.rotation.x += rad(3 + 15 * run) * s * L.dirZ;
    g.torso.rotation.z += -rad(4) * L.dirX * s + rad(2) * sp * s;
    // Standing: slow weight shift from one leg to the other.
    const idleW = (1 - s) * a.legIdle, shift = Math.sin(t * 0.8) * idleW;
    g.leftLeg.rotation.z += -0.3 * shift / 12; g.rightLeg.rotation.z += -0.3 * shift / 12;
    g.torso.rotation.z += 0.02 * shift;
    const kIdleR = rad(8) * Math.max(0, shift), kIdleL = rad(8) * Math.max(0, -shift);
    if (jk) { kR += kIdleR; kL += kIdleL; } else { g.rightLeg.rotation.x -= 0.4 * kIdleR; g.leftLeg.rotation.x -= 0.4 * kIdleL; }
    // Leaning sideways: the weight goes onto the leg on the lean side, the other leg relaxes (knee bends, foot lifts
    // a little) and both legs angle so the hips follow the tilt. tilt > 0 leans the torso top to avatar-right (-x).
    const lw = Math.max(-1, Math.min(1, tilt / 0.45)) * (a.leanLegs ?? 1) * (1 - s);
    if (Math.abs(lw) > 0.01) {
      const rel = Math.abs(lw), kRel = rad(30) * rel;
      g.leftLeg.rotation.z -= 0.09 * lw; g.rightLeg.rotation.z -= 0.09 * lw;
      if (lw > 0) { if (jk) kL += kRel; else g.leftLeg.rotation.x -= 0.4 * kRel; g.leftLeg.rotation.x -= 0.1 * rel; }
      else { if (jk) kR += kRel; else g.rightLeg.rotation.x -= 0.4 * kRel; g.rightLeg.rotation.x -= 0.1 * rel; }
    }
    // Tracked legs (webcam sees hips / knees / ankles): blend from the walk / idle legs to the tracked ones.
    // Sitting lowers the root so the feet stay on the ground: hip height = thigh * cos(swing) + shin * cos(swing + knee).
    let drop = 0;
    if (LG && legsOn > 0.001) {
      const l1 = 0.5 + Math.max(1, Math.min(10, Math.round(m.kneeRow))), l2 = 12 - l1, feet = [];
      for (const side of ['left', 'right']) {
        const T = LG[side], leg = side === 'left' ? g.leftLeg : g.rightLeg, k = side === 'left' ? kL : kR;
        const swing = jk ? T.rx : T.rx + 0.5 * T.knee;   // rigid legs point between thigh and shin
        leg.rotation.x += (swing - leg.rotation.x) * T.w;
        leg.rotation.z += (T.rz - leg.rotation.z) * T.w;
        leg.rotation.y += ((T.ry || 0) - leg.rotation.y) * T.w;
        const kt = jk ? T.knee : 0;
        if (side === 'left') kL += (kt - k) * T.w; else kR += (kt - k) * T.w;
        feet.push(12 + ((jk ? l1 * Math.cos(T.rx) + l2 * Math.cos(T.rx + T.knee) : 12 * Math.cos(swing)) - 12) * T.w);   // how far below the hip this foot is
      }
      drop = LG.sit * Math.max(0, 12 - Math.max(...feet));
    }
    // Turning the body: the feet step round after it.
    const tf = this.turnFeet(dt, g.torso.rotation.y, pose.desk ? 0 : a.bodySteps ?? 1, LG?.sit || 0);
    for (const side of ['left', 'right']) {
      const leg = g[side + 'Leg'], f = tf[side], free = settings.rig?.lock ? 1 : 1 - (LG?.[side].w || 0);   // really tracked legs turn by themselves
      leg.rotation.y += f.yaw * free;
      leg.rotation.x -= 0.4 * f.lift * free;
      if (jk) { if (side === 'left') kL += 0.85 * f.lift * free; else kR += 0.85 * f.lift * free; }
      const x = side === 'left' ? 2 : -2;   // the hips turn with the legs, so they stay under the body
      leg.position.x = x * Math.cos(leg.rotation.y); leg.position.z = -x * Math.sin(leg.rotation.y);
    }
    this.root.position.set((0.3 * shift + (B?.shift || 0) + (B?.spaceX || 0) + Math.sin(t * 0.45) * 0.25 * bs) * m.scale, (-walkBob - drop) * m.scale, (B?.spaceZ || 0) * m.scale);
    this.baseYaw = pose.turn || 0;   // facing for follow cameras (without the turn-around spin)
    this.root.rotation.y = (pose.turn || 0) + (B?.spin || 0);   // scripted turn + turned away from the camera (spin round)

    // Tracked arms: blend from the idle pose towards the tracked rotation.
    // Arm rotations come in avatar space; the arms hang off the torso, so undo its rotation.
    // Locked (default): a tracked arm ignores the walk swing. Unlocked: the swing takes over while walking.
    const lock = settings.arms.lockWhileWalking !== false, walkW = lock ? 1 : 1 - 0.85 * s;
    for (const side of ['left', 'right']) {
      const arm = pose.arms?.[side];
      if (!arm || arm.w < 0.001) continue;
      const group = side === 'left' ? g.leftArm : g.rightArm;
      _idleQ.copy(group.quaternion);
      _armQ.copy(g.torso.quaternion).invert().multiply(arm.q);
      group.quaternion.copy(_idleQ).slerp(_armQ, arm.w * walkW);
      // Tracked arms held still would freeze: add a faint living sway on top (scaled by how tracked the arm is).
      const ph = side === 'left' ? 1.7 : 0, lw = (a.armLife ?? 1) * arm.w * walkW;
      if (lw > 0.001) group.quaternion.multiply(_emoQ.setFromEuler(_emoE.set(Math.sin(t * 0.9 + ph) * 0.008 * lw, 0, Math.sin(t * 0.6 + ph) * 0.006 * lw)));   // barely: tracking already moves
    }

    // Elbows: a slight idle bend, blended towards the tracked bend. Knees: walk + weight shift.
    for (const side of ['left', 'right']) {
      const bone = this.elbows?.[side];
      if (!bone) continue;
      const idle = THREE.MathUtils.degToRad(a.elbowBend) + Math.sin(t * 1.1 + (side === 'left' ? 1 : 0)) * 0.04 * sway + rad(15) * s
        + dk * (rad(a.deskBend ?? 50) + (side === 'left' ? ty * 0.05 : mo * 0.03) * sway)
        + (this.fidget?.kind === 2 && (this.fidget.side > 0) === (side === 'left') ? rad(35) * (this.fidgetW || 0) : 0);
      _elbowIdle.setFromAxisAngle(X_AXIS, -idle);
      const arm = pose.arms?.[side];
      bone.quaternion.copy(_elbowIdle);
      if (arm && arm.w > 0.001 && arm.qe) bone.quaternion.slerp(arm.qe, arm.w * walkW);
    }
    this.knees.right?.quaternion.setFromAxisAngle(X_AXIS, kR);
    this.knees.left?.quaternion.setFromAxisAngle(X_AXIS, kL);

    // ---- Moods (eyes + body, never the mouth) and body emotes. Applied after tracking so emotes win.
    const mt = pose.eyes || MOODS[pose.mood] || {}, mv = (this.mv ||= { lid: 0, tilt: 0, pupil: 0, pitch: 0, bob: 0, arm: 0, torso: 0, still: 0, gazeY: 0, eyeH: 0, noblink: 0, bounce: 0, lidL: 0, lidR: 0, lidTilt: 0, eyeHL: 0, eyeHR: 0, gazeX: 0, lidLow: 0, lidLowL: 0, lidLowR: 0, closed: 0, closedL: 0, closedR: 0 });
    for (const k in mv) if (k !== 'closedStyle') mv[k] += ((mt[k] || 0) - mv[k]) * Math.min(1, dt * 6);
    mv.closedStyle = mt.closedStyle || 'line';
    if (pose.mood === 'surprised' && this.prevMood !== 'surprised') this.hopT = t;
    this.prevMood = pose.mood;
    const hopU = (t - (this.hopT ?? -9)) / 0.3;
    if (hopU >= 0 && hopU < 1) this.root.position.y += Math.sin(Math.PI * hopU) * 0.9 * m.scale;
    g.head.rotation.x += mv.pitch; g.head.rotation.z += Math.sin(t * 6) * mv.bob + mv.tilt;
    this.root.position.y += Math.abs(Math.sin(t * 5)) * 0.3 * mv.bounce * m.scale;
    g.torso.rotation.x += mv.torso;
    g.rightArm.rotation.z += mv.arm; g.leftArm.rotation.z -= mv.arm;

    const E0 = (this.emo ||= { id: '', w: 0, u: 0 });
    if (pose.emote) { E0.id = pose.emote; E0.u = pose.emoteT || 0; }
    E0.w += ((pose.emote ? 1 : 0) - E0.w) * Math.min(1, dt * 6);
    if (E0.w > 0.002) {
      const u = E0.u, ew = E0.w, id = E0.id, sc = m.scale;
      const slerpArm = (group, x, y, zr) => { _emoQ.setFromEuler(_emoE.set(x, y, zr)); group.quaternion.slerp(_emoQ, ew); };
      if (id === 'wave') {
        const o = Math.sin(u * 10);
        slerpArm(g.rightArm, 0, 0, -2.5 + (je ? 0.25 : 0.35) * o);
        const eb = this.elbows.right;
        if (eb) eb.quaternion.slerp(_elbowIdle.setFromAxisAngle(X_AXIS, -rad(40 + 20 * o)), ew);
      } else if (id === 'nod') {
        g.head.rotation.x += 0.3 * Math.sin(u * 9) * Math.max(0, 1 - u / 1.2) * ew;
      } else if (id === 'headbang') {
        const b = Math.max(0, Math.sin(u * 12));
        g.head.rotation.x += 0.5 * b * ew; g.torso.rotation.x += 0.12 * b * ew;
      } else if (id === 'dance') {
        const o = Math.sin(u * 5);
        this.root.position.y -= 0.8 * Math.abs(o) * ew * sc;
        g.torso.rotation.z += 0.15 * o * ew;
        const lift = 0.6 + 0.4 * o;
        slerpArm(g.rightArm, 0, 0, -lift); slerpArm(g.leftArm, 0, 0, lift);
        if (jk) {
          for (const side of ['left', 'right']) this.knees[side]?.quaternion.premultiply(_emoQ.setFromAxisAngle(X_AXIS, rad(20) * Math.abs(o) * ew));
        } else { g.rightLeg.rotation.x += 0.15 * o * ew; g.leftLeg.rotation.x -= 0.15 * o * ew; }
      }
    }

    // ---- Audio bounce (PNGtuber style): the whole character hops lightly and swells with your voice.
    const ab = a.audioBounce ?? 0, tb = (this.talkS || 0) * ab;
    this.root.position.y += Math.abs(Math.sin(t * 9)) * 0.7 * tb * m.scale;
    this.root.scale.setScalar(m.scale * (1 + 0.03 * tb));

    // ---- Idle actions: arms untracked for a while -> scratch head / stretch / check watch now and then.
    const armSeen = Math.max(pose.arms?.left?.w || 0, pose.arms?.right?.w || 0) > 0.05;
    const IA = (this.act ||= { id: '', t0: 0, dur: 0, next: t + 12, quiet: t });
    if (((armSeen || !a.idleActions) && !IA.preview) || pose.emote) { IA.quiet = t; if (IA.id && t - IA.t0 < IA.dur - 0.6) IA.t0 = t - IA.dur + 0.6; }
    if (!IA.id && t > IA.next && t - IA.quiet > (a.idleActDelay ?? 8)) {
      IA.id = ['scratch', 'stretch', 'watch'][Math.floor(Math.random() * 3)]; IA.t0 = t; IA.dur = IA.id === 'stretch' ? 3.2 : 2.8;
    }
    if (IA.id) {
      const u = (t - IA.t0) / IA.dur;
      if (u >= 1) { IA.id = ''; IA.preview = false; IA.next = t + 10 + Math.random() * 14; }
      else {
        const w = Math.min(1, u / 0.18, (1 - u) / 0.2), ww = w * w * (3 - 2 * w);
        const arm = (group, x, y, zr) => { _emoQ.setFromEuler(_emoE.set(x, y, zr)); group.quaternion.slerp(_emoQ, ww); };
        const bend = (side, deg) => this.elbows?.[side]?.quaternion.slerp(_elbowIdle.setFromAxisAngle(X_AXIS, -rad(deg)), ww);
        if (IA.id === 'scratch') {        // right hand up to the side of the head, scratching
          arm(g.rightArm, -0.95, 0, -1.95); bend('right', 132 + 7 * Math.sin(t * 10) * Math.max(0, Math.min(1, (u - 0.15) * 6, (0.85 - u) * 6)));   // gentle scratch, eased in and out
          g.head.rotation.z += 0.12 * ww; g.head.rotation.x += 0.06 * ww;
        } else if (IA.id === 'stretch') { // both arms straight up, lean back
          arm(g.rightArm, 0, 0, -2.95); arm(g.leftArm, 0, 0, 2.95); bend('right', 12); bend('left', 12);
          g.torso.rotation.x -= 0.09 * ww; g.head.rotation.x -= 0.25 * ww;
        } else {                          // left forearm up in front, glance down at the "watch"
          arm(g.leftArm, -1.2, 0, 0.3); bend('left', 100);
          g.head.rotation.x += 0.35 * ww; g.head.rotation.y += 0.2 * ww;
        }
      }
    }

    // Arm collision: an arm swung inwards (into the chest, or across the head when raised) is pushed back out
    // to the body's edge; the more it points forward, the further across the body it may reach.
    if (a.armCollide !== false) for (const [grp, side] of [[g.rightArm, 1], [g.leftArm, -1]]) {
      const d = _armDir.set(0, -1, 0).applyQuaternion(grp.quaternion), inward = d.x * side;   // right arm sits at -x: inward = +x
      const allow = 0.08 + 0.95 * Math.max(0, d.z);
      if (inward > allow) grp.quaternion.premultiply(_emoQ.setFromAxisAngle(_Z_AXIS, -side * (Math.asin(Math.min(1, inward)) - Math.asin(Math.min(1, allow)))));
    }
    if (a.armCollide !== false) this.handContacts(g);
    if (this.hairBones) this.updateHair(pose, settings.model.hairAmount);
    // The designed face (Face designer) takes over the eyes and / or mouth, over the skin with its Default face (not the Normal one).
    const rig = settings.face.rig;
    const noMouth = !!settings.audio?.mouthOff;   // Disable mouth: the skin's own mouth, nothing drawn over it
    this.faceRig.update(rig, rigInput(pose), this.tone, settings.model, noMouth);
    const dEyes = !!rig?.useEyes, dMouth = !!rig?.useMouth && !noMouth;
    // Eyes handled by the 3D eye layer don't need texture patches; the rest fall back to the texture.
    const E = pose.noEyeLayer || dEyes ? null : this.eyes;
    if (this.eyes) this.eyes.group.visible = !!E;
    // Shoulders: an arm raised above the horizontal lifts its shoulder (up to ~1.3 px) and pushes it out a little,
    // so a raised arm reads as a shoulder move instead of a block rotating in place.
    for (const [grp, sx] of [[g.rightArm, -1], [g.leftArm, 1]]) {
      grp.userData.rest ||= grp.position.clone();
      const up = Math.max(0, Math.min(1, (_shDir.set(0, -1, 0).applyQuaternion(grp.quaternion).y + 0.15) / 1.15));
      const k = up * up * (3 - 2 * up);
      grp.position.set(grp.userData.rest.x + sx * 0.35 * k, grp.userData.rest.y + 1.3 * k, grp.userData.rest.z);
    }
    // Hands touching the chest, the other arm or each other.
    if (pose.desk) for (const side of ['left', 'right']) {   // hands on the desk: the desk stands still while the torso moves
      const c = pose.touch?.[side];
      if (c?.world > 0.5) { _hA.set(c.x, c.y, c.z).sub(g.torso.position).applyQuaternion(_emoQ.copy(g.torso.quaternion).invert()); pose.touch = { ...pose.touch, [side]: { ...c, x: _hA.x, y: _hA.y, z: _hA.z } }; }
    }
    if (pose.touch && E0.w < 0.5 && !IA.id) { if (pose.touch.left) this.reach(g.leftArm, 'left', pose.touch.left); if (pose.touch.right) this.reach(g.rightArm, 'right', pose.touch.right); }
    // Eye contact: the pupils turn towards the camera (counter to the head), so the character keeps looking into
    // the lens while you look around / tilt your head. 0 = tracked gaze only, 1 = locked on the camera.
    const ec = pose.desk?.eyes ? 0 : settings.face.eyeContact ?? 0;
    if (E && ec > 0 && this.camPos) {
      this.root.updateMatrixWorld(true);
      const v = g.head.worldToLocal(_ecV.copy(this.camPos));
      v.y -= 3.5;   // eye height in the head (pivot at the neck)
      if (v.z > 1) {
        // dead zone (a camera a little above / beside the eyes is still "looking at you"), then ~26° (x) / ~40° (y) = edge
        const k = (x, dz, full) => Math.sign(x) * Math.min(1, Math.max(0, Math.abs(x) - dz) / full);
        const cx = k(Math.atan2(v.x, v.z), 0.04, 0.42), cy = k(Math.atan2(v.y, Math.hypot(v.x, v.z)), 0.1, 0.6);
        // The camera is the resting centre; your own eye movement still moves the pupils from there (1 = locked: camera only).
        const tw = ec >= 1 ? 0 : 1, cl = (x) => Math.max(-1, Math.min(1, x));
        pose = { ...pose, lookX: cl(cx * ec + (pose.lookX || 0) * tw), lookY: cl(cy * ec + (pose.lookY || 0) * tw) };
      }
    }
    E?.update(pose, settings, dt, this.mv);
    const both = E && E.count === 2;
    this.setFace({
      eyeR: !dEyes && pose.blinkR && !E?.has.right, eyeL: !dEyes && pose.blinkL && !E?.has.left,
      mouth: !dMouth && !noMouth && (settings.face.mouthFaces || pose.forceMouth) ? pose.mouthLevel : 0,
      lookX: both || dEyes ? 0 : Math.round(pose.lookX || 0), lookY: both || dEyes ? 0 : Math.round(pose.lookY || 0), brow: both || dEyes ? 0 : Math.round(pose.brow || 0),
      skipCols: E?.cols, designedEyes: dEyes, designedMouth: dMouth,
    });
    for (const j of this.joints) j.update();
    this.dangles.update(dt, this.root, this.root.scale.x, settings.model, { t, talk, level: pose.mouthLevel || 0, wiggle: pose.noseWiggle || 0 });
  }

  /**
   * Hair hangs from the top of the head: a springy copy of the head's rotation trails the real
   * one, and the difference bends the hair, so it leans away from each turn or nod and settles.
   */
  updateHair(pose, amount) {
    const target = [pose.headPitch, pose.headYaw, pose.headRoll + pose.lean];
    const h = (this.hair ||= { t: 0, x: [0, 0, 0], v: [0, 0, 0] });
    const dt = pose.t - h.t;
    h.t = pose.t;
    if (!(dt > 0 && dt < 0.25)) { h.x = [...target]; h.v = [0, 0, 0]; }   // first frame, or back after a pause: at rest
    else for (let left = dt; left > 1e-6; left -= 1 / 120) {             // small steps keep the spring stable at low FPS
      const s = Math.min(left, 1 / 120);
      for (let a = 0; a < 3; a++) {
        h.v[a] += (HAIR_SPRING ** 2 * (target[a] - h.x[a]) - 2 * HAIR_DAMPING * HAIR_SPRING * h.v[a]) * s;
        h.x[a] += h.v[a] * s;
      }
    }
    // At amount 1 the bottom row leans at most ~17°; the bend is shared out along the chain.
    const bend = (a) => THREE.MathUtils.clamp(h.x[a] - target[a], -0.6, 0.6) * 0.5 * amount / this.hairBones.length;
    for (const b of this.hairBones) b.rotation.set(bend(0), bend(1), bend(2), 'YXZ');
  }

  /** Place the nametag in world space. Must run after update() and before render(). */
  updateNametag(camera, settings) {
    const n = settings.nametag;
    if (!n?.enabled) { this.nametag.group.visible = false; return; }
    // The typed name; else a username from settings imported from the website version; else "Player".
    const text = n.text?.trim() || settings.skin.username?.trim() || 'Player';
    this.nametag.group.visible = true;
    this.nametag.setText(text, {
      fontSize: n.fontSize, color: n.color, bgColor: n.bgColor,
      bgAlpha: n.bgAlpha, shadow: n.shadow, scale: n.scale, font: n.font,
    });
    this.root.updateMatrixWorld(true);
    this.nametag.update(this.groups.head, this.root.scale.x, n.mode, camera, n.offsetY);
  }
}
