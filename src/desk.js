// Streamer desk: the character sits in the gaming chair, hands on the keyboard and mouse, looking at a monitor.
// Real tracking still drives the head, face and body; a raised hand (a gesture) takes that arm over while you hold it up.
import * as THREE from 'three';

// Keyboard rows, number row first. x runs 0 (left end) to 1, row 0..4.
const ROWS = [
  ['Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal', 'Backspace'],
  ['Tab', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight', 'Backslash'],
  ['CapsLock', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote', 'Enter'],
  ['ShiftLeft', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash', 'ShiftRight'],
  ['ControlLeft', 'MetaLeft', 'AltLeft', 'Space', 'Space', 'Space', 'AltRight', 'ControlRight'],
];
/** Where a key sits: { x, row }, or null. */
export function keySpot(code) {
  if (code === 'Space') return { x: 0.36, row: 4 };   // left thumb
  for (let row = 0; row < ROWS.length; row++) { const i = ROWS[row].indexOf(code); if (i >= 0) return { x: (i + 0.5) / ROWS[row].length, row }; }
  return null;
}

// Desk layout in skin pixels (matches models/desk.glb). The character faces +Z; its left hand is at +X.
const KB = { w: 13, z0: 11, dz: 1.05 }, HAND_Y = 18.2, HOME = { left: [6.2, HAND_Y, 9.6], right: [-9.6, HAND_Y, 9] };
const keyPos = (x, row) => [KB.w / 2 - KB.w * x, HAND_Y, KB.z0 - row * KB.dz];
const lerp = (a, b, u) => a + (b - a) * u;
const X = new THREE.Vector3(1, 0, 0);
const REST_Q = new THREE.Quaternion().setFromAxisAngle(X, -1.15), REST_E = new THREE.Quaternion().setFromAxisAngle(X, -0.3);
const _h = new THREE.Vector3(), _f = new THREE.Vector3();

export class Desk {
  constructor() {
    const hand = (side) => ({ pos: [...HOME[side]], keys: new Map(), spot: null, until: 0, w: 0, since: 0 });
    this.hands = { left: hand('left'), right: hand('right') };
    this.t = 0; this.idleW = 0; this.lastKey = -1e9; this.lastMouse = -1e9; this.mouse = [0, 0]; this.nextTap = 0; this.side = 0;
  }

  /** A key went down or up at keyboard spot (x 0..1, row 0..4). */
  key(x, row, down, fake = false) {
    const h = this.hands[x < 0.52 ? 'left' : 'right'], id = `${x.toFixed(3)},${row}`;
    if (!fake) this.lastKey = this.t;
    if (down) { h.keys.set(id, this.t); h.spot = keyPos(x, row); h.until = this.t + 0.9; } else h.keys.delete(id);
  }
  /** The mouse moved (counts / pixels). */
  mouseMove(dx, dy, amount = 1) {
    this.lastMouse = this.t;
    this.mouse[0] = Math.max(-2.6, Math.min(2.6, this.mouse[0] - dx * 0.006 * amount));   // your right = the character's right = -X
    this.mouse[1] = Math.max(-1.8, Math.min(1.8, this.mouse[1] - dy * 0.006 * amount));
    this.hands.right.until = Math.min(this.hands.right.until, this.t + 0.15);
  }
  mouseClick(down) { this.lastMouse = this.t; this.clicking = down; }
  clearKeys() { for (const h of Object.values(this.hands)) h.keys.clear(); this.clicking = false; }

  /** Nobody typing: the hands type and move the mouse a little by themselves. */
  fakeTyping() {
    const t = this.t;
    if (t < (this.mouseUntil || 0)) {   // a mouse moment: the hand glides to a few spots, now and then a click
      if (t >= this.nextGlide) {
        this.mouseGoal = [(Math.random() - 0.5) * 3.2, (Math.random() - 0.5) * 2.2];
        this.nextGlide = t + 0.35 + Math.random() * 0.7;
        this.clicking = Math.random() < 0.3; this.clickUntil = t + 0.12;
      }
      if (this.clicking && t > this.clickUntil) this.clicking = false;
      return;
    }
    if (t < this.nextTap) return;
    const burst = Math.sin(t * 0.7) + Math.sin(t * 0.31 + 2) > 0.1;   // types in bursts, with pauses
    this.nextTap = t + (burst ? 0.12 + Math.random() * 0.2 : 0.5 + Math.random() * 0.8);
    this.clearKeys();
    if (burst) this.key(0.06 + Math.random() * 0.4, 1 + Math.floor(Math.random() * 3), true, true);
    else if (Math.random() < 0.5) { this.mouseUntil = t + 1.5 + Math.random() * 2.5; this.nextGlide = t; }
  }

  /** Change the pose in place (a per-frame copy). D: settings.desk; lost: the webcam does not see your face. */
  apply(pose, dt, { D, mirror, lost }) {
    if (!D?.on) return;
    this.t += dt;
    const t = this.t, ease = (k) => 1 - Math.exp(-dt * k);
    // ---- Idle: forced, or by itself while the tracking has lost you.
    this.idleW += ((D.idle || (D.autoIdle !== false && lost) ? 1 : 0) - this.idleW) * ease(3);
    const iw = this.idleW;
    pose.headYaw = lerp(pose.headYaw, 0.06 * Math.sin(t * 0.43) + 0.03 * Math.sin(t * 1.1 + 1), iw);
    pose.headPitch = lerp(pose.headPitch, 0.05 * Math.sin(t * 0.37 + 2), iw);
    pose.headRoll = lerp(pose.headRoll, 0.03 * Math.sin(t * 0.29 + 4), iw);
    pose.lean = lerp(pose.lean, 0, iw);
    // ---- Monitor: your calibrated straight-ahead is the screen, which can stand to the left or right of the camera.
    const want = D.monitor === 'left' ? 1 : D.monitor === 'right' ? -1 : 0;
    this.side += (want * (mirror ? -1 : 1) - this.side) * ease(4);
    pose.headYaw += this.side * (D.monitorAngle ?? 0.45);
    pose.headPitch += 0.06;
    if (D.eyes !== 'camera') {
      pose.lookX = Math.max(-1, Math.min(1, (pose.lookX || 0) + this.side * 0.5));
      pose.lookY = Math.max(-1, Math.min(1, (pose.lookY || 0) - 0.3));   // the screen is a little below the webcam
    }
    // ---- Sitting: stays in the chair, upper body still follows you.
    const b = pose.body || {}, k = 1 - iw;
    pose.body = { roll: (b.roll || 0) * 0.7 * k, yaw: (b.yaw || 0) * 0.5 * k + this.side * 0.12, lean: (b.lean || 0) * 0.6 * k, fwd: 0.14 + (b.fwd || 0) * 0.6 * k, shift: 0, w: b.w || 0, spaceX: 0, spaceZ: 0, spin: 0 };
    pose.turn = 0; pose.walk = { x: 0, z: 0, run: false };
    const leg = (s) => ({ rx: -1.53, rz: s * 0.05, knee: 0, w: 1, ry: s * 0.07 });
    pose.legs = { sit: 0, left: leg(1), right: leg(-1) };
    // ---- Hands.
    if (this.faking && t < (this.mouseUntil || 0) && this.mouseGoal) this.mouse = this.mouse.map((v, i) => v + (this.mouseGoal[i] - v) * ease(7));   // idle mouse: smooth glide
    else this.mouse = this.mouse.map((v) => v * Math.exp(-dt * 0.6));   // drifts back to the middle of the pad, like lifting the mouse
    if (D.typing && t - this.lastKey > 5 && t - this.lastMouse > 3 && iw < 0.5) { this.faking = true; this.fakeTyping(); }
    else if (this.faking) { this.faking = false; this.clearKeys(); }   // never leaves a made-up key held down
    const arms = {}, touch = {};
    for (const side of ['left', 'right']) {
      const h = this.hands[side], src = pose.arms?.[side], gw = this.gesture(h, src, D, dt);
      const onKeys = h.spot && (h.keys.size || t < h.until);
      const goal = onKeys ? h.spot : side === 'right' ? [HOME.right[0] + this.mouse[0], HAND_Y, HOME.right[2] + this.mouse[1]] : HOME.left;
      const far = Math.hypot(goal[0] - h.pos[0], goal[2] - h.pos[2]);
      const pressed = onKeys ? h.keys.size : side === 'right' && this.clicking;
      const y = goal[1] + Math.min(1.2, far * 0.35) - (pressed ? 0.7 : 0);
      for (const [i, v] of [[0, goal[0]], [1, y], [2, goal[2]]]) h.pos[i] += (v - h.pos[i]) * ease(i === 1 ? 30 : 20);
      const q = REST_Q.clone(), qe = REST_E.clone();
      if (gw > 0.001 && src) { q.slerp(src.q, gw); qe.slerp(src.qe, gw); }
      arms[side] = { q, qe, w: 1, seen: true };
      const own = pose.touch?.[side];   // a real touch (chest, other hand) during a gesture
      touch[side] = gw > 0.6 && own ? { ...own, w: own.w * gw, world: 0 } : { x: h.pos[0], y: h.pos[1], z: h.pos[2], w: 1 - gw, tip: 0.4, world: 1 };
    }
    const R = this.hands.right;
    if (!(R.spot && (R.keys.size || t < R.until)) && R.w < 0.1) this.mousePos = [+(R.pos[0] - HOME.right[0]).toFixed(2), +(R.pos[2] - HOME.right[2]).toFixed(2)];   // hand elsewhere: the mouse stays put
    pose.arms = arms; pose.touch = touch;
    pose.desk = { eyes: D.eyes !== 'camera' ? 1 : 0, mouse: this.mousePos || [0, 0] };
  }

  /** 0..1: how much a tracked arm takes over. Only a hand clearly raised and held counts, so a bad guess doesn't throw the arm about. */
  gesture(h, arm, D, dt) {
    let on = false;
    if (D.gestures !== false && this.idleW < 0.5 && arm?.seen && arm.w > 0.5) {
      _f.set(0, -5, 0).applyQuaternion(arm.qe).add(_h.set(0, -3.5, 0)).applyQuaternion(arm.q);   // hand from the shoulder
      on = _f.y > (h.w > 0.5 ? -5 : -3);
    }
    h.since = on ? h.since + dt : 0;
    if (!on || h.since > 0.2) h.w += ((on ? 1 : 0) - h.w) * (1 - Math.exp(-dt * (on ? 9 : 5)));
    return h.w < 0.01 ? 0 : h.w;
  }
}
