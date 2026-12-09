// Records the model canvas (canvas.captureStream + MediaRecorder). Nothing here is drawn into the canvas.
// H.264 first: graphics cards encode it in hardware. VP9 runs on the processor (drops frames) but is the only one with transparency.
const ALPHA_TYPES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
const TYPES = ['video/mp4;codecs=avc1.64002a,mp4a.40.2', 'video/mp4;codecs=avc1.640028', 'video/webm;codecs=h264', ...ALPHA_TYPES, 'video/mp4'];
const SHORT = { '720p': 720, '1080p': 1080, '1440p': 1440 }, RATIO = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1 };

/** Recording size in pixels: res = short side, frame = shape. 'window' size keeps the window (cut to the shape). */
export function recordSize(res, frame, [w, h]) {
  const even = (v) => Math.round(v / 2) * 2, s = SHORT[res];
  if (!s) { const r = RATIO[frame]; return r ? (w / h > r ? [even(h * r), even(h)] : [even(w), even(w / r)]) : [even(w), even(h)]; }
  const r = RATIO[frame] || 16 / 9;
  return r >= 1 ? [even(s * r), s] : [s, even(s / r)];
}

export class Recorder {
  constructor(app) { this.app = app; this.rec = null; this.noDownload = false; this.lastBlob = null; }
  get active() { return !!this.rec; }

  async start(over = {}) {
    const app = this.app, o = { ...app.settings.record, ...over }, stage = app.stage;
    const mimeType = (o.transparent ? ALPHA_TYPES : TYPES).find((t) => MediaRecorder.isTypeSupported(t));
    if (!mimeType) throw new Error('This browser cannot record video');
    this.opts = { ...o };
    const ratio = Math.min(window.devicePixelRatio, 2) * (app.settings.perf.renderScale || 1);
    stage.setFixedSize(recordSize(o.res, app.settings.scene.frame, [window.innerWidth * ratio, window.innerHeight * ratio]));
    app.recording = true;
    app.applyScene();   // transparent option
    let mic = null;
    try {
      // 0 = only the frames we hand over (frame()). Asking the browser for 60 fps makes it skip frames that come a hair early: half of them.
      const stream = stage.renderer.domElement.captureStream(0);
      this.track = stream.getVideoTracks()[0];
      if (o.audio) {
        mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true }, video: false });
        for (const t of mic.getAudioTracks()) stream.addTrack(t);
      }
      const chunks = [];
      const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: Math.max(o.mbps, 40) * 1e6, audioBitsPerSecond: 128000 });
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => { for (const t of stream.getTracks()) t.stop(); this.finish(new Blob(chunks, { type: rec.mimeType || mimeType }), rec.mimeType || mimeType); };
      rec.start(1000);
      this.rec = rec; this.mic = mic; this.t0 = performance.now();
    } catch (e) { mic?.getTracks().forEach((t) => t.stop()); this.cleanup(); throw e; }
  }

  /** Called after every rendered frame: put it in the recording. */
  frame() { this.track?.requestFrame?.(); }
  stop() { if (this.rec?.state !== 'inactive') this.rec?.stop(); }
  seconds() { return this.rec ? (performance.now() - this.t0) / 1000 : 0; }

  cleanup() {
    const app = this.app;
    this.mic?.getTracks().forEach((t) => t.stop());
    this.rec = this.mic = this.track = null;
    app.recording = false;
    app.stage.setFixedSize(null);
    app.applyPerf();
    app.applyScene();
  }

  finish(blob, type) {
    const app = this.app, seconds = this.seconds();
    this.cleanup();
    this.lastBlob = blob;
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    this.lastName = `minecraft-vtuber-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
    this.app.onRecorded?.(this);
    if (this.noDownload) return;
    const url = URL.createObjectURL(blob), fit = this.fit();
    const raw = this.lastName;
    this.convert(blob, raw, seconds).then(({ name, size }) => {
      this.download(`/api/record/${name}`, name);
      const mb = size / 1e6, over = fit && mb > fit;
      app.toast(`Saved ${name} (${mb.toFixed(1)} MB)${over ? `: too long to fit ${fit} MB` : ''}`, over);
    })
      .catch((e) => { console.warn('Colour fix failed', e); this.download(url, raw); app.toast('Saved without the colour fix: restart the app (and check that ffmpeg is installed)', true); })
      .finally(() => setTimeout(() => URL.revokeObjectURL(url), 10000));
  }

  /** The server converts Chrome's full-range file to standard video colours (and applies the recording sliders). */
  async convert(blob, file, seconds) {
    const { fps, transparent, look, quality, mbps, audio } = this.opts;
    const q = new URLSearchParams({ ...look, fps, quality, mbps, seconds: seconds.toFixed(2), audio: audio ? 1 : 0, alpha: transparent ? 1 : 0, fit: this.fit() });
    const res = await fetch(`/api/record/${file.replace(/\.\w+$/, '')}?${q}`, { method: 'PUT', body: blob });
    if (!res.ok) throw new Error((await res.text()).slice(-500));
    return res.json();
  }
  /** Discord mode: the file size limit in MB (0 = off; transparent videos stay full quality). */
  fit() { return this.opts.discord && !this.opts.transparent ? this.opts.discordMB : 0; }

  download(href, name) {
    const a = document.createElement('a');
    a.href = href; a.download = name; a.click();
  }
}
