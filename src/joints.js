// Elbows and knees. The limb is split at the joint: both halves run on to the plane half way between them (like a mitred
// picture frame), so a bend has a clean square corner instead of one stretched row cutting it off.
import * as THREE from 'three';

const ZONE = 4;        // px either side of the joint whose pixels stretch (outside of the bend) or squash (inside)
const MAX_T = 1.15;    // sharpest corner: tan(half the bend), about 98 degrees; tighter bends get a small bevel

export const UPPER = 0, ROW = 1, LOWER = 2;   // the joint's row of pixels spans both halves: UPPER end and ROW end

/**
 * Where a joint vertex goes. p: rest position, relative to the joint (y up the limb).
 * bend: { hx, hz: direction the lower half folds towards, t: tan(half angle), c, s: cos / sin of the palm turn }.
 * The result is in the half's own frame: the bone still applies the bend and the turn. The forearm turns as one solid
 * block below the joint's row; the row itself stays square with the upper arm.
 */
export function jointVertex(p, part, bend, out) {
  const { hx, hz, t, c, s } = bend, { x, y, z } = p, k = Math.max(0, 1 - Math.abs(y) / ZONE);
  out.x = x; out.z = z;
  if (part === LOWER) { out.y = y - ((x * c + z * s) * hx + (z * c - x * s) * hz) * t * k; return out; }
  const end = (x * hx + z * hz) * t * k;
  out.y = part === UPPER ? y + end : y - end;
  if (part === ROW) { out.x = x * c - z * s; out.z = z * c + x * s; }   // undo the turn the bone will add
  return out;
}

const _tw = new THREE.Quaternion(), _sw = new THREE.Quaternion(), _dir = new THREE.Vector3(), _dirInv = new THREE.Quaternion(), _o = { x: 0, y: 0, z: 0 };
/** Split a joint rotation into the bend and the turn about the limb. */
export function jointBend(q) {
  const n = Math.hypot(q.y, q.w);
  if (n > 1e-6) _tw.set(0, q.y / n, 0, q.w / n); else _tw.identity();
  _sw.copy(q).multiply(_dirInv.copy(_tw).invert());
  _dir.set(0, -1, 0).applyQuaternion(_sw);
  const h = Math.hypot(_dir.x, _dir.z), ang = Math.atan2(h, -_dir.y);
  const twist = 2 * Math.atan2(_tw.y, _tw.w);
  return { hx: h > 1e-5 ? _dir.x / h : 0, hz: h > 1e-5 ? _dir.z / h : 0, t: Math.min(MAX_T, Math.tan(Math.min(1.5, ang / 2))), c: Math.cos(twist), s: Math.sin(twist) };
}

export class Joint {
  constructor(geo, splitY, bone) {
    const P = geo.attributes.position, N = geo.attributes.normal, S = geo.attributes.skinIndex;
    P.setUsage(THREE.DynamicDrawUsage); N.setUsage(THREE.DynamicDrawUsage);
    Object.assign(this, { P, N, bone, splitY, last: null });
    this.verts = [];
    for (let q = 0; q < P.count; q += 4) {   // faces are 4 vertices each
      const mid = (P.getY(q) + P.getY(q + 1) + P.getY(q + 2) + P.getY(q + 3)) / 4 - splitY;
      const row = mid > -0.75 && !(mid < -0.25 && N.getY(q) > 0.5);   // this face belongs to the joint's row
      for (let i = q; i < q + 4; i++) if (Math.abs(P.getY(i) - splitY) < ZONE)
        this.verts.push({ i, p: { x: P.getX(i), y: P.getY(i) - splitY, z: P.getZ(i) }, part: S.getX(i) === 0 ? UPPER : row ? ROW : LOWER, nx: N.getX(i), nz: N.getZ(i) });
    }
  }
  update() {
    const q = this.bone.quaternion;
    if (this.last && Math.abs(this.last.dot(q)) > 0.9999999) return;
    (this.last ||= new THREE.Quaternion()).copy(q);
    const b = jointBend(q), { P, N } = this;
    for (const v of this.verts) {
      jointVertex(v.p, v.part, b, _o);
      P.setXYZ(v.i, _o.x, _o.y + this.splitY, _o.z);
      if (v.part === ROW) { N.setX(v.i, v.nx * b.c - v.nz * b.s); N.setZ(v.i, v.nz * b.c + v.nx * b.s); }
    }
    P.needsUpdate = N.needsUpdate = true;
  }
}
