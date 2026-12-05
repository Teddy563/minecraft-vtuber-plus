// The trackers update at the webcam rate (~30 Hz) and their filters hold the value between updates,
// so at 60+ fps the model would move in steps. This follows those stepped targets with a short
// one-pole filter (tau ~ 25 ms, i.e. under one tracker frame of extra latency) so motion is continuous.
import * as THREE from 'three';

const HEAD = ['headYaw', 'headPitch', 'headRoll', 'lean', 'lookX', 'lookY'];
const BODY = ['roll', 'yaw', 'lean', 'fwd', 'shift', 'w'];

export class RenderSmoother {
  constructor(tau = 0.025) {
    this.tau = tau;
    this.v = {}; this.body = { roll: 0, yaw: 0, lean: 0, fwd: 0, shift: 0, w: 0 };
    const arm = () => ({ q: new THREE.Quaternion(), qe: new THREE.Quaternion(), w: 0, seen: false, init: false });
    this.arms = { left: arm(), right: arm() };
  }

  /** Returns a smoothed copy of pose (the filters' own state is left untouched). */
  apply(pose, dt) {
    const a = 1 - Math.exp(-Math.max(dt, 1e-4) / this.tau);
    const out = { ...pose };
    for (const k of HEAD) { const t = pose[k] || 0, c = this.v[k] ?? t; out[k] = this.v[k] = c + (t - c) * a; }
    if (pose.body) {
      out.body = { ...pose.body };
      for (const k of BODY) { const c = this.body[k]; out.body[k] = this.body[k] = c + (pose.body[k] - c) * a; }
    }
    if (pose.arms) {
      out.arms = {};
      for (const side of ['left', 'right']) {
        const src = pose.arms[side], s = this.arms[side];
        if (!s.init) { s.q.copy(src.q); s.qe.copy(src.qe); s.init = true; }
        else if (src.w > 0.01) { s.q.slerp(src.q, a); s.qe.slerp(src.qe, a); }   // idle (w ~ 0) arms are not drawn from q
        s.w = src.w; s.seen = src.seen;
        out.arms[side] = { q: s.q, qe: s.qe, w: s.w, seen: s.seen };
      }
    }
    return out;
  }
}
