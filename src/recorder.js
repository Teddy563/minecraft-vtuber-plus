// Records the model canvas (canvas.captureStream + MediaRecorder). Nothing here is drawn into the canvas.
const TYPES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
const SIZES = { '1080p': [1920, 1080], '1440p': [2560, 1440] };

export class Recorder {
  constructor(app) { this.app = app; this.rec = null; this.noDownload = false; this.lastBlob = null; }
  get active() { return !!this.rec; }

  async start(over = {}) {
    const app = this.app, o = { ...app.settings.record, ...over }, stage = app.stage;
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    if (!mimeType) throw new Error('This browser cannot record video');
    this.opts = { ...o };
    const size = SIZES[o.res];
    if (size) stage.setFixedSize(app.settings.scene.frame === '9:16' ? [size[1], size[0]] : size);   // vertical frame: 1080x1920
    app.recording = true;
    app.applyScene();   // transparent option
    let mic = null;
    try {
      const stream = stage.renderer.domElement.captureStream(o.fps);
      if (o.audio) {
        mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true }, video: false });
        for (const t of mic.getAudioTracks()) stream.addTrack(t);
      }
      const chunks = [];
      const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: o.mbps * 1e6, audioBitsPerSecond: 128000 });
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => { for (const t of stream.getTracks()) t.stop(); this.finish(new Blob(chunks, { type: rec.mimeType || mimeType }), rec.mimeType || mimeType); };
      rec.start(1000);
      this.rec = rec; this.mic = mic; this.t0 = performance.now();
    } catch (e) { mic?.getTracks().forEach((t) => t.stop()); this.cleanup(); throw e; }
  }

  stop() { if (this.rec?.state !== 'inactive') this.rec?.stop(); }
  seconds() { return this.rec ? (performance.now() - this.t0) / 1000 : 0; }

  cleanup() {
    const app = this.app;
    this.mic?.getTracks().forEach((t) => t.stop());
    this.rec = this.mic = null;
    app.recording = false;
    app.stage.setFixedSize(null);
    app.applyPerf();
    app.applyScene();
  }

  finish(blob, type) {
    const app = this.app;
    this.cleanup();
    this.lastBlob = blob;
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    this.lastName = `minecraft-vtuber-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
    this.app.onRecorded?.(this);
    if (this.noDownload) return;
    const url = URL.createObjectURL(blob);
    this.convert(blob, this.lastName, type).then((name) => { this.download(`/api/record/${name}`, name); app.toast(`Saved ${name}`); })
      .catch((e) => { console.warn('Colour fix failed', e); this.download(url, this.lastName); app.toast('Saved without the colour fix: restart the app (and check that ffmpeg is installed)', true); })
      .finally(() => setTimeout(() => URL.revokeObjectURL(url), 10000));
  }

  /** The server converts Chrome's full-range file to standard video colours (and applies the recording sliders). */
  async convert(blob, file, type) {
    const { fps, transparent, look } = this.opts, alpha = transparent && type.includes('webm');
    const q = new URLSearchParams({ ...look, fps, alpha: alpha ? 1 : 0 });
    const res = await fetch(`/api/record/${file.replace(/\.\w+$/, '')}?${q}`, { method: 'PUT', body: blob });
    if (!res.ok) throw new Error((await res.text()).slice(-500));
    return (await res.json()).name;
  }

  download(href, name) {
    const a = document.createElement('a');
    a.href = href; a.download = name; a.click();
  }
}
