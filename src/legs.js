// Body-pose landmarks 23-28 (hips, knees, ankles) -> Minecraft leg rotations, plus a sitting amount.
//
// Per avatar side (avatar space, +z forward, +x = avatar left): the thigh direction hip -> knee gives the leg
// group's rotation (x = swing forward/back, z = splay) and the angle between thigh and shin gives the knee bend.
// Each is One-Euro filtered. A leg needs hip, knee and ankle visible (with hysteresis); when one drops out the
// last pose is held for HOLD seconds, then the weight w fades to 0 so the idle / walk legs come back.
// A seated desk webcam never sees the lower body, so w stays 0 and nothing changes.
// Sitting: thighs near horizontal with bent knees eases `sit` to 1, which pulls the pose to thighs forward /
// shins down (the avatar then lowers its root so the feet stay on the ground).
import * as THREE from 'three';
import { OneEuro, minCutoff } from './tracking.js';
import { clampN, smoothstep } from './arms.js';

const HOLD = 1.5;
const IDX = { left: [23, 25, 27], right: [24, 26, 28] };   // subject's own left/right: hip, knee, ankle
const rad = THREE.MathUtils.degToRad;
const _t = new THREE.Vector3(), _s = new THREE.Vector3();
const inFrame = (p) => p && p.x > -0.05 && p.x < 1.05 && p.y > -0.05 && p.y < 1.05;

export class LegFilter {
  constructor() {
    // f: filtered measurement; rx / rz / knee: final values for the model (after the sit blend); w: 0 = idle legs, 1 = tracked
    const side = () => ({ w: 0, rx: 0, rz: 0, knee: 0, f: { rx: 0, rz: 0, knee: 0 }, seen: false, lost: 0, init: false, eu: { rx: new OneEuro(), rz: new OneEuro(), knee: new OneEuro() } });
    this.out = { left: side(), right: side(), sit: 0 };
    this.img = undefined; this.acc = 0;
  }

  reset() {
    for (const L of [this.out.left, this.out.right]) { L.w = 0; L.seen = L.init = false; for (const e of Object.values(L.eu)) e.reset(); }
    this.out.sit = 0;
  }

  update(image, world, settings, dt) {
    const s = settings.legs, mirror = settings.tracking.mirror, o = this.out, sgn = mirror ? -1 : 1;
    this.acc += dt;
    const fresh = !image || image !== this.img;
    this.img = image;
    const dtF = fresh ? Math.min(0.2, this.acc) : 0;
    if (fresh) this.acc = 0;
    const on = !!(s.track && settings.arms.enabled && world && image);
    const hi = s.minVisibility, mc = minCutoff(s.smoothing);
    for (const side of ['left', 'right']) {
      const L = o[side], sg = side === 'left' ? 1 : -1;
      const [h, k, a] = IDX[(side === 'left') !== mirror ? 'left' : 'right'];   // avatar-left is the subject's right when mirrored
      if (fresh) {
        const th = L.seen ? hi * 0.55 : hi;
        let got = on && [h, k, a].every((i) => (image[i]?.visibility ?? 0) >= th && inFrame(image[i]));
        if (got) {
          _t.set((world[k].x - world[h].x) * sgn, -(world[k].y - world[h].y), -(world[k].z - world[h].z));
          _s.set((world[a].x - world[k].x) * sgn, -(world[a].y - world[k].y), -(world[a].z - world[k].z));
          const lt = _t.length(), ls = _s.length();
          got = lt > 0.05 && ls > 0.05;
          if (got) {
            _t.divideScalar(lt); _s.divideScalar(ls);
            let bend = Math.acos(clampN(_t.dot(_s), -1, 1));
            bend = Math.min(rad(150), bend * smoothstep(rad(8), rad(20), bend));   // snap straight, a knee only bends one way
            // dir = (sin z, -cos z cos x, -cos z sin x) for rotation order XYZ: solve for x (swing) and z (splay)
            const rx = clampN(Math.atan2(-_t.z, -_t.y), -2.4, 1.3), rz = clampN(Math.asin(clampN(_t.x, -1, 1)) * sg, -0.6, 1.5) * sg;
            if (!L.init) { L.init = true; for (const e of Object.values(L.eu)) e.reset(); }
            L.f.rx = L.eu.rx.step(rx, dtF, mc, 2); L.f.rz = L.eu.rz.step(rz, dtF, mc, 2); L.f.knee = L.eu.knee.step(bend, dtF, mc, 1.5);
          }
        }
        L.seen = got;
        L.lost = got ? 0 : L.lost + dtF;
        if (L.lost > HOLD) { L.init = false; for (const e of Object.values(L.eu)) e.reset(); }
      }
      L.w += ((L.seen || (L.init && L.lost < HOLD) ? 1 : 0) - L.w) * Math.min(1, dt * (L.seen ? 8 : 3));
    }
    // Sitting: thighs near horizontal (50..75 degrees forward) with a bent knee (40..70 degrees).
    let sum = 0, n = 0;
    for (const L of [o.left, o.right]) if (L.w > 0.5) { sum += smoothstep(rad(50), rad(75), -L.f.rx) * smoothstep(rad(40), rad(70), L.f.knee); n++; }
    const target = s.sit && n ? sum / n : 0;
    o.sit += (target - o.sit) * Math.min(1, dt * (target > o.sit ? 4 : 6));
    // Sit pose: thighs forward, shins straight down.
    const q = 0.7 * o.sit;
    for (const L of [o.left, o.right]) {
      L.rx = L.f.rx + (-Math.PI / 2 - L.f.rx) * q;
      L.rz = L.f.rz * (1 - q);
      L.knee = L.f.knee + (-L.rx - L.f.knee) * q;
    }
    return o;
  }
}
