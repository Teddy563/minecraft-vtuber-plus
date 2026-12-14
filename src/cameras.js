// Studio cameras: saved shots (PC front, side, CCTV corner...), switched by hotkey with a cut or a smooth move,
// plus an optional "director" that cuts to a camera when the character walks into that camera's zone,
// and follow shots (SHOTS) that stay framed on the character while it moves, driven by scene timelines.
// Units: positions in skin pixels (1 block = 16); zones in blocks around the room origin.

import * as THREE from 'three';
import { DEFAULT_CAMERAS } from './settings.js';
import { EASE } from './motion.js';
export { DEFAULT_CAMERAS };

/** Follow shots: pos / target offsets in skin pixels from the character root (feet at y 0, character 32 tall), fov in degrees.
 *  facing: the shot turns with the character; otherwise it only translates with it. */
export const SHOTS = {
  establish: { pos: [-50, 64, 240], target: [-56, 18, 0], fov: 36 },
  wide: { pos: [-24, 30, 160], target: [-32, 18, 0], fov: 30 },
  full: { pos: [0, 18, 80], target: [0, 16, 0], fov: 30 },
  medium: { pos: [0, 24, 48], target: [0, 22, 0], fov: 30 },
  mcu: { pos: [0, 27, 36], target: [0, 26, 0], fov: 30 },
  close: { pos: [0, 28, 32], target: [0, 27.5, 0], fov: 28 },
  ecu: { pos: [0, 27.5, 20], target: [0, 27.5, 0], fov: 24 },
  side: { pos: [58, 26, 2], target: [0, 24, 0], fov: 32, facing: true },
  three4: { pos: [-42, 26, 52], target: [0, 22, 0], fov: 30 },
  ots: { pos: [14, 32, -30], target: [-6, 22, 80], fov: 36, facing: true },
  hero: { pos: [10, 4, 44], target: [0, 22, 0], fov: 40 },
  high: { pos: [0, 84, 52], target: [0, 12, 0], fov: 34 },
  top: { pos: [0, 160, 1], target: [0, 0, 0], fov: 40 },
};

/** Absolute { pos, target, fov } of a shot from an anchor { p, yaw, s }. Heights are from the floor (no hop / bob). */
export function shotView(shot, a) {
  const c = shot.facing ? Math.cos(a.yaw) : 1, n = shot.facing ? Math.sin(a.yaw) : 0;
  const at = (v) => [a.p.x + (v[0] * c + v[2] * n) * a.s, v[1] * a.s, a.p.z + (-v[0] * n + v[2] * c) * a.s];
  return { pos: at(shot.pos), target: at(shot.target), fov: shot.fov };
}
/** Inverse of shotView: absolute point -> offset from the anchor. */
function offset(v, a, facing) {
  const x = (v[0] - a.p.x) / a.s, z = (v[2] - a.p.z) / a.s, c = facing ? Math.cos(a.yaw) : 1, n = facing ? Math.sin(a.yaw) : 0;
  return [x * c - z * n, v[1] / a.s, x * n + z * c];
}
const mix = (a, b, u) => a.map((v, k) => v + (b[k] - v) * u);

const _anc = new THREE.Vector3();

export class Director {
  constructor(app) {
    this.app = app; this.anim = null; this.current = -1; this.pending = -1; this.pendingT = 0;
    this.follow = null;   // { shot, deg, push, fov }: the camera stays framed on the character every frame
    this.blend = null;    // smooth move into a follow shot: { from, t, dur, ease }
    this.tweens = [];     // orbit / push / zoom on the follow shot
    this.sent = -1e9;
  }

  get cfg() { return this.app.settings.cameras; }

  /** Who the camera follows: { p: root position, yaw, s: model scale }. `of`: any actor with a root (later: other characters). */
  /** The followed spot: the character's floor position and scripted facing, smoothed (critically damped) so idle sway,
   *  voice bounce, steps and the turn-around spin don't shake or swing the camera. Teleports (> 3 blocks) snap. */
  anchor(of = this.app.avatar) {
    const p = of.root.position, yaw = of.baseYaw ?? of.root.rotation.y, S = this.sm;
    if (of !== this.app.avatar || !S) return { p: _anc.set(p.x, 0, p.z), yaw, s: this.app.settings.model.scale };
    return { p: _anc.set(S.x, 0, S.z), yaw: S.yaw, s: this.app.settings.model.scale };
  }
  smoothAnchor(dt) {
    const A = this.app.avatar; if (!A?.root) return;
    const p = A.root.position, yaw = A.baseYaw ?? A.root.rotation.y, S = (this.sm ||= { x: p.x, z: p.z, yaw });
    if (Math.hypot(p.x - S.x, p.z - S.z) > 48 || dt <= 0) { S.x = p.x; S.z = p.z; S.yaw = yaw; return; }
    const k = 1 - Math.exp(-dt * 5);   // ~0.2 s lag: steady, still keeps up with walking
    S.x += (p.x - S.x) * k; S.z += (p.z - S.z) * k; S.yaw += (yaw - S.yaw) * k;
  }

  view(shot, a = this.anchor()) { return shotView(shot, a); }

  /** Stop following (the user grabbed the view, a saved camera was picked, or the scene stopped). */
  release() {
    const was = this.follow, st = this.app.stage;
    this.follow = this.blend = null; this.tweens = [];
    if (was && this.app.overlays) this.app.link?.send({ type: 'camera', camera: st.getCamera(), fov: st.camera.fov });   // overlays stop following too
  }

  /** Scene camera item: { cam, dur, ease, fov } cut / move to a shot (saved camera by name first, then SHOTS),
   *  { orbit: { deg, dur, ease } }, { push: { to, dur, ease } } (camera-to-target distance factor), { fov, dur } zoom. */
  shot(k) {
    const ease = (e) => EASE[e] || EASE.smooth;
    if (k.cam != null) {
      const i = this.cfg.list.findIndex((c) => c.name === k.cam);
      if (i >= 0) this.go(i, !!k.dur, { dur: k.dur, ease: k.ease, quiet: true });
      else if (SHOTS[k.cam]) {
        const s = SHOTS[k.cam], st = this.app.stage;
        if (k.dur) this.blend = { from: { ...st.getCamera(), fov: st.camera.fov }, t: 0, dur: k.dur, ease: ease(k.ease) };
        else this.blend = null;
        this.anim = null; this.tweens = [];
        this.follow = { shot: s, deg: 0, push: 1, fov: k.fov || s.fov };
      } else console.warn('unknown camera / shot', k.cam);
    }
    if (!k.orbit && !k.push && !(k.fov && k.cam == null)) return;
    const F = (this.follow ||= this.freeFollow());
    const tw = (key, to, dur, e) => {
      this.tweens = this.tweens.filter((w) => w.key !== key);
      if (dur > 0) this.tweens.push({ key, a: F[key], b: to, t: 0, dur, ease: ease(e) }); else F[key] = to;
    };
    if (k.orbit) tw('deg', F.deg + (k.orbit.deg || 0), k.orbit.dur, k.orbit.ease);
    if (k.push) tw('push', k.push.to ?? 1, k.push.dur, k.push.ease);
    if (k.fov && k.cam == null) tw('fov', k.fov, k.dur, k.ease);
  }

  /** The current view as a follow shot (no facing), so orbit / push / zoom also work from a free or saved view. */
  freeFollow() {
    const st = this.app.stage, v = st.getCamera(), a = this.anchor();
    this.anim = null;
    return { shot: { pos: offset(v.pos, a), target: offset(v.target, a), fov: st.camera.fov }, deg: 0, push: 1, fov: st.camera.fov };
  }

  /** Follow shot -> absolute view: orbit turns pos and target around the anchor, push scales the camera-to-target distance. */
  followView(F, a = this.anchor()) {
    const v = shotView(F.shot, a);
    if (F.deg) {
      const r = F.deg * Math.PI / 180, c = Math.cos(r), n = Math.sin(r);
      const rot = (q) => { const x = q[0] - a.p.x, z = q[2] - a.p.z; return [a.p.x + x * c + z * n, q[1], a.p.z - x * n + z * c]; };
      v.pos = rot(v.pos); v.target = rot(v.target);
    }
    if (F.push !== 1) v.pos = mix(v.target, v.pos, F.push);
    v.fov = F.fov;
    return v;
  }

  /** Switch to camera i (0-based). smooth: true / false, or undefined = the transition setting. o: { dur, ease, quiet }. */
  go(i, smooth, o = {}) {
    const cam = this.cfg.list[i];
    if (!cam) return;
    const app = this.app, st = app.stage;
    this.current = i;
    this.release();
    const useSmooth = smooth ?? this.cfg.transition === 'smooth';
    if (useSmooth) {
      this.anim = { t: 0, dur: Math.max(0.1, o.dur || this.cfg.smoothTime || 0.8), ease: EASE[o.ease] || EASE.smooth, quiet: o.quiet, from: st.getCamera(), fov0: st.camera.fov, to: cam };
    } else {
      this.anim = null;
      this.apply(cam.pos, cam.target, cam.fov, null, true);
    }
    if (!o.quiet) app.toast?.(`🎥 ${i + 1}: ${cam.name}`);
  }

  /** Set the view. F: the follow shot behind it (overlays then frame their own, eased character). force: send now. */
  apply(pos, target, fov, F = null, force = false) {
    const app = this.app, st = app.stage;
    this.applying = true;
    try { st.setCamera({ pos, target }); } finally { this.applying = false; }
    if (fov && st.camera.fov !== fov) { st.camera.fov = fov; st.camera.updateProjectionMatrix(); app.settings.scene.fov = fov; }
    app.settings.scene.camera = { pos: pos.map((v) => +v.toFixed(2)), target: target.map((v) => +v.toFixed(2)) };
    const now = performance.now();
    if (!app.overlays || (!force && now - this.sent < 40)) return;
    this.sent = now;
    if (F) {
      const a = this.anchor(), f = !!F.shot.facing;
      app.link?.send({ type: 'camera', shot: { off: offset(pos, a, f), target: offset(target, a, f), fov: st.camera.fov, facing: f } });
    } else app.link?.send({ type: 'camera', camera: app.settings.scene.camera, fov: st.camera.fov });
  }

  /** Shadows follow the character once it has walked more than 4 px from where they were fitted (control page and overlays). */
  followShadow() {
    const p = this.app.avatar.root.position;
    if (!this._sp || Math.hypot(p.x - this._sp.x, p.z - this._sp.z) > 4) { this._sp = { x: p.x, z: p.z }; this.app.stage.followShadow(this._sp); }
    return p;
  }

  /** Called every frame (control page). Runs follow shots, smooth moves and the auto director. */
  tick(dt) {
    this.smoothAnchor(dt);
    const F = this.follow;
    if (F) {
      for (const w of this.tweens) { w.t += dt; F[w.key] = w.a + (w.b - w.a) * w.ease(Math.min(1, w.t / w.dur)); }
      this.tweens = this.tweens.filter((w) => w.t < w.dur);
      let v = this.followView(F);
      const B = this.blend;
      if (B) {
        B.t += dt;
        const u = B.ease(Math.min(1, B.t / B.dur));
        v = { pos: mix(B.from.pos, v.pos, u), target: mix(B.from.target, v.target, u), fov: B.from.fov + (v.fov - B.from.fov) * u };
        if (B.t >= B.dur) this.blend = null;
      }
      this.apply(v.pos, v.target, v.fov, F);
    }
    const A = this.anim;
    if (A) {
      A.t += dt;
      const u = A.ease(Math.min(1, A.t / A.dur)), done = A.t >= A.dur;
      this.apply(mix(A.from.pos, A.to.pos, u), mix(A.from.target, A.to.target, u), A.fov0 + ((A.to.fov || A.fov0) - A.fov0) * u, null, done);
      if (done) { this.anim = null; if (!A.quiet) this.app.save(); }
    }
    const p = this.followShadow();
    if (!this.cfg.auto) return;
    // Director: the smallest zone containing the character wins; outside every zone -> the home camera.
    const bx = p.x / 16, bz = p.z / 16;
    let best = this.cfg.home ?? 0, bestR = Infinity;
    this.cfg.list.forEach((c, i) => {
      const z = c.zone;
      if (z && Math.hypot(bx - z.x, bz - z.z) <= z.r && z.r < bestR) { best = i; bestR = z.r; }
    });
    if (best === this.current) { this.pending = -1; return; }
    if (best !== this.pending) { this.pending = best; this.pendingT = 0; }
    this.pendingT += dt;
    if (this.pendingT >= (this.cfg.autoDelay ?? 0.6)) { this.pending = -1; this.go(best); }
  }

  /** Save the current orbit view into camera i (or a new camera when i is undefined). */
  saveHere(i) {
    const st = this.app.stage, v = st.getCamera(), list = this.cfg.list;
    if (i === undefined) { list.push({ name: `Camera ${list.length + 1}`, pos: v.pos, target: v.target, fov: st.camera.fov, zone: null }); return list.length - 1; }
    Object.assign(list[i], { pos: v.pos, target: v.target, fov: st.camera.fov });
    return i;
  }

  /** Zone for camera i around where the character stands now. */
  zoneHere(i, r = 1.5) {
    const p = this.app.avatar.root.position;
    this.cfg.list[i].zone = { x: +(p.x / 16).toFixed(2), z: +(p.z / 16).toFixed(2), r };
  }

  // ---- Scene slots: the whole look (room, sky, background, lights, camera) in 4 slots.
  saveSlot(n) {
    const s = this.app.settings;
    const WORLDS = { none: 'No scene', grass: 'Grass field', house: 'Dark oak house', room: 'Minecraft room', studio: 'Blue studio' };
    const label = `${WORLDS[s.scene.world] || s.scene.world} · ${s.cameras.list[this.current]?.name || 'free view'}`;
    s.cameras.slots[n] = JSON.parse(JSON.stringify({ label, scene: { ...s.scene, simple: undefined }, lighting: s.lighting, camera: this.current }));
    this.app.save(); this.app.onSlotsChange?.();
    this.app.toast?.(`Scene ${n + 1} saved (Alt+${n + 1} to recall)`);
  }

  loadSlot(n) {
    const app = this.app, s = app.settings, slot = s.cameras.slots[n];
    if (!slot) { app.toast?.(`Scene ${n + 1} is empty: save it first`); return; }
    const simple = s.scene.simple;
    Object.assign(s.scene, JSON.parse(JSON.stringify(slot.scene)), { simple });
    s.lighting = JSON.parse(JSON.stringify(slot.lighting));
    app.applyLighting(); app.applyScene(); app.renderLights?.(); app.refreshGui(); app.save();
    if (slot.camera >= 0) this.go(slot.camera, false); else if (s.scene.camera) app.stage.setCamera(s.scene.camera);
    app.toast?.(`🎬 Scene ${n + 1}`);
  }
}

/** Alt+1..9 camera angles: built-in follow shots (SHOTS above). */
/** Angles round the streamer desk. From in front the monitors are hidden (world.js), so they never block the face. */
export const DESK_CAMS = {
  webcam: ['🎥 Webcam', { pos: [0, 29.5, 22.5], target: [0, 22, 0], fov: 64 }],
  shoulder: ['👤 Over shoulder', { pos: [23, 44, -13], target: [-2, 20, 15], fov: 60 }],
  behind: ['⬆ Behind', { pos: [0, 46, -40], target: [0, 20, 14], fov: 55 }],
  side: ['➡ Side', { pos: [46, 28, 9], target: [0, 19, 7], fov: 50 }],
  corner: ['↗ Corner', { pos: [-34, 40, 34], target: [0, 18, 4], fov: 50 }],
  close: ['🙂 Close-up', { pos: [0, 31, 26], target: [0, 27, 0], fov: 40 }],
  low: ['⬇ Low hero', { pos: [18, 18, 32], target: [0, 27, 0], fov: 55 }],
  keys: ['⌨ Hands', { pos: [-15, 31, 22], target: [0, 16, 8], fov: 42 }],
  top: ['⏬ Top down', { pos: [0, 74, 22], target: [0, 15, 6], fov: 52 }],
  left: ['⬅ Left side', { pos: [-46, 28, 9], target: [0, 19, 7], fov: 50 }],
  wide: ['🖼 Wide', { pos: [0, 40, 54], target: [0, 20, -10], fov: 72 }],
  room: ['🏠 Room view', { pos: [70, 50, 44], target: [-20, 14, -60], fov: 70 }],
};
export const CAM_PRESETS = [['full', 'Full body'], ['medium', 'Medium (waist up)'], ['mcu', 'Upper body'], ['close', 'Close-up'], ['three4', 'Three-quarter'],
  ['side', 'Side'], ['hero', 'Hero (low angle)'], ['high', 'High angle'], ['wide', 'Wide']];
