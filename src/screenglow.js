// Screen glow: captures a screen / window (the game, or an OBS projector) and lights the character's
// face with its colours, as if they were sitting in front of that monitor.
// The left and right halves of the screen drive two lights, so a red left side tints one cheek.
import * as THREE from 'three';

const W = 8, H = 4;   // the capture is shrunk to 8x4 pixels: only the average colours matter

export class ScreenGlow {
  constructor(app) {
    this.app = app;
    this.lights = [new THREE.PointLight(0, 0), new THREE.PointLight(0, 0)];   // screen's left half, right half
    for (const l of this.lights) { l.decay = 0; app.stage.scene.add(l); }
    this.cur = [new THREE.Color(0), new THREE.Color(0)];
    this.target = [new THREE.Color(0), new THREE.Color(0)];
    this.canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.video = null; this.stream = null; this.lastSample = 0; this.lastSent = 0;
  }

  get on() { return !!this.stream; }

  /** Ask the browser for a screen / window to watch (needs a click). */
  async start() {
    if (this.stream) return;
    try {
      this.stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false });
    } catch (e) { this.app.toast?.('Screen glow: no screen was picked'); return; }
    this.useSource(this.stream);
    this.stream.getVideoTracks()[0].onended = () => this.stop();
    this.app.toast?.('🖥 Screen glow on: your character is lit by that screen');
    this.app.onGlowChange?.();
  }

  /** Watch any MediaStream (also used by tests with a canvas stream). */
  useSource(stream) {
    this.stream = stream;
    this.video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: stream });
    this.video.play().catch(() => {});
    this.app.world?.setScreen(this.video);   // the room's monitors show this screen too
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null; this.video = null;
    this.app.world?.setScreen(null);
    for (const c of this.target) c.setRGB(0, 0, 0);
    if (this.app.overlays) this.app.link?.send({ type: 'glow', l: [0, 0, 0], r: [0, 0, 0] });
    this.app.onGlowChange?.();
  }

  sample() {
    const v = this.video;
    if (!v || v.readyState < 2) return;
    this.ctx.drawImage(v, 0, 0, W, H);
    const d = this.ctx.getImageData(0, 0, W, H).data;
    for (let side = 0; side < 2; side++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let y = 0; y < H; y++) for (let x = side * W / 2; x < (side + 1) * W / 2; x++) { const i = (y * W + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
      this.target[side].setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
    }
  }

  /** Overlay page: colours come from the control page. */
  remote(m) {
    this.target[0].setRGB(...m.l); this.target[1].setRGB(...m.r);
  }

  tick(dt, now = performance.now()) {
    const s = this.app.settings.screenGlow, app = this.app;
    if (this.video && now - this.lastSample > 66) { this.lastSample = now; this.sample(); }
    const a = 1 - Math.exp(-dt * s.response);   // ease toward the screen colour: no flicker on cuts
    this.lights.forEach((l, i) => {
      this.cur[i].lerp(this.target[i], a);
      l.color.copy(this.cur[i]);
      l.intensity = s.intensity;
      l.distance = s.range;
      // Screen's left half sits on the character's left (+x, the character faces the camera / screen).
      l.position.set(s.x + (i === 0 ? 1 : -1) * s.spread, s.y, s.z);
      l.visible = this.cur[i].r + this.cur[i].g + this.cur[i].b > 0.002;
    });
    if (this.stream && app.overlays && now - this.lastSent > 100) {
      this.lastSent = now;
      app.link?.send({ type: 'glow', l: this.target[0].toArray(), r: this.target[1].toArray() });
    }
  }
}
