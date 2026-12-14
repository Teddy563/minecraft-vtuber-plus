// Offline (pre-)rendering and frame-accurate motion capture. Nothing here runs in real time:
// a virtual clock replaces performance.now, and the app's own frame() is stepped exactly 1/fps per frame,
// so tracking filters, motion tweens, clips and animation behave as live, but no frame is ever dropped.
//
//   await app.offline.mocap(videoFile, { fps: 30, name: 'dance' })  -> clip saved to /clips/dance.json (and returned)
//   await app.offline.render({ timeline: [...] | clip: '/clips/dance.json', seconds, fps: 30, size: [1920, 1080], name, alpha })
//                                                                   -> renders/<name>.mp4 (alpha: .webm with transparency)
import { smoothLandmarks, smoothFace } from './clipsmooth.js';
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

export class Offline {
  constructor(app) { this.app = app; this.busy = false; this.stepping = false; this.progress = 0; }

  /** Run fn with a virtual clock; step(ms) advances it and runs one app frame. */
  async withClock(fn) {
    if (this.busy) throw new Error('An offline job is already running');
    const app = this.app, real = performance.now.bind(performance), perf = app.settings.perf;
    let clock = real();
    const keep = { maxFps: perf.maxFps, interpolate: perf.interpolate, recording: app.recording };
    this.busy = true;
    performance.now = () => clock;
    perf.maxFps = 0;            // every stepped frame renders
    app.recording = true;       // render even when the tab is hidden
    app.last = app.lastRender = clock;
    const advance = (ms) => { clock += ms; };
    const step = (ms) => { clock += ms; this.stepping = true; try { app.frame(); } finally { this.stepping = false; } };
    try { return await fn(step, advance); } finally {
      performance.now = real;
      Object.assign(perf, { maxFps: keep.maxFps, interpolate: keep.interpolate });
      app.recording = keep.recording;
      app.last = app.lastRender = real();
      this.busy = false;
    }
  }

  /**
   * Frame-accurate motion capture in two passes.
   * 1) Track every video frame (exact 1/fps seek) and keep the raw face + body landmarks.
   * 2) Smooth the whole clip at once (visibility-weighted, past AND future frames: no lag, short dropouts filled),
   *    then replay the cleaned landmarks through the normal solvers with light live filtering and record the pose.
   */
  async mocap(file, { fps = 30, name = (file.name || 'clip').replace(/\.\w+$/, ''), save = true, smooth = true, onProgress } = {}) {
    const app = this.app, tr = app.tracker, S = app.settings;
    await app.loadTracker();
    app.motion.stop();
    await app.startVideo(file);                      // same path as live video tracking (filters reset, mirror setting)
    const v = tr.video;
    v.pause(); v.loop = false;
    const n = Math.floor(v.duration * fps);
    let frames;
    const keepEvery = tr.bodyEvery; tr.bodyEvery = 1;   // body tracked on every video frame (live may skip frames)
    const keepSmooth = [S.tracking.smoothing, S.arms.smoothing, S.legs.smoothing];
    try {
      frames = await this.withClock(async (step, advance) => {
        // Pass 1: raw landmarks of every frame
        const raw = [];
        for (let i = 0; i < n; i++) {
          await new Promise((ok) => { v.onseeked = ok; v.currentTime = Math.min(v.duration - 1e-3, (i + 0.5) / fps); });
          tr.newFrame = true; tr.lastVideoTime = -1;
          advance(1000 / fps);
          tr.poll();
          raw.push({ face: tr.raw && { ...tr.raw }, landmarks: tr.landmarks, image: tr.poseImage?.map((p) => ({ ...p })) ?? null, world: tr.poseWorld?.map((p) => ({ ...p })) ?? null });
          this.progress = (i + 1) / n / 2; onProgress?.(this.progress);
          if (i % 15 === 0) { app.status?.(`Motion capture: tracking ${Math.round(this.progress * 200)}%`, 'warn', true); await nextFrame(); }
        }
        if (smooth) { smoothLandmarks(raw); smoothFace(raw.map((r) => r.face)); }
        // Pass 2: replay through the solvers. The clip is already clean, so the live filters only need to be light.
        if (smooth) { S.tracking.smoothing = Math.min(S.tracking.smoothing, 0.2); S.arms.smoothing = Math.min(S.arms.smoothing, 0.15); S.legs.smoothing = Math.min(S.legs.smoothing, 0.15); }
        for (const f of [app.filter, app.armFilter, app.bodyFilter, app.legFilter]) f?.reset();
        let k = -1;
        const poll = tr.poll;
        tr.poll = () => { if (k < 0) return false; const r = raw[k]; k = -1;
          tr.raw = r.face; tr.landmarks = r.landmarks; if (r.landmarks) tr.lastLandmarks = r.landmarks;
          tr.poseImage = r.image; tr.poseWorld = r.world; tr.seq++; tr.lastSeen = performance.now(); return true; };
        try {
          app.motion.recStart();
          for (let i = 0; i < n; i++) {
            k = i; step(1000 / fps);
            this.progress = 0.5 + (i + 1) / n / 2; onProgress?.(this.progress);
            if (i % 30 === 0) { app.status?.(`Motion capture: solving ${Math.round((i + 1) / n * 100)}%`, 'warn', true); await nextFrame(); }
          }
        } finally { tr.poll = poll; }
        const f = app.motion.rec; app.motion.rec = null;
        return f;
      });
    } finally {
      [S.tracking.smoothing, S.arms.smoothing, S.legs.smoothing] = keepSmooth;
      tr.bodyEvery = keepEvery; app.endVideo?.(); tr.stop();
    }
    const clip = { name, fps, frames };
    if (save) await fetch(`/api/clip/${encodeURIComponent(name)}`, { method: 'PUT', body: JSON.stringify(clip) });
    app.status?.(`Motion clip saved: /clips/${name}.json (${frames.length} frames)`, 'ok');
    return clip;
  }

  /** Render a timeline / clip frame by frame and encode it on the server with ffmpeg. */
  async render({ timeline, clip, seconds, fps = 30, size = [1920, 1080], name = 'render-' + Date.now(), alpha = false, loop = false, onProgress } = {}) {
    const app = this.app, st = app.stage, canvas = st.renderer.domElement;
    if (clip && typeof clip === 'string') clip = await (await fetch(clip)).json();
    const items = Array.isArray(timeline) ? timeline : timeline?.items || [], end = items.find((k) => k.end);
    if (!seconds) seconds = clip ? clip.frames.at(-1)[0] : end ? end.t : Math.max(...items.map((k) => k.t + (k.dur || k.orbit?.dur || k.push?.dur || 0))) + 2;
    const n = Math.ceil(seconds * fps);
    const job = encodeURIComponent(name);
    await fetch(`/api/render/${job}/start`, { method: 'POST' });
    const rec = app.settings.record, keepAlpha = rec.transparent;
    const copy = document.createElement('canvas'), cx = copy.getContext('2d');
    st.setFixedSize(size);
    try {
      await this.withClock(async (step) => {
        rec.transparent = alpha; app.applyScene();   // app.recording is on now: transparent background when alpha
        if (timeline) await app.motion.play(timeline); else if (clip) await app.motion.playClip(clip, { loop });
        step(0);
        for (let i = 0; i < n; i++) {
          step(1000 / fps);
          // copy right away: a WebGL canvas may be cleared before an async toBlob reads it
          if (copy.width !== canvas.width || copy.height !== canvas.height) { copy.width = canvas.width; copy.height = canvas.height; }
          cx.clearRect(0, 0, copy.width, copy.height); cx.drawImage(canvas, 0, 0);
          const blob = await new Promise((ok) => copy.toBlob(ok, 'image/png'));
          await fetch(`/api/render/${job}/${i}`, { method: 'PUT', body: blob });
          this.progress = (i + 1) / n; onProgress?.(this.progress);
          if (i % 10 === 0) app.status?.(`Rendering ${i + 1} / ${n}`, 'warn', true);
        }
      });
    } finally { rec.transparent = keepAlpha; st.setFixedSize(null); app.applyScene(); app.motion.stop(); }
    const r = await (await fetch(`/api/render/${job}/done?fps=${fps}&alpha=${alpha ? 1 : 0}&${new URLSearchParams(app.settings.record.look)}`, { method: 'POST' })).json();
    app.status?.(r.ok ? `Rendered: ${r.file}` : `Encoding failed: ${r.error}`, r.ok ? 'ok' : 'err');
    return r;
  }

  /** One-shot: video in, Minecraft version out (mocap, then render the clip with the current scene, camera and lighting). */
  async videoToRender(file, o = {}) {
    const clip = await this.mocap(file, o);
    return this.render({ ...o, clip, name: o.name || clip.name });
  }
}

