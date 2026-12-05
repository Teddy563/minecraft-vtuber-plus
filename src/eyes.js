// 3D eye layer: thin quads just in front of the face (whites, pupil, lid, brow) that move
// continuously instead of repainting whole texture pixels. Head-group coordinates:
// x = -4 + col (col 0 = character's right), y = 8 - row, front face at z = 4.
import * as THREE from 'three';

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
      const pupil = mk(quad(pw, ph, e.pupil, true), -4 + e.p.c0 + pw / 2, 8 - e.p.r0, z + 0.02);
      const lid = mk(quad(w, h, layout.lid, true), cx, top, z + 0.03);
      lid.visible = false;
      return {
        e, w, h, close: 0, left: e.side === 'left', innerDownSign: e.side === 'right' ? -1 : 1,
        white: mk(quad(w, h, e.white), cx, top - h / 2, z + 0.01),
        pupil, pupilX: pupil.position.x, lid,
        brow: mk(quad(w, 1, layout.brow), cx, 7.5 - e.browRow, zb + 0.03), browY: 7.5 - e.browRow,
      };
    });
    this.count = this.eyes.length;
  }

  setMaterial(mat) { this.group.traverse((o) => { if (o.isMesh) o.material = mat; }); }

  update(pose, settings, dt, mood) {
    const step = settings.face.lookStep, q = (v) => (step ? Math.round(v / step) * step : v);
    const lx = pose.lookX || 0, ly = pose.lookY || 0, b = Math.max(-1, Math.min(1, (pose.brow || 0) + (mood?.brow || 0))), md = mood || {};
    for (const E of this.eyes) {
      const { e } = E;
      const dx = lx < 0 ? lx * (e.p.c0 - e.c0) : lx * (e.c1 - e.p.c1);
      E.pupil.position.x = E.pupilX + q(dx);
      E.pupil.scale.y = (1 - 0.5 * Math.max(0, ly)) * (1 - (md.pupil || 0));
      E.pupil.scale.x = 1 - (md.pupil || 0);
      const lid = Math.max(E.left ? pose.lidL || 0 : pose.lidR || 0, (E.left ? pose.blinkL : pose.blinkR) ? 1 : 0);
      const target = Math.max(lid, (Math.max(0, -ly) * 0.5) / E.h, md.lid || 0);
      E.close += (target - E.close) * Math.min(1, dt * 25);
      E.lid.visible = E.close > 0.01;
      E.lid.scale.y = Math.max(E.close, 0.0001);
      E.brow.position.y = E.browY + 0.75 * b;
      E.brow.rotation.z = E.innerDownSign * (0.35 * Math.max(0, -b) - 0.3 * (md.tilt || 0));
      E.brow.visible = settings.face.showBrows || Math.abs(b) > 0.05;
    }
  }

  dispose() {
    this.group.traverse((o) => o.geometry?.dispose());
    this.group.removeFromParent();
  }
}
