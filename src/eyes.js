// 3D eye layer: thin quads just in front of the face (whites, pupil, lid, brow) that move
// continuously instead of repainting whole texture pixels. Head-group coordinates:
// x = -4 + col (col 0 = character's right), y = 8 - row, front face at z = 4.
import * as THREE from 'three';

// Layer spacing in front of the face. Tiny, so the layers show no parallax slivers at an angle (still ~5x the depth precision at full-body distance).
const DZ = 0.02;   // layer spacing (px): big enough that wide / far shots don't z-fight the pupil into the white

function quad(w, h, rgb, anchorTop = false) {
  const g = new THREE.PlaneGeometry(w, h);
  if (anchorTop) g.translate(0, -h / 2, 0);       // origin on the top edge, so scale.y shrinks upwards
  const c = new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array([c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b]), 3));
  return g;
}

export class EyeLayer {
  constructor(layout, settings, material) {
    this.group = new THREE.Group();
    this.group.name = 'eyeLayer';
    this.cols = new Set();
    this.has = { right: false, left: false };
    const m = settings.model;
    // Front of the visible outer layer (head inflate = 0.5): voxel top, or the flat shell.
    const outerZ = m.outerStyle === 'voxel' ? 0.5 * m.outerThickness : Math.max(0.03, 0.5 * m.outerGap);
    this.eyes = layout.eyes.map((e) => {
      const z = 4 + (e.covered ? outerZ : 0), zb = 4;   // brows sit at the base face so a hat / cap in front occludes them
      const w = e.c1 - e.c0 + 1, h = e.r1 - e.r0 + 1, top = 8 - e.r0, cx = -4 + e.c0 + w / 2;
      const pw = e.p.c1 - e.p.c0 + 1, ph = e.p.r1 - e.p.r0 + 1;
      const mk = (geo, x, y, zz) => {
        const mesh = new THREE.Mesh(geo, material);
        mesh.position.set(x, y, zz);
        mesh.castShadow = false; mesh.receiveShadow = true;
        this.group.add(mesh);
        return mesh;
      };
      for (let c = e.c0; c <= e.c1; c++) this.cols.add(c);
      this.has[e.side] = true;
      // Pupil rests exactly where the skin drew it (rest = skin pixels); look motion is clamped inside the white.
      // Fresh Animations style: the white grows UP by whole pixels (eyeExtra) from the skin's eye row; the bottom edge,
      // the pupil size and its resting spot stay exactly where the skin drew them, and the pupil gains room to look up.
      const F = settings.face, extra = Math.max(0, Math.round((F.eyeExtra ?? 0) * 2) / 2), bot = top - h;   // extra: half-pixel steps
      const h2 = h * (F.eyeHeight ?? 1) + extra, cy = F.eyeGrow === 'center' ? top - h / 2 : bot + h2 / 2, top2 = cy + h2 / 2;
      const ps = F.pupilSize ?? 1, qw = pw * ps, qh = ph * ps, lift = Math.max(0, top2 - top);   // lift: brows move up with the taller eye
      const pcx = -4 + (e.p.c0 + e.p.c1 + 1) / 2, pcy = 8 - (e.p.r0 + e.p.r1 + 1) / 2;
      const pupil = mk(quad(qw, qh, e.pupil), pcx, pcy, z + 2 * DZ);
      // Lids are shapes rebuilt each frame inside the eye's own rectangle (see shapeLid): a slant never shows
      // white above or beside it, and nothing spills onto the face. Upper lid = skin above the eye, lower = below.
      const lid = mk(quad(1, 1, e.lid || layout.lid), 0, 0, z + 3 * DZ);
      const lidLow = mk(quad(1, 1, e.lidLow || e.lid || layout.lid), 0, 0, z + 3 * DZ);
      lid.visible = lidLow.visible = false;
      // Cartoon closed eye: a dark lash line in two halves (flat -, happy ^, relaxed ︶), drawn over the closed lid.
      const lash = [0, 1].map(() => { const m = mk(quad(1, 0.5, e.pupil), cx, cy, z + 4 * DZ); m.visible = false; return m; });
      return {
        lash,
        e, w, h: h2, close: 0, low: 0, cxe: cx, left: e.side === 'left', innerDownSign: e.side === 'right' ? -1 : 1, innerRight: cx < 0,
        cy0: cy, top0: top2, bot0: cy - h2 / 2, lidLow,
        white: mk(quad(w, h2, e.white), cx, cy, z + DZ),
        pupil, cx: pcx, cy: pcy, x0: cx - w / 2 + qw / 2, x1: cx + w / 2 - qw / 2, y0: cy - h2 / 2 + qh / 2, y1: cy + h2 / 2 - qh / 2, lid,
        brow: mk(quad(w, 1, layout.brow), cx, 7.5 - e.browRow + lift, zb + DZ), browY: 7.5 - e.browRow + lift,
      };
    });
    this.count = this.eyes.length;
    // One shared gaze range (half a pixel) for both eyes; each pupil is clamped inside its own white.
    this.rangeX = 0.5;
    this.rangeY = 0.5;
  }

  /** Upper lid: from the top of the (grown) white down to a straight edge, deeper at the inner corner for + tilt
   *  (angry), at the outer corner for - tilt (worried); lower lid: from the bottom up. Both stay inside the eye. */
  shapeLid(E, top, H, tilt) {
    // The lid overhangs the white a little on each side: seen at an angle its layer sits in front, and a bare edge let a
    // sliver of white show beside a closed eye.
    const xl = E.cxe - E.w / 2 - 0.07, xr = E.cxe + E.w / 2 + 0.07, full = H + 0.04;
    const d = E.close * full, T = tilt * H * 0.6, clampD = (v) => Math.max(0, Math.min(full, v));
    const dIn = clampD(d + T), dOut = clampD(d - T), dl = E.innerRight ? dOut : dIn, dr = E.innerRight ? dIn : dOut;
    const lowD = clampD(E.low * H), bottom = top - H;
    const setQuad = (mesh, tl, tr, bl, br) => {   // PlaneGeometry vertex order: TL, TR, BL, BR
      const p = mesh.geometry.attributes.position;
      p.setXY(0, xl, tl); p.setXY(1, xr, tr); p.setXY(2, xl, bl); p.setXY(3, xr, br);
      p.needsUpdate = true; mesh.geometry.computeBoundingSphere();
    };
    const t2 = top + 0.02;
    E.lid.visible = Math.max(dl, dr) > 0.01;
    if (E.lid.visible) setQuad(E.lid, t2, t2, t2 - dl, t2 - dr);
    E.white.visible = E.pupil.visible = Math.min(dl, dr) < full - 0.01;   // shut: nothing left behind the lid to peek out
    E.lidLow.visible = lowD > 0.01 && Math.min(dl, dr) < full - 0.01;
    if (E.lidLow.visible) setQuad(E.lidLow, bottom + lowD, bottom + lowD, bottom - 0.02, bottom - 0.02);
  }

  setMaterial(mat) { this.group.traverse((o) => { if (o.isMesh) o.material = mat; }); }

  update(pose, settings, dt, mood) {
    const step = settings.face.lookStep, q = (v) => (step ? Math.round(v / step) * step : v);
    const rx = this.rangeX, ry = this.rangeY;
    const md = mood || {}, still = 1 - (md.still || 0);
    const lx = Math.max(-1, Math.min(1, (pose.lookX || 0) * still + (md.gazeX || 0))), ly = Math.max(-1, Math.min(1, (pose.lookY || 0) * still + (md.gazeY || 0))), b = Math.max(-1, Math.min(1, settings.face.browTracking ? pose.brow || 0 : 0));
    for (const E of this.eyes) {
      E.pupil.position.x = Math.max(E.x0, Math.min(E.x1, E.cx + q(lx * rx)));
      E.pupil.position.y = Math.max(E.y0, Math.min(E.y1, E.cy + q(ly * ry)));
      E.pupil.scale.y = (1 - 0.5 * Math.max(0, ly)) * (1 - (md.pupil || 0));
      E.pupil.scale.x = 1 - (md.pupil || 0);
      const lid = Math.max(E.left ? pose.lidL || 0 : pose.lidR || 0, (E.left ? pose.blinkL : pose.blinkR) ? 1 : 0) * (1 - (md.noblink || 0));
      // Resting eyes are fully open: openness tracking (squint, looking down) is opt-in and needs a strong squint.
      const open = settings.face.trackOpenness ? Math.max(Math.max(0, (pose.squint || 0) - 0.5) * 0.5, (Math.max(0, -ly) * 0.5) / E.h) : 0;
      // Mood lids: both, plus a per-eye extra; a slant needs a little lid showing so its diagonal edge reads.
      const tiltAmt = Math.abs(md.lidTilt || 0), moodLid = (md.lid || 0) + (E.left ? md.lidL || 0 : md.lidR || 0) + 0.2 * tiltAmt;
      const target = Math.max(lid, open, moodLid, (settings.face.gazeHeight ?? 1) * 0.25 * Math.max(0, -ly));
      E.close += (target - E.close) * Math.min(1, dt * (target > E.close ? 32 : 18));   // the lid slides down (~0.1 s) and back up a bit slower, like Fresh Animations
      const lowT = (md.lidLow || 0) + (E.left ? md.lidLowL || 0 : md.lidLowR || 0);   // lower lid rising: smiling / sleepy eyes
      E.low += (lowT - E.low) * Math.min(1, dt * 20);
      // The white grows upwards for surprise / confusion, and under a slanted "brow" lid so the open side reads taller.
      const tilt = (md.lidTilt || 0) * (1 - Math.max(0, lid - 0.5) * 2);   // a blink flattens the slant
      // Fresh-style gaze height (gazeHeight): looking up / raising brows opens the eye taller, looking down drops the top lid a little.
      const gh = settings.face.gazeHeight ?? 1, up = Math.max(0, ly), br = Math.max(0, pose.brow || 0);
      const gT = gh * Math.min(0.5, 0.5 * up + 0.5 * br);   // vanilla-friendly: at most half a pixel
      E.gx = (E.gx ?? 0) + (gT - (E.gx ?? 0)) * Math.min(1, dt * 14);
      const ext = Math.max((md.eyeH || 0) + (E.left ? md.eyeHL || 0 : md.eyeHR || 0), E.gx) + 0.6 * Math.abs(tilt);   // gaze and mood growth don't stack
      E.white.scale.y = 1 + ext / E.h; E.white.position.y = E.cy0 + ext / 2;
      this.shapeLid(E, E.top0 + ext, E.h + ext, tilt);
      // closed: 0..1 (+ closedL / closedR per eye), closedStyle: 'line' | 'happy' | 'sad'
      const shut = (md.closed || 0) + (E.left ? md.closedL || 0 : md.closedR || 0);
      if (shut > 0.01) { E.close = Math.max(E.close, Math.min(1, shut * 1.4)); E.low = 0; this.shapeLid(E, E.top0, E.h, 0); }
      const show = shut > 0.6, st = md.closedStyle || 'line', a = st === 'happy' ? 0.55 : st === 'sad' ? -0.45 : 0;
      const hw = E.w / 2 + 0.12, base = E.cy0 + (st === 'happy' ? 0.15 : st === 'sad' ? -0.1 : 0.05);
      E.lash.forEach((m, i) => {
        m.visible = show;
        if (!show) return;
        const s = i ? 1 : -1;   // left half / right half of the eye
        m.scale.x = hw + 0.1;
        m.rotation.z = -s * a;
        m.position.set(E.cxe + s * hw / 2, base - Math.sin(Math.abs(a)) * hw / 2 * Math.sign(a), m.position.z);
      });
      E.brow.position.y = E.browY + 0.75 * b + ext;   // brows ride on top of a taller eye
      E.brow.rotation.z = E.innerDownSign * 0.35 * Math.max(0, -b);
      E.brow.visible = settings.face.showBrows || Math.abs(b) > 0.3;
    }
  }

  dispose() {
    this.group.traverse((o) => o.geometry?.dispose());
    this.group.removeFromParent();
  }
}

const rnd = (a, b) => a + Math.random() * (b - a), clampN = (v) => Math.max(-1, Math.min(1, v));
/** Fresh-Moves-style idle eyes: glances, micro drift, head-turn follow and fallback blinks. Runs on the control page only (the overlay gets the result via the pose). */
export class IdleGaze {
  constructor() { this.t = 0; this.next = 2; this.until = 0; this.tx = this.ty = this.gx = this.gy = 0; this.yaw = 0; this.lead = 0; this.blinkAt = 3; this.blinkEnd = 0; this.tk = 0; this.wasTalking = false; this.talkSince = 0; this.microAt = 0; this.mx = this.my = this.mtx = this.mty = 0; }

  update(pose, F, dt, tracking) {
    this.t += dt;
    const t = this.t, k = F.idleGlances ? F.idleIntensity ?? 1 : 0;
    const vel = (pose.headYaw - this.yaw) / Math.max(dt, 1e-3);
    this.yaw = pose.headYaw;
    this.lead += (Math.max(-0.6, Math.min(0.6, vel * 0.3)) - this.lead) * Math.min(1, dt * 10);   // headYaw > 0 turns towards the character's left (+lookX)
    // Talking: eyes stay on the camera (glances rare + small), tiny lively micro-saccades, blink at the pause after a burst.
    const talking = (pose.talk || 0) > 0.5 || pose.mouthLevel > 0;
    this.tk += ((talking ? 1 : 0) - this.tk) * Math.min(1, dt * 8);
    if (talking && !this.wasTalking) this.talkSince = t;
    if (!talking && this.wasTalking && t - this.talkSince > 0.4 && Math.random() < 0.75) this.blinkAt = t + rnd(0.1, 0.25);
    this.wasTalking = talking;
    if (t >= this.microAt) { this.mtx = rnd(-1, 1) * 0.14; this.mty = rnd(-1, 1) * 0.09; this.microAt = t + rnd(0.15, 0.6); }
    const ma = 1 - Math.exp(-dt * 35);
    this.mx += (this.mtx * this.tk - this.mx) * ma; this.my += (this.mty * this.tk - this.my) * ma;
    const gk = 1 - 0.8 * this.tk;   // glance amplitude: mostly on camera while talking
    if (t >= this.next) {
      const r = Math.random(), side = Math.random() < 0.5 ? -1 : 1;
      [this.tx, this.ty] = r < 0.55 ? [side * rnd(0.6, 1), rnd(-0.1, 0.2)] : r < 0.8 ? [side * rnd(0.4, 0.8), -rnd(0.4, 0.8)] : [rnd(-0.2, 0.2), -rnd(0.5, 0.9)];
      this.until = t + rnd(0.4, 1.2);
      this.next = this.until + rnd(this.tk > 0.5 ? 4 : 1.2, this.tk > 0.5 ? 9 : 4.5) * (tracking ? 1.6 : 1);   // silent: more glances
    }
    const on = t < this.until, a = 1 - Math.exp(-dt * 18);   // quick saccade, then hold
    this.gx += ((on ? this.tx : 0) - this.gx) * a; this.gy += ((on ? this.ty : 0) - this.gy) * a;
    if (k) {
      const strong = tracking && (Math.abs(pose.lookX) > 0.2 || Math.abs(pose.lookY) > 0.2);   // real gaze wins
      if (!strong) {
        pose.lookX = clampN(pose.lookX + (this.gx * gk * (tracking ? 0.6 : 1) + this.mx + this.lead + 0.05 * Math.sin(t * 1.3) * Math.sin(t * 0.37 + 1)) * k);
        pose.lookY = clampN(pose.lookY + (this.gy * gk * (tracking ? 0.6 : 1) + this.my + 0.04 * Math.sin(t * 0.9 + 2)) * k);
      }
    }
    // Natural blinks: lid down 80 ms, up 120 ms; every 2-6 s, 20% double.
    const bs = F.blinkSource;
    if (bs !== 'tracked' || !tracking) {
      const moving = Math.abs(this.gx - (on ? this.tx : 0)) > 0.12 || Math.abs(pose.lookX - (this.px ?? pose.lookX)) / Math.max(dt, 1e-3) > 1.5;
      this.px = pose.lookX;
      if (t >= this.blinkAt && moving) this.blinkAt = t + 0.1;   // never blink mid-saccade
      else if (t >= this.blinkAt) {
        this.blinkStart = t;
        this.blinkAt = t + (Math.random() < 0.2 ? 0.35 : rnd(2, 6));
      }
      const u = t - (this.blinkStart ?? -9), v = u < 0 ? 0 : u < 0.08 ? u / 0.08 : u < 0.2 ? 1 - (u - 0.08) / 0.12 : 0;
      if (v > 0) { pose.lidL = Math.max(pose.lidL || 0, v); pose.lidR = Math.max(pose.lidR || 0, v); pose.blinkL = pose.blinkL || v > 0.7; pose.blinkR = pose.blinkR || v > 0.7; }
    }
  }
}
