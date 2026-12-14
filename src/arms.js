// Body-pose landmarks -> Minecraft arm rotations.
//
// The arm block's inner face (towards the body when hanging) is the palm. The hand's
// knuckle line (index minus pinky) gives which way the block's front should face:
// palm towards the body -> knuckles forward -> front faces forward (the rest pose);
// palm towards the camera -> knuckles point sideways -> inner face turns to the front.
//
// With elbows: the upper arm points shoulder -> elbow and the forearm bends at a hinge.
// When the arm is fairly straight the whole arm turns with the hand; as the elbow bends,
// the bend decides the upper arm's turn and the hand only twists the forearm.
// Without elbows: the rigid arm points at the wrist (or elbow) and turns with the hand.
//
// Robustness: every landmark has a visibility flag with hysteresis and a One-Euro filter. A landmark
// that drops out is held and extrapolated for a moment (decaying velocity). Hands that vanish next to
// the head are read as "hands behind the head" (wrists at the back of the head, elbows out and up).
// The elbow bend comes from the full-depth 3D angle, snaps to straight above ~170 degrees, and
// shoulder / elbow joint limits keep guessed poses plausible. Only a long timeout falls back to idle.
import * as THREE from 'three';
import { OneEuro, minCutoff } from './tracking.js';

// MediaPipe pose landmark indices (subject's own left/right).
const IDX = {
  left:  { shoulder: 11, elbow: 13, wrist: 15, pinky: 17, index: 19, thumb: 21 },
  right: { shoulder: 12, elbow: 14, wrist: 16, pinky: 18, index: 20, thumb: 22 },
};
const DOWN = new THREE.Vector3(0, -1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);   // front of the arm block / knuckle line of a resting hand
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const S = new THREE.Vector3(), E = new THREE.Vector3(), W = new THREE.Vector3();
const _u = new THREE.Vector3(), _f = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _h = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _qU = new THREE.Quaternion(), _qE = new THREE.Quaternion(), _qT = new THREE.Quaternion(), _qW = new THREE.Quaternion();

/** Signed angle from a to b around axis (a and b unit, perpendicular to axis). */
const signedAngle = (a, b, axis) => Math.atan2(_c.crossVectors(a, b).dot(axis), a.dot(b));
export const smoothstep = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
/** v with its component along unit axis removed, normalised; false if too small. */
const perpTo = (v, axis, out) => { out.copy(v).addScaledVector(axis, -v.dot(axis)); const l = out.length(); if (l < 1e-4) return false; out.divideScalar(l); return true; };

/** Blocky arms look bad turned diagonally: ease an angle towards the nearest quarter turn (k 0 = as is, 1 = strong), sweeping quickly through the diagonals. */
export const flatTurn = (a, k) => a - k * Math.sin(4 * a) / 4;

const rad = THREE.MathUtils.degToRad;
export const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
const _r = new THREE.Vector3(), _prev = new THREE.Vector3(), _Sd = new THREE.Vector3(), _Ed = new THREE.Vector3(), _Wd = new THREE.Vector3();
const _ax = new THREE.Vector3(), _ud = new THREE.Vector3(), _fd = new THREE.Vector3();
const BETA = 5, MAX_BEND = rad(125), MAX_TWIST = rad(90), SNAP_LO = rad(10), SNAP_HI = rad(24), INWARD = -0.35;

// Gesture assist: clean directions an extended arm is pulled towards (avatar-left; x is mirrored for the right arm).
const R2 = Math.SQRT1_2;
const CLEAN = [[0, 0, 1], [1, 0, 0], [0, 1, 0], [0, -1, 0], [0, R2, R2], [0, -R2, R2], [R2, 0, R2], [R2, R2, 0], [R2, -R2, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
const _t = new THREE.Vector3(), _tb = new THREE.Vector3();

/** Pull unit R towards the nearest clean direction: dead zone inside 75% of the cone, smooth ramp out to the cone edge (no pop). */
function snapDir(R, sg, k, str) {
  const cone = rad(30) * str;
  if (cone <= 0 || k <= 0) return R;
  let ba = Infinity;
  for (const c of CLEAN) { _t.set(c.x * sg, c.y, c.z); const a = Math.acos(clampN(R.dot(_t), -1, 1)); if (a < ba) { ba = a; _tb.copy(_t); } }
  if (ba >= cone) return R;
  const remain = 1 - k * (1 - smoothstep(0.75 * cone, cone, ba));   // fraction of the angle kept
  return R.lerp(_tb, 1 - remain).normalize();
}

/** Keep an upper-arm direction (unit) from pointing too far across the body. side: +1 avatar left (+x), -1 right. */
const _fq = new THREE.Quaternion(), _fm = new THREE.Matrix4(), _fx = new THREE.Vector3(), _fy = new THREE.Vector3(), _fz = new THREE.Vector3();
/**
 * Vanilla arm: one straight block pointing along f (unit). Forward it turns then tilts, like the game, so the hand stays
 * level; hanging or out to the side it just swings there the short way. Never rolls round its own length.
 */
/** Trailer-style raise: an arm pointing up (a hand by the face) leans out from the head by up to deg; hanging arms are untouched. */
export function leanOut(f, sg, deg) {
  const a = THREE.MathUtils.degToRad(deg) * smoothstep(-0.15, 0.45, f.y);
  return a > 0 ? f.applyAxisAngle(Z_AXIS, -sg * a) : f;
}
export function flatArm(f, out) {
  out.setFromUnitVectors(DOWN, f);
  const w = smoothstep(0.15, 0.5, f.z);
  if (w <= 0) return out;
  _fx.set(f.z, 0, -f.x).normalize(); _fy.copy(f).negate(); _fz.crossVectors(_fx, _fy);
  return out.slerp(_fq.setFromRotationMatrix(_fm.makeBasis(_fx, _fy, _fz)), w);
}
function limitUpper(n, side) {
  if (n.x * side < INWARD) {
    n.x = INWARD * side;
    const k = Math.sqrt(1 - INWARD * INWARD) / (Math.hypot(n.y, n.z) || 1);
    n.y *= k; n.z *= k;
  }
  return n;
}

/**
 * Reach direction (unit, avatar space) from shoulder point S to P of an extended arm with total length L:
 * full depth, forward component inferred from the 2D foreshortening, then pulled to a clean direction.
 */
function assistReach(S, P, L, sg, k, str, out) {
  const dx = P.x - S.x, dy = P.y - S.y, dz = P.z - S.z, lat = Math.hypot(dx, dy);
  out.set(dx, dy, dz);
  const fw = smoothstep(0.8, 0.5, lat / L) * (1 - smoothstep(-0.1 * L, -0.3 * L, dz)) * k;   // short on screen and not clearly pointing away
  if (fw > 0) out.lerp(_tb.set(dx, dy, Math.sqrt(Math.max(0, L * L - lat * lat))).normalize(), fw);
  if (out.lengthSq() < 1e-8) out.set(0, 0, 1);
  limitUpper(out.normalize(), sg);
  return snapDir(out, sg, k, str);
}

const lmState = () => ({
  p: new THREE.Vector3(), v: new THREE.Vector3(), vis: false, init: false, lost: 0, oof: false, sus: 0,
  eu: [new OneEuro(), new OneEuro(), new OneEuro()], img: null, goodImg: null,
});

export class ArmFilter {
  constructor() {
    // q: upper-arm rotation in avatar (root) space; qe: elbow rotation relative to the upper arm;
    // w: 0 = idle pose, 1 = fully tracked; hand: last seen knuckle direction (avatar space).
    const arm = () => ({
      q: new THREE.Quaternion(), qe: new THREE.Quaternion(), w: 0, seen: false, held: false,
      bendDir: new THREE.Vector3(0, 0, 1), hand: new THREE.Vector3(0, 0, 1), handSeen: false,
      handEu: [new OneEuro(), new OneEuro(), new OneEuro()],
      lm: { S: lmState(), E: lmState(), W: lmState() }, upperLen: 0.28, foreLen: 0.25,
      behind: false, behindT: 0, think: 0, thinkOn: false, tw: 0, twInit: false, twEu: new OneEuro(), bend: 0, bendEu: new OneEuro(), bendInit: false, axis: new THREE.Vector3(1, 0, 0), st: 0, stOn: false,
    });
    this.arms = { left: arm(), right: arm() };
    this.img = undefined; this.acc = 0;
    this.touch = { left: null, right: null };   // per hand: { x, y, z (torso px), w, tip }: touching the chest / other arm / other hand
    this.hs = 0.17;   // half the real shoulder width (m)
    this.nearFace = false; this.nearT = 0;   // a hand is over the face (head tracking is suspect)
  }

  reset() {
    for (const a of Object.values(this.arms)) {
      a.w = 0; a.seen = false; a.q.identity(); a.qe.identity(); a.bendDir.set(0, 0, 1); a.hand.set(0, 0, 1); this.forget(a);
    }
    this.touch = { left: null, right: null };
  }

  forget(a) {
    a.st = 0; a.stOn = false; a.think = 0; a.thinkOn = false; a.handSeen = false; a.twInit = false; a.bendInit = false; a.behind = false; a.behindT = 0; a.held = false;
    for (const e of a.handEu) e.reset();
    for (const L of Object.values(a.lm)) { L.init = false; L.vis = false; L.lost = 0; L.goodImg = null; for (const e of L.eu) e.reset(); }
  }

  /** One-Euro filtered, unwrapped twist angle (no flips when the hand passes +-180 degrees). */
  twist(a, ang, dtF, mc, snap) {
    if (!a.twInit) { a.tw = ang; a.twInit = true; a.twEu.x = ang; a.twEu.dx = 0; return flatTurn(clampN(ang, -MAX_TWIST, MAX_TWIST), snap); }
    ang += 2 * Math.PI * Math.round((a.tw - ang) / (2 * Math.PI));
    a.tw = a.twEu.step(ang, dtF, mc * 0.7, 1);
    if (Math.abs(a.tw) > Math.PI + 0.5) { const full = 2 * Math.PI * Math.sign(a.tw); a.tw -= full; a.twEu.x -= full; }   // went all the way round: never stuck at the limit
    return flatTurn(clampN(a.tw, -MAX_TWIST, MAX_TWIST), snap);
  }

  /**
   * Contact: where each hand is relative to the body, in Minecraft torso pixels (shoulders y ~10, chest front z = 2).
   * A block character has wider shoulders and shorter arms than you, so copying arm angles leaves a hand on the chest
   * floating or short of it; near the chest, the other arm or the other hand the model aims for these points instead.
   */
  updateTouch(image, world, settings, dt, vec, mirror) {
    const L = this.arms.left, R = this.arms.right, ready = settings.arms.touch !== false && settings.model.elbows && world && L.lm.S.init && R.lm.S.init;
    const now = {};
    if (ready) {
      const m = _Sd.addVectors(L.lm.S.p, R.lm.S.p).multiplyScalar(0.5);
      _x.subVectors(L.lm.S.p, R.lm.S.p); _x.z *= 0.5;
      this.hs += (clampN(_x.length() / 2, 0.1, 0.28) - this.hs) * Math.min(1, dt * 2);
      if (_x.lengthSq() < 1e-6) return;
      _x.normalize(); _z.crossVectors(_x, Y_AXIS).normalize(); _y.crossVectors(_z, _x);
      for (const side of ['left', 'right']) {
        const a = this.arms[side], sg = side === 'left' ? 1 : -1, W = a.lm.W;
        if (!a.seen || a.behind || a.thinkOn || !W.init) continue;
        const src = IDX[mirror ? (side === 'left' ? 'right' : 'left') : side];
        if ((image?.[src.index]?.visibility ?? 0) > 0.3 && W.vis) vec(world[src.index], _a).sub(vec(world[src.wrist], _b));
        else _a.subVectors(W.p, a.lm.E.p).setLength(0.08);
        if (_a.length() > 0.15) _a.setLength(0.15);
        (a.finger ||= _a.clone()).lerp(_a, 1 - Math.exp(-dt * 10));
        const h = _b.copy(W.p).addScaledVector(a.finger, 0.7).sub(m), n = { x: h.dot(_x) / this.hs, y: h.dot(_y) / this.hs, z: h.dot(_z) / this.hs };
        const ix = n.x * sg;   // > 0: own side, < 0: across the body
        const w = smoothstep(1.15, 0.75, ix) * smoothstep(-2.4, -1.8, ix) * smoothstep(-3.4, -2.8, n.y) * smoothstep(0.75, 0.35, n.y) * smoothstep(-0.9, -0.5, n.z) * smoothstep(2.4, 1.5, n.z);
        now[side] = { n, x: clampN(n.x * 5.3, -6.2, 6.2), y: clampN(10.3 + n.y * 3.8, 0, 11), z: 4.3 + clampN((n.z - 1.2) * 4, 0, 4), w, tip: 0 };
      }
      const a = now.left, b = now.right;
      if (a && b) {
        // Hands together: fingertips (or palms) meet in the middle.
        const d = Math.hypot(a.n.x - b.n.x, a.n.y - b.n.y, (a.n.z - b.n.z) * 0.6), mid = (k) => (a.n[k] + b.n[k]) / 2;
        const ff = smoothstep(1.4, 0.9, d) * smoothstep(-3.6, -3, mid('y')) * smoothstep(0.9, 0.5, mid('y'));
        for (const [h, sg] of [[a, 1], [b, -1]]) {
          const mix = (u, v) => u + (v - u) * ff;
          h.x = mix(h.x, clampN(mid('x') * 5.3, -3, 3) + sg * 0.15); h.y = mix(h.y, clampN(10.3 + mid('y') * 3.8, 1, 11)); h.z = mix(h.z, clampN(2 + mid('z') * 2.4, 4.6, 7.5));
          h.w = Math.max(h.w, ff); h.tip = ff;
        }
        // Crossed arms: one lies on top of the other instead of inside it (which one only changes on a clear difference).
        const cross = (1 - ff) * smoothstep(0, 2.5, b.x - a.x) * smoothstep(6, 3, Math.abs(a.y - b.y)) * Math.min(a.w, b.w);
        if (a.n.z > b.n.z + 0.35) this.top = 'left'; else if (b.n.z > a.n.z + 0.35) this.top = 'right';
        now[this.top || 'right'].z += 3.6 * cross;
      }
    }
    for (const side of ['left', 'right']) {
      const t = now[side], c = this.touch[side], k = 1 - Math.exp(-dt * 12);
      if (!c) { if (t && t.w > 0.02) this.touch[side] = { x: t.x, y: t.y, z: t.z, tip: t.tip, w: 0 }; continue; }
      if (t) for (const q of ['x', 'y', 'z', 'tip']) c[q] += (t[q] - c[q]) * k;
      c.w += ((t ? t.w * this.arms[side].w : 0) - c.w) * (1 - Math.exp(-dt * 9));
      if (c.w < 0.005 && !(t?.w > 0.02)) this.touch[side] = null;
    }
  }

  /** image: normalised landmarks (for visibility), world: 3D landmarks in metres. */
  update(image, world, settings, dt) {
    const s = settings.arms, mirror = settings.tracking.mirror, elbows = settings.model.elbows;
    const offsetDeg = THREE.MathUtils.degToRad(s.twistOffset || 0);
    const gA = s.gestureAssist === false ? 0 : 1, str = clampN(s.assistStrength ?? 0.6, 0, 1), gS = Math.min(1, str * 2), T = rad(s.straightAssistDeg ?? 25);
    const hold = s.holdSeconds ?? 3, hi = s.minVisibility, lo = hi * 0.55;
    // New camera data (or none at all) -> filter step; render frames in between only fade the weights.
    this.acc += dt;
    const fresh = !image || image !== this.img;
    this.img = image;
    const dtF = fresh ? Math.min(0.2, this.acc) : 0;
    if (fresh) this.acc = 0;
    const mc = minCutoff(s.smoothing);
    const vec = (lm, out, depth = 1) => out.set(lm.x * (mirror ? -1 : 1), -lm.y, -lm.z * depth);
    const vis = (i) => image?.[i]?.visibility ?? 0;
    const inFrame = (i) => { const p = image?.[i]; return p && p.x > -0.05 && p.x < 1.05 && p.y > -0.05 && p.y < 1.05; };
    const ok = !!(world && image && s.enabled);
    // Head, for the hands-behind-head prior.
    const nose = image?.[0], headOK = ok && nose && vis(0) > 0.3;
    const headW = clampN(image?.[7] && image?.[8] ? Math.hypot(image[7].x - image[8].x, image[7].y - image[8].y) : 0.15, 0.08, 0.4);
    const nearHead = (pt) => !!(headOK && pt && Math.hypot(pt.x - nose.x, pt.y - nose.y) < 1.5 * headW);
    // Chin point for the "thinking" pose (mouth landmarks, else below the nose).
    const chin = headOK ? (vis(9) > 0.3 && vis(10) > 0.3 ? { x: (image[9].x + image[10].x) / 2, y: (image[9].y + image[10].y) / 2 } : { x: nose.x, y: nose.y + 0.7 * headW }) : null;
    if (fresh) {   // hand (wrist or fingers) within ~a head width of the nose: face mesh is unreliable; held 0.5 s
      const cover = ok && headOK && [15, 16, 19, 20].some((i) => vis(i) > 0.3 && Math.hypot(image[i].x - nose.x, image[i].y - nose.y) < 0.9 * headW);
      this.nearT = cover ? 0.5 : Math.max(0, this.nearT - dtF);
      this.nearFace = this.nearT > 0;
    }

    for (const side of ['left', 'right']) {
      const arm = this.arms[side], A = arm.lm, sg = side === 'left' ? 1 : -1;
      const offset = side === 'left' ? offsetDeg : -offsetDeg;   // mirrored, so one setting fixes both hands
      const src = IDX[mirror ? (side === 'left' ? 'right' : 'left') : side];
      const needKey = elbows ? 'W' : (s.aim === 'elbow' ? 'E' : 'W');

      if (fresh) {
        // 1) per-landmark measurement (hysteresis on visibility), or hold + short decaying prediction
        for (const [k, i] of [['S', src.shoulder], ['E', src.elbow], ['W', src.wrist]]) {
          const L = A[k], inF = ok && inFrame(i);
          L.oof = ok && !inF;
          L.img = ok ? image[i] : null;
          // Implausible one-frame landmark jump (hand flicking across the face, mis-detections): treat as a dropout for up to 3 frames.
          let jump = false;
          if (ok && inF && vis(i) >= (L.vis ? lo : hi)) { vec(world[i], _r); jump = L.init && L.vis && dtF > 0 && _r.distanceTo(L.p) > 0.25 + 3 * dtF && L.sus++ < 3; if (!jump) L.sus = 0; }
          if (ok && inF && !jump && vis(i) >= (L.vis ? lo : hi)) {
            vec(world[i], _r);
            if (!L.init) { L.p.copy(_r); L.v.set(0, 0, 0); L.init = true; for (const e of L.eu) e.reset(); }
            else if (!L.vis) for (let c = 0; c < 3; c++) { L.eu[c].x = L.p.getComponent(c); L.eu[c].dx = 0; }   // resume from the held point, no snap
            _prev.copy(L.p);
            L.p.set(L.eu[0].step(_r.x, dtF, mc, BETA), L.eu[1].step(_r.y, dtF, mc, BETA), L.eu[2].step(_r.z, dtF, mc, BETA));
            if (dtF > 0) { _a.subVectors(L.p, _prev).divideScalar(dtF); if (_a.length() > 2) _a.setLength(2); L.v.lerp(_a, 0.4); }
            L.lost = 0; L.vis = true; L.goodImg = { x: image[i].x, y: image[i].y };
          } else if (L.init) {
            L.vis = false; L.lost += dtF;
            L.p.addScaledVector(L.v, dtF); L.v.multiplyScalar(Math.exp(-dtF * 6));   // brief extrapolation, dies out in ~0.2 s
          }
        }
        const { S, E, W } = A;
        if (S.vis && E.vis) arm.upperLen += (clampN(_a.subVectors(E.p, S.p).length(), 0.15, 0.45) - arm.upperLen) * 0.05;
        if (E.vis && W.vis) arm.foreLen += (clampN(_a.subVectors(W.p, E.p).length(), 0.12, 0.45) - arm.foreLen) * 0.05;

        // 2) wrist lost next to the head: hands behind the head (wrists at the back of the head, elbows out and up)
        const cand = W.init && !W.vis && !W.oof && (nearHead(W.img) || nearHead(W.goodImg));
        arm.behindT = cand ? arm.behindT + dtF : 0;
        arm.behind = cand && arm.behindT < hold * 4;
        if (arm.behind && S.init) {
          const kk = 1 - Math.exp(-dtF * 6);
          vec(world[0], _r); _r.y += 0.02; _r.z -= 0.09;               // back of the head (z towards the camera is +)
          W.p.lerp(_r, kk); W.v.set(0, 0, 0);
          if (!E.vis) {
            _r.set(sg, 0.25, 0.1).normalize().multiplyScalar(arm.upperLen).add(S.p);
            if (!E.init) { E.p.copy(_r); E.init = true; } else E.p.lerp(_r, kk);
            E.v.set(0, 0, 0);
          }
        }
        arm.held = !(S.vis && E.vis && W.vis);
        // 3) hand at the chin (elbow below it): the "thinking" pose, blended in below in place of the jittery tracked arm
        const dC = chin && W.vis && E.vis ? Math.hypot(W.img.x - chin.x, W.img.y - chin.y) / headW : 9;
        arm.thinkOn = dC < (arm.thinkOn ? 1.3 : 0.85) && E.img.y > W.img.y;
        arm.think += ((arm.thinkOn && elbows ? 1 : 0) - arm.think) * (1 - Math.exp(-dtF * 5));
      }

      const avail = (k) => { const L = A[k]; return L.init && (L.vis || L.lost < (L.oof ? 0.5 : hold) || (arm.behind && k !== 'S')); };
      arm.seen = !!(s.enabled && avail('S') && avail('E') && avail(needKey));

      if (arm.seen && fresh) {
        // Hand direction: the hand points are less certain than the wrist, so accept a lower
        // visibility, and keep the last direction while they drop out.
        if (ok && Math.min(vis(src.index), vis(src.pinky)) >= Math.min(hi, 0.4)) {
          vec(world[src.index], _a).sub(vec(world[src.pinky], _b));
          if (_a.lengthSq() > 1e-8) {
            _a.normalize();
            if (!arm.handSeen) { arm.handEu.forEach((e, c) => { e.x = _a.getComponent(c); e.dx = 0; }); arm.hand.copy(_a); }
            else arm.hand.set(arm.handEu[0].step(_a.x, dtF, mc, 2), arm.handEu[1].step(_a.y, dtF, mc, 2), arm.handEu[2].step(_a.z, dtF, mc, 2)).normalize();
            arm.handSeen = true;
          }
        }
        const useHand = s.handTwist && arm.handSeen, snap = clampN(s.twistSnap ?? 0.9, 0, 1);
        // Reach uses damped depth (it's the noisiest axis); the bend angle uses true depth.
        const damp = (p, out) => out.set(p.x, p.y, p.z * s.depth);
        damp(A.S.p, _Sd); damp(A.E.p, _Ed); damp(A.W.p, _Wd);

        if (elbows) {
          // True 3D elbow angle (shoulder-elbow-wrist), snapped to straight near 170 deg, limited to 150 deg of bend.
          _u.subVectors(A.E.p, A.S.p); _f.subVectors(A.W.p, A.E.p);
          if (_u.lengthSq() < 1e-6 || _f.lengthSq() < 1e-6) continue;
          let theta = Math.acos(clampN(_u.normalize().dot(_f.normalize()), -1, 1));
          theta = arm.bendInit ? arm.bendEu.step(theta, dtF, mc * 0.6, 1.5) : ((arm.bendInit = true), (arm.bendEu.x = theta), (arm.bendEu.dx = 0), theta);   // extra calm at rest, quick when moving
          let bend = Math.min(MAX_BEND, theta * smoothstep(SNAP_LO, SNAP_HI, theta));
          // Gesture assist. Extended and nearly straight (with hysteresis): ease fully straight, full depth, forward from the 2D foreshortening, snap to clean directions.
          const armLen = arm.upperLen + arm.foreLen, ext = _a.subVectors(A.W.p, A.S.p).length() / armLen;
          arm.stOn = gA > 0 && (arm.stOn ? theta < T * 1.4 && ext > 0.75 : theta < T && ext > 0.82);
          arm.st += ((arm.stOn ? 1 : 0) - arm.st) * (1 - Math.exp(-dtF * (arm.stOn ? 8 : 5)));
          const k = arm.st * gS;
          // Directions in the damped space; the forearm is the upper arm turned by the true bend about the bend axis.
          _ud.subVectors(_Ed, _Sd); _fd.subVectors(_Wd, _Ed);
          if (_ud.lengthSq() < 1e-6) continue;
          limitUpper(_ud.normalize(), sg);
          _fd.normalize();
          let showW = 0;
          if (k > 0.001) {
            bend *= 1 - k;
            assistReach(A.S.p, A.W.p, armLen, sg, k, str, _r);
            _ud.lerp(_r, k).normalize(); _fd.lerp(_r, k).normalize();
          } else if (gA > 0) {
            // Showing / holding up to the camera: elbow bent about 90 degrees, forearm foreshortened and forward -> forearm straight at the camera.
            _a.subVectors(A.W.p, A.E.p);
            const lat = Math.hypot(_a.x, _a.y), fl = arm.foreLen;
            showW = gS * smoothstep(rad(35), rad(55), bend) * (1 - smoothstep(rad(125), rad(145), bend)) * smoothstep(0.7, 0.4, lat / fl) * (1 - smoothstep(-0.1 * fl, -0.3 * fl, _a.z));
            if (showW > 0.001) {
              _b.set(_a.x, _a.y, Math.sqrt(Math.max(0, fl * fl - lat * lat))).normalize();
              _fd.normalize().lerp(_b, showW).normalize();
              bend += (Math.acos(clampN(_ud.dot(_fd), -1, 1)) - bend) * showW;
            }
          }
          if (arm.think > 0.001) {   // clean thinking pose: elbow forward-down, forearm up and inward to the chin
            const kt = arm.think;
            _ud.lerp(_a.set(sg * 0.14, -0.9, 0.35).normalize(), kt).normalize(); _fd.lerp(_b.set(-sg * 0.28, 0.75, 0.6).normalize(), kt).normalize();
            bend += (Math.acos(clampN(_ud.dot(_fd), -1, 1)) - bend) * kt;
          }
          arm.bend = bend;
          _ax.crossVectors(_ud, _fd.lengthSq() > 1e-8 ? _fd.normalize() : _ud);
          if (_ax.length() > 0.05) arm.axis.copy(_ax.normalize());
          else if (!perpTo(arm.axis, _ud, arm.axis) && !perpTo(FORWARD, _ud, arm.axis)) arm.axis.set(1, 0, 0);
          _u.copy(_ud);
          _f.copy(_ud).applyAxisAngle(arm.axis, bend);
          // Upper arm's front: the bend direction when the elbow is bent, the hand's when straight.
          _z.copy(_f).addScaledVector(_u, -_f.dot(_u));
          const bentness = smoothstep(0.15, 0.5, _z.length());
          const haveBend = _z.lengthSq() > 1e-6 && _z.normalize();
          const haveHand = useHand && perpTo(arm.hand, _u, _h);
          if (haveHand) _h.applyAxisAngle(_u, -offset);
          if (haveHand && Math.abs(_u.z) < 0.9 && perpTo(FORWARD, _u, _b)) {   // straight arm: the whole arm turns with the hand
            const a = signedAngle(_b, _h, _u);
            _h.applyAxisAngle(_u, (flatTurn(a, snap) - a) * smoothstep(0.9, 0.7, Math.abs(_u.z)));
          }
          if (haveBend && haveHand) {
            _a.copy(_h).multiplyScalar(1 - bentness).addScaledVector(_z, bentness);
            if (_a.lengthSq() > 0.01) _z.copy(_a.normalize()); else if (bentness < 0.5) _z.copy(_h);
          } else if (haveHand) _z.copy(_h);
          else if (!haveBend || bentness < 1) {
            // No hand and arm nearly straight: keep the previous turn.
            if (!perpTo(arm.bendDir, _u, _z) && !perpTo(FORWARD, _u, _z)) _z.set(1, 0, 0);
          }
          arm.bendDir.copy(_z);
          // Upper arm frame: local -Y along the arm, local +Z (the arm's front) as chosen above.
          _y.copy(_u).negate();
          _x.crossVectors(_y, _z).normalize();
          _z.crossVectors(_x, _y);
          _qU.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
          // Elbow: aim the forearm from inside the upper arm's frame (a pure hinge about the bend axis).
          _b.copy(_f).applyQuaternion(_qW.copy(_qU).invert());
          _qE.setFromUnitVectors(DOWN, _b);
          // Remaining hand turn twists the forearm around its own length.
          _qW.copy(_qU).multiply(_qE);
          if (useHand && perpTo(arm.hand, _f, _a)) {
            _a.applyAxisAngle(_f, -offset);
            if (perpTo(_b.copy(FORWARD).applyQuaternion(_qW), _f, _b)) {
              _qT.setFromAxisAngle(Y_AXIS, this.twist(arm, -signedAngle(_b, _a, _f) * s.twistAmount, dtF, mc * (1 - 0.5 * showW), snap));   // local +Y points back up the forearm
              _qE.multiply(_qT);
            }
          }
        } else {
          _f.subVectors(needKey === 'E' ? _Ed : _Wd, _Sd);
          if (s.aim === 'palm' && needKey === 'W') _f.addScaledVector(_c.subVectors(_Wd, _Ed), 0.3);   // the middle of the hand, a little past the wrist
          if (_f.lengthSq() < 1e-6) continue;
          _f.normalize();
          // Trailer-style raise: a hand up by the face swings the whole block out from the head (the wave keeps its motion).
          limitUpper(leanOut(_f, sg, s.waveOut ?? 32), sg);
          // Gesture assist for the whole rigid arm: same direction assist once extended.
          const aimE = needKey === 'E', rLen = aimE ? arm.upperLen : arm.upperLen + arm.foreLen, ext = _a.subVectors(aimE ? A.E.p : A.W.p, A.S.p).length() / rLen;
          arm.stOn = gA > 0 && (arm.stOn ? ext > 0.75 : ext > 0.85);
          arm.st += ((arm.stOn ? 1 : 0) - arm.st) * (1 - Math.exp(-dtF * (arm.stOn ? 8 : 5)));
          const k = arm.st * gS;
          if (k > 0.001) _f.lerp(assistReach(A.S.p, aimE ? A.E.p : A.W.p, rLen, sg, k, str, _r), k).normalize();
          flatArm(_f, _qU);
          _qE.identity();
        }
        if (_qU.dot(arm.q) < 0) _qU.set(-_qU.x, -_qU.y, -_qU.z, -_qU.w);   // stay on one side of the quaternion double cover
        if (_qE.dot(arm.qe) < 0) _qE.set(-_qE.x, -_qE.y, -_qE.z, -_qE.w);
        arm.q.copy(_qU); arm.qe.copy(_qE);
      }
      // Fade between idle and tracked so arms entering/leaving the frame don't pop.
      if (!arm.seen && arm.w < 0.01) this.forget(arm);
      const target = arm.seen ? 1 : 0;
      arm.w += (target - arm.w) * Math.min(1, dt * (arm.seen ? 8 : 3));
    }
    if (fresh) this.updateTouch(image, ok ? world : null, settings, dtF || dt, vec, mirror);
    return this.arms;
  }
}

/**
 * Torso from the shoulders (and hips when visible): roll = shoulder line tilt, yaw = shoulder depth
 * difference, lean / shift = shoulder midpoint offset from the calibrated neutral, forward = torso pitch
 * (hips) or shoulder width growth. Outputs are in avatar space, already scaled by the body settings.
 */
const EASE_IO = (u) => u * u * (3 - 2 * u);

export class BodyFilter {
  constructor() {
    this.out = { roll: 0, yaw: 0, lean: 0, fwd: 0, shift: 0, w: 0, spaceX: 0, spaceZ: 0, spin: 0 };
    this.back = 0; this.backT = 0; this.spinDir = 1;   // turned away from the camera: 0..1, and which way to spin
    this.raw = { valid: false, roll: 0, yaw: 0, sx: 0.5, fwd: 0, width: 0, hx: 0, hw: 0 };   // unfiltered-ish measurement, for calibrate()
    this.eu = { roll: new OneEuro(), yaw: new OneEuro(), sx: new OneEuro(), fwd: new OneEuro(), tilt: new OneEuro(), spx: new OneEuro(), spw: new OneEuro() };
    this.hipK = 0;   // 0..1 blend: lean from the spine (hips in view) vs from the shoulder offset
    this.auto = {}; this.spSrc = '';   // room-scale origin used when the user hasn't calibrated (first frame seen), and which landmarks measured last
    this.vis = false; this.lost = 0; this.img = undefined; this.acc = 0; this.m = { roll: 0, yaw: 0, sx: 0.5, fwd: 0, width: 0, tilt: 0 };
  }

  reset() { this.vis = false; this.out.w = 0; for (const e of Object.values(this.eu)) e.reset(); this.raw.valid = false; this.auto = {}; this.spSrc = ''; }

  update(image, world, settings, dt) {
    const b = settings.body, tr = settings.tracking, n = tr.neutral, mirror = tr.mirror, o = this.out;
    this.acc += dt;
    const fresh = !image || image !== this.img;
    this.img = image;
    const dtF = fresh ? Math.min(0.2, this.acc) : 0;
    if (fresh) this.acc = 0;
    const on = !!(b.trackShoulders && settings.arms.enabled && world && image);
    if (fresh) {
      const vis = (i) => image?.[i]?.visibility ?? 0, fr = (i) => { const p = image?.[i]; return p && p.x > -0.05 && p.x < 1.05 && p.y > -0.05 && p.y < 1.05; };
      const th = this.vis ? 0.3 : 0.5;
      this.vis = on && vis(11) >= th && vis(12) >= th && fr(11) && fr(12);
      if (this.vis) {
        const sgn = mirror ? -1 : 1, mc = minCutoff(tr.smoothing) * (0.3 + 0.7 * Math.min(vis(11), vis(12)));   // less trusted landmarks: smoother
        // avatar-left shoulder is the subject's right one when mirrored
        const L = mirror ? 12 : 11, R = mirror ? 11 : 12, f = this.eu;
        const dx = (world[L].x - world[R].x) * sgn, dy = -(world[L].y - world[R].y), dz = -(world[L].z - world[R].z);
        const m = this.m;
        if (Math.abs(dx) > 0.05) { m.roll = Math.atan2(dy, dx); m.yaw = -Math.atan2(dz, dx); }
        const sx = ((image[11].x + image[12].x) / 2) * sgn;   // image midpoint, avatar-x orientation (offset cancels vs neutral below)
        m.width = Math.hypot(image[11].x - image[12].x, image[11].y - image[12].y);
        if (vis(23) >= 0.5 && vis(24) >= 0.5) {
          const hx = (world[23].x + world[24].x) / 2, hy = (world[23].y + world[24].y) / 2, hz = (world[23].z + world[24].z) / 2;
          const sx3 = (world[11].x + world[12].x) / 2, sy = (world[11].y + world[12].y) / 2, sz = (world[11].z + world[12].z) / 2;
          m.fwd = Math.atan2(-(sz - hz), -(sy - hy));
          m.tilt = Math.atan2((sx3 - hx) * sgn, -(sy - hy));   // sideways spine tilt, + = shoulders towards avatar-left
          // torso yaw: shoulder line and hip line together (the shoulders alone twist with every arm reach)
          const hdx = (world[L + 12].x - world[R + 12].x) * sgn, hdz = -(world[L + 12].z - world[R + 12].z);
          if (Math.abs(hdx) > 0.05 && Math.abs(dx) > 0.05) m.yaw = 0.6 * m.yaw + 0.4 * -Math.atan2(hdz, hdx);
        } else { m.fwd = null; m.tilt = null; }
        m.sx = sx;
        // Turned away: shoulders seen but no nose / eyes. MediaPipe then often reports the shoulders mirrored, so the
        // measured yaw is meaningless: hold it and spin the whole body round instead (direction: the way you were turning).
        const face = Math.max(vis(0), vis(2), vis(5));
        // the nose must be inside the picture: a head cropped out of the frame is not a turned back
        if (b.turnAround !== false) { if (face < 0.25 && fr(0) && image[0].y > 0.02) this.backT = 1; else if (face > 0.6 || !fr(0)) this.backT = 0; } else this.backT = 0;
        if (this.back < 0.05 && Math.abs(m.yaw) > 0.3) this.spinDir = Math.sign(m.yaw);
        if (this.back > 0.3) m.yaw = this.m.yawHold ?? 0; else this.m.yawHold = m.yaw;
        const hipsOK = vis(23) >= th && vis(24) >= th && fr(23) && fr(24);
        const hx = hipsOK ? (image[23].x + image[24].x) / 2 : 0, hw = hipsOK ? Math.hypot(image[23].x - image[24].x, image[23].y - image[24].y) : 0;
        this.raw = { valid: true, roll: m.roll, yaw: m.yaw, sx: (image[11].x + image[12].x) / 2, fwd: m.fwd, width: m.width, hx, hw, tilt: m.tilt };
        this.t = {
          roll: f.roll.step(m.roll, dtF, mc, 2), yaw: f.yaw.step(m.yaw, dtF, mc * 0.7, 1),
          sx: f.sx.step(sx, dtF, mc, 2),
          tilt: m.tilt == null ? null : f.tilt.step(m.tilt, dtF, mc, 2),
          fwd: m.fwd == null ? (n.shW > 0 ? (m.width / n.shW - 1) * 0.8 : 0) + (n.shFwd || 0) : f.fwd.step(m.fwd, dtF, mc, 2),
          sp: settings.space.enabled ? this.space(this.raw, n, sgn, dtF, mc) : null,
        };
        this.lost = 0;
      } else this.lost += dtF;
    }
    // Hold briefly after a dropout, then ease back to the idle body.
    this.back += (this.backT - this.back) * Math.min(1, dt * 2.5);
    if (!this.vis && this.lost > 2) this.backT = 0;
    const live = this.vis || this.lost < 0.5;
    o.w += ((live && on && this.t ? 1 : 0) - o.w) * Math.min(1, dt * (live ? 6 : 2));
    if (this.t && o.w > 0.001) {
      const t = this.t, sgn = mirror ? -1 : 1, ex = (t.sx - (n.shoulderX ?? 0.5) * sgn);   // avatar-x offset
      const w = o.w;
      o.roll = clampN((t.roll - (n.shRoll || 0)) * b.roll, -1, 1) * w;
      o.yaw = clampN((t.yaw - (n.shYaw || 0)) * b.yaw, -1.6, 1.6) * w * (1 - this.back);
      o.spin = this.spinDir * Math.PI * EASE_IO(this.back);
      this.hipK += ((t.tilt == null ? 0 : 1) - this.hipK) * Math.min(1, dt * 4);   // ease between the two lean sources
      const lean = t.tilt == null ? -ex * 1.5 : this.hipK * -(t.tilt - (n.spineLean || 0)) + (1 - this.hipK) * -ex * 1.5;
      o.lean = clampN(lean * b.lean, -0.8, 0.8) * w;
      o.shift = clampN(ex * b.shift * 30, -6, 6) * w;
      o.fwd = clampN((t.fwd - (n.shFwd || 0)) * b.forward, -0.6, 0.9) * w;
      // Room scale: metres -> blocks (1 block = 16 px), scaled and clamped to a radius.
      const sp = settings.space, d = t.sp ? Math.hypot(t.sp.x, t.sp.z) * 16 * sp.scale : 0, k = d > 0 ? Math.min(1, sp.maxDistance * 16 / d) * 16 * sp.scale * w : 0;
      o.spaceX = t.sp ? t.sp.x * k : 0; o.spaceZ = t.sp ? t.sp.z * k : 0;
    } else { o.roll = o.yaw = o.lean = o.shift = o.fwd = o.spaceX = o.spaceZ = o.spin = 0; }
    return o;
  }

  /**
   * Position relative to the calibrated spot, in metres (x = avatar left, z = towards the camera), from the hip centre
   * (shoulder centre when the hips are out of view) and its apparent width: sideways = image offset / width * real width,
   * distance = real width * focal / width (pinhole camera, about 65 degrees wide).
   */
  space(r, n, sgn, dtF, mc) {
    const src = r.hw > 0 && (n.hipW > 0 || (!(n.shW > 0) && !this.auto.sh)) ? ['hip', r.hx, r.hw, n.hipX, n.hipW, 0.23] : ['sh', r.sx, r.width, n.shoulderX, n.shW, 0.38];
    const [key, x, w, x0, w0, real] = src;
    if (!(w > 0.01)) return null;
    if (key !== this.spSrc) { this.spSrc = key; this.eu.spx.reset(); this.eu.spw.reset(); }
    const o = w0 > 0 ? { x: x0, w: w0 } : (this.auto[key] ||= { x, w });   // no calibration: the first frame is the origin
    const fx = this.eu.spx.step(x, dtF, mc * 0.5, 1), fw = this.eu.spw.step(w, dtF, mc * 0.5, 1);
    return { x: sgn * (fx - o.x) / fw * real, z: real * 0.78 * (1 / o.w - 1 / fw) };
  }
}
