// Synthetic-landmark check of the leg, sitting and room-scale filters: node tests/body.test.mjs
import { readFileSync, writeFileSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { join } from 'node:path';
// The package is CommonJS and tracking.js pulls in the browser-only MediaPipe bundle: copy the modules into a
// throwaway ES-module folder inside the repo (so `three` resolves) with the MediaPipe import stubbed.
const repo = fileURLToPath(new URL('../', import.meta.url));
const tmp = mkdtempSync(join(repo, 'tests', '.tmp-'));
writeFileSync(join(tmp, 'package.json'), '{"type":"module"}');
writeFileSync(join(tmp, 'mp.js'), 'export const FaceLandmarker = {}, PoseLandmarker = {}, FilesetResolver = {};');
for (const f of ['arms.js', 'legs.js', 'settings.js', 'joints.js', 'desk.js', 'poses.js', 'facerig.js']) copyFileSync(join(repo, 'src', f), join(tmp, f));
writeFileSync(join(tmp, 'tracking.js'), readFileSync(join(repo, 'src', 'tracking.js'), 'utf8').replace('@mediapipe/tasks-vision', './mp.js'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const { ArmFilter, BodyFilter, flatTurn } = await import(pathToFileURL(join(tmp, 'arms.js')).href);
const { LegFilter } = await import(pathToFileURL(join(tmp, 'legs.js')).href);
const { DEFAULTS } = await import(pathToFileURL(join(tmp, 'settings.js')).href);
const assert = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, e, m) => assert(Math.abs(a - b) <= e, `${m}: ${a} vs ${b}`);

// A subject facing the camera, image x grows to the subject's left. cx/width place the body in the image; thigh/shin are
// direction vectors (subject space, +z towards the camera, +y up; converted to MediaPipe's y-down, z-away world here) for the subject's LEFT leg; right leg mirrors x.
function frame({ cx = 0.5, sw = 0.2, legs = true, thigh = [0, -1, 0], shin = [0, -1, 0], vis = 0.95 } = {}) {
  const img = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0 }));
  const wld = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  const set = (i, x, y, wx, wy, wz, v = 0.95) => { img[i] = { x, y, z: 0, visibility: v }; wld[i] = { x: wx, y: wy, z: wz, visibility: v }; };
  const hw = sw * 0.6;
  set(11, cx + sw / 2, 0.3, 0.19, -0.5, 0); set(12, cx - sw / 2, 0.3, -0.19, -0.5, 0);
  for (const i of [0, 2, 5]) set(i, cx, 0.15, 0, -0.65, 0.05);   // face (nose, eyes) in view
  set(23, cx + hw / 2, 0.6, 0.1, 0, 0, legs ? 0.95 : 0.1); set(24, cx - hw / 2, 0.6, -0.1, 0, 0, legs ? 0.95 : 0.1);
  const n = (v) => { const l = Math.hypot(...v); return v.map((c) => (c / l) * 0.4); };
  const t = n(thigh), s = n(shin);
  for (const [sg, h, k, a] of [[1, 23, 25, 27], [-1, 24, 26, 28]]) {
    const H = wld[h], v = legs ? vis : 0.1;
    set(k, img[h].x, 0.8, H.x + t[0] * sg, H.y - t[1], H.z - t[2], v);
    set(a, img[h].x, 0.95, H.x + (t[0] + s[0]) * sg, H.y - t[1] - s[1], H.z - t[2] - s[2], v);
  }
  return { img, wld };
}
const S = DEFAULTS(); S.tracking.mirror = false; S.space.enabled = true; Object.assign(S.body, { roll: 1, lean: 1, forward: 0.8, maxTilt: 30 });
const run = (f, frm, n = 60, dt = 1 / 30) => { let o; for (let i = 0; i < n; i++) { const { img, wld } = frm(i); o = f.update(img, wld, S, dt); } return o; };

// 1. Desk webcam: legs not visible -> weight stays 0, no sit.
let L = new LegFilter(), o = run(L, () => frame({ legs: false }));
assert(o.left.w === 0 && o.right.w === 0 && o.sit === 0, 'hidden legs leave the idle legs alone');

// 2. Standing straight: tracked, no swing, straight knees, no sit.
L = new LegFilter(); o = run(L, () => frame());
assert(o.left.w > 0.99 && o.right.w > 0.99, 'visible legs get full weight');
near(o.left.rx, 0, 0.05, 'standing swing'); near(o.left.knee, 0, 0.05, 'standing knee'); assert(o.sit < 0.01, 'standing is not sitting');

// 3. Left thigh forward 45 degrees, shin straight down: swing = -45 deg, knee = 45 deg. Side mapping + sign convention.
const s45 = Math.SQRT1_2;
L = new LegFilter(); o = run(L, () => frame({ thigh: [0, -s45, s45], shin: [0, -1, 0] }));
near(o.left.rx, -Math.PI / 4, 0.05, 'thigh forward swing'); near(o.left.knee, Math.PI / 4, 0.05, 'knee bend');
// Thigh out to the subject's left (+x): splay positive on the avatar's left leg; mirrored, it is the avatar's right leg (negative).
L = new LegFilter(); o = run(L, () => frame({ thigh: [s45, -s45, 0] }));
near(o.left.rz, Math.PI / 4, 0.05, 'left splay out'); near(o.right.rz, -Math.PI / 4, 0.05, 'right splay out (mirrored from subject left)');
S.tracking.mirror = true; L = new LegFilter(); o = run(L, () => frame({ thigh: [s45, -s45, 0] }));
near(o.right.rz, -Math.PI / 4, 0.05, 'mirror: subject left = avatar right'); S.tracking.mirror = false;

// 4. Sitting: thighs horizontal, shins down -> sit eases to 1 and the pose is thighs forward / shins down.
L = new LegFilter(); o = run(L, () => frame({ thigh: [0, 0, 1], shin: [0, -1, 0] }), 90);
assert(o.sit > 0.95, `sit eases in (${o.sit})`); near(o.left.rx, -Math.PI / 2, 0.45, 'sit swing'); near(o.left.rx + o.left.knee, 0, 0.05, 'sit shin vertical');
// ... and eases back out when standing up.
o = run(L, () => frame(), 90); assert(o.sit < 0.02, 'sit eases out');

// 5. Dropout: hold, then fade to idle.
L = new LegFilter(); run(L, () => frame({ thigh: [0, -s45, s45] }));
o = run(L, () => frame({ legs: false }), 15); assert(o.left.w > 0.9 && Math.abs(o.left.rx + Math.PI / 4) < 0.1, 'brief dropout holds the pose');
o = run(L, () => frame({ legs: false }), 120); assert(o.left.w < 0.02, 'long dropout fades to the idle legs');
S.legs.track = false; L = new LegFilter(); o = run(L, () => frame()); assert(o.left.w === 0, 'legs.track off'); S.legs.track = true;

// 6. Room scale: calibrated origin, shoulder-only (hips hidden) and hips.
const neutral = (img) => ({ ...S.tracking.neutral, shoulderX: (img[11].x + img[12].x) / 2, shW: Math.hypot(img[11].x - img[12].x, img[11].y - img[12].y), hipX: 0.5, hipW: 0 });
const B = new BodyFilter(), f0 = frame({ legs: false });
S.tracking.neutral = neutral(f0.img);
const place = (frm, n = 90) => { let r; for (let i = 0; i < n; i++) { const { img, wld } = frm(); r = B.update(img, wld, S, 1 / 30); } return r; };
let r = place(() => frame({ legs: false }));
near(r.spaceX, 0, 0.05, 'at the origin: no x'); near(r.spaceZ, 0, 0.05, 'at the origin: no z');
r = place(() => frame({ legs: false, cx: 0.5 + 0.1 }));   // moved 0.1 image widths to the subject's left (image right)
assert(r.spaceX > 1, `moving left moves the avatar left (+x) (${r.spaceX})`);
r = place(() => frame({ legs: false, cx: 0.5 - 0.1 })); assert(r.spaceX < -1, 'moving right moves the avatar -x');
r = place(() => frame({ legs: false, sw: 0.3 })); assert(r.spaceZ > 2, `closer to the camera = +z (${r.spaceZ})`);
r = place(() => frame({ legs: false, sw: 0.14 })); assert(r.spaceZ < -2, 'further = -z');
S.space.maxDistance = 0.5; r = place(() => frame({ legs: false, cx: 0.9 })); near(Math.hypot(r.spaceX, r.spaceZ), 8, 0.2, 'clamped to maxDistance blocks'); S.space.maxDistance = 3;
S.space.scale = 2; r = place(() => frame({ legs: false, cx: 0.55 })); const x2 = r.spaceX; S.space.scale = 1; r = place(() => frame({ legs: false, cx: 0.55 })); near(x2, 2 * r.spaceX, 0.2, 'scale doubles the offset'); 
S.space.enabled = false; r = place(() => frame({ legs: false, cx: 0.9 })); assert(r.spaceX === 0 && r.spaceZ === 0, 'disabled = no movement'); S.space.enabled = true;
// Uncalibrated: the first frame becomes the origin.
S.tracking.neutral = DEFAULTS().tracking.neutral; const B2 = new BodyFilter();
for (let i = 0; i < 60; i++) { const { img, wld } = frame({ legs: false, cx: 0.7 }); r = B2.update(img, wld, S, 1 / 30); }
near(r.spaceX, 0, 0.05, 'uncalibrated: first spot is the origin');
// 7. Turned body (whole subject rotated about the vertical): straight legs read as yawed legs, not splayed; leg yaw follows the torso yaw.
const turn = (fr, a) => { for (const p of fr.wld) { const x = p.x, z = p.z; p.x = x * Math.cos(a) + z * Math.sin(a); p.z = -x * Math.sin(a) + z * Math.cos(a); } return fr; };
L = new LegFilter(); o = run(L, () => turn(frame({ thigh: [0, -s45, s45] }), 0.5));
near(o.left.rz, 0, 0.05, 'turned: no false splay'); near(o.left.rx, -Math.PI / 4, 0.05, 'turned: swing still measured in the pelvis frame');
near(Math.abs(o.left.ry), 0.5, 0.05, 'turned: leg yaw = pelvis turn');
const BT = new BodyFilter(); S.tracking.neutral = DEFAULTS().tracking.neutral; let bt;
for (let i = 0; i < 90; i++) { const { img, wld } = turn(frame(), 0.5); bt = BT.update(img, wld, S, 1 / 30); }
assert(Math.sign(bt.yaw) === Math.sign(o.left.ry) && Math.abs(bt.yaw) > 0.3, `leg yaw turns with the torso (${bt.yaw} / ${o.left.ry})`);

// 8. Bone-length gate: one frame with a 60% too long, wrong-way thigh is ignored.
L = new LegFilter(); run(L, () => frame({ thigh: [0, -s45, s45] }));
o = run(L, () => { const fr = frame({ thigh: [0, -s45, -s45] }); fr.wld[25].y += 0.25; return fr; }, 1);
near(o.left.rx, -Math.PI / 4, 0.02, 'implausible bone length is rejected'); assert(o.left.w > 0.9, 'gated frame keeps the leg');

// 9. Lean from the spine: shoulders shifted sideways over the hips (in world space) = lean, no image offset needed.
const BL = new BodyFilter(); S.tracking.neutral = DEFAULTS().tracking.neutral; let bl;
for (let i = 0; i < 90; i++) { const fr = frame(); fr.wld[11].x += 0.1; fr.wld[12].x += 0.1; bl = BL.update(fr.img, fr.wld, S, 1 / 30); }
near(bl.lean, -Math.atan2(0.1, 0.5), 0.03, 'spine tilt lean (shoulders to the subject left = avatar left, negative lean)');
// 10. Turning away: shoulders seen, nose / eyes not -> the body spins round (pi), and back again when the face returns.
const BS = new BodyFilter(); S.tracking.neutral = DEFAULTS().tracking.neutral; let bs;
const facing = (faceVis) => { const fr = frame(); for (const i of [0, 2, 5]) fr.img[i] = { x: 0.5, y: 0.2, z: 0, visibility: faceVis }; return fr; };
for (let i = 0; i < 60; i++) { const fr = facing(0.95); bs = BS.update(fr.img, fr.wld, S, 1 / 30); }
near(bs.spin, 0, 0.01, 'facing the camera: no spin');
for (let i = 0; i < 120; i++) { const fr = facing(0.05); bs = BS.update(fr.img, fr.wld, S, 1 / 30); }
near(Math.abs(bs.spin), Math.PI, 0.05, 'back to the camera: spun round');
for (let i = 0; i < 120; i++) { const fr = facing(0.95); bs = BS.update(fr.img, fr.wld, S, 1 / 30); }
near(bs.spin, 0, 0.05, 'face back: spun back');
// a head cropped out of the picture (nose above the frame) is not a turned back
const BC = new BodyFilter(); let bc;
for (let i = 0; i < 120; i++) { const fr = facing(0.05); for (const j of [0, 2, 5]) fr.img[j].y = -0.2; bc = BC.update(fr.img, fr.wld, S, 1 / 30); }
near(bc.spin, 0, 0.01, 'head out of frame: no spin');
// Palm turn: with the elbow bent, turning the hand twists the forearm (and never past a wrist's range); off = no twist.
{
  const run = (knuckles, on = true) => {
    const st = DEFAULTS(), f = new ArmFilter(); st.model.elbows = true; st.arms.handTwist = on; st.tracking.mirror = false;
    let out;
    for (let k = 0; k < 40; k++) {
      const { img, wld } = (() => { const img = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 })), wld = img.map(() => ({ x: 0, y: 0, z: 0 })); return { img, wld }; })();
      const set = (i, x, y, z) => { wld[i] = { x, y, z }; };
      set(11, 0.19, -0.5, 0); set(13, 0.19, -0.22, 0); set(15, 0.19, -0.22, -0.25);   // upper arm down, forearm at the camera
      set(19, 0.19 + knuckles[0] * 0.03, -0.22 + knuckles[1] * 0.03, -0.3); set(17, 0.19 - knuckles[0] * 0.03, -0.22 - knuckles[1] * 0.03, -0.3);
      img[0] = { x: 0.5, y: 0.05, z: 0, visibility: 0.95 }; img[11] = { x: 0.6, y: 0.3, z: 0, visibility: 0.95 }; img[13] = img[15] = img[17] = img[19] = { x: 0.6, y: 0.6, z: 0, visibility: 0.95 };
      out = f.update(img, wld, st, 1 / 30).left;
    }
    return out.qe.clone();
  };
  const deg = (a, b) => a.angleTo(b) * 180 / Math.PI, up = run([0, -1]), side = run([1, 0]), down = run([0, 1]);
  near(deg(up, side), 90, 8, 'palm turned a quarter twists the forearm a quarter');
  assert(deg(run([0, -1], false), run([1, 0], false)) < 1, 'palm turn off: no twist');
  near(flatTurn(0.26, 0.9), 0, 0.1, 'a small hand turn stays flat'); near(flatTurn(Math.PI / 2, 0.9), Math.PI / 2, 1e-6, 'a quarter turn stays a quarter');
  for (let x = -1.5; x < 1.5; x += 0.01) assert(flatTurn(x + 0.01, 1) >= flatTurn(x, 1) - 1e-9, 'never turns backwards');
  assert(deg(up, down) < 130, 'palm turn stays in range');
}
// Touch: hands on the chest, fingertips together, and hands out to the sides / towards the camera.
{
  const run = (hands, mirror = false) => {
    const st = DEFAULTS(), f = new ArmFilter(); st.model.elbows = true; st.tracking.mirror = mirror;
    for (let k = 0; k < 60; k++) {
      const img = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 })), wld = img.map(() => ({ x: 0, y: 0, z: 0 }));
      img[0] = { x: 0.5, y: 0.05, z: 0, visibility: 0.95 };
      for (const [side, sg, sh, el, wr, pk, ix] of [['left', 1, 11, 13, 15, 17, 19], ['right', -1, 12, 14, 16, 18, 20]]) {
        const [x, y, z] = hands[side];   // subject space: x to the subject's left, y up from the shoulders, z towards the camera
        wld[sh] = { x: sg * 0.17, y: -0.45, z: 0 }; wld[el] = { x: sg * 0.27, y: -0.2, z: -0.08 }; wld[wr] = { x, y: -0.45 - y, z: -z };
        wld[ix] = { x: x - sg * 0.05, y: -0.45 - y, z: -z }; wld[pk] = { x, y: -0.43 - y, z: -z };
      }
      f.update(img, wld, st, 1 / 30);
    }
    return f.touch;
  };
  const side = { left: [0.3, -0.5, 0.02], right: [-0.3, -0.5, 0.02] };
  const rest = run(side); assert(!(rest.left?.w > 0.05) && !(rest.right?.w > 0.05), 'hanging arms touch nothing');
  const chest = run({ ...side, left: [0.05, -0.18, 0.16] }).left;
  assert(chest?.w > 0.9, 'hand on the chest: ' + JSON.stringify(chest)); near(chest.x, 0.3, 2, 'chest x'); assert(chest.z > 4 && chest.z < 5.5 && chest.y > 4 && chest.y < 9, 'on the chest surface');
  const tips = run({ left: [0.07, -0.15, 0.3], right: [-0.07, -0.15, 0.3] });
  assert(tips.left.w > 0.9 && tips.left.tip > 0.9 && Math.abs(tips.left.x - tips.right.x) < 0.5, 'fingertips meet');
  const out = run({ left: [0.6, 0, 0.05], right: [0, -0.1, 0.55] }); assert(!(out.left?.w > 0.05) && !(out.right?.w > 0.1), 'arm out / hand at the camera: no touch');
  const cross = run({ left: [-0.17, -0.2, 0.16], right: [0.17, -0.2, 0.22] }); assert(cross.left.w > 0.8 && cross.right.z - cross.left.z > 2, 'crossed arms: one on top');
}
// Joints: at any bend up to a right angle both halves of the limb meet exactly, whatever the direction; straight = untouched.
{
  const { jointVertex, jointBend, UPPER, LOWER, ROW } = await import(pathToFileURL(join(tmp, 'joints.js')).href), { Quaternion, Vector3 } = await import('three');
  const spin = (a, x, y, z) => new Quaternion().setFromAxisAngle(new Vector3(x, y, z), a), o = {};
  for (const ang of [0.3, 0.8, 1.5]) for (const q of [spin(-ang, 1, 0, 0), spin(ang, 1, 0, 0), spin(ang, 0, 0, 1), spin(-ang, 1, 0, 0).multiply(spin(1.2, 0, 1, 0))]) for (const [x, z] of [[2, 2], [-2, 2], [1.5, -2]]) {
    const b = jointBend(q), up = new Vector3().copy(jointVertex({ x, y: 0, z }, UPPER, b, o)), low = new Vector3().copy(jointVertex({ x, y: 0, z }, ROW, b, o)).applyQuaternion(q);
    near(up.distanceTo(low), 0, 1e-6, 'joint halves meet');
  }
  const p = jointVertex({ x: 1, y: -2, z: 2 }, LOWER, jointBend(new Quaternion()), o); near(p.y, -2, 1e-9, 'straight limb untouched');
}
// Streamer desk: keys pull the right hand, an unseen arm never leaves the desk, a raised one does.
{
  const { Desk, keySpot } = await import(pathToFileURL(join(tmp, 'desk.js')).href), { Quaternion } = await import('three');
  const D = { on: true, gestures: true, typing: false, autoIdle: true, monitor: 'left', eyes: 'screen' }, up = { q: new Quaternion(-0.7, 0, 0, 0.71), qe: new Quaternion(-0.7, 0, 0, 0.71), w: 1 };
  const run = (arm, lost, n = 90) => { const d = new Desk(); let p; for (let i = 0; i < n; i++) { p = { headYaw: 0, headPitch: 0, headRoll: 0, lean: 0, arms: { left: arm } }; d.key(keySpot('KeyP').x, 1, true); d.apply(p, 1 / 60, { D, mirror: false, lost }); } return p; };
  const held = run({ ...up, seen: true }, false), unseen = run({ ...up, seen: false }, false), away = run({ ...up, seen: true }, true);
  near(held.touch.left.w, 0, 0.1, 'raised hand takes over'); near(unseen.touch.left.w, 1, 0.01, 'unseen hand stays'); near(away.touch.left.w, 1, 0.05, 'idle when lost');
  near(held.touch.right.x, 6.5 - 13 * keySpot('KeyP').x, 0.2, 'right hand on P'); near(held.headYaw, 0.45, 0.03, 'looks at the left monitor');
}
console.log('body ok');
{   // vanilla arms (no joints): point where told, and stay level when reaching forward
  const { flatArm } = await import(pathToFileURL(join(tmp, 'arms.js')).href), T = await import('three');
  for (const [x, y, z] of [[0, -1, 0], [0.4, -0.3, 0.9], [-0.5, 0.2, 0.8], [0.9, 0.1, 0.1], [0.2, 0.9, 0.3]]) {
    const f = new T.Vector3(x, y, z).normalize(), q = flatArm(f, new T.Quaternion());
    assert(new T.Vector3(0, -1, 0).applyQuaternion(q).distanceTo(f) < 1e-4, `flat arm points along ${[x, y, z]}`);
    if (z > 0.6) assert(Math.abs(new T.Vector3(1, 0, 0).applyQuaternion(q).y) < 1e-4, `flat arm level at ${[x, y, z]}`);
  }
  console.log('flat arms ok');
}

// Trailer-style raise: a hand up by the face leans the block arm out from the head; a hanging arm is untouched.
{
  const { leanOut } = await import(pathToFileURL(join(tmp, 'arms.js')).href), THREE = await import('three');
  const up = leanOut(new THREE.Vector3(-0.1, 1, 0.1).normalize(), 1, 32);   // avatar left arm (+x), hand slightly inward by the face
  if (!(up.x > 0.35)) throw new Error(`raised left arm should lean out (+x), got x ${up.x.toFixed(2)}`);
  const upR = leanOut(new THREE.Vector3(0.1, 1, 0.1).normalize(), -1, 32);
  if (!(upR.x < -0.35)) throw new Error(`raised right arm should lean out (-x), got x ${upR.x.toFixed(2)}`);
  const hang = new THREE.Vector3(0.1, -1, 0).normalize(), h0 = hang.clone();
  if (leanOut(hang, 1, 32).distanceTo(h0) > 1e-9) throw new Error('hanging arm must not move');
  console.log('lean out ok');
}
