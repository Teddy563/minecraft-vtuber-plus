// Studio cameras: saved shots (PC front, side, CCTV corner...), switched by hotkey with a cut or a smooth move,
// plus an optional "director" that cuts to a camera when the character walks into that camera's zone.
// Units: positions in skin pixels (1 block = 16); zones in blocks around the room origin.

import { DEFAULT_CAMERAS } from './settings.js';
export { DEFAULT_CAMERAS };

const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);

export class Director {
  constructor(app) { this.app = app; this.anim = null; this.current = -1; this.pending = -1; this.pendingT = 0; }

  get cfg() { return this.app.settings.cameras; }

  /** Switch to camera i (0-based). smooth: true / false, or undefined = the transition setting. */
  go(i, smooth) {
    const cam = this.cfg.list[i];
    if (!cam) return;
    const app = this.app, st = app.stage;
    this.current = i;
    const useSmooth = smooth ?? this.cfg.transition === 'smooth';
    if (useSmooth) {
      this.anim = { t: 0, dur: Math.max(0.1, this.cfg.smoothTime || 0.8), from: st.getCamera(), fov0: st.camera.fov, to: cam };
    } else {
      this.anim = null;
      this.apply(cam.pos, cam.target, cam.fov);
    }
    app.toast?.(`🎥 ${i + 1}: ${cam.name}`);
  }

  apply(pos, target, fov) {
    const app = this.app, st = app.stage;
    st.setCamera({ pos, target });
    if (fov && st.camera.fov !== fov) { st.camera.fov = fov; st.camera.updateProjectionMatrix(); app.settings.scene.fov = fov; }
    app.settings.scene.camera = st.getCamera();
    if (app.overlays) app.link?.send({ type: 'camera', camera: app.settings.scene.camera, fov: st.camera.fov });
  }

  /** Called every frame (control page). Runs smooth moves and the auto director. */
  tick(dt) {
    const A = this.anim;
    if (A) {
      A.t += dt;
      const u = ease(Math.min(1, A.t / A.dur)), mix = (a, b) => a.map((v, k) => v + (b[k] - v) * u);
      this.apply(mix(A.from.pos, A.to.pos), mix(A.from.target, A.to.target), A.fov0 + ((A.to.fov || A.fov0) - A.fov0) * u);
      if (u >= 1) { this.anim = null; this.app.save(); }
    }
    if (!this.cfg.auto) return;
    // Director: the smallest zone containing the character wins; outside every zone -> the home camera.
    const p = this.app.avatar.root.position, bx = p.x / 16, bz = p.z / 16;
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
