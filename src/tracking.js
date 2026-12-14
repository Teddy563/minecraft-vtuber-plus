// Webcam + MediaPipe Face Landmarker -> raw head pose & expression values.
import { FaceLandmarker, PoseLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import * as THREE from 'three';

// Offline app: the models (models/*.task, bundled by `npm run models`) and the engine come
// from the app itself, never from the internet.
const FACE_MODEL = '/models/face_landmarker.task';
const POSE_MODEL = (q) => `/models/pose_landmarker_${q}.task`;
const WASM = '/vendor/@mediapipe/tasks-vision/wasm';

/**
 * The tracking engine (~10 MB of WebAssembly), downloaded once per page and shared. Without this
 * every tracker (face, body, a CPU fallback, each change of body-tracker quality) fetches it
 * again, and private windows and phones often don't cache a file this big, so each fetch
 * is a full download.
 */
async function shareWasm(fileset) {
  if (typeof fileset?.wasmBinaryPath !== 'string' || fileset.wasmBinaryPath.startsWith('blob:')) return fileset;
  try {
    const res = await fetch(fileset.wasmBinaryPath);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = new Blob([await res.arrayBuffer()], { type: 'application/wasm' });
    return { ...fileset, wasmBinaryPath: URL.createObjectURL(blob) };
  } catch (e) {
    console.warn('Could not preload the tracking engine; each tracker will load it', e);
    return fileset;
  }
}

export class FaceTracker {
  constructor(video) {
    this.video = video;
    this.landmarker = null;
    this.stream = null;
    this.fileUrl = null;      // object URL of a video file being tracked instead of the webcam
    this.lastVideoTime = -1;
    this.raw = null;          // latest measurement
    this.landmarks = null;    // latest face landmarks (normalised image coords)
    this.lastLandmarks = null;
    this.seq = 0;             // increments for every processed video frame
    this.bodyEvery = 1;       // run the body tracker every Nth frame
    this.faceMs = 0; this.poseMs = 0;   // smoothed cost of each tracker, milliseconds
    this.pose = null;         // body pose landmarker (arms), created on demand
    this.poseQuality = null;
    this.poseImage = null;    // latest pose landmarks, normalised image coords (+ visibility)
    this.poseWorld = null;    // latest pose landmarks, metres, hip-centred
    this.lastSeen = 0;
    this.fps = 0;
    this._frames = 0; this._fpsT = performance.now();
    this._m = new THREE.Matrix4();
    this._e = new THREE.Euler();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
  }

  async init() {
    const fileset = (this.fileset = await shareWasm(await FilesetResolver.forVisionTasks(WASM)));
    const opts = (path, delegate) => ({
      baseOptions: { modelAssetPath: path, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.4,   // a bit lower than default: keeps tracking at wider angles
      minTrackingConfidence: 0.4,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
    const model = FACE_MODEL;
    try {
      this.landmarker = await FaceLandmarker.createFromOptions(fileset, opts(model, 'GPU'));
    } catch (e) {
      console.warn('GPU delegate failed, using CPU', e);
      this.landmarker = await FaceLandmarker.createFromOptions(fileset, opts(model, 'CPU'));
    }
  }

  /** Turn body/arm tracking on (quality: 'lite' | 'full') or off (null). */
  async setPose(quality) {
    if (quality === this.poseQuality) return;
    this.pose?.close();
    this.pose = null;
    this.poseQuality = quality;
    this.poseImage = this.poseWorld = null;
    if (!quality) return;
    const model = POSE_MODEL(quality);
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: model, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    let pose;
    try { pose = await PoseLandmarker.createFromOptions(this.fileset, opts('GPU')); }
    catch (e) { console.warn('Pose GPU delegate failed, using CPU', e); pose = await PoseLandmarker.createFromOptions(this.fileset, opts('CPU')); }
    if (this.poseQuality === quality) this.pose = pose; else pose.close();   // switched again while loading
  }

  /** opts: { fps: 30 | 60, res: '480p' | '720p' } */
  async start(deviceId, opts = {}) {
    this.stop();
    const [w, h] = opts.res === '720p' ? [1280, 720] : [640, 480];
    const ask = (id) => navigator.mediaDevices.getUserMedia({
      // No camera chosen: ask for the front one (some phones default to the back). A preference, so webcams without one still work.
      video: { deviceId: id ? { exact: id } : undefined, facingMode: id ? undefined : 'user', width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: opts.fps || 30 } },
      audio: false,
    });
    try { this.stream = await ask(deviceId); }
    catch (e) {   // the saved camera is unplugged or got a new id: use the default one
      if (!deviceId || !/Overconstrained|NotFound/.test(e.name)) throw e;
      console.warn('Saved camera not found, using the default camera', e);
      this.stream = await ask(null); this.fellBack = true;
    }
    this.video.srcObject = this.stream;
    await this.video.play();
    // Windows (or another app) can switch the camera off under us, e.g. when a fullscreen
    // game takes over. Report it so the app can reconnect. (Our own stop() doesn't fire this.)
    const stream = this.stream;
    stream.getVideoTracks()[0]?.addEventListener('ended', () => { if (this.stream === stream) this.onEnded?.(); });
    // Browsers may pause a video nobody can see; the tracker still needs its frames.
    this.video.onpause = () => { if (this.stream === stream) this.video.play().catch(() => {}); };
    // A live video's currentTime keeps advancing between frames, so it can't tell us
    // when a *new* webcam frame arrived. requestVideoFrameCallback can.
    this.newFrame = false;
    if ('requestVideoFrameCallback' in this.video) {
      const onFrame = () => {
        if (this.stream !== stream) return;           // camera restarted/stopped
        this.newFrame = true;
        this.video.requestVideoFrameCallback(onFrame);
      };
      this.video.requestVideoFrameCallback(onFrame);
    }
    this._frames = 0; this._fpsT = performance.now();
  }

  /** Track a video file instead of the webcam (same detection loop). onended fires when it plays to its end. */
  async startVideo(file, { loop = false } = {}) {
    this.stop();
    const v = this.video, url = (this.fileUrl = URL.createObjectURL(file));
    v.onpause = null; v.loop = loop; v.muted = true; v.src = url;
    await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('This browser cannot play that video')); });
    v.onended = () => { if (this.fileUrl === url) this.onVideoEnd?.(); };
    this.newFrame = false;
    if ('requestVideoFrameCallback' in v) {
      const onFrame = () => { if (this.fileUrl !== url) return; this.newFrame = true; v.requestVideoFrameCallback(onFrame); };
      v.requestVideoFrameCallback(onFrame);
    }
    await v.play();
    this._frames = 0; this._fpsT = performance.now();
  }

  stop() {
    if (this.stream) for (const t of this.stream.getTracks()) t.stop();
    this.stream = null;
    this.video.srcObject = null;
    if (this.fileUrl) { this.video.pause(); this.video.onended = null; this.video.removeAttribute('src'); this.video.load(); URL.revokeObjectURL(this.fileUrl); this.fileUrl = null; }
    this.raw = null;
    this.landmarks = this.lastLandmarks = null;
    this.poseImage = this.poseWorld = null;
  }

  get running() { return !!(this.stream || this.fileUrl); }

  /** What the webcam actually delivers (it may ignore what we asked for). */
  get cameraInfo() {
    const s = this.stream?.getVideoTracks()[0]?.getSettings();
    return s ? { fps: s.frameRate, width: s.width, height: s.height } : null;
  }

  static async cameras() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput');
  }

  /** The current webcam frame, drawn at its real size into this.frame (a canvas). */
  copyFrame(v) {
    const w = v.videoWidth, h = v.videoHeight;
    const c = (this.frame ||= document.createElement('canvas'));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; this.frameCtx = null; }
    (this.frameCtx ||= c.getContext('2d', { alpha: false })).drawImage(v, 0, 0, w, h);
    return c;
  }

  /** Body tracking on a frame (the canvas copy the face was tracked on). */
  trackPose(frame) {
    if (!this.pose) return;
    const t = performance.now(), pr = this.pose.detectForVideo(frame, t);
    this.poseImage = pr.landmarks?.[0] ?? null;
    this.poseWorld = pr.worldLandmarks?.[0] ?? null;
    this.poseMs += (performance.now() - t - this.poseMs) * 0.1;
  }

  /** Call every frame. Returns true when a new measurement arrived. hidden: video frame callbacks are paused (window hidden or minimised). */
  poll(hidden = document.hidden) {
    const v = this.video;
    if (!this.landmarker || !this.running || v.readyState < 2) return false;
    if (this._poseDue) { this._poseDue = false; this.trackPose(this.frame); return true; }   // second half of the last webcam frame
    if ('requestVideoFrameCallback' in v && !hidden) {
      if (!this.newFrame) return false;              // no new webcam frame since last time
      this.newFrame = false;
    } else {
      if (v.currentTime === this.lastVideoTime) return false;
      this.lastVideoTime = v.currentTime;
    }
    const ts = performance.now();
    // Track a copy of the frame on a canvas, and show that same canvas as the preview, so the
    // outline always lines up with what was tracked (phones can lay out or rotate the <video>
    // element differently from the frames it delivers).
    const frame = this.copyFrame(v);
    const res = this.landmarker.detectForVideo(frame, ts);
    const tFace = performance.now();
    this._poseTick = (this._poseTick || 0) + 1;
    if (this.pose && this._poseTick >= this.bodyEvery) {
      this._poseTick = 0;
      // Face now, body on the next drawn frame: each step is short enough not to miss a screen refresh.
      if (this.stagger) this._poseDue = true; else this.trackPose(frame);
    }
    this.faceMs += (tFace - ts - this.faceMs) * 0.1;
    this._frames++;
    const now = performance.now();
    if (now - this._fpsT > 1000) { this.fps = (this._frames * 1000) / (now - this._fpsT); this._frames = 0; this._fpsT = now; }

    this.seq++;
    this.landmarks = res.faceLandmarks?.[0] ?? null;
    if (this.landmarks) this.lastLandmarks = this.landmarks;
    if (!res.facialTransformationMatrixes?.length) { this.raw = null; return true; }
    this._m.fromArray(res.facialTransformationMatrixes[0].data);
    this._m.decompose(this._p, this._q, this._s);
    this._e.setFromQuaternion(this._q, 'YXZ');
    const iris = this.landmarks?.length >= 478 ? irisGaze(this.landmarks) : null;
    const bs = {};
    for (const c of res.faceBlendshapes?.[0]?.categories ?? []) bs[c.categoryName] = c.score;
    const b = (name) => bs[name] ?? 0;
    this.raw = {
      yaw: this._e.y, pitch: this._e.x, roll: this._e.z,
      x: this._p.x, y: this._p.y, z: this._p.z,            // centimetres-ish, camera space
      blinkL: bs.eyeBlinkLeft ?? 0, blinkR: bs.eyeBlinkRight ?? 0,  // subject's own left/right
      jaw: bs.jawOpen ?? 0,
      // Eye direction, subject's own frame: gazeX > 0 = looking to their left, gazeY > 0 = up.
      gazeX: ((bs.eyeLookOutLeft ?? 0) + (bs.eyeLookInRight ?? 0) - (bs.eyeLookInLeft ?? 0) - (bs.eyeLookOutRight ?? 0)) / 2,
      gazeY: ((bs.eyeLookUpLeft ?? 0) + (bs.eyeLookUpRight ?? 0) - (bs.eyeLookDownLeft ?? 0) - (bs.eyeLookDownRight ?? 0)) / 2,
      // The same for each eye alone (accessibility: one-eye tracking).
      gazeLX: b('eyeLookOutLeft') - b('eyeLookInLeft'), gazeLY: b('eyeLookUpLeft') - b('eyeLookDownLeft'),
      gazeRX: b('eyeLookInRight') - b('eyeLookOutRight'), gazeRY: b('eyeLookUpRight') - b('eyeLookDownRight'),
      // Iris landmarks vs eye corners / lids, averaged over both eyes, scaled to about -1..1 (same sign as gazeX/gazeY).
      irisX: iris ? iris.x : null, irisY: iris ? iris.y : null,
      browUp: Math.max(bs.browInnerUp ?? 0, ((bs.browOuterUpLeft ?? 0) + (bs.browOuterUpRight ?? 0)) / 2),
      browDown: ((bs.browDownLeft ?? 0) + (bs.browDownRight ?? 0)) / 2,
      // For the designed face (facerig.js). + = towards the subject's own left / up / raised / smiling.
      browL: (b('browInnerUp') + b('browOuterUpLeft')) / 2 - b('browDownLeft'),
      browR: (b('browInnerUp') + b('browOuterUpRight')) / 2 - b('browDownRight'),
      smile: ((bs.mouthSmileLeft ?? 0) + (bs.mouthSmileRight ?? 0)) / 2,
      frown: ((bs.mouthFrownLeft ?? 0) + (bs.mouthFrownRight ?? 0)) / 2,
      squint: ((bs.eyeSquintLeft ?? 0) + (bs.eyeSquintRight ?? 0)) / 2,
      wide: ((bs.eyeWideLeft ?? 0) + (bs.eyeWideRight ?? 0)) / 2,
      browAsym: Math.abs((bs.browOuterUpLeft ?? 0) - (bs.browOuterUpRight ?? 0)) + Math.abs((bs.browDownLeft ?? 0) - (bs.browDownRight ?? 0)),
    };
    this.lastSeen = now;
    return true;
  }
}

/**
 * Iris position inside each eye from the 478-point mesh (irises 468-472 right eye, 473-477 left).
 * Horizontal: projection on the corner-to-corner axis (roll-proof). Vertical: offset from the lid midpoint
 * along the axis normal. Both in eye widths, then scaled so a full glance is about 1. +x = subject's left, +y = up.
 */
function irisGaze(L) {
  const one = (iris, a, b, up, lo) => {
    const A = L[a], B = L[b], I = L[iris];
    const ax = B.x - A.x, ay = B.y - A.y, len = Math.hypot(ax, ay) || 1e-6;
    const ux = ax / len, uy = ay / len;                       // corner axis, image-left corner -> image-right corner
    const mx = (L[up].x + L[lo].x) / 2, my = (L[up].y + L[lo].y) / 2;
    const dx = (I.x - (A.x + B.x) / 2) * ux + (I.y - (A.y + B.y) / 2) * uy;
    const dy = ((I.x - mx) * -uy + (I.y - my) * ux);          // + = towards image-bottom
    return [dx / len, dy / len];
  };
  const r = one(468, 33, 133, 159, 145), l = one(473, 362, 263, 386, 374);   // both already image-left -> image-right
  return { x: ((r[0] + l[0]) / 2) / 0.17, y: -((r[1] + l[1]) / 2) / 0.07 };    // ponytail: constants are rough, tune against a real webcam
}

/** One-Euro filter: heavy smoothing while still, little lag while moving fast. */
export class OneEuro {
  constructor() { this.x = null; this.dx = 0; }
  reset() { this.x = null; this.dx = 0; }
  step(v, dt, minCut, beta) {
    if (this.x === null || dt <= 0) { this.x = v; return v; }
    const al = (c) => 1 - Math.exp(-2 * Math.PI * c * dt);
    this.dx += ((v - this.x) / dt - this.dx) * al(1);
    this.x += (v - this.x) * al(minCut + beta * Math.abs(this.dx));
    return this.x;
  }
}
/** Motion smoothing slider (0 = raw .. 0.95 = very smooth) -> minimum cutoff in Hz. */
export const minCutoff = (s) => 0.3 + 5 * (1 - s) * (1 - s);

// Designed-face values (pose.expr), in avatar space: gx + = towards the viewer's right, gy + = up,
// brows + = raised, smile + = smiling (- = frowning), lids 0 = open .. 1 = shut. L / R = the avatar's own eyes.
const NO_EXPR = { gx: 0, gy: 0, browL: 0, browR: 0, smile: 0, lidL: 0, lidR: 0 };

/**
 * For someone with one eye: v (a measurement or the calibrated neutral) with both eyes read from
 * that one. eye: 'left' | 'right' (your own) | '' for both. The other eye is ignored.
 */
function eyeValues(v, eye) {
  if (eye !== 'left' && eye !== 'right') return v;
  const e = eye === 'left' ? 'L' : 'R';
  // ?? : a calibration saved before one-eye tracking only has the two-eye gaze.
  return { ...v, blinkL: v[`blink${e}`], blinkR: v[`blink${e}`], gazeX: v[`gaze${e}X`] ?? v.gazeX, gazeY: v[`gaze${e}Y`] ?? v.gazeY };
}

/** Turns raw tracker output into a smoothed avatar pose. */
export class PoseFilter {
  constructor() {
    this.pose = { headYaw: 0, headPitch: 0, headRoll: 0, lean: 0, blinkL: false, blinkR: false, mouthLevel: 0, talk: 0, t: 0, lost: false, lookX: 0, lookY: 0, brow: 0, lidL: 0, lidR: 0, squint: 0, mood: '', expr: { ...NO_EXPR } };
    this.reset();
  }

  /** Forget the held pose (e.g. when the webcam is switched off). */
  reset() {
    this.held = null;       // last good target pose, kept while the face is lost
    this.lostSince = 0;
    this.moodCand = this.moodNow = ''; this.moodSince = this.moodEnter = 0; this.viaJaw = false; this.jawSince = 0; this.jawLowT = 0; this.speechUntil = 0; this.micOn = false;
    this.eu = {}; this.euSeq = -1; this.euT = 0; this.browSince = 0;
    this.lastRaw = null; this.lastRawT = 0; this.suspect = 0; this.rejected = false; this.lastSeq = -1;
  }

  /**
   * Mood from blendshapes: enter after 300 ms above the threshold, leave below 60% of it, hold at least 400 ms.
   * Surprised also from an open mouth: jaw >= surpriseJaw held 250 ms (higher bar while the mic hears speech),
   * or a fast open (<= 200 ms from closed) to >= 0.5 while the mic is on and quiet.
   */
  detectMood(r, E, now) {
    if (!E.moodFromFace) return (this.moodNow = '');
    const speaking = this.speechUntil > now, th = speaking ? E.surpriseJawTalk : E.surpriseJaw;
    if (r.jaw < 0.15) this.jawLowT = now;
    if (r.jaw >= th) this.jawSince ||= now; else if (r.jaw < th * 0.7) this.jawSince = 0;
    const fast = this.micOn && !speaking && r.jaw >= 0.5 && now - this.jawLowT <= 200;
    const jawHit = fast || (this.jawSince && now - this.jawSince >= 250);
    // Resting-face baseline: what the webcam angle / your face shows by default (narrow-looking eyes, uneven brows)
    // drifts in over ~15 s and counts as neutral, so only real changes trigger moods.
    const B = (this.base ||= { sq: r.squint, bd: r.browDown, ba: r.browAsym || 0, bu: r.browUp || 0, t: now });
    const k = Math.min(1, (now - B.t) / 15000); B.t = now;
    if (!this.moodNow) { B.sq += (r.squint - B.sq) * k; B.bd += (r.browDown - B.bd) * k; B.ba += ((r.browAsym || 0) - B.ba) * k; B.bu += ((r.browUp || 0) - B.bu) * k; }
    r = { ...r, squint: Math.max(0, r.squint - B.sq), browDown: Math.max(0, r.browDown - B.bd), browAsym: Math.max(0, (r.browAsym || 0) - B.ba), browUp: Math.max(0, (r.browUp || 0) - B.bu) };
    this.moodMeters = { browUp: r.browUp, browDown: r.browDown, oneBrowUp: r.browAsym, squint: r.squint, smile: r.smile };   // live values for the settings panel
    const cur = this.moodNow;
    if (cur && now - this.moodEnter < 400) return cur;
    if (jawHit && cur !== 'surprised') { this.moodEnter = now; this.viaJaw = true; return (this.moodNow = this.moodCand = 'surprised'); }
    const met = {
      surprised: Math.max(Math.min(r.wide / E.wideTh, r.jaw / 0.3), this.viaJaw ? r.jaw / th : 0, r.smile < 0.4 && r.browAsym < 0.6 * r.browUp ? r.browUp / (E.browUpTh ?? 0.3) : 0),
      angry: r.smile < 0.2 ? r.browDown / E.angryTh : 0,
      happy: r.smile / E.smileTh, sad: r.frown / E.frownTh,
      confused: r.smile < 0.3 ? (r.browAsym || 0) / (E.confusedTh ?? 0.35) : 0,                       // one brow up, the other down
      suspicious: r.smile < 0.2 && r.browDown < (E.angryTh ?? 0.7) ? r.squint / (E.suspiciousTh ?? 0.5) : 0,   // narrowed eyes, not smiling
    };
    if (cur && met[cur] >= 0.6) return cur;
    const cand = ['surprised', 'angry', 'confused', 'suspicious', 'happy', 'sad'].find((k) => met[k] >= 1) || '';
    if (cand !== this.moodCand) { this.moodCand = cand; this.moodSince = now; }
    const next = cand && now - this.moodSince >= (E.moodHold ?? 450) ? cand : '';   // must be held: a passing twitch stays neutral
    if (next !== cur) { this.moodEnter = now; this.viaJaw = false; }
    return (this.moodNow = next);
  }

  update(raw, settings, dt, now, seq = 0) {
    const tr = settings.tracking;
    const p = this.pose;
    const clamp = (v, a, b) => (b === undefined ? Math.max(-a, Math.min(a, v)) : Math.max(a, Math.min(b, v)));
    p.t += dt;

    // At extreme angles MediaPipe sometimes returns one or two wildly wrong poses
    // just before losing the face. Ignore sudden jumps unless they persist.
    if (raw && seq !== this.lastSeq) {
      this.lastSeq = seq;
      const prev = this.lastRaw;
      // A hand over the face corrupts the mesh: much stricter, and for longer.
      const cov = !!this.handNearFace;
      const jump = prev && now - this.lastRawT < (cov ? 1500 : 400) &&
        Math.max(Math.abs(raw.yaw - prev.yaw), Math.abs(raw.pitch - prev.pitch), Math.abs(raw.roll - prev.roll)) > (cov ? 0.25 : 0.6);
      if (jump && this.suspect < (cov ? 15 : 3)) { this.suspect++; this.rejected = true; }
      else { this.suspect = 0; this.rejected = false; this.lastRaw = raw; this.lastRawT = now; }
    }
    const eye = settings.accessibility?.oneEye;
    const good = raw && !this.rejected ? eyeValues(raw, eye) : null;

    let target, returning = false, exprTarget = NO_EXPR;
    if (good) {
      const n = eyeValues(tr.neutral, eye), k = tr.headSensitivity, m = tr.mirror ? -1 : 1;
      target = {
        headYaw: clamp((good.yaw - n.yaw) * k * m, 1.3),
        headPitch: clamp((good.pitch - n.pitch) * k * (tr.pitchInvert ? -1 : 1), 0.9),
        headRoll: clamp((good.roll - n.roll) * k * m, 0.8),
        lean: clamp(-(good.x - n.x) * 0.012 * tr.lean * m, 0.35),
      };
      // One-Euro filter on each new camera frame; render frames in between reuse the last value.
      if (seq !== this.euSeq || !this.euOut) {
        const fdt = this.euSeq < 0 ? 0 : Math.min(0.2, (now - this.euT) / 1000);
        this.euSeq = seq; this.euT = now;
        const mc = minCutoff(tr.smoothing);
        this.euOut = {};
        for (const key in target) this.euOut[key] = (this.eu[key] ||= new OneEuro()).step(target[key], fdt, key === 'lean' ? mc * 0.5 : mc, 2);
      }
      target = this.euOut;
      this.held = target;
      this.lostSince = 0;
      p.lost = false;
      // Blinks: snap, no smoothing. Mirror swaps which avatar eye responds.
      const th = tr.blinkThreshold;
      let L = good.blinkL > th, R = good.blinkR > th;
      if (!tr.winks) L = R = (good.blinkL + good.blinkR) / 2 > th;
      // Lid closure is continuous (0.15 = open, threshold = shut) so half-closed eyes show.
      const lid = (v) => clamp((v - 0.15) / (th - 0.15), 0, 1);
      let lL = tr.winks ? lid(good.blinkL) : lid((good.blinkL + good.blinkR) / 2);
      let lR = tr.winks ? lid(good.blinkR) : lL;
      if (tr.mirror) { [L, R] = [R, L]; [lL, lR] = [lR, lL]; }
      const bsrc = settings.face.blinkSource;   // random blinks come from IdleGaze
      if (bsrc === 'random') { p.blinkL = p.blinkR = false; p.lidL = p.lidR = 0; }
      else { p.blinkL = L && tr.detectBlinks; p.blinkR = R && tr.detectBlinks; p.lidL = L ? 1 : settings.face.trackOpenness ? lL : 0; p.lidR = R ? 1 : settings.face.trackOpenness ? lR : 0; }
      // Eyes and brows move continuously: a dead zone, then a linear ramp up to full deflection.
      const fe = settings.face, ease = (cur, v) => cur + (v - cur) * (1 - Math.exp(-dt * 20));
      if (fe.eyeLook && !L && !R) {   // while blinking the gaze is held (lids make it unreliable)
        // Blendshape gaze fused with the iris landmarks; both relative to the calibrated neutral.
        const fuse = (bs, ir, nb, ni) => (ir == null ? (bs - nb) * 1.5 : 0.65 * (ir - (ni || 0)) + 0.35 * (bs - nb) * 1.5);
        const gx = clamp(fuse(good.gazeX, good.irisX, n.gazeX || 0, n.irisX) / (fe.lookThreshold / 0.25), 1) * m * (fe.lookInvertX ? -1 : 1);
        const gy = clamp(fuse(good.gazeY, good.irisY, n.gazeY || 0, n.irisY) / (fe.lookThresholdY / 0.25), 1);
        const gdt = Math.min(0.2, dt), gc = minCutoff(tr.smoothing) * 2;
        const fx = (this.eu.gx ||= new OneEuro()).step(gx, gdt, gc, 5), fy = (this.eu.gy ||= new OneEuro()).step(gy, gdt, gc, 5);
        // Dead zone (bigger while talking) keeps the eyes on the camera; beyond it a soft curve; quick saccade then hold.
        const dz = Math.min(0.9, fe.lookDeadzone * (1 + 0.35 * (p.talk || 0)));
        const shape = (g) => { const v = clamp((Math.abs(g) - dz) / (1 - dz), 0, 1); return Math.sign(g) * (0.5 * v + 0.5 * v * v * (3 - 2 * v)); };
        const track = (cur, tgt) => { const d = tgt - cur; return Math.abs(d) < 0.04 ? cur : cur + d * (1 - Math.exp(-dt * (Math.abs(d) > 0.25 ? 45 : 10))); };
        p.lookX = track(p.lookX, shape(fx));
        p.lookY = track(p.lookY, shape(fy));
      } else if (!fe.eyeLook) p.lookX = p.lookY = 0;
      if (fe.browTracking) {
        const up = good.browUp - (n.browUp || 0), down = good.browDown - (n.browDown || 0);
        const t = fe.browThreshold;
        // Only strong, sustained (>0.25 s) brow moves count; a resting face never frowns.
        let v = clamp(up / t, 0, 1) - clamp(down / t, 0, 1);
        v = Math.sign(v) * clamp((Math.abs(v) - 0.6) / 0.4, 0, 1);
        if (!v) this.browSince = 0; else if (!this.browSince) this.browSince = now;
        p.brow = ease(p.brow, v && now - this.browSince > 250 ? v : 0);
      } else p.brow = 0;
      // Eye openness (not blinks): sustained squint / half-closed lids close the lid part way, wide eyes open fully.
      const half = clamp((((good.blinkL + good.blinkR) / 2) - 0.15) / 0.4, 0, 1);
      const sq = clamp(Math.max(half, good.squint * 1.5) - good.wide * 1.5, 0, 1);
      p.squint += (sq - p.squint) * (1 - Math.exp(-dt * 5));   // slow: real blinks barely register
      p.mood = this.detectMood(good, settings.emotes, now);
      // Designed face (facerig.js): relative to the calibrated face, scaled so a clear expression reaches about 1.
      const c = (v) => clamp(v, 1);
      // Eyelids: open at rest (calibrated, else just under the threshold), shut at the blink threshold.
      const rigLid = (v, rest) => {
        const open = Math.min(th - 0.05, Math.max(th - 0.25, rest == null ? th - 0.15 : rest + 0.05));
        return tr.detectBlinks ? Math.max(0, Math.min(1, (v - open) / (th - open))) : 0;
      };
      let lidL = rigLid(good.blinkL, n.blinkL), lidR = rigLid(good.blinkR, n.blinkR);
      if (!tr.winks) lidL = lidR = (lidL + lidR) / 2;
      let browL = c((good.browL - (n.browL || 0)) * 2.5), browR = c((good.browR - (n.browR || 0)) * 2.5);
      if (tr.mirror) { [lidL, lidR] = [lidR, lidL]; [browL, browR] = [browR, browL]; }
      exprTarget = {
        gx: c((good.gazeX - (n.gazeX || 0)) * 2 * m), gy: c((good.gazeY - (n.gazeY || 0)) * 2),
        smile: c((good.smile - (good.frown || 0) - ((n.smile || 0) - (n.frown || 0))) * 2), browL, browR, lidL, lidR,   // smiling (+) or frowning (-)
      };
    } else {
      // Face lost: stay where we were (optionally drift back to centre after a while).
      if (!this.lostSince) this.lostSince = now;
      p.lost = !!this.held;
      p.blinkL = p.blinkR = false;
      p.mood = this.moodCand = this.moodNow = '';
      p.lidL = p.lidR = p.lookX = p.lookY = p.brow = p.squint = 0;
      for (const f of Object.values(this.eu)) f.reset();
      this.euOut = null;
      const ret = tr.returnAfter;
      if (this.held && (ret <= 0 || now - this.lostSince < ret * 1000)) target = this.held;
      else {   // idle head: centred, slowly looking around a little
        const s = now / 1000;
        target = { headYaw: 0.1 * Math.sin(s * 0.31) + 0.05 * Math.sin(s * 0.73 + 1), headPitch: 0.04 * Math.sin(s * 0.23 + 2), headRoll: 0.03 * Math.sin(s * 0.19 + 4), lean: 0 };
        returning = !!this.held;
      }
    }

    // Turn-speed limit
    // so the head can never snap across in a single frame.
    const a = returning ? 0.04 : 1;   // targets are already One-Euro filtered
    const maxStep = tr.maxSpeed * dt;
    for (const key of ['headYaw', 'headPitch', 'headRoll', 'lean']) {
      const step = (target[key] - p[key]) * a;
      const lim = key === 'lean' ? maxStep * 0.5 : maxStep;
      p[key] += Math.max(-lim, Math.min(lim, step));
    }
    const ke = 1 - Math.exp(-dt / 0.04);   // light smoothing: expressions should feel instant
    for (const key in NO_EXPR) p.expr[key] += (exprTarget[key] - p.expr[key]) * ke;
    return p;
  }
}
