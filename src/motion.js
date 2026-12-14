// Scripted motion: tween the character between PNGtuber poses, move it around the canvas, and record / replay
// motion clips (e.g. body tracking of a dance video). Driven from code, the WebSocket link or POST /api/motion.
//
//   app.motion.to('wave', { dur: 0.4, x: 10, z: -8, turn: 0.5, ease: 'pop' })
//   app.motion.play([{ t: 0, pose: 'wave' }, { t: 2, pose: 'explain', x: 12 }, { t: 5, clip: '/clips/dance.json', loop: true }])
//   app.motion.recStart() ... app.motion.recStop()   -> downloads a clip JSON of the tracked motion
//   Video file + 'Save motion clip' (Full body tracking)  -> mocap a dance video into a clip
//   app.motion.stop()                                  -> hand the character back to tracking / idle
import * as THREE from 'three';
import { packPose } from './sync.js';

const X = new THREE.Vector3(1, 0, 0), E = new THREE.Euler();
export const EASE = {
  linear: (u) => u,
  smooth: (u) => u * u * (3 - 2 * u),
  pop: (u) => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2,   // ease-out-back: overshoots a little, then settles
};
const lerp = (a, b, u) => a + (b - a) * u;

/** A pose spec from pngtuber/poses.json -> target values (arms as shoulder + elbow quaternions). */
function target(spec = {}, o = {}) {
  const arm = (v) => v
    ? { q: new THREE.Quaternion().setFromEuler(E.set(v[0], v[1], v[2])), qe: new THREE.Quaternion().setFromAxisAngle(X, -(v[3] || 0) * Math.PI / 180), w: 1 }
    : { q: new THREE.Quaternion(), qe: new THREE.Quaternion().setFromAxisAngle(X, -0.1), w: 1 };   // hanging
  const free = spec.act ? 0 : 1;   // a pose that plays an idle action (head scratch) leaves the arms to it
  const R = arm(spec.B || spec.R), L = arm(spec.B ? [spec.B[0], -spec.B[1], -spec.B[2], spec.B[3]] : spec.L);
  R.w = L.w = free;
  return { yaw: spec.yaw || 0, pitch: spec.pitch || 0, roll: spec.roll || 0, lx: spec.lx || 0, ly: spec.ly || 0, eyes: spec.eyes || {}, act: spec.act || '',
    right: R, left: L, x: o.x, z: o.z, turn: o.turn };
}

/** Body lock: arms / legs / body / turn come from the rig settings (pose setup sliders); head, face and mouth stay tracked. */
export function applyRig(pose, R, now = performance.now() / 1000) {
  const t = target({ R: R.armR, L: R.armL }), tracked = pose.arms;
  // trackArms (desk mode): a webcam-tracked arm takes over from the set pose while it is in view, then eases back.
  const arm = (side) => {
    const a = t[side], k = R.trackArms ? Math.min(1, tracked?.[side]?.w || 0) : 0;
    if (k > 0.001) { a.q.slerp(tracked[side].q, k); a.qe.slerp(tracked[side].qe, k); }
    return { ...a, w: 1, seen: true };
  };
  pose.arms = { right: arm('right'), left: arm('left') };
  if (!R.trackArms) pose.touch = null;
  const leg = (v) => ({ rx: v[0], rz: v[1], knee: (v[2] || 0) * Math.PI / 180, w: 1 });
  pose.legs = { sit: R.sit || 0, left: leg(R.legL), right: leg(R.legR) };
  // sway: a little life in the locked body (slow, out-of-phase waves), 0 = perfectly still
  const sw = R.sway ?? 0, wave = (f, p) => Math.sin(now * f + p) * sw;
  // trackBody: your own turning and leaning is added on top of the set pose.
  const live = R.trackBody !== false, b = (live && pose.body) || {}, B = (k) => b[k] || 0;
  pose.body = { roll: (R.roll || 0) + 0.012 * wave(0.7, 0) + B('roll'), yaw: (R.yaw || 0) + 0.03 * wave(0.37, 1) + B('yaw'), lean: (R.lean || 0) + B('lean'), fwd: (R.fwd || 0) + 0.012 * wave(0.9, 2) + B('fwd'),
    shift: 0.15 * wave(0.45, 3) + B('shift'), w: live ? B('w') : 1, spaceX: (R.x || 0) + B('spaceX'), spaceZ: (R.z || 0) + B('spaceZ'), spin: B('spin') };
  pose.turn = R.turn || 0;
}
/** A pose from pngtuber/poses.json or thumbs.json bodies -> rig values (for the pose setup panel). */
export function rigFromSpec(spec, R) {
  const B = spec.B;
  R.armR.splice(0, 4, ...(B || spec.R || [0, 0, 0, 5]));
  R.armL.splice(0, 4, ...(B ? [B[0], -B[1], -B[2], B[3]] : spec.L || [0, 0, 0, 5]));
  R.legR.splice(0, 3, ...(spec.legs?.right || [0, -0.04, 0]));
  R.legL.splice(0, 3, ...(spec.legs?.left || [0, 0.04, 0]));
  Object.assign(R, { lean: spec.body?.lean || 0, fwd: spec.body?.fwd || 0, roll: spec.body?.roll || 0 });
}

export class Motion {
  constructor(app) {
    this.app = app;
    this.active = false;
    this.cur = { ...target(), x: 0, z: 0, turn: 0 };
    this.tw = null;        // current tween { from, to, t, dur, ease }
    this.clip = null;      // clip playing { frames, t, speed, loop, x, z, turn }
    this.timeline = null;  // { items, t, i }
    this.rec = null;       // recording frames
    this.poses = fetch('/pngtuber/poses.json').then((r) => r.json()).then((s) => Object.fromEntries(s.poses.map((p) => [p.id, p.spec]))).catch(() => ({}));
  }

  /** Tween to a pose (id from pngtuber/poses.json, or a spec object). x / z move on the floor (skin pixels), turn in radians. */
  async to(pose, o = {}) {
    const spec = typeof pose === 'string' ? (await this.poses)[pose] : pose;
    if (!spec) throw new Error('unknown pose ' + pose);
    const c = this.cur, to = target(spec, o);
    to.x ??= c.x; to.z ??= c.z; to.turn ??= c.turn;
    const from = { ...c, eyes: c.eyes, right: { q: c.right.q.clone(), qe: c.right.qe.clone(), w: c.right.w }, left: { q: c.left.q.clone(), qe: c.left.qe.clone(), w: c.left.w } };
    this.clip = null;
    this.tw = { from, to, t: 0, dur: o.dur ?? 0.35, ease: EASE[o.ease] || EASE.pop };
    this.active = true;
  }

  /** Play a clip (recorded motion). clip = object or URL. */
  async playClip(clip, o = {}) {
    if (typeof clip === 'string') clip = await (await fetch(clip)).json();
    this.tw = null;
    this.clip = { frames: clip.frames, t: 0, i: 0, speed: o.speed ?? 1, loop: !!o.loop, x: o.x ?? this.cur.x, z: o.z ?? this.cur.z, turn: o.turn ?? this.cur.turn };
    this.active = true;
  }

  /** Timeline (a scene): [{ t, pose | clip, dur, ease, x, z, turn, speed, loop }] (seconds from now), plus camera items
   *  { t, cam | orbit | push | fov } (see Director.shot) and { t, end: true }. Or { items, record: { res, fps } } to record it. */
  async play(items) {
    const list = [...(Array.isArray(items) ? items : items?.items || [])].sort((a, b) => a.t - b.t);
    await Promise.all(list.filter((k) => typeof k.clip === 'string').map(async (k) => { k.clip = await (await fetch(k.clip)).json(); }));
    const rec = !Array.isArray(items) && items?.record, R = this.app.recorder;
    // live recording (never the mic); an offline render already captures every frame itself
    const recording = !!(rec && R && !R.active && !this.app.offline?.busy);
    if (recording) await R.start({ ...rec, audio: false });
    this.timeline = { items: list, t: 0, i: 0, rec: recording };
    if (list.some((k) => k.pose || k.clip)) this.active = true;   // camera-only scenes keep live tracking
  }

  stop() {
    if (this.timeline?.rec) this.app.recorder.stop();
    this.active = false; this.tw = this.clip = this.timeline = null;
    this.app.director?.release();
    const A = this.app.avatar; if (A?.act?.held) A.act = null;
  }

  /** Commands from the link / HTTP: { pose, clip, timeline, stop, rec: 'start'|'stop', ...options }. */
  command(m) {
    if (m.stop) return this.stop();
    if (m.rec === 'start') return this.recStart();
    if (m.rec === 'stop') return this.recStop();
    if (m.timeline) return this.play(m.timeline);
    if (m.clip) return this.playClip(m.clip, m);
    if (m.pose) return this.to(m.pose, m).catch((e) => console.warn(e.message));
  }

  recStart() { this.rec = []; this.recT = 0; }
  recStop(name = 'clip', download = true) {
    const frames = this.rec; this.rec = null;
    if (!frames?.length) return null;
    const clip = { name, fps: Math.round(frames.length / frames.at(-1)[0]) || 30, frames };
    if (!download) return clip;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(clip)], { type: 'application/json' }));
    a.download = `${name}.json`; a.click();
    return clip;
  }

  /** Every frame (control page), after tracking: record the tracked pose, then override it with scripted motion. */
  update(pose, dt) {
    if (this.rec) { this.recT += dt; if (!this.rec.length || this.recT - this.rec.at(-1)[0] >= 1 / 60) this.rec.push([+this.recT.toFixed(3), packPose(pose)]); }
    const T = this.timeline;
    if (T) {
      T.t += dt;
      while (T.i < T.items.length && T.items[T.i].t <= T.t) {
        const k = T.items[T.i++];
        if (k.end) { this.stop(); return; }
        if (k.clip) this.playClip(k.clip, k); else if (k.pose) this.to(k.pose, k);
        if (k.cam != null || k.orbit || k.push || k.fov) this.app.director?.shot(k);
      }
      if (T.i >= T.items.length && !this.tw && !this.clip && !T.rec) this.timeline = null;
    }
    if (!this.active) return;
    if (this.clip) return this.applyClip(pose, dt);
    const c = this.cur, W = this.tw;
    if (W) {
      W.t += dt;
      const u = Math.min(1, W.t / Math.max(1e-3, W.dur)), e = W.ease(u), a = W.from, b = W.to;
      for (const k of ['yaw', 'pitch', 'roll', 'lx', 'ly']) c[k] = lerp(a[k], b[k], e);
      // floor moves and turns use a plain ease (no overshoot), and take longer than the pose snap
      const m = EASE.smooth(Math.min(1, W.t / Math.max(W.dur, 0.6 + 0.02 * Math.hypot(b.x - a.x, b.z - a.z))));
      c.x = lerp(a.x, b.x, m); c.z = lerp(a.z, b.z, m); c.turn = lerp(a.turn, b.turn, m);
      for (const s of ['right', 'left']) {
        c[s].q.slerpQuaternions(a[s].q, b[s].q, Math.min(1, Math.max(0, e)));
        c[s].qe.slerpQuaternions(a[s].qe, b[s].qe, Math.min(1, Math.max(0, e)));
        c[s].w = lerp(a[s].w, b[s].w, u);
      }
      c.eyes = b.eyes; c.act = b.act;   // the model eases eye shapes itself
      if (u >= 1 && m >= 1) this.tw = null;
    }
    // idle-action poses (head scratch): hold the action at its peak; the model plays it while the arms are free
    const A = this.app.avatar;
    if (c.act && A) A.act = { id: c.act, t0: (A.lastT ?? 0) - 1.26, dur: 2.8, next: 1e12, quiet: 0, held: true };
    else if (A?.act?.held) A.act = null;
    Object.assign(pose, { headYaw: c.yaw, headPitch: c.pitch, headRoll: c.roll, lookX: c.lx, lookY: c.ly, eyes: c.eyes, mood: '', turn: c.turn });
    pose.arms = { right: { q: c.right.q, qe: c.right.qe, w: c.right.w, seen: true }, left: { q: c.left.q, qe: c.left.qe, w: c.left.w, seen: true } };
    pose.touch = null;   // scripted arms
    pose.body = { roll: 0, yaw: 0, lean: 0, fwd: 0, shift: 0, w: 0, spaceX: c.x, spaceZ: c.z };
  }

  /**
   * Custom idle: a recorded clip looped whenever tracking is idle (webcam off / no face for a moment). It fades in and
   * out over the live pose and crossfades its own loop seam, so the loop never pops. Scripted motion wins over it.
   */
  async loadIdle(url) {
    try { const c = await (await fetch(url + '?t=' + Date.now())).json(); this.idleClip = c.frames?.length > 1 ? { frames: c.frames, t: 0, w: 0 } : null; }
    catch { this.idleClip = null; }
    return !!this.idleClip;
  }
  updateIdle(pose, dt, want) {
    const I = this.idleClip;
    if (!I) return;
    I.w += ((want && !this.active ? 1 : 0) - I.w) * Math.min(1, dt * 2.5);
    if (I.w < 0.002) { I.t = 0; return; }
    const F = I.frames, end = F.at(-1)[0], X = Math.min(0.8, end / 3);   // X: crossfade length at the loop seam
    I.t += dt;
    if (I.t >= end) I.t = X + (I.t - end);   // the first X seconds already played inside the crossfade
    blendFrame(pose, frameAt(F, I.t), I.w);
    if (I.t > end - X) blendFrame(pose, frameAt(F, I.t - (end - X)), I.w * EASE.smooth((I.t - (end - X)) / X));
  }

  applyClip(pose, dt) {
    const C = this.clip, F = C.frames, end = F.at(-1)[0];
    C.t += dt * C.speed;
    if (C.t > end) { if (C.loop) { C.t %= end; C.i = 0; } else { this.clip = null; this.cur.x = C.x; this.cur.z = C.z; return; } }
    while (C.i < F.length - 1 && F[C.i + 1][0] <= C.t) C.i++;
    const p = F[C.i][1], q = (a) => a && { q: new THREE.Quaternion().fromArray(a.q), qe: new THREE.Quaternion().fromArray(a.qe), w: a.w, seen: a.seen };
    for (const k of ['headYaw', 'headPitch', 'headRoll', 'lean', 'lookX', 'lookY', 'brow', 'lidL', 'lidR', 'squint', 'blinkL', 'blinkR', 'mouthLevel', 'talk', 'mood', 'emote', 'emoteT', 'expr', 'noseWiggle']) if (k in p) pose[k] = p[k];   // face, voice and moods too
    pose.arms = p.arms ? { left: q(p.arms.left), right: q(p.arms.right) } : pose.arms;
    pose.touch = unpackTouch(p.touch);
    if (p.legs) pose.legs = { sit: p.legs.sit, left: leg(p.legs.left), right: leg(p.legs.right) };
    pose.body = { ...(p.body || { roll: 0, yaw: 0, lean: 0, fwd: 0, shift: 0, w: 0, spaceX: 0, spaceZ: 0 }) };
    pose.body.spaceX += C.x; pose.body.spaceZ += C.z;
    pose.turn = C.turn; pose.eyes = null;
  }
}
/** Packed hand contacts (see packPose) -> { left, right }. */
export const unpackTouch = (t) => t && Object.fromEntries(['left', 'right'].map((s) => [s, t[s] && { x: t[s][0], y: t[s][1], z: t[s][2], w: t[s][3], tip: t[s][4], world: t[s][5] || 0 }]));
const leg = (a) => ({ rx: a[0], rz: a[1], knee: a[2], w: a[3], ry: a[4] || 0 });

const frameAt = (F, t) => { let lo = 0, hi = F.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (F[m][0] <= t) lo = m; else hi = m - 1; } return F[lo][1]; };
const _bq = new THREE.Quaternion();
/** Blend a packed clip frame into the live pose by weight w (0 = live, 1 = clip). */
function blendFrame(pose, p, w) {
  // head and gaze only: eyelids, squint, blinks and brows stay live / natural (a recorded squint must not stick)
  for (const k of ['headYaw', 'headPitch', 'headRoll', 'lean', 'lookX', 'lookY'])
    if (typeof p[k] === 'number') pose[k] = lerp(pose[k] ?? 0, p[k], w);
  if (p.arms) {
    const out = {};
    for (const s of ['left', 'right']) {
      const a = pose.arms?.[s], b = p.arms[s];
      if (!b) { out[s] = a; continue; }
      const q = (a?.q ? a.q.clone() : new THREE.Quaternion()).slerp(_bq.fromArray(b.q), w), qe = (a?.qe ? a.qe.clone() : new THREE.Quaternion()).slerp(_bq.fromArray(b.qe), w);
      out[s] = { q, qe, w: lerp(a?.w ?? 0, b.w, w), seen: true };
    }
    pose.arms = out;
  }
  if (p.legs && pose.legs) {
    const L = (a, b) => { const c = leg(b); return { rx: lerp(a.rx, c.rx, w), rz: lerp(a.rz, c.rz, w), knee: lerp(a.knee, c.knee, w), w: lerp(a.w, c.w, w), ry: lerp(a.ry || 0, c.ry, w) }; };
    pose.legs = { sit: lerp(pose.legs.sit || 0, p.legs.sit || 0, w), left: L(pose.legs.left, p.legs.left), right: L(pose.legs.right, p.legs.right) };
  }
  if (p.body) {
    const b = { ...(pose.body || { roll: 0, yaw: 0, lean: 0, fwd: 0, shift: 0, w: 0, spaceX: 0, spaceZ: 0 }) };
    for (const k of ['roll', 'yaw', 'lean', 'fwd', 'shift', 'w']) b[k] = lerp(b[k] ?? 0, p.body[k] ?? 0, w);   // stays in place: no spaceX / Z
    pose.body = b;
  }
}
