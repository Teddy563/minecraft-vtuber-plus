import * as THREE from 'three';
import { Stage, CAMERA_PRESETS } from './scene.js';
import { Avatar } from './model.js';
import { activeFaces, comboText, isMod, keyCode, FACES } from './hotkeys.js';
import { FaceTracker, PoseFilter } from './tracking.js';
import { defaultSkin, skinFromFile, skinFromUsername, storeSkin, storedSkin, clearStoredSkin } from './skin.js';
import { loadSettings, saveSettings, mergeImported, DEFAULTS } from './settings.js';
import { buildGui } from './ui.js';
import { Mic, MouthGate, FaceMouthGate } from './audio.js';
import { FaceEditor } from './editor.js';
import { autoPatches } from './faces.js';
import { drawOverlay, drawBody } from './overlay.js';
import { World } from './world.js';
import { Director, shotView, CAM_PRESETS, DESK_CAMS } from './cameras.js';
import { ScreenGlow } from './screenglow.js';
import { buildSimpleBar, buildQuickPanel } from './ui.js';
import { buildDock } from './dock.js';
import { ArmFilter, BodyFilter } from './arms.js';
import { LegFilter } from './legs.js';
import { Background, loadBackgroundFile, saveBackgroundFile } from './background.js';
import { fetchState, fetchBackground, uploadBackground, deleteBackground, Link, packPose } from './sync.js';
import { prepareSkin, loadImage } from './skin.js';
import { IdleGaze } from './eyes.js';
import { RenderSmoother } from './smooth.js';
import { Recorder } from './recorder.js';
import { Desk, keySpot } from './desk.js';
import { Presets } from './presets.js';
import { ROOMS } from './rooms.js';
import { showLook } from './look.js';
import { Motion, applyRig, unpackTouch } from './motion.js';
import { Offline } from './offline.js';

const $ = (id) => document.getElementById(id);
// /overlay = the OBS Browser Source: no UI, no webcam, just the model driven by the control page.
const OVERLAY = location.pathname.startsWith('/overlay') || new URLSearchParams(location.search).has('overlay');

class App {
  async init() {
    this.overlay = OVERLAY;
    if (OVERLAY) document.body.classList.add('overlay-mode');
    // The server holds the shared state so the OBS overlay sees the same setup.
    // After an import/reset the local copy is newer, so it wins once.
    const preferLocal = sessionStorage.getItem('mcvt.preferLocal') === '1';
    sessionStorage.removeItem('mcvt.preferLocal');
    const server = preferLocal ? null : await fetchState();
    this.settings = server?.settings ? mergeImported(server.settings) : (OVERLAY ? DEFAULTS() : loadSettings());
    if (server?.settings && !OVERLAY) saveSettings(this.settings);

    this.stage = new Stage($('stage'));
    this.avatar = new Avatar();
    this.stage.scene.add(this.avatar.root);
    this.world = new World(this.stage);
    this.world.onChange = () => this.applyScene();
    this.world.onWarn = (m) => this.toast?.(m, true);
    this.director = new Director(this);
    this.glow = new ScreenGlow(this);
    this.stage.scene.add(this.avatar.nametag.group);
    this.tracker = new FaceTracker($('video'));
    this.tracker.onEnded = () => this.reconnectCamera();
    this.filter = new PoseFilter();
    this.idle = new IdleGaze();
    this.armFilter = new ArmFilter();
    this.bodyFilter = new BodyFilter();
    this.legFilter = new LegFilter();
    this.mic = new Mic();
    this.gate = new MouthGate();
    this.faceGate = new FaceMouthGate();
    this.overlays = 0;
    this.smoother = new RenderSmoother();
    this.recorder = new Recorder(this);
    this.desk = new Desk();
    this.presets = new Presets(this);
    this.motion = new Motion(this);
    if (this.settings.rig?.idle) this.motion.loadIdle('/clips/idle.json');
    this.offline = new Offline(this);

    // Background: server copy first; otherwise the browser's own copy (and share it).
    this.bg = new Background($('bg'));
    const serverBg = preferLocal ? null : await fetchBackground();
    if (serverBg) await this.bg.setFile(serverBg, !OVERLAY).catch(() => {});
    else if (!OVERLAY) {
      const local = await loadBackgroundFile();
      if (local) { await this.bg.setFile(local, false).catch(() => {}); uploadBackground(local).catch(() => {}); }
    }
    // Skin: same idea.
    if (server?.skin) {
      try { this.skin = prepareSkin(await loadImage(server.skin)); if (!OVERLAY) storeSkin(server.skin); } catch { this.skin = null; }
    }
    this.skin ||= (OVERLAY ? null : await storedSkin()) || defaultSkin();
    if (!this.settings.face.patches) this.regenerateFaces(true);
    if (!OVERLAY) this.editor = new FaceEditor(this);
    this.rebuildModel();
    this.stage.beforeRender = () => { this.avatar.updateRim(this.stage.camera, this.settings); this.world?.hideMonitors(this.stage.camera); const n = performance.now(); this.world?.fx(Math.min(0.1, (n - (this.fxT ?? n)) / 1000), this.settings.scene.particles !== false); this.fxT = n; };
    this.applyLighting();
    this.applyScene();
    this.stage.setCamera(this.settings.scene.camera || CAMERA_PRESETS.upper);

    this.link = new Link(OVERLAY ? 'overlay' : 'control', (m) => this.onLink(m));
    this.last = this.lastRender = this.lastPoseSent = performance.now();
    this.renderCount = 0; this.renderFps = 0; this.fpsT = this.last;
    this.applyPerf();
    this.stage.renderer.setAnimationLoop(() => this.frame());
    if (OVERLAY) return;   // the overlay only draws what the control page sends

    this.stage.controls.addEventListener('end', () => { this.settings.scene.camera = this.stage.getCamera(); this.save(); });
    this.stage.controls.addEventListener('start', () => this.director.release());   // grabbing the view ends a follow shot
    this.stage.controls.addEventListener('change', () => {
      if (this.director.applying) return;   // the director sends its own (throttled, maybe relative) camera
      const now = performance.now();
      if (this.overlays && now - (this._camSent || 0) > 40) { this._camSent = now; this.link.send({ type: 'camera', camera: this.stage.getCamera() }); }
    });
    this.gui = buildGui(this);
    this.quick = buildQuickPanel(this);
    this.dock = buildDock(this);
    this.presets.load();
    this.setupInput();
    this.setupBackgroundTicks();
    this.status('Ready. Press Start webcam in the Webcam tab.', 'warn');
    if (preferLocal) this.pushState();

    // Load the tracking model in the background so the page appears immediately.
    this.trackerReady = this.tracker.init().then(() => this.applyArms()).catch((e) => { console.error(e); this.status(`Face tracking failed to load: ${e.message}`, 'err'); throw e; });
    // Turn the webcam/mic back on if they were on last time.
    // ?nocam: never turn on the webcam / mic on load (test and render pages).
    const Q = new URLSearchParams(location.search), nocam = Q.has('nocam');
    if (!nocam && (this.settings.tracking.autoStart || Q.has('autostart'))) this.startCamera();
    if (!nocam && this.settings.audio.autoStart) this.startMic();
  }

  // ---------------------------------------------------------------- OBS link
  onLink(m) {
    if (!this.overlay) {
      if (m.type === 'open') this.pushState(true);              // (re)connected: make sure the server is current
      if (m.type === 'overlays') { this.overlays = m.count; this.obsStatus?.(); }
      if (m.type === 'closed') { this.overlays = 0; this.obsStatus?.(); }
      if (m.type === 'motion') this.motion.command(m);
      return;
    }
    switch (m.type) {
      case 'open':
        if (!OVERLAY) this.setKeyHook();
        // Catch up on anything that changed while disconnected.
        this.queue(async () => { const st = await fetchState(); if (st) await this.applyRemoteState(st); await this.refreshRemoteBackground();
          if (!OVERLAY && !localStorage.getItem('mcvt-trailer')) { localStorage.setItem('mcvt-trailer', '1'); this.renderLookPreset('trailer'); }   // once: start from the new soft look
        });
        break;
      case 'state': this.queue(() => this.applyRemoteState(m.state)); break;
      case 'background': this.queue(() => this.refreshRemoteBackground()); break;
      case 'camera':
        // { shot }: a follow shot, framed every frame on this page's own (eased) character; { camera }: an absolute view
        this.camShot = m.shot || null;
        if (m.camera) this.stage.setCamera(m.camera);
        if (m.fov && this.stage.camera.fov !== m.fov) { this.stage.camera.fov = m.fov; this.stage.camera.updateProjectionMatrix(); } break;
      case 'pose': this.remotePose = m; break;
      case 'keys': this.hookSeen = true; this.desk.key(m.x, m.row, m.down); break;
      case 'mouse': this.hookSeen = true; if (m.click != null) this.desk.mouseClick(m.click); else this.desk.mouseMove(m.dx, m.dy, this.settings.desk.mouseAmount); break;
      case 'glow': this.glow.remote(m); break;
    }
  }
  queue(fn) { this._q = (this._q || Promise.resolve()).then(fn).catch((e) => console.warn(e)); }

  async applyRemoteState(state) {
    if (!state?.settings) return;
    const next = mergeImported(state.settings);
    let skinChanged = false;
    if (state.skin && state.skin !== this.skin?.dataURL) {
      this.skin = prepareSkin(await loadImage(state.skin));
      skinChanged = true;
    }
    const key = (s) => JSON.stringify([s.model, s.face, s.skin.arms]);
    const rebuild = skinChanged || key(next) !== key(this.settings);
    const camChanged = JSON.stringify(next.scene.camera) !== JSON.stringify(this.settings.scene.camera);
    this.settings = next;
    if (rebuild) this.rebuildModel(); else this.avatar.settings = next;
    this.applyLighting(); this.applyScene(); this.applyPerf();
    if (camChanged && next.scene.camera) this.stage.setCamera(next.scene.camera);
  }

  async refreshRemoteBackground() {
    const blob = await fetchBackground();
    if (blob) await this.bg.setFile(blob, false); else await this.bg.clearFile();
    this.applyScene();
  }

  /** Send settings + skin to the server (saved there and passed to OBS overlays). */
  pushState(now = false) {
    if (this.overlay || !this.link) return;
    clearTimeout(this._pushT);
    const go = () => this.link.send({ type: 'state', state: { settings: this.settings, skin: this.skin.dataURL } });
    if (now) go(); else this._pushT = setTimeout(go, 250);
  }

  /** The OBS overlay URL, and copying it. */
  get overlayUrl() { return `${location.origin}/overlay`; }
  async copyOverlayUrl() {
    try { await navigator.clipboard.writeText(this.overlayUrl); this.toast(`Copied ${this.overlayUrl}. In OBS add a Browser source and paste it`); }
    catch { prompt('Copy this URL into an OBS Browser source:', this.overlayUrl); }
  }

  /**
   * Browsers stop animation frames when the window is minimised or covered (e.g. by OBS).
   * A worker timer keeps tracking and sending poses to OBS while the page is hidden.
   */
  setupBackgroundTicks() {
    const src = 'let t=null;onmessage=(e)=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data);};';
    this.ticker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    this.ticker.onmessage = () => { if (document.hidden) this.frame(); };
    const update = () => this.ticker.postMessage(document.hidden ? 1000 / (this.recording ? this.settings.record.fps : 30) : 0);
    this.updateTicker = update;
    document.addEventListener('visibilitychange', update);
    update();
  }

  frame() {
    if (this.offline.busy && !this.offline.stepping) return;   // offline render / mocap drives frames itself
    const now = performance.now();
    if (this.overlay) return this.overlayFrame(now);
    const hidden = document.hidden;
    // Tracking runs every display frame, so no webcam frames are missed even when rendering is capped.
    this.tracker.stagger = !hidden && !this.offline.busy;
    if (this.tracker.running && this.tracker.poll()) this.freshTrack = true;
    const cap = this.recorder.active ? this.settings.record.fps : this.settings.perf.maxFps;
    if (cap) {
      // Evenly spaced deadlines, 3 ms of slack: frame times jitter, and a strict check would skip every other frame at 60 Hz.
      const interval = 1000 / cap;
      if (now < this.lastRender + interval - 3) return;
      this.lastRender = Math.max(this.lastRender + interval, now - interval);
    }
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const fresh = this.freshTrack;
    this.freshTrack = false;
    this.filter.handNearFace = this.armFilter.nearFace;   // from last frame: a hand over the face makes head jumps suspect
    let pose = this.filter.update(this.tracker.running ? this.tracker.raw : null, this.settings, dt, now, this.tracker.seq);
    pose.arms = this.armFilter.update(this.tracker.running ? this.tracker.poseImage : null, this.tracker.poseWorld, this.settings, dt);
    pose.touch = this.armFilter.touch;
    pose.body = this.bodyFilter.update(this.tracker.running ? this.tracker.poseImage : null, this.tracker.poseWorld, this.settings, dt);
    pose.legs = this.legFilter.update(this.tracker.running ? this.tracker.poseImage : null, this.tracker.poseWorld, this.settings, dt);
    if (this.tracker.running) {
      const seen = !!this.tracker.raw;
      const armsTxt = this.settings.arms.enabled
        ? ` · arms: ${[pose.arms.left.seen && 'L', pose.arms.right.seen && 'R'].filter(Boolean).join(' ') || 'out of view'}` : '';
      const msg = seen ? `Tracking · ${this.tracker.fps.toFixed(0)} fps${armsTxt}`
        : pose.lost ? 'Face lost: holding the last pose until it comes back' : 'No face found. Check lighting and look at the camera.';
      this.status(msg, seen ? 'ok' : 'warn', true);
      if (fresh && !hidden) this.drawPreview(pose);
    }
    this.updateMouth(pose, now, dt);
    this.applyInputPose(pose, now);
    // From here on the pose is a per-frame copy: idle glances / debug values must not feed back into the filter's own state.
    pose = { ...pose };
    this.idle.update(pose, this.settings.face, dt, this.tracker.running && !!this.tracker.raw);
    if (this.settings.rig.lock) applyRig(pose, this.settings.rig);   // body lock: only head / face / mouth tracked
    this.motion.update(pose, dt);
    const R = this.settings.rig, away = !this.tracker.running || performance.now() - (this.tracker.lastSeen || 0) > R.idleAfter * 1000;
    this.motion.updateIdle(pose, dt, R.idle && (away || R.idleAlways) && !this.motion.rec);
    if (this.debugPose) Object.assign(pose, this.debugPose);
    const forced = this.editor.previewState();
    if (forced) pose = { ...pose, blinkR: forced.eyeR, blinkL: forced.eyeL, mouthLevel: forced.mouth, forceMouth: true, noEyeLayer: true, talk: 0, lookX: 0, lookY: 0, brow: 0 };
    if (this.settings.perf.interpolate) pose = this.smoother.apply(pose, dt);
    this.desk.apply(pose, dt, { D: this.settings.desk, mirror: this.settings.tracking.mirror, lost: !this.tracker.running || now - (this.tracker.lastSeen || 0) > 700 });
    this.world.moveMouse(pose.desk?.mouse);
    // Stream the pose to OBS overlays (at most ~60 times a second).
    if (this.overlays && now - this.lastPoseSent > 15) { this.lastPoseSent = now; this.link.send({ ...packPose(pose), live: !!this.tracker.running }); }
    if (hidden && !this.recording) { this.director.tick(dt); return; }   // nobody can see this window: skip drawing, keep tracking and scene cameras for OBS (a recording needs frames)
    this.avatar.camPos = this.stage.camera.position;   // eye contact
    if (this.stepGate(pose, now)) this.avatar.update(pose, this.settings);
    this.world.tick(dt);
    this.director.tick(dt);
    this.glow.tick(dt, now);
    this.avatar.updateNametag(this.stage.camera, this.settings);   // after the camera has moved
    this.stage.render();
    this.recorder.frame();
    this.countFps(now);
  }

  /** Animation stepping (Spider-Verse style): the character's pose updates on twos (12 poses/s) or, in auto,
   *  on ones (24/s) during fast moves; rendering, camera and effects stay at full frame rate. */
  stepGate(pose, now) {
    const mode = this.settings.animation.stepping;
    if (mode !== 'twos' && mode !== 'auto') return true;
    const S = (this._step ||= { last: -1e9, t: now, speed: 0 });
    let fast = false;
    if (mode === 'auto') {
      // Motion speed: how fast the character itself turns (head, arms, body), whatever drives it (tracking,
      // timelines, emotes, idle actions); changes land only on held updates, so the smoothing averages them.
      const dt = Math.max(1e-3, (now - S.t) / 1000), G = this.avatar.groups;
      let ang = 0;
      for (const k of ['head', 'rightArm', 'leftArm', 'body']) {
        const q = G[k]?.quaternion; if (!q) continue;
        if (S[k]) ang += 2 * Math.acos(Math.min(1, Math.abs(S[k].dot(q))));
        (S[k] ||= q.clone()).copy(q);
      }
      const rate = ang / dt; S.t = now;
      S.speed += (rate - S.speed) * Math.min(1, dt * 10);
      const w = pose.walk, moving = w && (w.x || w.z);
      fast = S.speed > (this.settings.animation.stepFast ?? 2.5) || moving || !!pose.emote;
    }
    if (now - S.last < 1000 / (fast ? 24 : 12) - 1) return false;
    S.last = now;
    return true;
  }

  /** Keyboard walking, forced mood and body emote -> pose fields (sent to the overlay too). */
  applyInputPose(pose, now) {
    const k = this.keys ||= new Set(), on = this.settings.animation.walkKeys && k.size;
    const shift = this.shiftDown;
    pose.walk = { x: on ? +k.has('KeyD') - +k.has('KeyA') : 0, z: on ? +k.has('KeyW') - +k.has('KeyS') : 0, run: !!shift };
    pose.mood = this.mouseFace || this.heldFace?.mood || this.forcedMood || pose.mood || '';
    pose.noseWiggle = this.mouseNose || this.heldFace?.nose || this.noseOn ? 1 : 0;
    const E = this.emote, dur = { wave: 2.5, nod: 1.2, headbang: 3 }[E?.id];
    if (E && dur && now - E.t0 > dur * 1000) this.emote = null;
    pose.emote = this.emote?.id || '';
    pose.emoteT = this.emote ? (now - this.emote.t0) / 1000 : 0;
  }

  /** OBS overlay: animate the model from the latest pose the control page sent. */
  overlayFrame(now) {
    const _q = (this._tmpQ ||= new THREE.Quaternion());
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const r = this.remotePose;
    const p = (this._rp ||= {
      headYaw: 0, headPitch: 0, headRoll: 0, lean: 0, blinkL: false, blinkR: false, mouthLevel: 0, talk: 0, t: 0, lookX: 0, lookY: 0, brow: 0, lidL: 0, lidR: 0, squint: 0, walk: { x: 0, z: 0, run: false }, mood: '', emote: '', emoteT: 0, turn: 0, eyes: null,
      body: { roll: 0, yaw: 0, lean: 0, fwd: 0, shift: 0, w: 0, spaceX: 0, spaceZ: 0, spin: 0 },
      legs: { sit: 0, left: { rx: 0, rz: 0, knee: 0, w: 0, ry: 0 }, right: { rx: 0, rz: 0, knee: 0, w: 0, ry: 0 } },
      arms: { left: { q: new THREE.Quaternion(), qe: new THREE.Quaternion(), w: 0, seen: false }, right: { q: new THREE.Quaternion(), qe: new THREE.Quaternion(), w: 0, seen: false } },
    });
    p.t += dt;
    if (r) {
      // Packets arrive at the control page's rate (30-60/s), not OBS's frame rate: ease toward them so motion stays smooth.
      const a = Math.min(1, dt * 25);
      for (const k of ['headYaw', 'headPitch', 'headRoll', 'lean', 'mouthLevel', 'talk', 'lookX', 'lookY', 'brow', 'lidL', 'lidR', 'squint', 'turn']) p[k] += ((r[k] ?? 0) - p[k]) * a;
      p.eyes = r.eyes || null; p.desk = r.desk || null; this.world.moveMouse(p.desk?.mouse);
      for (const k of ['blinkL', 'blinkR', 'emoteT']) p[k] = r[k] ?? 0;
      p.walk = r.walk || { x: 0, z: 0, run: false }; p.mood = r.mood || ''; p.emote = r.emote || ''; p.noseWiggle = r.noseWiggle || 0;
      const rb = r.body, pb = p.body;
      for (const k in pb) pb[k] += ((rb?.[k] ?? 0) - pb[k]) * a;
      const pl = p.legs;
      pl.sit += ((r.legs?.sit ?? 0) - pl.sit) * a;
      for (const side of ['left', 'right']) { const s = r.legs?.[side] ?? [0, 0, 0, 0], d = pl[side]; d.rx += (s[0] - d.rx) * a; d.rz += (s[1] - d.rz) * a; d.knee += (s[2] - d.knee) * a; d.w += (s[3] - d.w) * a; d.ry += ((s[4] || 0) - d.ry) * a; }
      for (const side of ['left', 'right']) {
        const src = r.arms?.[side], dst = p.arms[side];
        if (!src) { dst.w = 0; continue; }
        const tc = unpackTouch(r.touch)?.[side], cur = (p.touch ||= {})[side];
        if (!tc) { if (cur) cur.w -= cur.w * a; } else if (!cur) p.touch[side] = { ...tc, w: 0 }; else for (const k in tc) cur[k] += (tc[k] - cur[k]) * a;
        dst.q.slerp(_q.fromArray(src.q), a); dst.qe.slerp(_q.fromArray(src.qe), a); dst.w += (src.w - dst.w) * a; dst.seen = src.seen;
      }
    }
    this.avatar.camPos = this.stage.camera.position;
    if (this.stepGate(p, now)) this.avatar.update(p, this.settings);
    this.director.followShadow();
    const S = this.camShot;
    if (S) {
      const v = shotView({ pos: S.off, target: S.target, facing: S.facing }, { p: this.avatar.root.position, yaw: this.avatar.root.rotation.y, s: this.settings.model.scale });
      this.stage.setCamera(v);
      if (S.fov && this.stage.camera.fov !== S.fov) { this.stage.camera.fov = S.fov; this.stage.camera.updateProjectionMatrix(); }
    }
    this.world.tick(dt);
    this.glow.tick(dt, now);
    this.avatar.updateNametag(this.stage.camera, this.settings);   // after the camera has moved
    this.stage.render();
  }

  countFps(now) {
    this.renderCount++;
    if (now - this.fpsT < 500) return;
    this.renderFps = (this.renderCount * 1000) / (now - this.fpsT);
    this.renderCount = 0; this.fpsT = now;
    const el = $('fps');
    if (!this.settings.perf.showFps) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    const t = this.tracker, cam = t.cameraInfo;
    const parts = [`Render <b>${this.renderFps.toFixed(0)}</b> fps`];
    if (t.running) {
      parts.push(`Tracking <b>${t.fps.toFixed(0)}</b> fps`);
      if (cam) parts.push(`Webcam ${cam.width}×${cam.height} @ ${Math.round(cam.fps)}`);
      parts.push(`Face ${t.faceMs.toFixed(1)} ms` + (t.pose ? ` · Body ${t.poseMs.toFixed(1)} ms` : ''));
    }
    el.innerHTML = parts.join('<span class="sep">|</span>');
  }

  /** Apply the Performance settings that don't need a restart. */
  applyPerf() {
    const p = this.settings.perf;
    this.stage.setRenderScale(p.renderScale);
    this.tracker.bodyEvery = Math.max(1, p.bodyEvery | 0);
    if (!p.showFps) $('fps').style.display = 'none';
  }

  /** One click: the cheap options for slower PCs. */
  fastPreset() {
    const s = this.settings;
    Object.assign(s.perf, { bodyEvery: 2, renderScale: 0.75, shadowSize: 1024, showFps: true });
    s.arms.quality = 'lite';
    s.lighting.shadows = false;
    s.tracking.overlay = s.tracking.overlay === 'mesh' ? 'contours' : s.tracking.overlay;
    this.applyPerf(); this.applyLighting(); this.applyArms(); this.save();
    for (const c of this.gui.controllersRecursive()) c.updateDisplay();
    this.toast('Fast preset applied: Lite body tracker, body every 2nd frame, 75% resolution, no shadows');
  }

  // ---------------------------------------------------------------- model / scene
  rebuildModel() {
    this.drawLogo?.();
    this.avatar.build(this.skin, this.settings);
    this.editor?.refresh();
  }
  /** Re-guess the expression faces from the skin (unless the user has painted their own). */
  regenerateFaces(force = false) {
    const f = this.settings.face;
    if (!force && !f.autoGenerated) return false;
    f.patches = autoPatches(this.skin, this.settings.model.showOuter);
    f.autoGenerated = true;
    this.avatar.invalidateFaces();   // head is rebuilt on the next frame
    this.save();
    return true;
  }
  applyLighting() { this.stage.applyLighting(this.settings); this.hideHelpers(); this.avatar.applyLook(this.settings); this.bake(); }
  /** Light gizmos are for editing only: never in a recording, a render or OBS. */
  hideHelpers() { this.stage.helpers.visible = this.settings.lighting.showHelpers && !this.overlay && !this.recording; }
  /** Steady colours: the scene's bounce light only lightly tints the character, so it looks the same in every scene. */
  bake() { const s = this.settings; this.world?.bake((s.lighting.bounce ?? 1) * (s.scene.steadyColors !== false ? 0.3 : 1)); }
  /** Soft room look: window daylight from behind, a soft warm key, wide soft shadows, neutral contrast and colour,
   *  and bounce light from the room. Applied when the Minecraft room is picked. */
  roomLook() {
    const L = this.settings.lighting;
    const light = (name, color, intensity, x, y, z, castShadow = false) => ({ name, type: 'directional', color, intensity, x, y, z, castShadow, range: 0, enabled: true });
    // Night room, studio-lit from the front: big soft key + strong fill keep contrast low, moonlight rims from the window.
    // Mine-imator style night interior: shadows filled with soft blue sky light (never black), warm lamp pools,
    // cool moonlight rim from the window, strong AO, gentle bloom. Front studio lights stay soft so the face is clean.
    Object.assign(L, { toneMapping: 'neutral', exposure: 1, contrast: 1, saturation: 1, ambientColor: '#a9b8e6', ambientIntensity: 0.3,
      skyColor: '#8b9bd0', groundColor: '#3e2c20', hemiIntensity: 0.45, shadows: true, shadowRadius: 5, shadowIntensity: 0.55, fitShadow: true,
      edgeGlimmer: 0.2, rimFresnel: 0, bounce: 0.3 });
    const point = (name, color, intensity, x, y, z, range) => ({ name, type: 'point', color, intensity, x, y, z, castShadow: false, range, enabled: true });
    L.lights = [light('Studio key (softbox, front-left)', '#ffe8cf', 1.5, 35, 40, 55, true), light('Studio fill (front-right, cool)', '#d4defc', 0.55, -40, 28, 50),
      point('Ring light (face)', '#fff3e6', 0.7, 0, 30, 34, 70), light('Moonlight rim (window)', '#86a4ff', 1.3, -20, 45, -60)];
    Object.assign(this.settings.scene, { ao: 1.0, bloom: 0.4, sky: 'night' });
    this.applyScene();
    this.applyLighting(); this.renderLights?.(); this.refreshGui(); this.save();
    this.toast('Soft room lighting applied (Lighting folder to tweak)');
  }
  /** One click: Mine-imator style render look (warm key + soft self-shadows, sky fill, AO, edge glimmer). kind 'sunset' = backlit. */
  /** One click: dark blue studio, locked upper-body camera, body fixed (head + arms tracked), voice bounce, studio lights. */
  webcamStudio() {
    const s = this.settings, L = s.lighting;
    Object.assign(s.scene, { world: 'studio', background: 'color', lockCamera: true });
    Object.assign(s.animation, { audioBounce: 1, idleActions: true });
    if (s.body) s.body.trackShoulders = false;
    if (s.space) s.space.enabled = false;
    const light = (name, color, intensity, x, y, z, castShadow = false) => ({ name, type: 'directional', color, intensity, x, y, z, castShadow, range: 0, enabled: true });
    // Colour-accurate: neutral key (whites stay white, no blue glow), gentle rims, no bloom.
    Object.assign(L, { toneMapping: 'neutral', exposure: 1, ambientColor: '#dfe6f5', ambientIntensity: 0.3, skyColor: '#b8c6e6', groundColor: '#2a3044', hemiIntensity: 0.6,
      shadows: true, shadowRadius: 4, shadowIntensity: 0.6, fitShadow: true, contrast: 1, saturation: 1, edgeGlimmer: 0.15 });
    L.lights = [light('Key light', '#fff4e8', 2.0, 35, 40, 40, true), light('Rim left (cool)', '#a9c0ff', 0.9, -45, 30, -35),
      light('Rim right (cool)', '#b5e6ff', 0.7, 45, 25, -35), light('Fill (soft)', '#c9d4f0', 0.45, -30, 10, 35)];
    s.scene.bloom = 0;
    this.setView('upper');
    this.applyLighting(); this.applyScene(); this.renderLights?.(); this.refreshGui(); this.save();
    this.toast('Webcam studio ready: camera locked (unlock in Scene & camera)');
  }
  /** Desk mode: body locked in place with a gentle sway, typing (or straight-forward) arms, head / face / mouth tracked,
   *  tracked arms take over while in view. Clean transparent background, upper-body camera. */
  deskMode(arms = 'typing') {
    const s = this.settings, R = s.rig;
    const A = { typing: [-0.45, 0, -0.06, 60], forward: [-0.5, 0, -0.02, 8], down: [0, 0, 0, 5] }[arms] || [-0.45, 0, -0.06, 60];
    R.armR.splice(0, 4, ...A); R.armL.splice(0, 4, A[0], -A[1], -A[2], A[3]);
    R.legR.splice(0, 3, 0, -0.04, 0); R.legL.splice(0, 3, 0, 0.04, 0);
    Object.assign(R, { lock: true, trackArms: true, sway: R.sway || 0.6, lean: 0, fwd: 0.04, roll: 0, yaw: 0, turn: 0, x: 0, z: 0, sit: 0 });
    if (s.space) s.space.enabled = false;
    this.setView('upper');
    this.applyScene(); this.refreshGui(); this.save();
    this.toast(`Desk mode: body turns with you, ${arms === 'typing' ? 'typing' : arms === 'forward' ? 'arms forward' : 'arms down'}, head + face + arms tracked`);
  }
  /** Record your own idle: a 3 s countdown, then `seconds` of your tracked motion, saved as /clips/idle.json and looped
   *  whenever tracking is idle. Tip: sit / stand how you want to look while away, breathe, glance around, blink. */
  async recordIdle(seconds = 10) {
    if (this.motion.rec) return;
    if (!this.tracker.running) { this.toast('Start the webcam first: the idle is recorded from your tracking'); return; }
    for (let i = 3; i > 0; i--) { this.toast(`Recording your idle in ${i}…`); await new Promise((r) => setTimeout(r, 1000)); }
    this.motion.recStart();
    for (let i = seconds; i > 0; i--) { this.toast(`⏺ Recording idle… ${i}s (move naturally: breathe, glance, blink)`); await new Promise((r) => setTimeout(r, 1000)); }
    const frames = this.motion.rec; this.motion.rec = null;
    if (!frames?.length) return;
    await fetch('/api/clip/idle', { method: 'PUT', body: JSON.stringify({ name: 'idle', fps: 60, frames }) });
    this.settings.rig.idle = true; this.save(); this.refreshGui();
    await this.motion.loadIdle('/clips/idle.json');
    this.toast(`Custom idle saved (${frames.at(-1)[0].toFixed(1)} s). It plays when the webcam is off or loses your face`);
  }
  toggleIdle(on = !this.settings.rig.idle) {
    this.settings.rig.idle = on; this.save(); this.refreshGui();
    if (on && !this.motion.idleClip) this.motion.loadIdle('/clips/idle.json').then((ok) => { if (!ok) this.toast('No idle recorded yet: press ⏺ Record idle'); });
    this.toast(on ? 'Custom idle on' : 'Custom idle off');
  }

  /** Alt+1-9 camera angles (follow the character), Alt+0 / 0 = free view. */
  cameraPreset(n, cut = false) {
    const name = CAM_PRESETS[n - 1]?.[0];
    if (!name) { this.director.release(); this.toast('Free camera'); return; }
    this.director.shot({ cam: name, dur: cut ? 0 : 0.7, ease: 'smooth' });   // glide into the shot (Alt+Shift: hard cut)
    this.toast(`📷 Alt+${n}: ${CAM_PRESETS[n - 1][1]}`);
  }
  /** One click before recording a video: 1080p 60 fps 16:9, trailer light, steadier hands, fades between scenes. */
  videoSetup() {
    const s = this.settings;
    this.renderLookPreset('trailer');
    Object.assign(s.record, { res: '1080p', fps: 60, quality: 'high', mbps: Math.max(s.record.mbps || 0, 24), transparent: false });
    Object.assign(s.scene, { frame: '16:9', fade: true, dof: Math.max(s.scene.dof || 0, 0.15) });
    s.arms.smoothing = Math.max(s.arms.smoothing ?? 0.55, 0.75);
    this.applyScene(); this.refreshGui(); this.save();
    this.toast('Video setup: 1080p, 60 fps, 16:9, trailer light, steadier hands. R records, H hides the editor');
  }
  /** A camera angle round the streamer desk. */
  deskCam(id) {
    const s = this.settings, c = JSON.parse(JSON.stringify(DESK_CAMS[id][1]));
    if (!s.desk.on) this.streamDesk(true);
    this.director.release();
    Object.assign(s.scene, { fov: c.fov, camera: { pos: c.pos, target: c.target } });
    this.applyScene(); this.stage.setCamera(s.scene.camera); this.refreshGui(); this.save();
  }
  /** Streamer desk on / off: room, gaming chair, webcam-style camera, hands on the keyboard. Off puts everything back. */
  streamDesk(on = !this.settings.desk.on) {
    const s = this.settings, D = s.desk, st = this.stage;
    if (on === D.on) return;
    this.director.release();
    if (on) {
      D.prev = JSON.parse(JSON.stringify({ world: s.scene.world, sky: s.scene.sky, background: s.scene.background, fov: s.scene.fov, camera: st.getCamera(), lock: s.rig.lock, dof: s.scene.dof, anim: [s.animation.talkBob, s.animation.talkTilt, s.animation.talkScale] }));
      Object.assign(s.scene, { world: 'gamer', sky: (ROOMS[D.room] || ROOMS.cabin)[1], background: 'color', fov: 64, dof: 0.1, camera: { pos: [0, 29.5, 22.5], target: [0, 22, 0] } });
      Object.assign(s.animation, { talkBob: Math.max(1.6, s.animation.talkBob), talkTilt: Math.max(1.8, s.animation.talkTilt), talkScale: Math.max(0.07, s.animation.talkScale) });
      s.rig.lock = false;
    } else if (D.prev) {
      const P = D.prev;
      Object.assign(s.scene, { world: P.world, sky: P.sky ?? s.scene.sky, background: P.background, fov: P.fov, dof: P.dof, camera: P.camera });
      s.rig.lock = P.lock; [s.animation.talkBob, s.animation.talkTilt, s.animation.talkScale] = P.anim;
      D.prev = null;
    }
    // The desk keeps its own lights and colours (the soft trailer look to begin with); leaving brings yours back.
    const swap = D.other; D.other = JSON.parse(JSON.stringify({ lighting: s.lighting, look: s.record.look }));
    if (swap) { Object.assign(s.lighting, swap.lighting); Object.assign(s.record.look, swap.look); this.applyLighting(); this.renderLights?.(); }
    else if (on) this.renderLookPreset('trailer');
    D.on = on;
    this.applyScene(); if (s.scene.camera) st.setCamera(s.scene.camera);
    this.setKeyHook(); this.refreshGui(); this.save();
    this.toast(on ? 'Streamer desk: look at your screen and press C to set it as straight ahead' : 'Streamer desk off');
  }
  /** The room round the streamer desk (src/rooms.js), with the sky that suits it. */
  setRoom(id) {
    const s = this.settings;
    s.desk.room = id; s.scene.sky = ROOMS[id][1];
    if (!s.desk.on) return this.streamDesk(true);
    if (s.scene.world !== 'gamer') s.scene.world = 'gamer';
    this.applyScene(); this.refreshGui(); this.save();
  }
  /** Hands follow the real keyboard (the server watches it only while this is on). */
  setKeyHook() { this.hookSeen = false; const D = this.settings.desk; this.link?.send({ type: 'keyhook', on: !!(D.on && D.keys) }); this.desk?.clearKeys(); }
  /** Which side your main monitor stands on; where you look now becomes straight at it. */
  setMonitor(side) {
    this.settings.desk.monitor = side; this.save();
    if (this.tracker.raw) this.calibrate(); else this.toast(`Main monitor: ${side}. With the webcam on, look at it and press C`);
  }
  /** Play one built-in idle action now (preview), even while the arms are tracked / posed. */
  previewIdleAction(id) {
    const A = this.avatar, t = A.lastT ?? 0;
    A.act = { id, t0: t, dur: id === 'stretch' ? 3.2 : 2.8, next: t + 12, quiet: t, preview: true };
  }

  unlockBody() { this.settings.rig.lock = false; this.refreshGui(); this.save(); this.toast('Body unlocked: full tracking'); }

  /** Example animations (motion timelines): poses tween, the character walks / turns, cameras follow. */
  playDemo(name) {
    const D = {
      hello: [{ t: 0, pose: 'wave', dur: 0.4, ease: 'pop' }, { t: 1.6, pose: 'excited', dur: 0.35 }, { t: 2.8, pose: 'double-thumbs', dur: 0.35, ease: 'pop' }, { t: 4.2, pose: 'neutral', dur: 0.5 }, { t: 5, end: true }],
      explain: [{ t: 0, pose: 'explain', dur: 0.4 }, { t: 1.5, pose: 'explain-both', dur: 0.4 }, { t: 3, pose: 'think', dur: 0.5 }, { t: 4.5, pose: 'idea', dur: 0.3, ease: 'pop' },
        { t: 5.6, pose: 'point-you', dur: 0.3, ease: 'pop' }, { t: 7, pose: 'neutral', dur: 0.5 }, { t: 7.8, end: true }],
      react: [{ t: 0, pose: 'surprised', dur: 0.2, ease: 'pop' }, { t: 1.2, pose: 'laugh', dur: 0.3 }, { t: 2.6, pose: 'facepalm', dur: 0.4 }, { t: 4, pose: 'shrug', dur: 0.35 },
        { t: 5.2, pose: 'thumbs-up', dur: 0.3, ease: 'pop' }, { t: 6.5, pose: 'neutral', dur: 0.5 }, { t: 7.2, end: true }],
      walk: [{ t: 0, pose: 'neutral', dur: 0.3 }, { t: 0.3, pose: 'wave', dur: 1.5, x: -24, z: 8, turn: -0.5 }, { t: 2.2, pose: 'point-side', dur: 0.4 }, { t: 3.4, pose: 'explain', dur: 1.6, x: 24, z: 0, turn: 0.6 },
        { t: 5.4, pose: 'neutral', dur: 1.2, x: 0, z: 0, turn: 0 }, { t: 7, end: true }],
      tour: [{ t: 0, cam: 'wide' }, { t: 0, pose: 'wave', dur: 0.4 }, { t: 0.8, cam: 'medium', dur: 1.2, ease: 'smooth' }, { t: 2.2, pose: 'explain', dur: 0.4 },
        { t: 2.2, orbit: { deg: 35, dur: 1.6 } }, { t: 4, cam: 'close', dur: 0.8 }, { t: 4, pose: 'smug', dur: 0.4 }, { t: 5.2, push: { to: 0.8, dur: 0.6 } },
        { t: 6.2, cam: 'hero', dur: 1 }, { t: 6.4, pose: 'cheer', dur: 0.35, ease: 'pop' }, { t: 8.2, pose: 'neutral', dur: 0.4 }, { t: 8.8, end: true }],
    };
    if (!D[name]) return;
    this.motion.stop(); this.motion.play(D[name].map((k) => ({ ...k })));   // the scripted demo drives the body; tracking returns at its end
  }

  renderLookPreset(kind) {
    const s = this.settings, L = s.lighting;
    const light = (name, color, intensity, x, y, z, castShadow = false) => ({ name, type: 'directional', color, intensity, x, y, z, castShadow, range: 0, enabled: true });
    // 'neutral' tone mapping keeps the skin's own colours. White skin facing the key gets about 2.5 / pi of light in all, so it
    // lands near 225 and never clips. The grade stays at 1: the block scenes apply it before tone mapping, where it crushed colours.
    Object.assign(L, { toneMapping: 'neutral', exposure: 1.45, contrast: 1, saturation: 1, bounce: 0.3, rimFresnel: 0, edgeWidth: 0.06, edgeAmbient: 0.03 });
    const look = { contrast: 1, brightness: 1, saturation: 1, gamma: 1, preview: true, obs: true };
    s.scene.mapBrightness = 0.7;   // the room a step darker than the character, like a trailer shot
    if (kind === 'studio') {
      // Studio: big soft white key close to the camera, even fill, two back rims.
      Object.assign(L, { ambientColor: '#f1f4fa', ambientIntensity: 0.45, skyColor: '#dfe8f5', groundColor: '#9a938a', hemiIntensity: 0.55,
        shadows: true, shadowRadius: 8, shadowIntensity: 0.6, fitShadow: true, edgeGlimmer: 0.2 });
      L.lights = [light('Front key (softbox)', '#fffaf3', 1.5, 28, 42, 62, true), light('Front fill', '#e6eefc', 0.4, -42, 18, 48),
        light('Back rim (white)', '#ffffff', 1.4, -44, 38, -50), light('Back rim (warm)', '#ffe3c2', 1.0, 46, 34, -48)];
    } else if (kind === 'vanilla') {
      // Plain game look: the even light Minecraft gives mobs, no shadows, rims, outline or blur.
      Object.assign(L, { ambientColor: '#ffffff', ambientIntensity: 0.55, skyColor: '#ffffff', groundColor: '#ffffff', hemiIntensity: 0.2,
        shadows: false, edgeGlimmer: 0 });
      L.lights = [light('Game light 1', '#ffffff', 1.1, 20, 100, 70), light('Game light 2', '#ffffff', 0.6, -20, 100, -70)];
      Object.assign(s.scene, { ao: 0, dof: 0, bloom: 0, mapBrightness: 1 });
    } else if (kind === 'trailer') {
      // Minecraft trailer look: matte colours, one soft warm key from the side, cool open shadows, a faint rim, a darker room.
      Object.assign(L, { ambientColor: '#dfe6f4', ambientIntensity: 0.3, skyColor: '#c3d1ea', groundColor: '#86796c', hemiIntensity: 0.55,
        shadows: true, shadowRadius: 4, shadowIntensity: 0.75, fitShadow: true, edgeGlimmer: 0.5 });
      L.lights = [light('Soft key', '#fff0da', 2.5, -34, 46, 52, true), light('Soft fill', '#cfdcf2', 0.3, 42, 20, 46),
        light('Rim (cool)', '#dfe9f7', 2.8, 42, 38, -50), light('Rim (warm)', '#ffe0ba', 1.8, -48, 30, -42)];
      look.saturation = 0.94;
    } else if (kind === 'thumb') {
      // Mine-imator thumbnail look: strong warm key with crisp shadows, blue shadow side, bright back rims. Full colour, no blown whites.
      Object.assign(L, { ambientColor: '#d6e4ff', ambientIntensity: 0.25, skyColor: '#a9c8f5', groundColor: '#7f7c78', hemiIntensity: 0.5,
        shadows: true, shadowRadius: 2.5, shadowIntensity: 0.8, fitShadow: true, edgeGlimmer: 0.8 });
      L.lights = [light('Sun key (top-front-left)', '#fff6ea', 2.4, -32, 52, 46, true), light('Sky fill (front-right)', '#c4dbff', 0.35, 40, 18, 50),
        light('Rim (cool, back-right)', '#dff0ff', 2.6, 42, 38, -50), light('Rim (warm, back-left)', '#ffd7a0', 1.6, -48, 30, -42)];
      Object.assign(s.scene, { ao: 1.0, bloom: 0, dof: Math.min(s.scene.dof ?? 0, 0.2) });   // crisp background, no glow on the character
    } else if (kind === 'sunset') {
      Object.assign(L, { ambientColor: '#ffe2e6', ambientIntensity: 0.25, skyColor: '#f5b3bd', groundColor: '#6b5f86', hemiIntensity: 0.5,
        shadows: true, shadowRadius: 4, shadowIntensity: 0.6, fitShadow: true, edgeGlimmer: 0.2 });
      L.lights = [light('Sun (back)', '#ffc794', 2.2, -22, 30, -42, true), light('Sky key (front, soft)', '#ffe6d6', 1.4, 25, 34, 45),
        light('Pink fill', '#ffb9c9', 0.35, -35, 10, 30)];
    } else {
      Object.assign(L, DEFAULTS().lighting, { showHelpers: L.showHelpers, toneMapping: 'neutral', exposure: 1.45, contrast: 1, saturation: 1, bounce: 0.3 });
    }
    Object.assign(s.record.look, look);   // screen, recording and OBS alike
    Object.assign(s.model, { ao: 0.6, aoOuter: 0.2 });
    this.applyLighting(); this.rebuildModel(); this.renderLights?.(); this.refreshGui(); this.save();
    this.applyScene();
    this.toast(kind === 'trailer' ? 'Trailer look: soft and calm' : kind === 'thumb' ? 'Thumbnail look applied (Mine-imator style)' : kind === 'sunset' ? 'Backlit sunset look applied' : kind === 'studio' ? 'Studio lights applied (front key + fill, sun on the side)' : 'Render look applied');
  }
  /** Recording colour sliders, shown live here (preview) or in the OBS overlay. */
  applyLook() { const k = this.settings.record.look; showLook(this.stage.renderer.domElement, k, this.overlay ? k.obs : k.preview); }
  applyScene() {
    // In OBS the background is usually transparent so the model sits on top of your scene.
    const s = this.settings;
    const eff = (this.overlay && s.obs.transparent) || this.recording && s.record.transparent ? { ...s, scene: { ...s.scene, background: 'transparent' } } : s;
    this.stage.applyScene(eff);
    this.applyLook();
    // Block scenes: the shader sky only replaces a solid-colour background (transparent / green / image keep theirs).
    const skyOn = eff.scene.background === 'color';
    // Scene change: a quick fade-in instead of a hard cut (never while rendering offline).
    const sceneKey = s.scene.world + '|' + eff.scene.background + '|' + s.scene.sky;
    if (this._sceneKey && sceneKey !== this._sceneKey && !this.offline?.busy && s.scene.fade !== false) {
      const c = this.stage.renderer.domElement;
      c.style.transition = 'none'; c.style.opacity = '0';
      void c.offsetWidth;   // commit opacity 0, then fade in (no rAF: it can stall in a hidden window)
      setTimeout(() => { c.style.transition = 'opacity 0.45s ease-out'; c.style.opacity = '1'; }, 30);
    }
    this._sceneKey = sceneKey;
    this.world.room = s.desk.room; this.world.gear = s.desk.gear;
    const hasWorld = this.world.apply(s.scene, s.model.scale, skyOn);
    this.bake(); this.hideHelpers();
    if (this.stage.shadowBox !== this.world.setBox) { this.stage.shadowBox = this.world.setBox; this.stage.followShadow(); }   // shadows cover the set too
    if (hasWorld) this.stage.floor.visible = false;
    this.stage.setPost(hasWorld && skyOn ? { dof: s.scene.dof, bloom: s.scene.bloom, ao: s.scene.ao ?? 0.8 } : null);
    if (!this.overlay) {
      this.stage.setFrame({ '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1 }[s.scene.frame] || null);
      document.body.classList.toggle('simple', !!s.scene.simple);
      this.simpleBar ||= buildSimpleBar(this);
      this.simpleBar.sync();
    }
    this.bg?.apply(eff.scene);
    if (this.overlay) { this.stage.controls.enabled = false; return; }
    const tr = this.settings.tracking, pv = $('preview');
    pv.style.display = this.tracker?.running && tr.showPreview ? 'block' : 'none';
    pv.classList.toggle('mirror', tr.mirror);
    pv.classList.toggle('keep', tr.previewOnStream);
    pv.style.width = { small: '220px', medium: '320px', large: '440px' }[tr.previewSize] || '320px';
    if (this.tracker && !tr.showPreview) $('overlay').getContext('2d').clearRect(0, 0, 1e4, 1e4);
  }
  /** name: a preset (head, upper, full, pfp) or 'map:<name>' for a [cam:name] sign in the imported map. */
  setView(name) {
    const v = CAMERA_PRESETS[name] || this.world.mapCams?.find((c) => `map:${c.name}` === name);
    if (!v) return;
    this.director.release();   // picking a camera stops a follow shot
    this.stage.setCamera(v);
    this.settings.scene.camera = this.stage.getCamera();
    this.save();
  }
  save() {
    if (this.overlay) return;
    // While a video file plays, `mirror` is the video's setting: keep the webcam's value on disk.
    saveSettings(this.camMirror == null ? this.settings : { ...this.settings, tracking: { ...this.settings.tracking, mirror: this.camMirror } });
    this.pushState();
    $('preview').classList.toggle('mirror', this.settings.tracking.mirror);
  }

  // ---------------------------------------------------------------- skins
  setSkin(skin, label) {
    this.skin = skin;
    storeSkin(skin.dataURL);
    const regenerated = this.regenerateFaces();
    this.rebuildModel();
    this.save();
    this.toast(`${label} loaded${skin.slim ? ' (slim arms detected)' : ''}${regenerated ? '' : '. Your painted faces were kept (Auto-generate in the face editor redoes them)'}`);
  }
  pickSkinFile() { $('file-skin').click(); }

  // ---------------------------------------------------------------- background image
  pickBackgroundFile() { $('file-bg').click(); }
  async setBackgroundFile(file) {
    try {
      await this.bg.setFile(file);
      uploadBackground(file).catch((e) => this.toast(`OBS won't get this background: ${e.message}`, true));
      this.settings.scene.background = 'image';
      this.applyScene(); this.save(); this.refreshGui();
      this.toast(`Background set to ${file.name || 'image'}`);
    } catch (e) { this.toast(`Could not use that background: ${e.message}`, true); }
  }
  useBackgroundUrl() {
    const url = this.settings.scene.bgUrl.trim();
    if (!/^https?:\/\//i.test(url) && !url.startsWith('data:image')) return this.toast('Paste a link starting with http:// or https://', true);
    // A URL only takes effect when there's no uploaded file, so drop the file.
    deleteBackground();
    this.bg.clearFile().then(() => {
      this.settings.scene.background = 'image';
      this.applyScene(); this.save(); this.refreshGui();
      this.toast('Background set from link');
    });
  }
  async removeBackground() {
    await this.bg.clearFile();
    await deleteBackground();
    this.settings.scene.bgUrl = '';
    this.settings.scene.background = 'color';
    this.applyScene(); this.save(); this.refreshGui();
    this.toast('Background image removed');
  }
  refreshGui() { for (const c of this.gui?.controllersRecursive() ?? []) c.updateDisplay(); }

  /** Dropped/picked image: a skin if it has skin dimensions, otherwise a background. */
  async loadImageFile(file) {
    if (file.name.endsWith('.json')) return this.applyImported(file);
    if (file.type.startsWith('video/')) return this.setBackgroundFile(file);
    try { this.setSkin(await skinFromFile(file), file.name); }
    catch (e) {
      if (/Not a Minecraft skin/.test(e.message)) return this.setBackgroundFile(file);
      this.toast(e.message, true);
    }
  }
  async loadSkinFile(file) {
    try { this.setSkin(await skinFromFile(file), file.name); } catch (e) { this.toast(e.message, true); }
  }
  async loadUsername() {
    const name = this.settings.skin.username;
    if (!name) return this.toast('Type a username first', true);
    try { this.setSkin(await skinFromUsername(name), `${name}'s skin`); this.save(); } catch (e) { this.toast(e.message, true); }
  }
  resetSkin() { clearStoredSkin(); this.skin = defaultSkin(); this.regenerateFaces(); this.rebuildModel(); this.save(); this.toast('Using built-in skin'); }

  // ---------------------------------------------------------------- webcam
  async toggleCamera() { if (this.tracker.stream) this.stopCamera(); else this.startCamera(); }
  async startCamera() {
    try {
      this.status('Starting webcam…', 'warn');
      await this.trackerReady;
      this.endVideo();
      const p = this.settings.perf;
      await this.tracker.start(this.settings.tracking.deviceId, { fps: p.cameraFps, res: p.cameraRes });
      const cam = this.tracker.cameraInfo;
      if (cam && p.cameraFps > 30 && cam.fps && cam.fps < p.cameraFps - 1) {
        this.toast(`Your webcam is running at ${Math.round(cam.fps)} fps. It doesn't offer ${p.cameraFps} fps at this resolution`);
      }
      this.camButton.name('■ Stop webcam');
      this.settings.tracking.autoStart = true; this.save();
      this.applyScene();
      const cams = await FaceTracker.cameras();
      const opts = { 'Default camera': '' };
      cams.forEach((c, i) => { opts[c.label || `Camera ${i + 1}`] = c.deviceId; });
      this.deviceCtrl.options(opts);
      return true;
    } catch (e) {
      console.error(e);
      const msg = e.name === 'NotAllowedError' ? 'Webcam permission was denied. Allow camera access in the address bar.' : `Webcam error: ${e.message}`;
      this.status(msg, 'err');
      return false;
    }
  }
  /** The camera was switched off from outside (Windows, another app): keep trying to get it back. */
  async reconnectCamera() {
    if (this.reconnecting) return;
    this.reconnecting = true;
    this.tracker.stop();
    this.toast('The webcam was switched off by Windows or another app. Reconnecting…', true);
    while (this.settings.tracking.autoStart && !this.tracker.running) {
      await new Promise((r) => setTimeout(r, 2000));
      if (!this.settings.tracking.autoStart || this.tracker.running) break;   // stopped or restarted by hand
      if (await this.startCamera()) { this.toast('Webcam reconnected'); break; }
    }
    this.reconnecting = false;
  }
  stopCamera() {
    this.tracker.stop();
    this.filter.reset();
    this.armFilter.reset();
    this.settings.tracking.autoStart = false; this.save();
    this.camButton.name('▶ Start webcam');
    this.applyScene();
    this.status('Webcam stopped', 'warn');
  }
  // ---------------------------------------------------------------- video file motion capture
  pickVideoFile() { $('file-video').click(); }
  /** Track a video file instead of the webcam. Pair it with Record (R) for a Minecraft version of the clip. */
  async startVideo(file) {
    try {
      this.status('Loading video…', 'warn');
      await this.trackerReady;
      const tr = this.settings.tracking, v = this.settings.video;
      if (this.tracker.stream) { this.tracker.stop(); this.camButton?.name('▶ Start webcam'); }
      this.endVideo();
      this.filter.reset(); this.armFilter.reset(); this.bodyFilter.reset(); this.legFilter.reset();
      this.tracker.onVideoEnd = () => this.onVideoEnded();
      this.camMirror = tr.mirror; tr.mirror = v.mirror;   // restored by endVideo
      this.videoName = file.name;
      await this.tracker.startVideo(file, { loop: v.loop && !v.autoRecord });
      this.applyScene(); this.refreshGui();
      this.status(`Tracking video: ${file.name}`, 'ok');
      this.videoButton?.name('⏸ Pause video');
      if (v.autoRecord && !this.recorder.active) this.toggleRecording({ audio: false });   // never the microphone for this
      if (v.saveClip) { this.motion.stop(); this.motion.recStart(); }
    } catch (e) { console.error(e); this.endVideo(); this.toast(`Could not play that video: ${e.message}`, true); }
  }
  toggleVideoPlay() {
    const v = this.tracker.video;
    if (!this.tracker.fileUrl) return this.pickVideoFile();
    if (v.paused) { v.play(); this.videoButton?.name('⏸ Pause video'); } else { v.pause(); this.videoButton?.name('▶ Play video'); }
  }
  onVideoEnded() {
    this.videoButton?.name('▶ Play video');
    if (this.settings.video.autoRecord && this.recorder.active) this.toggleRecording();
    if (this.motion.rec) this.motion.recStop((this.videoName || 'clip').replace(/\.\w+$/, ''));
  }
  /** Back to the idle model, webcam mirror setting restored. */
  endVideo() {
    if (this.camMirror == null) return;
    if (this.tracker.fileUrl) this.tracker.stop();
    this.settings.tracking.mirror = this.camMirror; this.camMirror = null;
    this.filter.reset(); this.armFilter.reset(); this.bodyFilter.reset(); this.legFilter.reset();
    this.videoButton?.name('📁 Choose video…');
    this.applyScene(); this.refreshGui();
  }
  stopVideo() { if (this.camMirror == null) return; this.endVideo(); this.status('Video stopped', 'warn'); }

  // ---------------------------------------------------------------- microphone
  toggleMic() { if (this.mic.running) this.stopMic(); else this.startMic(); }
  async startMic() {
    try {
      const a = this.settings.audio;
      await this.mic.start(a.deviceId, a.noiseSuppression);
      a.autoStart = true; this.save();
      this.micButton.name('■ Stop microphone');
      this.applyScene();
      const mics = await Mic.devices();
      const opts = { 'Default microphone': '' };
      mics.forEach((m, i) => { opts[m.label || `Microphone ${i + 1}`] = m.deviceId; });
      this.micDeviceCtrl.options(opts);
      if (this.mic.suspended) this.toast('Click anywhere on the page to switch the mic on');
    } catch (e) {
      console.error(e);
      this.toast(e.name === 'NotAllowedError' ? 'Microphone permission was denied. Allow it in the address bar.' : `Microphone error: ${e.message}`, true);
    }
  }
  stopMic() {
    this.mic.stop();
    this.settings.audio.autoStart = false; this.save();
    this.micButton.name('▶ Start microphone');
    this.applyScene();
  }
  /** Mouth level from the mic, the face tracker, or a combination of the two. */
  updateMouth(pose, now, dt) {
    const a = this.settings.audio;
    const micOn = this.mic.running && !this.mic.suspended;
    const faceOn = this.tracker.running && !!this.tracker.raw;   // a face is actually visible
    const mic = micOn ? this.gate.update(this.mic.levelDb(), a, now, dt) : 0;
    const face = faceOn ? this.faceGate.update(this.tracker.raw.jaw, a, now, dt) : 0;
    this.filter.micOn = micOn;   // mood detection: mic heard speech lately -> a wide jaw is talking, not surprise
    if (micOn && mic > 0) this.filter.speechUntil = now + 700;
    const micT = micOn ? this.gate.talk : 0, faceT = faceOn ? this.faceGate.talk : 0;
    let level = 0, talk = 0;
    if (a.source === 'mic') { level = mic; talk = micT; }
    else if (a.source === 'face') { level = face; talk = faceT; }
    else if (a.source === 'either') { level = Math.max(mic, face); talk = Math.max(micT, faceT); }
    else if (micOn && faceOn) { level = Math.min(mic, face); talk = Math.min(micT, faceT); }   // both must agree
    else { level = micOn ? mic : face; talk = micOn ? micT : faceT; }   // only one available: use it
    pose.mouthLevel = level;
    pose.talk = talk;
    this.drawMouthMeter(level, this.mic.running, this.tracker.running);
  }
  drawMouthMeter(level, micRunning, faceRunning) {
    const a = this.settings.audio, el = $('mic');
    const showMic = micRunning && a.source !== 'face', showFace = faceRunning && a.source !== 'mic';
    el.style.display = showMic || showFace ? 'block' : 'none';
    if (!showMic && !showFace) return;
    const clamp = (v) => `${Math.max(0, Math.min(100, v))}%`;
    const set = (name, show, value, quiet, loud) => {
      const row = el.querySelector(`[data-m="${name}"]`);
      row.style.display = show ? 'flex' : 'none';
      if (!show) return;
      row.querySelector('.fill').style.width = clamp(value);
      row.querySelector('.tick.quiet').style.left = clamp(quiet);
      row.querySelector('.tick.loud').style.left = clamp(loud);
    };
    const db = (v) => ((v + 80) / 80) * 100;
    set('mic', showMic, db(this.gate.db), db(a.quietDb), db(a.loudDb));
    set('face', showFace, this.faceGate.jaw * 100, a.faceQuiet * 100, a.faceLoud * 100);
    const label = this.mic.suspended && showMic ? 'click page to enable mic' : ['closed', 'talking', 'loud'][level];
    if (label !== this._micLabel) { $('mic-state').textContent = label; this._micLabel = label; }
  }

  /** Load / unload the body tracker to match the arm settings. */
  async applyArms() {
    const a = this.settings.arms;
    try {
      if (a.enabled) this.status(`Loading arm tracking (${a.quality})…`, 'warn');
      await this.tracker.setPose(a.enabled ? a.quality : null);
      if (!a.enabled) { this.armFilter.reset(); this.bodyFilter.reset(); this.legFilter.reset(); }
      if (a.enabled && !this.tracker.running) this.status('Ready. Press Start webcam in the Webcam tab.', 'warn');
    } catch (e) {
      console.error(e);
      this.toast(`Arm tracking failed to load: ${e.message}`, true);
    }
  }

  drawPreview(pose) {
    const tr = this.settings.tracking;
    if (!tr.showPreview) return;
    const t = this.tracker;
    const lost = !t.landmarks;
    drawOverlay($('overlay'), t.video, lost ? t.lastLandmarks : t.landmarks, { style: tr.overlay, lost });
    if (this.settings.arms.enabled && tr.overlay !== 'off') {
      drawBody($('overlay'), t.poseImage, { minVisibility: this.settings.arms.minVisibility, arms: pose.arms, mirror: tr.mirror });
    }
    const deg = (r) => `${Math.round((r * 180) / Math.PI)}°`;
    const tag = $('preview-tag');
    const text = !lost
      ? `● tracking  ·  turn ${deg(pose.headYaw)}  nod ${deg(pose.headPitch)}  tilt ${deg(pose.headRoll)}${pose.blinkL || pose.blinkR ? '  ·  blink' : ''}`
      : pose.lost ? '◌ face lost: holding pose' : '◌ no face';
    if (tag.textContent !== text) tag.textContent = text;
    tag.classList.toggle('lost', lost);
  }

  calibrate() {
    const r = this.tracker.raw, b = this.bodyFilter.raw, old = this.settings.tracking.neutral;
    if (!r && !b.valid) return this.toast('Start the webcam and face the camera first', true);
    // Shoulders and hips (hip centre / width = the room-scale origin) are always taken; the face only when it is visible.
    const sh = b.valid ? { shoulderX: b.sx, shRoll: b.roll, shYaw: b.yaw, shFwd: b.fwd ?? 0, shW: b.width, hipX: b.hx || 0.5, hipW: b.hw, spineLean: b.tilt ?? 0 } : {};
    const face = r ? { yaw: r.yaw, pitch: r.pitch, roll: r.roll, x: r.x, y: r.y, gazeX: r.gazeX, gazeY: r.gazeY, irisX: r.irisX, irisY: r.irisY, browUp: r.browUp, browDown: r.browDown } : {};
    this.settings.tracking.neutral = { ...old, ...sh, ...face };
    this.bodyFilter.auto = {};
    this.save();
    this.toast('Calibrated: this is now your neutral pose and starting spot');
  }

  /** Gaze centre only: average the eye direction over gazeCalSeconds while you look where "eye contact" should be (the lens, or
   *  your screen if that is where you look while streaming). Head and body neutral are left alone. */
  calibrateGaze(sec = this.settings.tracking.gazeCalSeconds ?? 1) {
    if (!this.tracker.raw) return this.toast('Start the webcam and face the camera first', true);
    if (this._gazeCal) return;
    const keys = ['gazeX', 'gazeY', 'irisX', 'irisY'], sum = {}, cnt = {}, ms = sec * 1000;
    const t0 = performance.now();
    let shown = -1;
    this._gazeCal = setInterval(() => {
      const el = performance.now() - t0, left = Math.ceil((ms - el) / 1000);
      if (left !== shown && left > 0) { shown = left; this.toast(`Keep looking where eye contact should be (lens or screen)… ${left} s`); }
      const r = this.tracker.raw;
      if (r && r.blinkL < 0.5 && r.blinkR < 0.5) for (const k of keys) if (Number.isFinite(r[k])) { sum[k] = (sum[k] || 0) + r[k]; cnt[k] = (cnt[k] || 0) + 1; }
      if (el < ms) return;
      clearInterval(this._gazeCal); this._gazeCal = null;
      if (!cnt.gazeX) return this.toast('No eyes seen: face the camera and try again', true);
      const avg = Object.fromEntries(keys.filter((k) => cnt[k]).map((k) => [k, sum[k] / cnt[k]]));
      Object.assign(this.settings.tracking.neutral, avg);
      this.save();
      this.toast(`Gaze calibrated (${sec} s): looking there now reads as looking into the camera`);
    }, 33);
  }

  // ---------------------------------------------------------------- recording
  async toggleRecording(over) {
    const r = this.recorder;
    if (r.active) return r.stop();
    try {
      await r.start(over);
      this.updateTicker?.();
      this.recButton?.name('⏹ Stop recording');
      const el = $('rec'), tick = () => {
        if (!r.active) { el.style.display = 'none'; return; }
        const s = Math.floor(r.seconds()), p = (n) => String(n).padStart(2, '0');
        el.textContent = `● REC ${p(Math.floor(s / 60))}:${p(s % 60)}`;
        el.style.display = 'block';
        setTimeout(tick, 250);
      };
      tick();
      this.onRecorded = () => { this.recButton?.name('⏺ Record'); this.updateTicker?.(); if (!r.noDownload) this.toast(r.fit() ? 'Recording done: shrinking it for Discord…' : 'Recording done: saving the video…'); };
    } catch (e) { this.updateTicker?.(); this.toast(`Could not record: ${e.message}`, true); }
  }

  // ---------------------------------------------------------------- settings files
  async exportSettings() {
    const out = { settings: this.settings, skin: this.skin.dataURL };
    // Include an uploaded background if it's a reasonable size.
    if (this.bg.blob && this.bg.blob.size <= 20e6) {
      out.background = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(this.bg.blob); });
    }
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'minecraft-vtuber-settings.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  importSettings() { $('file-settings').click(); }
  async applyImported(file) {
    try {
      const json = JSON.parse(await file.text());
      const imported = mergeImported(json.settings ?? json);
      Object.assign(this.settings, imported);
      if (json.skin) {
        const { loadImage, prepareSkin } = await import('./skin.js');
        this.skin = prepareSkin(await loadImage(json.skin));
        storeSkin(this.skin.dataURL);
      }
      if (json.background) {
        const blob = await (await fetch(json.background)).blob();
        await saveBackgroundFile(blob);
        await uploadBackground(blob).catch(() => {});
      }
      this.saveAndReload();
    } catch (e) { this.toast(`Could not import: ${e.message}`, true); }
  }
  resetAll() {
    if (!confirm('Reset all settings to defaults? (Your skin is kept.)')) return;
    this.settings = DEFAULTS();
    this.saveAndReload();
  }
  saveAndReload() {
    localStorage.setItem('mcvt.settings.v1', JSON.stringify(this.settings));
    sessionStorage.setItem('mcvt.preferLocal', '1');   // this copy is newer than the server's
    location.reload();
  }

  // ---------------------------------------------------------------- input & HUD
  setupInput() {
    $('file-skin').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) this.loadSkinFile(f); e.target.value = ''; });
    $('file-settings').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) this.applyImported(f); e.target.value = ''; });
    $('file-video').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) this.startVideo(f); e.target.value = ''; });
    $('file-bg').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) this.setBackgroundFile(f); e.target.value = ''; });
    let depth = 0;
    window.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; $('drop').classList.add('show'); });
    window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('drop').classList.remove('show'); } });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      e.preventDefault(); depth = 0; $('drop').classList.remove('show');
      const f = e.dataTransfer.files[0];
      if (f && /\.(schem|nbt)$/i.test(f.name)) this.importMap(f); else if (f) this.loadImageFile(f);
    });
    // Keys: H hide UI, C calibrate, G gaze centre, W A S D walk / strafe (Shift runs), face combos F+1 ... (settings.emotes.keys), 5-8 wave / nod / headbang / dance.
    this.keys ||= new Set(); this.down = new Set();
    const typing = (e) => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.target.isContentEditable;
    window.addEventListener('keydown', (e) => {
      this.shiftDown = e.shiftKey;
      const code = keyCode(e.code);
      if (this.keyRec) { this.recordKey(e, code); return; }
      if (typing(e)) return;
      // Face combos first, so your own combo wins over a built-in shortcut on the same keys.
      for (const [k, on] of [['Alt', e.altKey], ['Control', e.ctrlKey], ['Shift', e.shiftKey], ['Meta', e.metaKey]]) if (!on) this.down.delete(k);   // missed key-ups
      this.down.add(code);
      if (!this.hookSeen && !e.repeat) { const k = keySpot(e.code); if (k) this.desk.key(k.x, k.row, true); }
      if (this.settings.emotes.hotkeys && this.updateFaceKeys(code)) { e.preventDefault(); return; }
      // Studio cameras: Numpad 1-9 or Shift+1-9; camera angle presets: Alt+1-9 (Alt+0 = free view);
      // scene slots: Ctrl+Alt+1-4 (Ctrl+Alt+Shift+1-4 saves).
      const dig = /^(Digit|Numpad)([0-9])$/.exec(e.code);
      if (dig && e.altKey && e.ctrlKey && +dig[2] >= 1 && +dig[2] <= 4) { e.preventDefault(); if (e.shiftKey) this.director.saveSlot(+dig[2] - 1); else this.director.loadSlot(+dig[2] - 1); return; }
      if (dig && e.altKey && !e.ctrlKey) { e.preventDefault(); if (!e.repeat) this.cameraPreset(+dig[2], e.shiftKey); return; }   // Alt+Shift = cut
      if (dig && dig[2] === '0' && (dig[1] === 'Numpad' || e.shiftKey)) return;
      if (dig && !e.ctrlKey && !e.altKey && !e.metaKey && (dig[1] === 'Numpad' || e.shiftKey)) { e.preventDefault(); if (!e.repeat) this.director.go(+dig[2] - 1); return; }
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('hide-ui');
      if (e.key === 'c' || e.key === 'C') this.calibrate();
      if ((e.key === 'g' || e.key === 'G') && !e.repeat) this.calibrateGaze();
      if ((e.key === 'r' || e.key === 'R') && !e.repeat) this.toggleRecording();
      if (/^Key[WASD]$/.test(e.code)) this.keys.add(e.code);
      if (e.repeat || !this.settings.emotes.hotkeys) return;
      const emote = { Digit5: 'wave', Digit6: 'nod', Digit7: 'headbang', Digit8: 'dance' }[e.code];
      if (e.code === 'Digit0') { this.forcedMood = ''; this.noseOn = false; }
      if (emote) this.emote = emote === 'dance' && this.emote?.id === 'dance' ? null : { id: emote, t0: performance.now() };
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code); this.shiftDown = e.shiftKey; this.down.delete(keyCode(e.code));
      if (!this.hookSeen) { const k = keySpot(e.code); if (k) this.desk.key(k.x, k.row, false); }
      if (this.keyRec) { e.preventDefault(); this.finishKeys(); } else this.updateFaceKeys();
    });
    window.addEventListener('pointermove', (e) => { if (!this.hookSeen) this.desk.mouseMove(e.movementX, e.movementY, this.settings.desk.mouseAmount); });   // without the helper: at least over this window
    window.addEventListener('blur', () => { this.keys.clear(); this.shiftDown = false; this.down.clear(); if (!this.hookSeen) this.desk.clearKeys(); this.keyRec = null; this.updateFaceKeys(); });
  }
  /** Faces for the keys now held. pressed: the key that just went down; returns true when it is part of an active combo. */
  updateFaceKeys(pressed) {
    const E = this.settings.emotes, a = E.hotkeys ? activeFaces([...this.down], E.keys) : { mood: '', nose: false }, was = this.faceKeys || {};
    this.faceKeys = a;
    this.heldFace = E.faceHold !== false ? a : null;
    if (E.faceHold === false && pressed) {   // tap on / off
      if (a.mood && a.mood !== was.mood) this.forcedMood = this.forcedMood === a.mood ? '' : a.mood;
      if (a.nose && !was.nose) this.noseOn = !this.noseOn;
    }
    return !!pressed && ((!!a.mood && E.keys[a.mood].includes(pressed)) || (a.nose && E.keys.nose.includes(pressed)));
  }
  /** Set your own face combo: the next keys pressed together become it (Esc cancels, Backspace clears). */
  startKeys(id) { this.keyRec = this.keyRec?.id === id ? null : { id, codes: [] }; }
  recordKey(e, code) {
    e.preventDefault();
    const K = this.keyRec;
    if (code === 'Escape') { this.keyRec = null; return; }
    if (code === 'Backspace' && !K.codes.length) { this.settings.emotes.keys[K.id] = []; this.keyRec = null; this.save(); return; }
    if (!K.codes.includes(code) && K.codes.length < 4) K.codes.push(code);
  }
  finishKeys() {
    const { id, codes } = this.keyRec, keys = this.settings.emotes.keys;
    if (!codes.length) return;
    this.keyRec = null;
    if (codes.every(isMod)) { this.toast('Add a normal key to that combo', true); return; }
    const same = Object.keys(FACES).find((f) => f !== id && keys[f]?.length === codes.length && codes.every((c) => keys[f].includes(c)));
    if (same) keys[same] = [];   // the combo moves here
    keys[id] = codes;
    this.save();
    this.toast(`${FACES[id]}: ${comboText(codes)}${same ? ` (taken from ${FACES[same]})` : ''}`);
  }
  status(text, level = 'ok', quiet = false) {
    if (quiet && this._statusText === text) return;
    this._statusText = text;
    $('status-text').textContent = text;
    $('status').className = `hud ${level}`;
  }
  toast(text, error = false) {
    const t = $('toast');
    t.textContent = text;
    t.style.color = error ? '#ff8c96' : '';
    t.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => t.classList.remove('show'), 2600);
  }
}

const app = new App();
window.app = app;
app.init().catch((e) => { console.error(e); document.getElementById('status-text').textContent = `Error: ${e.message}`; });
