import { GEAR } from './gear.js';
import { FACES, comboText } from './hotkeys.js';
import { DEFAULTS } from './settings.js';
// Settings panel (lil-gui). Every change writes into app.settings and calls back into the app.
import GUI from 'lil-gui';
import { rigFromSpec } from './motion.js';
import { SHOTS, CAM_PRESETS, DESK_CAMS } from './cameras.js';

const THREE_DEG = Math.PI / 180;
import { POSES } from './poses.js';

export function buildGui(app) {
  const s = app.settings;
  const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
  const gui = new GUI({ title: touch ? 'Minecraft VTuber Plus' : 'Minecraft VTuber Plus  ·  H to hide', width: 320 });
  // Small screens: start with the panel collapsed (tap its title to open). Rebuilds keep its state.
  if (!app.gui && matchMedia('(max-width: 600px)').matches) gui.close();
  const rebuild = () => { app.rebuildModel(); app.save(); };
  const relight = () => { app.applyLighting(); app.save(); };
  const rescene = () => { app.applyScene(); app.save(); };
  const save = () => app.save();


  // ---- Inputs (webcam and microphone)
  const fIn = gui.addFolder('Inputs');
  const restartCam = () => { save(); if (app.tracker.running) app.startCamera(); };
  app.deviceCtrl = fIn.add(s.tracking, 'deviceId', app.camOptions || { 'Default camera': '' }).name('Camera').onChange(restartCam);
  fIn.add(s.perf, 'cameraFps', { '30 fps': 30, '60 fps (if your webcam supports it)': 60 }).name('Webcam frame rate').onChange(restartCam);
  fIn.add(s.perf, 'cameraRes', { '640×480 (faster)': '480p', '1280×720': '720p' }).name('Webcam resolution').onChange(restartCam);
  app.micDeviceCtrl = fIn.add(s.audio, 'deviceId', app.micOptions || { 'Default microphone': '' }).name('Microphone').onChange(() => { save(); if (app.mic.running) app.startMic(); });
  app.micButton = fIn.add({ toggle: () => app.toggleMic() }, 'toggle').name(app.mic.running ? 'Stop microphone' : 'Start microphone');
  fIn.add(s.audio, 'noiseSuppression').name('Noise suppression').onChange(() => { save(); if (app.mic.running) app.startMic(); });

  // ---- Skin
  const fSkin = gui.addFolder('Skin');
  fSkin.add({ upload: () => app.pickSkinFile() }, 'upload').name('Upload skin PNG…');
  fSkin.add(s.skin, 'arms', { 'Auto-detect': 'auto', 'Classic (4px)': 'classic', 'Slim (3px)': 'slim' }).name('Arm width').onChange(rebuild);
  fSkin.add({ reset: () => app.resetSkin() }, 'reset').name('Use default skin');

  // ---- Model
  const fModel = gui.addFolder('Model');
  fModel.add(s.model, 'voxelSize', 0.3, 1, 0.01).name('Voxel size').onFinishChange(rebuild).onChange(() => app.rebuildModel());
  fModel.add(s.model, 'showOuter').name('Outer layer (hat/jacket)').onChange(rebuild);
  fModel.add(s.model, 'outerStyle', { '3D voxels': 'voxel', 'Flat (vanilla)': 'flat' }).name('Outer layer style').onChange(() => { showStyle(); rebuild(); });
  const depth = fModel.add(s.model, 'outerThickness', 0.2, 4, 0.05).name('Outer layer depth (1 = vanilla)').onChange(() => app.rebuildModel()).onFinishChange(rebuild);
  const gap = fModel.add(s.model, 'outerGap', 0, 1, 0.05).name('Flat shell distance').onChange(() => app.rebuildModel()).onFinishChange(rebuild);
  const showStyle = () => { depth.show(s.model.outerStyle === 'voxel'); gap.show(s.model.outerStyle === 'flat'); };
  showStyle();
  fModel.add(s.model, 'hood3d').name('3D hood (jacket back)').onChange(rebuild);
  fModel.add(s.model, 'ears3d').name('Ears move (physics)').onChange(rebuild);
  fModel.add(s.model, 'earSwing', 0, 3, 0.05).name('Ear swing').onChange(() => app.save());
  fModel.add(s.model, 'nose3d').name('3D nose').onChange(rebuild);
  fModel.add(s.model, 'noseTalk', { 'With your voice': 'speech', 'Soft lift': 'lift', Off: 'off' }).name('Nose while talking').onChange(() => app.save());
  fModel.add(s.model, 'noseMove', 0, 3, 0.05).name('Nose movement').onChange(() => app.save());
  fModel.add(s.model, 'ropes3d').name('3D hoodie strings (physics)').onChange(rebuild);
  fModel.add(s.model, 'ropeSwing', 0, 3, 0.05).name('String swing').onChange(() => app.save());
  fModel.add(s.model, 'ropeLength', 0.5, 2.5, 0.05).name('String length').onChange(() => app.rebuildModel()).onFinishChange(rebuild);
  fModel.add(s.model, 'shading', { 'Lit': 'lit', 'Unlit (flat colours)': 'unlit' }).name('Shading').onChange(() => { app.avatar.applyMaterial(s); save(); });
  fModel.add(s.model, 'roughness', 0, 1, 0.01).name('Surface roughness').onChange(() => { app.avatar.applyMaterial(s); save(); });
  fModel.add(s.model, 'showLegs').name('Show legs').onChange(rebuild);
  fModel.add(s.model, 'elbows').name('Bendable elbows').onChange(rebuild);
  fModel.add(s.model, 'knees').name('Bendable knees').onChange(rebuild);
  fModel.add(s.model, 'kneeRow', 1, 10, 1).name('Knee joint row (0 = hip)').onChange(rebuild);
  fModel.add(s.model, 'elbowRow', 1, 10, 1).name('Elbow joint row (0 = shoulder)').onChange(rebuild);
  fModel.add(s.model, 'ao', 0, 1, 0.05).name('Contact AO between parts').onFinishChange(rebuild);
  fModel.add(s.model, 'aoOuter', 0, 1, 0.05).name('AO under outer layer').onFinishChange(rebuild);
  fModel.add(s.model, 'hair').name('Hair motion (head outer layer)').onChange(rebuild);
  fModel.add(s.model, 'hairAmount', 0, 3, 0.05).name('Hair motion amount').onChange(save);
  fModel.add(s.model, 'scale', 0.3, 3, 0.01).name('Model scale').onChange(rebuild);

  // ---- Faces
  const fFace = gui.addFolder('Expressions (faces)');
  fFace.add({ open: () => app.editor.toggle(true) }, 'open').name('✏️ Open face editor');
  fFace.add({ open: () => app.studio.toggle(true) }, 'open').name('Open face designer');
  app.rigCtrls = [fFace.add(s.face.rig, 'useEyes').name('Use designed eyes').onChange(save), fFace.add(s.face.rig, 'useMouth').name('Use designed mouth').onChange(save)];
  const reFace = () => { app.avatar.invalidateFaces(); save(); };
  fFace.add(s.face, 'trackOpenness').name('Squint lowers lids (off = open)').onChange(save);
  fFace.add(s.face, 'eyeLayer').name('3D eye layer (smooth eyes)').onChange(reFace);
  fFace.add(s.face, 'eyeHeight', 1, 1.6, 0.05).name('Eye height').onChange(reFace);
  fFace.add(s.face, 'eyeExtra', 0, 2, 0.5).name('Taller eyes (+px on top, Fresh style)').onChange(reFace);
  fFace.add(s.face, 'gazeHeight', 0, 2, 0.1).name('Eyes open with gaze / brows / expressions').onChange(save);
  fFace.add(s.face, 'pupilSize', 0.3, 1, 0.05).name('Pupil size').onChange(reFace);
  fFace.add(s.face, 'eyeContact', 0, 1, 0.05).name('Eye contact (look at camera)').onChange(save);
  fFace.add(s.face, 'lookStep', { 'Whole pixels': 1, 'Half pixels': 0.5, 'Smooth': 0 }).name('Pupil movement step').onChange(save);
  fFace.add(s.face, 'eyeLook').name('👀 Eyes follow your gaze').onChange(save);
  fFace.add(s.face, 'lookDeadzone', 0, 0.8, 0.01).name('Eyes stay on camera (dead zone)').onChange(save);
  fFace.add(s.face, 'idleGlances').name('Idle eye glances + head-turn follow').onChange(save);
  fFace.add(s.face, 'idleIntensity', 0, 1.5, 0.05).name('Idle glance strength').onChange(save);
  fFace.add(s.face, 'blinkSource', { 'Random (natural)': 'random', 'Follow my blinks': 'tracked', 'Both': 'both' }).name('Blinks').onChange(save);
  fFace.add(s.face, 'lookThreshold', 0.05, 0.7, 0.01).name('Look left/right threshold').onChange(save);
  fFace.add(s.face, 'lookThresholdY', 0.05, 0.7, 0.01).name('Look up/down threshold').onChange(save);
  fFace.add(s.face, 'lookInvertX').name('Flip eye left/right').onChange(save);
  fFace.add(s.face, 'browTracking').name('Eyebrows follow yours').onChange(save);
  fFace.add(s.face, 'browThreshold', 0.05, 0.8, 0.01).name('Eyebrow threshold').onChange(save);
  fFace.add(s.face, 'showBrows').name('Always show eyebrows').onChange(reFace);
  fFace.add(s.face, 'mouthFaces').name('Mouth faces (painted)').onChange(reFace);

  // ---- Nametag
  const fTag = gui.addFolder('Nametag');
  fTag.add(s.nametag, 'enabled').name('Show nametag').onChange(save);
  fTag.add(s.nametag, 'text').name('Name').onChange(save);
  fTag.add(s.nametag, 'mode', {
    'Static (billboard)': 'static',
    'Rotate (follow head yaw)': 'rotate',
    'Flat 3D (attached to head)': 'flat3d',
  }).name('Attach mode').onChange(save);
  fTag.add(s.nametag, 'font', { 'Minecraft': 'minecraft', 'Clean': 'clean' }).name('Font').onChange(save);
  fTag.add(s.nametag, 'scale', 0.3, 3, 0.05).name('Size').onChange(save);
  fTag.add(s.nametag, 'offsetY', 0, 24, 0.5).name('Height above head').onChange(save);
  fTag.add(s.nametag, 'fontSize', 16, 128, 1).name('Text sharpness').onChange(save);
  fTag.addColor(s.nametag, 'color').name('Text colour').onChange(save);
  fTag.addColor(s.nametag, 'bgColor').name('Background colour').onChange(save);
  fTag.add(s.nametag, 'bgAlpha', 0, 1, 0.01).name('Background opacity').onChange(save);
  fTag.add(s.nametag, 'shadow').name('Text drop shadow').onChange(save);
  fTag.close();

  const fMic = gui.addFolder('Mouth (mic + face)');
  fMic.add(s.audio, 'mouthOff').name('Disable mouth').onChange(save);
  fMic.add(s.audio, 'source', {
    'Mic or face (either opens it)': 'either',
    'Mic and face must agree': 'both',
    'Microphone only': 'mic',
    'Face tracking only': 'face',
  }).name('Mouth source').onChange(save);
  fMic.add(s.audio, 'gain', -20, 30, 0.5).name('Mic boost (dB)').onChange(save);
  fMic.add(s.audio, 'quietDb', -90, -5, 0.5).name('Talking threshold (dB)').onChange(save);
  fMic.add(s.audio, 'loudDb', -80, 0, 0.5).name('Loud threshold (dB)').onChange(save);
  fMic.add(s.audio, 'faceQuiet', 0.02, 0.9, 0.01).name('Face: talking threshold').onChange(save);
  fMic.add(s.audio, 'faceLoud', 0.05, 1, 0.01).name('Face: wide-open threshold').onChange(save);
  fMic.add(s.audio, 'holdMs', 0, 500, 10).name('Keep mouth open (ms)').onChange(save);

  // ---- Tracking
  const fTrack = gui.addFolder('Face tracking');
  const camState = { toggle: () => app.toggleCamera() };
  app.camButton = fTrack.add(camState, 'toggle').name('▶ Start webcam');
  fTrack.add({ cal: () => app.calibrate() }, 'cal').name('🎯 Calibrate (look straight ahead)');
  fTrack.add({ cal: () => app.calibrateGaze() }, 'cal').name('👁 Calibrate gaze (G): look at the lens or your screen');
  fTrack.add(s.tracking, 'gazeCalSeconds', { '1 s': 1, '3 s': 3, '5 s': 5, '10 s': 10, '20 s': 20, '30 s': 30 }).name('Gaze calibration length').onChange(save);
  fTrack.add(s.tracking, 'showPreview').name('Show webcam preview').onChange(() => { app.applyScene(); save(); });
  fTrack.add(s.tracking, 'overlay', { 'Face outline': 'contours', 'Full mesh': 'mesh', 'Points': 'points', 'Off': 'off' }).name('Tracking overlay').onChange(save);
  fTrack.add(s.tracking, 'previewSize', { Small: 'small', Medium: 'medium', Large: 'large' }).name('Preview size').onChange(() => { app.applyScene(); save(); });
  fTrack.add(s.tracking, 'previewOnStream').name('Keep preview when UI hidden').onChange(() => { app.applyScene(); save(); });
  fTrack.add(s.tracking, 'mirror').name('Mirror (like a mirror)').onChange(save);
  fTrack.add(s.tracking, 'smoothing', 0, 0.95, 0.01).name('Motion smoothing').onChange(save);
  fTrack.add(s.tracking, 'headSensitivity', 0.2, 2.5, 0.05).name('Head sensitivity').onChange(save);
  fTrack.add(s.tracking, 'maxSpeed', 1, 20, 0.5).name('Max head turn speed').onChange(save);
  fTrack.add(s.tracking, 'returnAfter', 0, 30, 0.5).name('Face lost: re-centre after (s, 0 = never)').onChange(save);
  fTrack.add(s.tracking, 'pitchInvert').name('Invert nod').onChange(save);
  fTrack.add(s.tracking, 'bodyFollow', 0, 0.8, 0.01).name('Body follows head').onChange(save);
  fTrack.add(s.tracking, 'lean', 0, 3, 0.05).name('Lean amount').onChange(save);
  fTrack.add(s.tracking, 'blinkThreshold', 0.1, 0.9, 0.01).name('Blink threshold').onChange(save);
  const winksCtrl = fTrack.add(s.tracking, 'winks').name('Separate eyes (winks)').onChange(save);
  fTrack.add(s.tracking, 'autoBlink').name('Auto-blink').onChange(save);
  fTrack.add(s.tracking, 'detectBlinks').name('Detect my blinks').onChange(save);

  // ---- Arms
  const fArms = gui.addFolder('Arm & hand tracking');
  const reArms = () => { save(); app.applyArms(); };
  fArms.add(s.arms, 'enabled').name('Track arms').onChange(reArms);
  fArms.add(s.arms, 'quality', { 'Lite (fast)': 'lite', 'Full (more accurate)': 'full', 'Heavy (most accurate, slow: offline / strong GPU)': 'heavy' }).name('Body tracker').onChange(reArms);
  fArms.add(s.arms, 'aim', { 'Shoulder → wrist': 'wrist', 'Shoulder → elbow': 'elbow' }).name('No elbows: arm points at').onChange(save);
  fArms.add(s.arms, 'handTwist').name('Hand rotation twists arm').onChange(save);
  fArms.add(s.arms, 'twistSnap', 0, 1, 0.05).name('Keep hand turn flat (0 = free)').onChange(save);
  fArms.add(s.arms, 'twistAmount', 0, 1.5, 0.05).name('Twist amount').onChange(save);
  fArms.add(s.arms, 'twistOffset', -180, 180, 5).name('Hand twist offset (°)').onChange(save);
  fArms.add(s.arms, 'depth', 0, 1.5, 0.05).name('Forward/back reach').onChange(save);
  fArms.add(s.arms, 'smoothing', 0, 0.95, 0.01).name('Arm smoothing').onChange(save);
  fArms.add(s.arms, 'minVisibility', 0.2, 0.95, 0.01).name('Visibility needed').onChange(save);
  fArms.add(s.arms, 'holdSeconds', 0.5, 10, 0.5).name('Hold hidden arm (s)').onChange(save);
  fArms.add(s.arms, 'lockWhileWalking').name('Tracked arm keeps following while walking').onChange(save);
  fArms.add(s.arms, 'gestureAssist').name('Gesture assist (pointing, showing)').onChange(save);
  fArms.add(s.arms, 'assistStrength', 0, 1, 0.05).name('Assist strength').onChange(save);
  fArms.add(s.arms, 'straightAssistDeg', 5, 50, 1).name('Straighten below (°)').onChange(save);
  fArms.close();

  // ---- Body
  const fBody = gui.addFolder('Body tracking (shoulders, press C to calibrate)');
  fBody.add(s.body, 'trackShoulders').name('Torso follows shoulders').onChange(save);
  fBody.add(s.body, 'roll', 0, 2, 0.05).name('Roll (shoulder tilt)').onChange(save);
  fBody.add(s.body, 'yaw', 0, 2, 0.05).name('Turn (shoulder depth)').onChange(save);
  fBody.add(s.body, 'maxTilt', 0, 60, 1).name('Max sideways tilt (°)').onChange(save);
  fBody.add(s.body, 'lean', 0, 3, 0.05).name('Sideways lean').onChange(save);
  fBody.add(s.body, 'shift', 0, 3, 0.05).name('Sideways shift').onChange(save);
  fBody.add(s.body, 'forward', 0, 2, 0.05).name('Forward lean').onChange(save);
  fBody.close();

  // ---- Full body & motion capture
  const fFull = gui.addFolder('Full body & motion capture');
  fFull.add(s.legs, 'track').name('Legs follow your legs (when in view)').onChange(save);
  fFull.add(s.legs, 'minVisibility', 0.2, 0.95, 0.01).name('Leg visibility needed').onChange(save);
  fFull.add(s.legs, 'smoothing', 0, 0.95, 0.01).name('Leg smoothing').onChange(save);
  fFull.add(s.legs, 'sit').name('Sit when your thighs are level').onChange(save);
  fFull.add(s.space, 'enabled').name('Room scale (move sideways / closer, C = start)').onChange(save);
  fFull.add(s.space, 'scale', 0.2, 3, 0.05).name('Room scale amount').onChange(save);
  fFull.add(s.space, 'maxDistance', 0.5, 10, 0.5).name('Max distance (blocks)').onChange(save);
  app.videoButton = fFull.add({ go: () => app.toggleVideoPlay() }, 'go').name('📁 Choose video…');
  fFull.add({ go: () => app.pickVideoFile() }, 'go').name('📁 Open another video…');
  fFull.add({ go: () => app.stopVideo() }, 'go').name('⏹ Stop video');
  fFull.add(s.video, 'loop').name('Loop video').onChange(save);
  fFull.add(s.video, 'mirror').name('Mirror video').onChange(() => { if (app.camMirror != null) { s.tracking.mirror = s.video.mirror; app.applyScene(); } save(); });
  fFull.add(s.video, 'autoRecord').name('Record the video (no mic, no loop)').onChange(save);
  fFull.add(s.video, 'saveClip').name('Save motion clip at the end (replay / dances)').onChange(save);
  // Offline: every video frame tracked (no dropped frames), then rendered frame by frame and encoded by the server (ffmpeg).
  const pickFile = (fn) => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'video/*'; i.onchange = () => i.files[0] && fn(i.files[0]); i.click(); };
  const offOpts = () => ({ fps: s.record.fps || 30, size: { '1080p': [1920, 1080], '1440p': [2560, 1440] }[s.record.res] || [1920, 1080], alpha: !!s.record.transparent });
  const offErr = (e) => { console.error(e); app.toast?.(`Offline job failed: ${e.message}`, true); };
  fFull.add({ go: () => pickFile((f) => app.offline.mocap(f, offOpts()).catch(offErr)) }, 'go').name('🎯 Precise motion capture → clip (offline)…');
  fFull.add({ go: () => pickFile((f) => app.offline.videoToRender(f, offOpts()).then((r) => r.ok && window.open(r.file)).catch(offErr)) }, 'go').name('🎞 Video → Minecraft video (offline render)…');
  fFull.close();

  // ---- Body lock & pose setup: arms / legs / body posed by hand, the head, face and mouth stay tracked
  const R = s.rig, fRig = gui.addFolder('Body lock & pose setup');
  fRig.add(R, 'lock').name('🔒 Lock body pose').onChange(save);
  fRig.add(R, 'trackBody').name('🔄 Locked body still turns with you').onChange(save);
  fRig.add(R, 'trackArms').name('✋ Tracked arms override the pose').onChange(save);
  fRig.add(R, 'sway', 0, 2, 0.05).name('Idle sway').onChange(save);
  fRig.add({ go: () => app.recordIdle(10) }, 'go').name('⏺ Record custom idle (10 s)');
  fRig.add(R, 'idle').name('💤 Custom idle when tracking is idle').onChange((v) => app.toggleIdle(v));
  fRig.add(R, 'idleAfter', 0.5, 10, 0.5).name('Idle starts after (s without face)').onChange(save);
  fRig.add({ go: () => app.deskMode() }, 'go').name('🖥 Desk mode (typing arms)');
  const rigPick = { pose: '' }, rigCtl = fRig.add(rigPick, 'pose', ['']).name('Start from pose');
  Promise.all([fetch('/pngtuber/poses.json').then((r) => r.json()), fetch('/pngtuber/thumbs.json').then((r) => r.json())]).then(([P, T]) => {
    const specs = { ...Object.fromEntries(P.poses.map((p) => [p.id, p.spec])), ...Object.fromEntries(Object.entries(T.bodies).map(([k, v]) => ['body: ' + k, v])) };
    rigCtl.options(['', ...Object.keys(specs)]).name('Start from pose').onChange((id) => {
      if (!specs[id]) return;
      rigFromSpec(specs[id], R); fRig.controllersRecursive().forEach((c) => c.updateDisplay()); save();
    });
  }).catch(() => {});
  const arm = (f, a, label) => {
    const g = f.addFolder(label);
    g.add(a, 0, -3.2, 3.2, 0.01).name('Forward (−) / back').onChange(save);
    g.add(a, 2, -3.2, 3.2, 0.01).name('Sideways (out / in)').onChange(save);
    g.add(a, 1, -3.2, 3.2, 0.01).name('Forearm twist').onChange(save);
    g.add(a, 3, 0, 150, 1).name('Elbow bend (°)').onChange(save);
    g.close();
  };
  const leg = (f, a, label) => {
    const g = f.addFolder(label);
    g.add(a, 0, -2.4, 1.3, 0.01).name('Swing (− forward)').onChange(save);
    g.add(a, 1, -1.5, 1.5, 0.01).name('Spread').onChange(save);
    g.add(a, 2, 0, 150, 1).name('Knee bend (°)').onChange(save);
    g.close();
  };
  arm(fRig, R.armR, 'Right arm'); arm(fRig, R.armL, 'Left arm'); leg(fRig, R.legR, 'Right leg'); leg(fRig, R.legL, 'Left leg');
  const fB = fRig.addFolder('Body');
  fB.add(R, 'lean', -0.8, 0.8, 0.01).name('Lean sideways').onChange(save);
  fB.add(R, 'fwd', -0.6, 0.9, 0.01).name('Lean forward / back').onChange(save);
  fB.add(R, 'yaw', -1.6, 1.6, 0.01).name('Twist (shoulders)').onChange(save);
  fB.add(R, 'turn', -3.14, 3.14, 0.01).name('Turn whole body').onChange(save);
  fB.add(R, 'x', -64, 64, 0.5).name('Move left / right').onChange(save);
  fB.add(R, 'z', -64, 64, 0.5).name('Move back / front').onChange(save);
  fB.add(R, 'sit', 0, 1, 0.01).name('Sit').onChange(save);
  fB.close();
  fRig.close();
  // ---- Preset poses
  const fPoses = gui.addFolder('Preset poses');
  const poseButtons = POSES.map((p) => fPoses.add({ go: () => app.togglePose(p.id) }, 'go'));
  app.updatePoseButtons = () => poseButtons.forEach((c, i) => {
    const p = POSES[i], key = s.poses.keys[p.id];
    c.name(`${app.poses.active === p.id ? 'Stop: ' : ''}${p.label}${key ? `  [${key.toUpperCase()}]` : ''}`);
  });
  const fKeys = fPoses.addFolder('Change keys (H C G R, W A S D and digits are taken)');
  for (const p of POSES) {
    const ctrl = fKeys.add(s.poses.keys, p.id).name(p.label).onFinishChange((v) => {
      let k = String(v ?? '').trim().slice(-1).toLowerCase();
      if (/[hcgrwasd0-9]/.test(k)) { app.toast(`${k.toUpperCase()} is already used (H hides the panel, C / G calibrate, R records, W A S D walk, digits: face combos and emotes)`, true); k = ''; }
      s.poses.keys[p.id] = k;
      ctrl.updateDisplay(); app.updatePoseButtons(); save();
    });
  }
  app.updatePoseButtons();

  // ---- Animation
  const fAnim = gui.addFolder('Idle animation');
  fAnim.add(s.animation, 'breathing', 0, 3, 0.05).name('Breathing').onChange(save);
  fAnim.add(s.animation, 'bodySway', 0, 3, 0.05).name('Body tilt & sway').onChange(save);
  fAnim.add(s.animation, 'bodySteps', 0, 2, 0.05).name('Steps when your body moves').onChange(save);
  fAnim.add(s.animation, 'idleArms', { 'Hanging (hands down)': 'down', 'At the desk': 'desk' }).name('Idle arms').onChange(save);
  fAnim.add(s.animation, 'armLife', 0, 2, 0.05).name('Idle hand movements').onChange(save);
  fAnim.add(s.animation, 'audioBounce', 0, 2, 0.05).name('Voice bounce (whole body)').onChange(save);
  fAnim.add(s.animation, 'idleActions').name('Idle actions (scratch, stretch, watch)').onChange(save);
  fAnim.add(s.animation, 'idleActDelay', 3, 60, 1).name('Idle actions after (s without arms)').onChange(save);
  fAnim.add(s.animation, 'stepping', { 'Smooth': 'smooth', 'On twos (hand-animated look)': 'twos', 'Auto (twos, ones for fast moves)': 'auto' }).name('Animation style').onChange(save);
  fAnim.add(s.animation, 'stepFast', 0.5, 8, 0.1).name('Auto: switch to ones above speed').onChange(save);
  fAnim.add(s.animation, 'deskReach', 0, 80, 1).name('Desk: arms forward (°)').onChange(save);
  fAnim.add(s.animation, 'deskBend', 0, 110, 1).name('Desk: hand height (elbow bend °)').onChange(save);
  fAnim.add(s.animation, 'deskSpread', -20, 30, 1).name('Desk: hands apart (+) / together (−)').onChange(save);
  fAnim.add(s.animation, 'deskMotion', 0, 2, 0.05).name('Desk: typing / mouse motion').onChange(save);
  fAnim.add(s.animation, 'idleSway', 0, 3, 0.05).name('Arm sway').onChange(save);
  fAnim.add(s.animation, 'talkBob', 0, 3, 0.05).name('Talking head bob').onChange(save);
  fAnim.add(s.animation, 'talkScale', 0, 0.08, 0.001).name('Talking head swell').onChange(save);
  fAnim.add(s.animation, 'talkTilt', 0, 2, 0.05).name('Talking head tilt').onChange(save);
  fAnim.add(s.animation, 'walkKeys').name('W A S D walk, Shift run').onChange(save);
  fAnim.add(s.animation, 'walkSpeed', 0.3, 2, 0.05).name('Walk step rate').onChange(save);
  fAnim.add(s.animation, 'stride', 0, 2, 0.05).name('Leg swing').onChange(save);
  fAnim.add(s.animation, 'legIdle', 0, 2, 0.05).name('Idle leg shift').onChange(save);
  fAnim.add(s.animation, 'elbowBend', 0, 120, 1).name('Resting elbow bend (°)').onChange(save);
  fAnim.close();

  // ---- Moods & emotes (face combos: see hotkeys.js; keys: 0 clears; 5 wave, 6 nod, 7 headbang, 8 dance)
  const fEmo = gui.addFolder('Moods & emotes');
  fEmo.add(s.emotes, 'hotkeys').name('Face + emote hotkeys').onChange(save);
  fEmo.add(s.emotes, 'moodFromFace').name('Detect mood from webcam').onChange(save);
  fEmo.add(s.emotes, 'smileTh', 0.1, 0.9, 0.01).name('Happy: smile needed').onChange(save);
  fEmo.add(s.emotes, 'frownTh', 0.1, 0.9, 0.01).name('Sad: frown needed').onChange(save);
  fEmo.add(s.emotes, 'angryTh', 0.1, 0.9, 0.01).name('Angry: brows down').onChange(save);
  fEmo.add(s.emotes, 'wideTh', 0.1, 0.9, 0.01).name('Surprised: eyes wide').onChange(save);
  fEmo.add(s.emotes, 'browUpTh', 0.05, 0.9, 0.01).name('Surprised: brows up').onChange(save);
  fEmo.add(s.emotes, 'confusedTh', 0.05, 0.9, 0.01).name('Confused: one brow up, one down').onChange(save);
  fEmo.add(s.emotes, 'moodHold', 100, 1500, 50).name('Hold face this long (ms)').onChange(save);
  fEmo.add(s.emotes, 'suspiciousTh', 0.1, 0.9, 0.01).name('Suspicious: eyes narrowed').onChange(save);
  // Live meters (from your resting face, while the webcam runs): make a face and set the matching slider a bit below its value.
  const meters = { browUp: 0, browDown: 0, oneBrowUp: 0, squint: 0, smile: 0 }, mF = fEmo.addFolder('📈 Live face meters');
  for (const k of Object.keys(meters)) mF.add(meters, k).name({ browUp: 'Brows up', browDown: 'Brows down (angry)', oneBrowUp: 'One brow up (confused)', squint: 'Eyes narrowed', smile: 'Smile' }[k]).listen().disable();
  setInterval(() => { const mm = app.filter?.moodMeters || app.tracker?.moodMeters; if (mm) for (const k in meters) meters[k] = +(mm[k] || 0).toFixed(2); }, 200);
  const moodPick = { mood: '' };
  fEmo.add(moodPick, 'mood', { 'Auto / none': '', '😊 Happy': 'happy', '😢 Sad': 'sad', '😠 Angry': 'angry', '😮 Surprised': 'surprised', '🤨 Confused': 'confused', '🧐 Suspicious': 'suspicious', '😪 Sleepy': 'sleepy', '😏 Smug': 'smug', '😱 Shocked': 'shocked', '🤩 Excited': 'excited', '🧐 Curious': 'curious' })
    .name('Hold a mood').onChange((v) => { app.forcedMood = v; });
  fEmo.add(s.emotes, 'surpriseJaw', 0.2, 0.9, 0.01).name('Surprised: mouth open').onChange(save);
  fEmo.add(s.emotes, 'surpriseJawTalk', 0.3, 1, 0.01).name('Surprised: mouth open (talking)').onChange(save);
  fEmo.close();

  // ---- Screen glow
  const fGlow = gui.addFolder('🖥 Screen glow (light from your monitor)');
  const G = s.screenGlow;
  const glowBtn = fGlow.add({ go: () => (app.glow.on ? app.glow.stop() : app.glow.start()) }, 'go').name('▶ Pick screen / window…');
  app.onGlowChange = () => { glowBtn.name(app.glow.on ? '⏹ Stop screen glow' : '▶ Pick screen / window…'); app.glowBar?.(); };
  fGlow.add(G, 'intensity', 0, 6, 0.1).name('Brightness').onChange(save);
  fGlow.add(G, 'response', 1, 20, 0.5).name('Follow speed').onChange(save);
  fGlow.add(G, 'x', -40, 40, 1).name('Monitor X').onChange(save);
  fGlow.add(G, 'y', 0, 50, 1).name('Monitor height').onChange(save);
  fGlow.add(G, 'z', 4, 80, 1).name('Monitor distance').onChange(save);
  fGlow.add(G, 'spread', 0, 30, 1).name('Monitor half-width').onChange(save);
  fGlow.add(G, 'range', 10, 200, 1).name('Light reach').onChange(save);
  fGlow.close();

  // ---- Studio cameras & scene slots
  const fCam = gui.addFolder('🎥 Cameras & scenes');
  const C = s.cameras, D = app.director, recam = () => { app.save(); buildCams(); };
  fCam.add(C, 'transition', { 'Cut': 'cut', 'Smooth move': 'smooth' }).name('Switch style').onChange(save);
  fCam.add(C, 'smoothTime', 0.2, 3, 0.1).name('Smooth move time (s)').onChange(save);
  fCam.add(C, 'auto').name('Auto camera (zones, needs room-scale)').onChange(save);
  fCam.add(C, 'autoDelay', 0, 3, 0.1).name('Auto: seconds in zone before cut').onChange(save);
  const homeCtl = fCam.add(C, 'home', 0, 8, 1).name('Auto: home camera # (0 = first)').onChange(save);
  fCam.add({ add: () => { D.saveHere(); recam(); } }, 'add').name('＋ Save current view as new camera');
  const slotF = fCam.addFolder('🎬 Scene slots (Ctrl+Alt+1-4 recall, Ctrl+Alt+Shift+1-4 save)');
  const loadBtns = [];
  for (let n = 0; n < 4; n++) {
    loadBtns.push(slotF.add({ go: () => D.loadSlot(n) }, 'go'));
    slotF.add({ go: () => D.saveSlot(n) }, 'go').name(`💾 Save current as scene ${n + 1}`);
  }
  app.onSlotsChange = () => loadBtns.forEach((b, n) => { const sl = C.slots[n]; b.name(sl ? `▶ ${n + 1}: ${sl.label || 'saved scene'}` : `${n + 1}: (empty)`); });
  app.onSlotsChange();
  slotF.close();
  const camFolders = [];
  function buildCams() {
    while (camFolders.length) camFolders.pop().destroy();
    homeCtl.max(Math.max(0, C.list.length - 1));
    C.list.forEach((c, i) => {
      const f = fCam.addFolder(`${i < 9 ? `[${i + 1}] ` : ''}${c.name}`);
      camFolders.push(f);
      f.add({ go: () => D.go(i) }, 'go').name('▶ Go to this camera');
      f.add(c, 'name').name('Name').onFinishChange(recam);
      f.add({ go: () => { D.saveHere(i); app.save(); app.toast('Camera updated to the current view'); } }, 'go').name('💾 Set to current view');
      f.add(c, 'fov', 10, 80, 1).name('Field of view').onChange(() => { if (D.current === i) D.apply(c.pos, c.target, c.fov); save(); });
      const zone = { on: !!c.zone };
      f.add(zone, 'on').name('Auto zone').onChange((v) => { if (v) D.zoneHere(i); else c.zone = null; recam(); });
      if (c.zone) {
        f.add(c.zone, 'x', -20, 20, 0.25).name('Zone centre X (blocks)').onChange(save);
        f.add(c.zone, 'z', -20, 20, 0.25).name('Zone centre Z (blocks)').onChange(save);
        f.add(c.zone, 'r', 0.25, 10, 0.25).name('Zone radius (blocks)').onChange(save);
        f.add({ go: () => { D.zoneHere(i, c.zone.r); recam(); } }, 'go').name('📍 Zone = where I stand now');
      }
      f.add({ rm: () => { C.list.splice(i, 1); recam(); } }, 'rm').name('🗑 Remove camera');
      f.close();
    });
  }
  buildCams();
  fCam.close();

  // ---- Lighting
  const fLight = gui.addFolder('Lighting');
  fLight.add(s.lighting, 'exposure', 0.2, 2.5, 0.01).name('Exposure').onChange(relight);
  fLight.addColor(s.lighting, 'ambientColor').name('Ambient colour').onChange(relight);
  fLight.add(s.lighting, 'ambientIntensity', 0, 3, 0.01).name('Ambient intensity').onChange(relight);
  fLight.addColor(s.lighting, 'skyColor').name('Sky colour').onChange(relight);
  fLight.addColor(s.lighting, 'groundColor').name('Ground bounce colour').onChange(relight);
  fLight.add(s.lighting, 'hemiIntensity', 0, 3, 0.01).name('Sky/ground intensity').onChange(relight);
  fLight.add(s.lighting, 'shadows').name('Shadows').onChange(relight);
  fLight.add({ go: () => app.renderLookPreset() }, 'go').name('🎬 Render look (Mine-imator style)');
  fLight.add({ go: () => app.renderLookPreset('thumb') }, 'go').name('📸 Thumbnail (punchy, rim-lit)');
  fLight.add({ go: () => app.renderLookPreset('studio') }, 'go').name('💡 Studio (front key + fill)');
  fLight.add({ go: () => app.renderLookPreset('sunset') }, 'go').name('🌅 Backlit (sunset)');
  const fLook = fLight.addFolder('Render look');
  fLook.add(s.lighting, 'toneMapping', { 'Neutral (default)': 'neutral', 'AgX (filmic)': 'agx', 'ACES': 'aces' }).name('Tone mapping').onChange(relight);
  fLook.add(s.lighting, 'contrast', 0.6, 1.6, 0.01).name('Contrast').onChange(relight);
  fLook.add(s.lighting, 'saturation', 0, 2, 0.01).name('Saturation').onChange(relight);
  fLook.add(s.lighting, 'bounce', 0, 3, 0.05).name('Bounce light (fake ray tracing)').onChange(relight);
  fLook.add({ go: () => app.roomLook() }, 'go').name('🧱 Soft room look');
  fLook.add(s.lighting, 'rimFresnel', 0, 2, 0.01).name('Rim light on edges').onChange(relight);
  fLook.add(s.lighting, 'edgeGlimmer', 0, 1.5, 0.01).name('Edge glimmer').onChange(relight);
  fLook.add(s.lighting, 'edgeWidth', 0.01, 0.1, 0.005).name('Edge line width (max)').onChange(relight);
  fLook.add(s.lighting, 'edgeAmbient', 0, 1, 0.01).name('Edge glint from sky').onChange(relight);
  fLook.add(s.lighting, 'rimPower', 1, 6, 0.1).name('Rim tightness').onChange(relight);
  fLook.add(s.lighting, 'shadowRadius', 0, 8, 0.1).name('Shadow softness').onChange(relight);
  fLook.add(s.lighting, 'shadowIntensity', 0, 1, 0.01).name('Shadow strength').onChange(relight);
  fLook.add(s.lighting, 'fitShadow').name('Fit shadows to model').onChange(relight);
  fLook.close();
  fLight.add(s.lighting, 'showHelpers').name('Show light positions').onChange(relight);
  fLight.add({ add: () => addLight('directional', 'Key light', '#ffe2b8', 2.5, 35, 40) }, 'add').name('＋ Add key light (front side)');
  fLight.add({ add: () => addLight('directional', 'Rim light', '#ffffff', 1.5, 160, 30) }, 'add').name('＋ Add rim light (behind)');
  fLight.add({ add: () => addLight('directional', 'Fill light', '#a9c4ff', 0.5, -45, 15) }, 'add').name('＋ Add fill light (other side)');
  fLight.add({ add: () => addLight('directional') }, 'add').name('＋ Add directional light');
  fLight.add({ add: () => addLight('point') }, 'add').name('＋ Add point light');
  const lightFolders = [];
  function addLight(type, name, color = '#ffffff', intensity = type === 'point' ? 1.5 : 1, dir = 30, height = 30) {
    const l = { name: `${name || (type === 'point' ? 'Point' : 'Directional') + ' light'} ${s.lighting.lights.length + 1}`, type, color, intensity, x: 0, y: 0, z: 0, castShadow: false, range: 0, enabled: true };
    setPolar(l, dir, height, type === 'point' ? 40 : 60);
    s.lighting.lights.push(l);
    relight(); renderLights();
  }
  // Lights are placed around the character: direction 0 = in front (camera side), 90 = your left on screen's right, 180 = behind.
  const CY = 16;
  function setPolar(l, dir, height, dist) {
    const a = THREE_DEG * dir, e = THREE_DEG * height;
    l.x = +(Math.sin(a) * Math.cos(e) * dist).toFixed(1); l.z = +(Math.cos(a) * Math.cos(e) * dist).toFixed(1); l.y = +(CY + Math.sin(e) * dist).toFixed(1);
  }
  function polar(l) {
    const dx = l.x, dy = l.y - CY, dz = l.z, dist = Math.hypot(dx, dy, dz) || 1;
    return { dir: Math.round(Math.atan2(dx, dz) / THREE_DEG), height: Math.round(Math.asin(dy / dist) / THREE_DEG), dist: Math.round(dist) };
  }
  function renderLights() {
    while (lightFolders.length) lightFolders.pop().destroy();
    s.lighting.lights.forEach((l, i) => {
      if (l.enabled === undefined) l.enabled = true;
      const f = fLight.addFolder(`Light: ${l.name}`);
      lightFolders.push(f);
      f.add(l, 'enabled').name('On').onChange(relight);
      f.addColor(l, 'color').name('Colour').onChange(relight);
      f.add(l, 'intensity', 0, 6, 0.01).name('Intensity').onChange(relight);
      const p = polar(l), place = () => { setPolar(l, p.dir, p.height, p.dist); relight(); exact.controllersRecursive().forEach((c) => c.updateDisplay()); };
      f.add(p, 'dir', -180, 180, 1).name('Direction (0 front, 180 behind)').onChange(place);
      f.add(p, 'height', -30, 89, 1).name('Height (degrees up)').onChange(place);
      f.add(p, 'dist', 10, 150, 1).name('Distance').onChange(place);
      const exact = f.addFolder('Exact position');
      const sync = () => { Object.assign(p, polar(l)); f.controllers.forEach((c) => c.updateDisplay()); relight(); };
      exact.add(l, 'x', -150, 150, 0.5).name('X (left/right)').onChange(sync);
      exact.add(l, 'y', -20, 160, 0.5).name('Y (height)').onChange(sync);
      exact.add(l, 'z', -150, 150, 0.5).name('Z (front/back)').onChange(sync);
      exact.close();
      f.add(l, 'castShadow').name('Casts shadows').onChange(relight);
      if (l.type === 'point') f.add(l, 'range', 0, 200, 1).name('Range (0 = infinite)').onChange(relight);
      f.add({ rm: () => { s.lighting.lights.splice(i, 1); relight(); renderLights(); } }, 'rm').name('Remove light');
      f.close();
    });
  }
  app.renderLights = renderLights;
  renderLights();
  fLight.close();

  // ---- Scene
  const fScene = gui.addFolder('Scene & camera');
  fScene.add(s.scene, 'background', { 'Solid colour': 'color', 'Image / video': 'image', 'Green screen': 'green', 'Transparent': 'transparent' }).name('Background').onChange((v) => { rescene(); if (v === 'image' && !app.bg.hasSource(s.scene)) app.pickBackgroundFile(); });
  fScene.addColor(s.scene, 'bgColor').name('Background colour').onChange(rescene);
  fScene.add({ up: () => app.pickBackgroundFile() }, 'up').name('Upload background image / video…');
  fScene.add(s.scene, 'bgFit', { 'Fill (crop)': 'cover', 'Fit (letterbox)': 'contain', 'Stretch': 'stretch', 'Centre (original size)': 'center', 'Tile': 'tile' }).name('Image fit').onChange(rescene);
  fScene.add(s.scene, 'bgBlur', 0, 30, 0.5).name('Image blur').onChange(rescene);
  fScene.add(s.scene, 'bgDim', 0, 0.9, 0.01).name('Image darken').onChange(rescene);
  fScene.add({ rm: () => app.removeBackground() }, 'rm').name('Remove background image');
  fScene.add(s.scene, 'floor').name('Floor shadow').onChange(rescene);
  fScene.add(s.scene, 'fov', 10, 70, 1).name('Field of view').onChange(rescene);
  fScene.add({ v: () => app.setView('head') }, 'v').name('📷 Head close-up');
  fScene.add({ v: () => app.setView('upper') }, 'v').name('📷 Upper body');
  fScene.add({ v: () => app.setView('full') }, 'v').name('📷 Full body');
  fScene.add({ v: () => app.setView('pfp') }, 'v').name('📷 Profile picture (low angle)');
  fScene.add(s.scene, 'lockCamera').name('Lock camera (no drag)').onChange(rescene);
  app.followCtrl = fScene.add(s.scene, 'follow').name('Camera follows your face').onChange((v) => {
    if (v) app.anchorFollow(); else s.scene.camera = app.stage.getCamera();
    rescene();
  });
  const rescene2 = () => { rescene(); app.refreshGui(); };
  fScene.add({ go: () => app.webcamStudio() }, 'go').name('🎥 Webcam studio setup (one click)');
  fScene.add(s.scene, 'world', { 'None': 'none', '🌿 Grass field': 'grass', '🏠 Dark oak house': 'house', '🧱 Minecraft room': 'room', '🟦 Dark blue studio': 'studio', '🎮 Streamer room': 'gamer', '🗺 Imported Minecraft map': 'import' }).name('Block scene').onChange((v) => { rescene2(); if (v === 'room') app.roomLook(); });
  fScene.add(s.scene, 'set', { 'None': 'none', '📚 Reading corner': 'corner', '🌳 Garden patch': 'patch' }).name('Set (left side)').onChange(rescene2);
  fScene.add(s.scene, 'setX', -6, 0, 1).name('Set further left (blocks)').onChange(rescene);
  fScene.add({ shot: '' }, 'shot', ['', ...Object.keys(SHOTS)]).name('Shot (follows the character)').onChange((v) => v && app.director.shot({ cam: v }));
  fScene.add(s.scene, 'sky', { '☀ Day': 'day', '🌇 Sunset': 'sunset', '🌙 Night': 'night' }).name('Sky (solid-colour background)').onChange(rescene2);
  fScene.add(s.scene, 'dof', 0, 1, 0.05).name('Background blur (scenes)').onChange(rescene);
  fScene.add(s.scene, 'bloom', 0, 1, 0.05).name('Glow (scenes)').onChange(rescene);
  fScene.add(s.scene, 'ao', 0, 1.5, 0.05).name('Ambient occlusion (scenes)').onChange(rescene);
  fScene.add(s.scene, 'frame', { 'Whole window': 'window', '16:9': '16:9', '9:16 (vertical)': '9:16', '1:1 (square)': '1:1' }).name('Output frame').onChange(rescene2);
  fScene.add({ go: () => { s.scene.simple = true; rescene2(); } }, 'go').name('✨ Simple view (hide settings)');
  // Imported Minecraft map: the file list comes from the server, map cameras from the loaded map, so the folder is rebuilt.
  let mapF;
  const buildMapFolder = async () => {
    let files = [];
    try { files = await (await fetch('/api/maps')).json(); } catch {}
    mapF?.destroy();
    mapF = fScene.addFolder('🗺 Minecraft map');
    const useMap = (v) => { s.scene.map = v; s.scene.world = 'import'; rescene2(); };
    mapF.add(s.scene, 'map', files.length ? files : { '(no maps yet: import one)': '' }).name('Map').onChange(useMap);
    mapF.add({ up: () => app.pickMap() }, 'up').name('📁 Import map (.schem / .nbt)…');
    mapF.add(s.scene, 'mapBrightness', 0.2, 3, 0.05).name('Map brightness').onChange(rescene);
    mapF.add(s.scene, 'mapLight').name('Baked block light').onChange(rescene);
    const cams = app.world.mapCams || [];
    if (cams.length) mapF.add({ cam: '' }, 'cam', { '📷 Map camera…': '', ...Object.fromEntries(cams.map((c) => [c.name, `map:${c.name}`])) }).name('Map camera').onChange((v) => v && app.setView(v));
    mapF.$title.title = 'WorldEdit: //copy then //schem save <name>, or a structure block Save; put a [vtuber] sign where you stand and [cam:name] signs for cameras';
  };
  app.importMap = async (f) => {
    const m = /^(.*)\.(schem|nbt)$/i.exec(f.name);
    if (!m) return app.toast('Pick a .schem (WorldEdit) or .nbt (structure block) file', true);
    const name = m[1].replace(/[^\w -]/g, '_').slice(0, 70) + '.' + m[2].toLowerCase();
    const r = await fetch(`/api/map/${encodeURIComponent(name)}`, { method: 'PUT', body: f });
    if (!r.ok) return app.toast(await r.text(), true);
    const info = await r.json();
    delete app.world.mapCache?.[name];
    app.toast(`Map ${name} imported (${info.size.join('×')})${info.spawn ? '' : ': no [vtuber] sign, standing in the middle'}`);
    s.scene.map = name; s.scene.world = 'import'; rescene2(); buildMapFolder();
  };
  app.pickMap = () => {
    const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.schem,.nbt' });
    inp.onchange = () => inp.files[0] && app.importMap(inp.files[0]);
    inp.click();
  };
  app.world.onMap = buildMapFolder;
  buildMapFolder();
  fScene.close();

  // ---- Performance
  const fPerf = gui.addFolder('Performance');
  const perf = () => { app.applyPerf(); save(); };
  fPerf.add(s.perf, 'showFps').name('Show FPS counter').onChange(perf);
  fPerf.add({ go: () => app.fastPreset() }, 'go').name('Fast preset (slower PCs)');
  fPerf.add(s.perf, 'bodyEvery', { 'Every frame': 1, 'Every 2nd frame': 2, 'Every 3rd frame': 3 }).name('Arm tracking runs').onChange(perf);
  fPerf.add(s.perf, 'renderScale', 0.25, 1, 0.05).name('Render resolution').onChange(perf);
  fPerf.add(s.perf, 'interpolate').name('Smooth motion between tracker updates').onChange(save);
  fPerf.add(s.perf, 'maxFps', { 'Match display': 0, '60 fps': 60, '30 fps': 30 }).name('Max render FPS').onChange(perf);
  fPerf.add(s.perf, 'shadowSize', { 'Low (512)': 512, 'Medium (1024)': 1024, 'High (2048)': 2048, 'Ultra (4096)': 4096 }).name('Shadow quality').onChange(relight);
  fPerf.close();

  // ---- Record (R)
  const fRec = gui.addFolder('Record (R)');
  app.recButton = fRec.add({ go: () => app.toggleRecording() }, 'go').name('⏺ Record');
  fRec.add(s.record, 'fps', { '30 fps': 30, '60 fps': 60 }).name('Frame rate').onChange(save);
  fRec.add(s.record, 'mbps', 2, 50, 1).name('Max bitrate (Mbps)').onChange(save);
  fRec.add(s.record, 'res', { 'Window size': 'window', '720p': '720p', '1080p': '1080p', '1440p': '1440p' }).name('Recording resolution').onChange(save);
  fRec.add(s.scene, 'frame', { 'Whole window': 'window', '16:9 (wide)': '16:9', '9:16 (vertical)': '9:16', '1:1 (square)': '1:1' }).name('Shape').onChange(() => { app.applyScene(); app.refreshGui(); save(); });
  fRec.add(s.record, 'quality', { High: 'high', Medium: 'medium', 'Small file': 'small' }).name('Quality').onChange(save);
  fRec.add(s.record, 'discord').name('💬 Shrink to fit Discord').onChange(save);
  fRec.add(s.record, 'discordMB', { 'Free (10 MB)': 10, 'Nitro Basic (50 MB)': 50, 'Nitro (500 MB)': 500 }).name('Discord limit').onChange(save);
  fRec.add(s.record, 'transparent').name('Transparent background (alpha)').onChange(save);
  fRec.add(s.record, 'audio').name('Include microphone').onChange(save);
  const fRL = fRec.addFolder('🎨 Recording colours'), K = s.record.look, relook = () => { app.applyLook(); save(); };
  fRL.add(K, 'contrast', 0.5, 1.5, 0.01).name('Contrast').onChange(relook);
  fRL.add(K, 'brightness', 0.5, 1.5, 0.01).name('Brightness').onChange(relook);
  fRL.add(K, 'saturation', 0, 2, 0.01).name('Saturation').onChange(relook);
  fRL.add(K, 'gamma', 0.5, 2, 0.01).name('Shadows (higher = lighter)').onChange(relook);
  fRL.add(K, 'preview').name('Show on my screen too').onChange(relook);
  fRL.add(K, 'obs').name('Use in the OBS overlay too').onChange(relook);
  fRL.add({ go: () => { Object.assign(s.record.look, { contrast: 0.93, brightness: 1, saturation: 0.97, gamma: 1.06 }); app.refreshGui(); relook(); } }, 'go').name('☁ Softer contrast');
  fRL.add({ go: () => { Object.assign(s.record.look, { contrast: 1, brightness: 1, saturation: 1, gamma: 1 }); app.refreshGui(); relook(); } }, 'go').name('↺ Same as on screen');
  fRec.close();

  // ---- OBS
  const fObs = gui.addFolder('OBS (Browser Source)');
  const obsInfo = { status: '', url: '' };
  const statusCtrl = fObs.add(obsInfo, 'status').name('Overlays in OBS').disable();
  const urlCtrl = fObs.add(obsInfo, 'url').name('Browser Source URL').disable();
  app.obsStatus = () => {
    const l = app.link;
    if (!l) obsInfo.status = app.hostedObs ? 'off until you copy the overlay URL' : 'needs the local server';
    else if (!l.connected && !app.overlays) obsInfo.status = l.constructor.name === 'Link' ? 'server not reachable' : 'connecting…';
    else if (!app.overlays) obsInfo.status = 'none connected';
    else {
      const how = l.direct === undefined ? '' : l.direct >= app.overlays ? ' (direct)' : ' (relayed, lower frame rate)';
      obsInfo.status = `${app.overlays} connected${how}`;
    }
    obsInfo.url = app.overlayUrl || (app.hostedObs ? '(press Copy overlay URL)' : '(run the local server)');
    statusCtrl.updateDisplay(); urlCtrl.updateDisplay();
  };
  app.obsStatus();
  fObs.add({ copy: () => app.copyOverlayUrl() }, 'copy').name('Copy overlay URL');
  if (app.hostedObs) fObs.add({ x: () => app.newOverlayLink() }, 'x').name('New overlay link (if it leaked)');
  fObs.add(s.obs, 'transparent').name('Transparent background in OBS').onChange(save);
  // The overlay in its own window, on green, for Window Capture (OBS, Discord, Zoom, ...).
  fObs.add({ x: () => window.open('/overlay?green', 'output', 'width=1280,height=720') }, 'x').name('Open output window');

  // ---- Accessibility
  const fA11y = gui.addFolder('Accessibility');
  // Zooms the whole panel (index.html: --ui-scale), so controls grow with their text and stay usable.
  // Clamped: a settings file with a huge size would push the slider (and Reset) off the screen.
  const textSize = () => document.documentElement.style.setProperty('--ui-scale', Math.min(2, Math.max(0.8, +s.accessibility.textSize || 1)));
  fA11y.add(s.accessibility, 'textSize', 0.8, 2, 0.05).name('Text size').onChange(() => { textSize(); save(); });
  textSize();
  // For people with one eye: it drives both of the avatar's eyes, so there are no separate winks to track.
  const oneEye = () => winksCtrl.disable(!!s.accessibility.oneEye);
  fA11y.add(s.accessibility, 'oneEye', { 'Both eyes': '', 'My left eye only': 'left', 'My right eye only': 'right' })
    .name('Eye tracking').onChange(() => { oneEye(); save(); });
  oneEye();

  // ---- Presets
  const fPre = gui.addFolder('Save / load files');
  fPre.add({ x: () => app.exportSettings() }, 'x').name('Export settings file');
  fPre.add({ x: () => app.importSettings() }, 'x').name('Import settings file');
  fPre.add({ x: () => app.resetAll() }, 'x').name('Reset everything');
  fPre.close();

  // Every section starts closed.
  for (const f of gui.foldersRecursive()) f.close();
  addSearch(gui);
  return gui;
}

/** Simple view: a small bar instead of the settings panel. Everything here also lives in Scene & camera. */
export function buildSimpleBar(app) {
  const bar = document.createElement('div');
  bar.id = 'simple-bar'; bar.className = 'hud';
  document.body.append(bar);
  const s = () => app.settings.scene;
  const set = (k, v) => { s()[k] = v; app.applyScene(); app.save(); app.refreshGui(); };
  const btn = (label, title, onClick) => { const b = document.createElement('button'); b.textContent = label; b.title = title; b.onclick = onClick; bar.append(b); return b; };
  const sel = (opts, k, title) => {
    const e = document.createElement('select'); e.title = title;
    for (const [v, label] of opts) e.append(new Option(label, v));
    e.onchange = () => set(k, e.value); bar.append(e); return e;
  };
  const sep = () => bar.append(Object.assign(document.createElement('span'), { className: 'sep' }));
  const cam = btn('', 'Start / stop face tracking', async () => { await app.toggleCamera(); api.sync(); });
  sep();
  const frames = [['window', 'Full'], ['16:9', '16:9'], ['9:16', '9:16'], ['1:1', '1:1']].map(([v, l]) => btn(l, `Output frame ${l}`, () => set('frame', v)));
  sep();
  btn('🎥 Studio', 'One-click webcam studio: dark blue room, locked camera, voice bounce', () => { app.webcamStudio(); api.sync(); });
  const world = sel([['none', 'No scene'], ['grass', '🌿 Grass field'], ['house', '🏠 Dark oak house'], ['room', '🧱 Minecraft room'], ['studio', '🟦 Studio'], ['gamer', '🎮 Streamer room'], ['import', '🗺 Map']], 'world', 'Block scene');
  world.addEventListener('change', () => { if (world.value === 'room') app.roomLook(); });
  const sky = sel([['day', '☀ Day'], ['sunset', '🌇 Sunset'], ['night', '🌙 Night']], 'sky', 'Sky');
  const clear = btn('◻ Transparent', 'Transparent background (sky hidden), for OBS', () => set('background', s().background === 'transparent' ? 'color' : 'transparent'));
  const green = btn('🟩 Green screen', 'Green screen, full body, no scene: key it out in OBS / your editor', () => {
    const on = s().background !== 'green';
    s().background = on ? 'green' : 'color';
    if (on) { s().world = 'none'; app.setView('full'); }
    set('background', s().background);
  });
  sep();
  const view = sel([['', '📷 View…'], ['head', 'Head'], ['upper', 'Upper body'], ['full', 'Full body'], ['pfp', 'Profile picture']], '_view', 'Camera view');
  view.onchange = () => { if (view.value) app.setView(view.value); view.value = ''; };
  const glowB = btn('🖥 Glow', 'Light your face with the colours of a screen / window (the game, an OBS projector)', async () => { await (app.glow.on ? app.glow.stop() : app.glow.start()); });
  app.glowBar = () => { glowB.textContent = app.glow.on ? '🖥 Glow ⏹' : '🖥 Glow'; };
  const camSel = document.createElement('select'); camSel.title = 'Studio cameras (Numpad 1-9 / Shift+1-9)';
  camSel.onfocus = () => { camSel.innerHTML = ''; camSel.append(new Option('🎥 Camera…', '')); app.settings.cameras.list.forEach((c, i) => camSel.append(new Option(`${i + 1}. ${c.name}`, i)));
    if (app.settings.scene.world === 'import') (app.world.mapCams || []).forEach((c) => camSel.append(new Option(`🗺 ${c.name}`, `map:${c.name}`))); };
  camSel.onchange = () => { const v = camSel.value; if (v.startsWith('map:')) app.setView(v); else if (v !== '') app.director.go(+v); camSel.value = ''; camSel.blur(); };
  camSel.append(new Option('🎥 Camera…', '')); bar.append(camSel);
  btn('⏺ Rec', 'Record (R)', () => app.toggleRecording());
  btn('⚙ Settings', 'Back to the full settings panel', () => set('simple', false));
  const api = {
    sync() {
      const sc = s();
      cam.textContent = app.tracker?.running ? '■ Stop webcam' : '📷 Start webcam';
      frames.forEach((b, i) => b.classList.toggle('on', ['window', '16:9', '9:16', '1:1'][i] === sc.frame));
      world.value = sc.world; sky.value = sc.sky; sky.disabled = sc.world === 'none' || sc.world === 'studio';
      clear.classList.toggle('on', sc.background === 'transparent'); green.classList.toggle('on', sc.background === 'green');
    },
  };
  return api;
}

/** Quick presets on the left, under the mouth meter: desk mode, looks, background, example animations, tracking quality. */
export function buildQuickPanel(app) {
  const el = document.getElementById('quick');
  if (!el) return null;
  const save = () => { app.applyScene(); app.refreshGui(); app.save(); };
  const head = (label, sec) => { const h = Object.assign(document.createElement('div'), { className: 'h', textContent: label }); h.onclick = () => sec.classList.toggle('closed'); return h; };
  const group = (label, buttons, closed = false) => {
    const sec = document.createElement('div'); sec.className = 'sec' + (closed ? ' closed' : '');
    const g = document.createElement('div'); g.className = 'g';
    for (const [text, title, fn, isOn, onHold] of buttons) {
      const b = document.createElement('button'); if (typeof text === 'function') toggles.push([b, () => { const s = text(); if (b.textContent !== s) b.textContent = s; return isOn?.(); }]); else b.textContent = text; b.title = title; b.onclick = () => { fn(); sync(); }; g.append(b);
      if (onHold) b.onpointerdown = () => { onHold(); sync(); };
      if (isOn && typeof text !== 'function') toggles.push([b, isOn]);
    }
    sec.append(head(label, sec), g); el.append(sec);
  };
  const toggles = [], sync = () => toggles.forEach(([b, on]) => b.classList.toggle('on', !!on()));
  const top = Object.assign(document.createElement('div'), { className: 'h', textContent: '▾' });
  top.style.justifyContent = 'flex-start'; top.style.gap = '6px'; top.onclick = () => el.classList.toggle('closed');
  const tab = (label, presets) => { const b = Object.assign(document.createElement('button'), { textContent: label }); b.onclick = (e) => { e.stopPropagation(); el.classList.remove('closed'); el.classList.toggle('mine', presets); sync(); }; toggles.push([b, () => el.classList.contains('mine') === presets]); return b; };
  top.prepend(tab('⚡ Quick', false), tab('💾 My presets', true)); el.append(top);
  { // saved presets tab
    const P = app.presets, box = Object.assign(document.createElement('div'), { className: 'presets' });
    const mk = (text, title, fn, cls = '') => Object.assign(document.createElement('button'), { textContent: text, title, onclick: fn, className: cls });
    const ask = (q, v) => prompt(q, v)?.trim().slice(0, 40);
    P.onChange = () => {
      box.replaceChildren(mk('＋ Save what I have now', 'Saves the scene, camera, lights, pose and look under a name', () => {
        const n = ask('Name this preset:', `Preset ${P.list.length + 1}`);
        if (n && (!P.list.some((x) => x.name === n) || confirm(`Replace "${n}"?`))) P.save(n);
      }, 'wide'));
      for (const { name } of P.list) {
        const row = Object.assign(document.createElement('div'), { className: 'row' });
        row.append(mk(name, 'Switch to this preset', () => P.apply(name), P.current === name ? 'name on' : 'name'), mk('💾', 'Save what I have now into this preset', () => { if (confirm(`Replace "${name}" with what you have now?`)) P.save(name); }),
          mk('✎', 'Rename', () => P.rename(name, ask('New name:', name))), mk('✕', 'Delete', () => { if (confirm(`Delete "${name}"?`)) P.remove(name); }));
        box.append(row);
      }
      if (!P.list.length) box.append(Object.assign(document.createElement('div'), { textContent: 'No presets yet.', className: 'none' }));
    };
    P.onChange(); el.append(box);
  }
  const sc = () => app.settings.scene;
  const dk = () => app.settings.desk, dflip = (k, after) => () => { dk()[k] = !dk()[k]; after?.(); save(); };
  group('🎮 Streamer desk', [
    ['🪑 Sit at the desk', 'Gaming chair, streamer room, webcam-style camera, hands on the keyboard. Click again to go back', () => app.streamDesk(), () => dk().on],
    ['⌨ Follow my keyboard + mouse', 'The hands press roughly where you press and move with your mouse, also inside games. Nothing you type is saved or sent anywhere', dflip('keys', () => app.setKeyHook()), () => dk().keys],
    ['✋ Hand gestures', 'Raise a hand in front of the webcam to use it; otherwise the hands stay on the keyboard', dflip('gestures'), () => dk().gestures],
    ['🖱 Types by itself', 'The hands type and move the mouse on their own while you press nothing', dflip('typing'), () => dk().typing],
    ['💤 Idle when lost', 'Idle animation while the webcam cannot see your face', dflip('autoIdle'), () => dk().autoIdle],
    ['😴 Idle now', 'Idle animation now, ignoring the webcam', dflip('idle'), () => dk().idle],
    ['◀ Monitor left', 'Your main monitor is on the left: look at it, then click', () => app.setMonitor('left'), () => dk().monitor === 'left'],
    ['● Centre', 'Your main monitor is straight ahead: look at it, then click', () => app.setMonitor('center'), () => dk().monitor === 'center'],
    ['▶ Right', 'Your main monitor is on the right: look at it, then click', () => app.setMonitor('right'), () => dk().monitor === 'right'],
    [() => `👀 Eyes: ${dk().eyes}`, 'Look at your screen, or into the camera', () => { dk().eyes = dk().eyes === 'screen' ? 'camera' : 'screen'; save(); }],
  ]);
  group('Desk cameras', Object.entries(DESK_CAMS).map(([id, [label, c]]) => [label, 'Look at the desk from here', () => app.deskCam(id), () => dk().on && app.settings.scene.camera?.pos?.every((v, i) => v === c.pos[i])]));
  for (const [kind, [title, list]] of Object.entries(GEAR)) group(title, Object.entries(list).map(([id, label]) => [label, `${title}: ${label}`, () => { dk().gear[kind] = id; save(); }, () => dk().gear[kind] === id]));
  group('Pose / body', [
    ['🖥 Desk · typing', 'Body locked in place (gentle sway), arms forward like typing, head + face + tracked arms move', () => app.deskMode('typing')],
    ['🖥 Desk · arms fwd', 'Body locked, straight arms angled forward', () => app.deskMode('forward')],
    ['🧍 Desk · arms down', 'Body locked, arms hanging', () => app.deskMode('down')],
    ['🔄 Body turns with me', 'While the body is locked, it still turns and leans with you', () => { const R = app.settings.rig; R.trackBody = R.trackBody === false; save(); }, () => app.settings.rig.trackBody !== false],
    ['🔓 Full tracking', 'Unlock the body: shoulders, arms, legs all tracked', () => app.unlockBody()],
    ['🧘 Steady hands', 'Smoother, calmer tracked hands (a little more lag)', () => { const A = app.settings.arms; A.smoothing = A.smoothing >= 0.75 ? 0.55 : 0.8; save(); }, () => app.settings.arms.smoothing >= 0.75],
  ]);
  // Face: number keys 1-4 / 9 / - toggle a mood (1 = happy = smiling, squinted eyes). Shown here so it is never a mystery.
  const moodChip = document.createElement('button'); moodChip.style.cssText = 'display:none;width:100%;margin:4px 0;background:#5c3b1e;border-color:#a8692c';
  moodChip.title = 'A mood is held on from the Moods folder. Click or press 0 to clear.';
  moodChip.onclick = () => { app.forcedMood = ''; };
  el.append(moodChip);
  group('Camera angles (Alt+1-9)', [...CAM_PRESETS.map(([, label], i) => [`${i + 1} ${label}`, `Alt+${i + 1}`, () => app.cameraPreset(i + 1)]),
    ['0 Free', 'Alt+0: free camera (drag to orbit)', () => app.cameraPreset(0)]]);
  const an = () => app.settings.animation, fc = () => app.settings.face;
  const flip = (o, k) => { o()[k] = !o()[k]; save(); };
  group('Idle animations', [
    ['🧱 Vanilla limbs', 'Arms and legs without joints: they only tilt and turn, like in Minecraft', () => { const m = app.settings.model, on = m.elbows || m.knees; m.elbows = m.knees = !on; app.rebuildModel(); save(); }, () => !app.settings.model.elbows && !app.settings.model.knees],
    ['🙆 Idle actions', 'Scratch head / stretch / check watch when the arms are idle', () => flip(an, 'idleActions'), () => an().idleActions],
    ['👀 Glances', 'Natural eye glances and drift', () => flip(fc, 'idleGlances'), () => fc().idleGlances],
    ['🫁 Breathing', 'Breathing + body sway', () => { const o = an(), on = o.breathing > 0; o.breathing = on ? 0 : 1; o.idleSway = on ? 0 : 1; o.bodySway = on ? 0 : 1; save(); }, () => an().breathing > 0],
    ['✋ Hand moves', 'Small idle hand movements', () => { an().armLife = an().armLife > 0 ? 0 : 1; save(); }, () => an().armLife > 0],
    ['🦵 Weight shift', 'Standing weight shift between legs', () => { an().legIdle = an().legIdle > 0 ? 0 : 1; save(); }, () => an().legIdle > 0],
    ['▶ Scratch', 'Preview: scratch head', () => app.previewIdleAction('scratch')],
    ['▶ Stretch', 'Preview: stretch', () => app.previewIdleAction('stretch')],
    ['▶ Watch', 'Preview: check watch', () => app.previewIdleAction('watch')],
  ]);
  const st = () => app.settings.animation;
  const fa = () => app.settings.face, reEyes = () => { app.avatar.invalidateFaces(); app.save(); };
  group('Eyes', [
    ['👁 Eye contact', 'Pupils keep looking into the camera while your head turns / tilts', () => { fa().eyeContact = fa().eyeContact > 0 ? 0 : 0.8; save(); }, () => fa().eyeContact > 0],
    ['🔒 Locked', 'Always straight into the camera (ignores tracked eye movement)', () => { fa().eyeContact = fa().eyeContact === 1 ? 0.8 : 1; save(); }, () => fa().eyeContact === 1],
    ['👀 Vanilla eyes', 'Eye whites exactly as the skin draws them', () => { Object.assign(fa(), { eyeExtra: 0, pupilSize: 1 }); reEyes(); }, () => (fa().eyeExtra ?? 0) === 0],
    ['✨ Fresh eyes', 'Slightly bigger: half a pixel of white on top, pupils exactly the skin size', () => { Object.assign(fa(), { eyeExtra: 0.5, pupilSize: 1 }); reEyes(); }, () => fa().eyeExtra === 0.5],
    ['😳 Big eyes', 'One pixel of white on top, pupils exactly the skin size', () => { Object.assign(fa(), { eyeExtra: 1, pupilSize: 1 }); reEyes(); }, () => fa().eyeExtra === 1],
    ['🎯 Gaze centre (G)', 'Look at the lens (or your screen, if that is where you look while streaming) and click: that spot becomes eye contact', () => app.calibrateGaze()],
    ['⏱ 3 s', 'Gaze centre averaged over 3 s (also what G uses from now on)', () => { app.settings.tracking.gazeCalSeconds = 3; save(); app.calibrateGaze(3); }, () => (app.settings.tracking.gazeCalSeconds ?? 1) === 3],
    ['⏱ 5 s', 'Gaze centre averaged over 5 s (also what G uses from now on)', () => { app.settings.tracking.gazeCalSeconds = 5; save(); app.calibrateGaze(5); }, () => (app.settings.tracking.gazeCalSeconds ?? 1) === 5],
    ['⏱ 10 s', 'Gaze centre averaged over 10 s (also what G uses from now on)', () => { app.settings.tracking.gazeCalSeconds = 10; save(); app.calibrateGaze(10); }, () => (app.settings.tracking.gazeCalSeconds ?? 1) === 10],
    ['🎭 Expressive', 'Eyes open taller when you look up, raise your brows or make a big expression; top lid drops a little when you look down', () => { fa().gazeHeight = (fa().gazeHeight ?? 1) > 0 ? 0 : 1; save(); }, () => (fa().gazeHeight ?? 1) > 0],
    ['● Pupils normal', 'Pupils as drawn on the skin', () => { fa().pupilSize = 1; reEyes(); }, () => fa().pupilSize === 1],
    ['• Small', 'Smaller pupils (more white around: reads as looking at you)', () => { fa().pupilSize = 0.75; reEyes(); }, () => fa().pupilSize === 0.75],
    ['· Tiny', 'Tiny pupils', () => { fa().pupilSize = 0.55; reEyes(); }, () => fa().pupilSize === 0.55],
  ]);
  group('Animation style', [
    ['〰 Smooth', 'Pose updates every frame', () => { st().stepping = 'smooth'; save(); }, () => st().stepping === 'smooth'],
    ['🎞 On twos', 'Hand-animated look: 12 poses per second (Spider-Verse style)', () => { st().stepping = 'twos'; save(); }, () => st().stepping === 'twos'],
    ['⚡ Auto', 'Twos, switching to ones for fast moves', () => { st().stepping = 'auto'; save(); }, () => st().stepping === 'auto'],
  ]);
  const talk = (b, sc, ti) => { Object.assign(st(), { talkBob: b, talkScale: sc, talkTilt: ti }); save(); };
  group('Talking (mic)', [
    ['🤫 Off', 'Head stays still while you talk', () => talk(0, 0, 0), () => st().talkTilt === 0 && st().talkScale === 0],
    ['🙂 Subtle', 'Small tilt, 2% head swell', () => talk(0.6, 0.02, 0.6), () => st().talkScale === 0.02 && st().talkTilt === 0.6],
    ['😄 Normal', 'Tilt per phrase, 3% swell, light bob', () => talk(1, 0.03, 1), () => st().talkScale === 0.03 && st().talkTilt === 1],
    ['🤩 Lively', 'Bigger tilts, 5% swell, more bob', () => talk(1.5, 0.05, 1.5), () => st().talkScale === 0.05 && st().talkTilt === 1.5],
  ]);
  group('Custom idle', [
    ['⏺ Record idle', 'Record 10 s of yourself (3 s countdown). It loops whenever the webcam is off or loses your face', () => app.recordIdle(10)],
    ['💤 Idle on / off', 'Use your recorded idle when tracking is idle', () => app.toggleIdle(), () => app.settings.rig.idle],
    ['👁 Preview', 'Play the idle now even while you are tracked (click again to stop)', () => { const R = app.settings.rig; R.idleAlways = !R.idleAlways; if (R.idleAlways && !R.idle) app.toggleIdle(true); app.toast(R.idleAlways ? 'Idle preview on' : 'Idle preview off'); }, () => app.settings.rig.idleAlways],
  ]);
  const recS = () => app.settings.record, shape = (f) => { sc().frame = f; save(); };
  group('Recording', [
    ['⏺ Record / stop', 'Start or stop recording (R)', () => app.toggleRecording(), () => app.recorder.active],
    ...[['window', '🖥 Window'], ['16:9', '▭ 16:9'], ['9:16', '▯ 9:16'], ['1:1', '◻ Square']].map(([f, l]) => [l, 'Shape of the picture (also the recording)', () => shape(f), () => sc().frame === f]),
    ...['720p', '1080p', '1440p'].map((r) => [r, 'Recording size', () => { recS().res = r; save(); }, () => recS().res === r]),
    [() => `🗜 Quality: ${recS().quality}`, 'High, medium or small file', () => { const o = ['high', 'medium', 'small']; recS().quality = o[(o.indexOf(recS().quality) + 1) % 3]; save(); }],
    [() => `💬 Fit Discord (${recS().discordMB} MB)`, 'Shrinks every recording so it can be uploaded to Discord (limit: Record folder)', () => { recS().discord = !recS().discord; save(); }, () => recS().discord],
  ]);
  const emo = () => app.settings.emotes, isNose = (id) => id === 'nose';
  group('Faces (hold the keys or button)', Object.entries(FACES).map(([id, label]) => [() => `${label} · ${comboText(emo().keys[id])}`, 'Shown while you hold these keys (or this button)', () => {},
    () => (isNose(id) ? app.mouseNose || app.heldFace?.nose || app.noseOn : [app.mouseFace, app.heldFace?.mood, app.forcedMood].includes(id)), () => { if (isNose(id)) app.mouseNose = true; else app.mouseFace = id; }]));
  window.addEventListener('pointerup', () => { app.mouseFace = ''; app.mouseNose = false; });
  group('⌨ Set face keys (click, then press your keys)', [...Object.entries(FACES).map(([id, label]) => [() => (app.keyRec?.id === id ? `${label}: press keys…` : `${label}: ${comboText(emo().keys[id])}`), 'Click, press your keys together, let go. Esc cancels, Backspace removes the keys.',
    () => { document.activeElement?.blur(); app.startKeys(id); }, () => app.keyRec?.id === id]),
    [() => (emo().faceHold === false ? '👆 Mode: tap on / off' : '✊ Mode: hold'), 'Hold: the face shows while you hold the keys. Tap: press once to show it, again to hide it.', () => { emo().faceHold = emo().faceHold === false; app.forcedMood = ''; app.noseOn = false; save(); }],
    ['↩ Reset keys', 'Back to F + number', () => { emo().keys = DEFAULTS().emotes.keys; save(); }]], true);
  group('Physics', [
    ['🐻 Ears', 'Ears bounce and flop when your head moves', () => { const m = app.settings.model; m.ears3d = !m.ears3d; app.rebuildModel(); save(); }, () => app.settings.model.ears3d],
    ['🧵 Hoodie strings', '3D hoodie strings that hang and swing with gravity', () => { const m = app.settings.model; m.ropes3d = !m.ropes3d; app.rebuildModel(); save(); }, () => app.settings.model.ropes3d],
    [() => `👃 Nose talk: ${{ speech: 'voice', lift: 'soft', off: 'off' }[app.settings.model.noseTalk] || 'voice'}`, 'How the nose moves while you talk: with your voice, a soft lift, or off', () => { const m = app.settings.model, o = ['speech', 'lift', 'off']; m.noseTalk = o[(o.indexOf(m.noseTalk) + 1) % 3]; app.save(); }, () => app.settings.model.noseTalk !== 'off'],
    ['👃 3D nose', '3D nose that can move', () => { const m = app.settings.model; m.nose3d = !m.nose3d; app.rebuildModel(); save(); }, () => app.settings.model.nose3d],
    ['🤝 Touch', 'Hands really reach your chest, the other arm and each other', () => { const A = app.settings.arms; A.touch = A.touch === false; save(); }, () => app.settings.arms.touch !== false],
    ['✋ Palm turn', 'Turning your palm turns the forearm and hand', () => { const A = app.settings.arms; A.handTwist = !A.handTwist; save(); }, () => app.settings.arms.handTwist],
  ]);
  group('Background', [
    ['◻ Transparent', 'No scene, transparent background (for OBS)', () => { Object.assign(sc(), { world: 'none', background: 'transparent' }); save(); }, () => sc().world === 'none' && sc().background === 'transparent'],
    ['⬛ Clean colour', 'No scene, plain colour background (pick the colour below)', () => { Object.assign(sc(), { world: 'none', background: 'color' }); save(); }, () => sc().world === 'none' && sc().background === 'color'],
    ['🟩 Green', 'Green screen', () => { Object.assign(sc(), { world: 'none', background: 'green' }); save(); }, () => sc().world === 'none' && sc().background === 'green'],
    ['🌿 Grass', 'Grass field block scene', () => { Object.assign(sc(), { world: 'grass', background: 'color' }); save(); }, () => sc().world === 'grass'],
    ['🧱 Room', 'Minecraft room (lighting unchanged; Lighting → room look for its own lights)', () => { Object.assign(sc(), { world: 'room', background: 'color' }); save(); }, () => sc().world === 'room'],
    ['🟦 Studio', 'Dark blue studio', () => { Object.assign(sc(), { world: 'studio', background: 'color' }); save(); }, () => sc().world === 'studio'],
  ]);
  { // clean colour picker (also used behind the character when there is no scene)
    const row = document.createElement('div'); row.className = 'g'; row.style.marginTop = '4px';
    const pick = Object.assign(document.createElement('input'), { type: 'color', title: 'Clean background colour' });
    pick.style.cssText = 'width:100%;height:22px;border:1px solid #3a4152;border-radius:4px;background:#232838;cursor:pointer';
    pick.value = sc().bgColor || '#1d2230';
    pick.oninput = () => { Object.assign(sc(), { bgColor: pick.value, world: 'none', background: 'color' }); save(); sync(); };
    row.append(pick); el.lastChild.append(row);
  }
  group('', [['🎨 Steady colours', 'Keep the character colours the same in every scene (less scene bounce light)', () => { sc().steadyColors = sc().steadyColors === false; save(); }, () => sc().steadyColors !== false]]);
  group('Lighting', [
    ['📸 Thumbnail', 'Punchy rim-lit thumbnail look', () => app.renderLookPreset('thumb')],
    ['💡 Studio', 'Front key + fill', () => app.renderLookPreset('studio')],
    ['🌅 Sunset', 'Backlit sunset', () => app.renderLookPreset('sunset')],
    ['🎬 Default', 'Default render look', () => app.renderLookPreset()],
  ]);
  group('Example animations', [
    ['👋 Hello', 'Wave, excited, thumbs up', () => app.playDemo('hello')],
    ['🗣 Explain', 'Explaining gestures', () => app.playDemo('explain')],
    ['😂 Reactions', 'Surprised, laugh, facepalm, shrug', () => app.playDemo('react')],
    ['🚶 Walk', 'Walk around the canvas and back', () => app.playDemo('walk')],
    ['🎬 Camera tour', 'Moving follow cameras + poses', () => app.playDemo('tour')],
    ['⏹ Stop', 'Back to tracking', () => app.motion.stop()],
  ]);
  group('Tracking quality', [
    ['⚡ Fast', 'Lite body model, low latency', () => { app.settings.arms.quality = 'lite'; app.settings.tracking.smoothing = 0.6; save(); app.applyArms(); }],
    ['🎯 Accurate', 'Full body model, steadier', () => { app.settings.arms.quality = 'full'; app.settings.tracking.smoothing = 0.75; save(); app.applyArms(); }],
    ['🏆 Best (heavy)', 'Heavy model: most accurate, slowest (good for videos)', () => { app.settings.arms.quality = 'heavy'; save(); app.applyArms(); }],
  ], true);
  // sit right under the mouth meter when it is showing
  const mic = document.getElementById('mic');
  setInterval(() => {
    const r = mic.offsetParent ? mic.getBoundingClientRect() : null; el.style.top = (r ? r.bottom + 6 : 48) + 'px';
    const m = app.forcedMood; moodChip.style.display = m ? '' : 'none'; if (m) moodChip.textContent = `😶 Mood forced: ${m} ✕ clear`;
    sync();
  }, 500);
  return el;
}

/** A search box at the top: shows only settings (or whole sections) whose name matches, with their sections open. */
function addSearch(gui) {
  const box = document.createElement('input');
  box.type = 'search'; box.className = 'gui-search'; box.placeholder = 'Search settings…';
  box.setAttribute('aria-label', 'Search settings');
  gui.$children.prepend(box);
  let wasOpen = null;   // which sections were open before searching, to put back when the box is cleared
  // hit: this folder's title (or a parent's) matched, so everything inside shows.
  const filter = (folder, q, hit) => {
    let any = false;
    for (const f of folder.folders) {
      const self = hit || f._title.toLowerCase().includes(q), v = filter(f, q, self) || self;
      f.show(v); f.open(v); any ||= v;
    }
    for (const c of folder.controllers) { const v = hit || c._name.toLowerCase().includes(q); c.show(v); any ||= v; }
    return any;
  };
  box.addEventListener('input', () => {
    const q = box.value.trim().toLowerCase();
    if (q) { wasOpen ||= new Map(gui.foldersRecursive().map((f) => [f, !f._closed])); filter(gui, q, false); return; }
    for (const c of gui.controllersRecursive()) c.show();
    for (const f of gui.foldersRecursive()) f.show().open(wasOpen?.get(f) ?? false);
    wasOpen = null;
  });
}
