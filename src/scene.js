// Renderer, camera, background, floor and the configurable light rig.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

export const CAMERA_PRESETS = {
  head:  { pos: [0, 28, 40],  target: [0, 28, 0] },
  upper: { pos: [0, 23, 62],  target: [0, 21, 0] },
  full:  { pos: [0, 18, 100], target: [0, 16, 0] },
  pfp:   { pos: [-9, 19, 42],  target: [0, 27, 0] },   // head and shoulders from slightly below, sky behind
};

const TONE_MAPS = { neutral: THREE.NeutralToneMapping, agx: THREE.AgXToneMapping, aces: THREE.ACESFilmicToneMapping };
// Camera follow: the camera's place is stored relative to the head as if it faced forward, then turned with it.
/** The head's turn: yaw and pitch in the head's rotation order (model.js), without roll or the talking nod. */
export const headTurn = (pose) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pose.headPitch || 0, pose.headYaw || 0, 0, 'YXZ'));
/** { pos, target } relative to the head at pivot turned by q, as if it faced forward. */
export function anchorView(pos, target, pivot, q) {
  const inv = q.clone().invert(), local = (v) => v.clone().sub(pivot).applyQuaternion(inv).toArray().map((n) => +n.toFixed(3));
  return { pos: local(pos), target: local(target) };
}
/** Move pos and target (Vector3s, in place) to where view puts them for the head at pivot turned by q. */
export function placeView(view, pivot, q, pos, target) {
  pos.fromArray(view.pos).applyQuaternion(q).add(pivot);
  target.fromArray(view.target).applyQuaternion(q).add(pivot);
}

export class Stage {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 1, 2500);   // near 1: more depth precision for the thin eye layers
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;

    this.ambient = new THREE.AmbientLight('#ffffff', 0.5);
    this.hemi = new THREE.HemisphereLight('#cfe3ff', '#3b2f2a', 0.6);
    this.scene.add(this.ambient, this.hemi);

    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.35 }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);

    this.lightObjs = [];
    this.helpers = new THREE.Group();
    this.scene.add(this.helpers);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** scale: 0.25..1 of the display's pixel density (capped at 2x). */
  setRenderScale(scale) {
    const ratio = Math.min(window.devicePixelRatio, 2) * scale;
    if (ratio !== this.renderer.getPixelRatio()) { this.renderer.setPixelRatio(ratio); this.sizeComposer(); }
  }

  /** Recording: render at a fixed pixel size (e.g. [1920, 1080], ratio 1) regardless of the window; null = back to the window. */
  setFixedSize(size) {
    this.fixed = size;
    this.renderer.domElement.style.objectFit = size ? 'contain' : '';   // preview letterboxes instead of stretching
    if (size) this.renderer.setPixelRatio(1);   // resize() below re-sizes the post passes too
    this.resize();
  }

  /** Output frame aspect (16/9, 9/16) letterboxed in the window, or null for the whole window. */
  setFrame(ratio) { if (ratio !== this.frame) { this.frame = ratio; this.resize(); } }

  /** Part of the window the editor's docks cover: [top, right, bottom, left] px, or null. */
  setInsets(i) { this.insets = i; this.resize(); }

  resize() {
    const [t, r, b, l] = this.insets || [0, 0, 0, 0], vw = Math.max(80, window.innerWidth - l - r), vh = Math.max(80, window.innerHeight - t - b);
    let [w, h] = this.fixed || [vw, vh];
    const st = this.renderer.domElement.style;
    if (!this.fixed && this.frame) {
      if (w / h > this.frame) w = Math.round(h * this.frame); else h = Math.round(w / this.frame);
    }
    const [bw, bh] = this.fixed ? [vw, vh] : [w, h];
    if (this.insets || !this.fixed && this.frame) Object.assign(st, { width: `${bw}px`, height: `${bh}px`, left: `${l + (vw - bw) / 2}px`, top: `${t + (vh - bh) / 2}px` });
    else Object.assign(st, { width: '', height: '', left: '', top: '' });
    this.renderer.setSize(w, h, false);
    this.sizeComposer();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setCamera(view) {
    this.camera.position.fromArray(view.pos);
    this.controls.target.fromArray(view.target);
    this.controls.update();
  }

  getCamera() {
    return { pos: this.camera.position.toArray().map((v) => +v.toFixed(2)), target: this.controls.target.toArray().map((v) => +v.toFixed(2)) };
  }

  applyScene(s) {
    const sc = s.scene;
    // 'image': the page draws the picture behind a transparent canvas.
    if (sc.background === 'transparent' || sc.background === 'image') { this.scene.background = null; this.renderer.setClearColor(0x000000, 0); }
    else this.scene.background = new THREE.Color(sc.background === 'green' ? '#00ff00' : sc.bgColor);
    this.floor.visible = sc.floor;
    this.controls.enabled = !sc.lockCamera;
    if (this.camera.fov !== sc.fov) { this.camera.fov = sc.fov; this.camera.updateProjectionMatrix(); }
  }

  applyLighting(s) {
    const L = s.lighting;
    this.renderer.toneMappingExposure = L.exposure;
    this.renderer.toneMapping = TONE_MAPS[L.toneMapping] ?? THREE.NeutralToneMapping;
    this.ambient.color.set(L.ambientColor); this.ambient.intensity = L.ambientIntensity;
    this.hemi.color.set(L.skyColor); this.hemi.groundColor.set(L.groundColor); this.hemi.intensity = L.hemiIntensity;

    // Rebuild light objects only when the count/type changes; otherwise update in place.
    const sig = L.lights.map((l) => l.type).join(',');
    if (sig !== this._sig) {
      for (const o of this.lightObjs) { this.scene.remove(o.light); if (o.light.target) this.scene.remove(o.light.target); o.light.dispose?.(); }
      for (const o of this.lightObjs) { o.gizmo.geometry.dispose(); o.gizmo.material.dispose(); }
      this.helpers.clear();
      this.lightObjs = L.lights.map((cfg) => {
        const light = cfg.type === 'point' ? new THREE.PointLight() : new THREE.DirectionalLight();
        if (cfg.type === 'point') light.decay = 0;
        else { light.target.position.set(0, 18, 0); this.scene.add(light.target); }
        light.shadow.mapSize.set(2048, 2048);
        light.shadow.bias = -0.0004;
        light.shadow.normalBias = 0.05;
        if (light.isDirectionalLight) { Object.assign(light.shadow.camera, { left: -30, right: 30, top: 40, bottom: -10, near: 1, far: 300 }); light.shadow.camera.updateProjectionMatrix(); }
        const gizmo = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
        this.helpers.add(gizmo);
        this.scene.add(light);
        return { light, gizmo };
      });
      this._sig = sig;
    }
    L.lights.forEach((cfg, i) => {
      const { light, gizmo } = this.lightObjs[i];
      light.color.set(cfg.color);
      light.intensity = cfg.enabled === false ? 0 : cfg.intensity;
      light.position.set(cfg.x, cfg.y, cfg.z);
      light.userData.base = light.position.clone();   // fitShadow shifts directional lights along with what they shade
      light.castShadow = L.shadows && !!cfg.castShadow;
      light.shadow.radius = L.shadowRadius * s.perf.shadowSize / 2048;   // radius is in texels: keep the same soft look at higher resolution
      light.shadow.intensity = L.shadowIntensity;
      if (light.isDirectionalLight) this.fitShadow(light, L.fitShadow, s.model.scale, this.shadowBox);
      const size = s.perf.shadowSize;
      if (light.shadow.mapSize.x !== size) {
        light.shadow.mapSize.set(size, size);
        light.shadow.map?.dispose();
        light.shadow.map = null;   // re-created at the new size on the next render
      }
      if (light.isPointLight) light.distance = cfg.range || 0;
      gizmo.position.copy(light.position);
      gizmo.material.color.set(cfg.color);
    });
    this.helpers.visible = L.showHelpers;
    this._fit = { fit: L.fitShadow, scale: s.model.scale };
  }

  /** Re-fit the shadows around the character at `at` ({ x, z }, skin pixels; default: where it was last) and the set box. Cheap. */
  followShadow(at = this.shadowAt) {
    this.shadowAt = at;
    if (!this._fit?.fit) return;
    for (const { light } of this.lightObjs) if (light.isDirectionalLight) this.fitShadow(light, true, this._fit.scale, this.shadowBox);
  }

  /** Fit a directional light's shadow frustum tightly around the model (at this.shadowAt) so the map is sharp;
   *  box (THREE.Box3, e.g. the left-side set) widens the fit to the union of both. */
  fitShadow(light, fit, scale, box) {
    const cam = light.shadow.camera;
    if (fit) {
      const c = this.shadowAt || { x: 0, z: 0 }, B = (this._fitBox ||= new THREE.Box3());
      B.min.set(c.x - 10 * scale, 0, c.z - 10 * scale); B.max.set(c.x + 10 * scale, 34 * scale, c.z + 10 * scale);
      if (box) B.union(box);
      const S = B.getBoundingSphere(this._fitS ||= new THREE.Sphere()), h = Math.max(22 * scale, S.radius);
      // keep the light's direction: move it and its target together onto the fitted centre
      light.target.position.copy(S.center);
      if (light.userData.base) { light.position.copy(light.userData.base).add(S.center); light.position.y -= 16 * scale; }
      const dist = light.position.distanceTo(light.target.position);
      light.target.updateMatrixWorld();
      Object.assign(cam, { left: -h, right: h, top: h, bottom: -h, near: Math.max(1, dist - 3 * h), far: dist + 3 * h });
      light.shadow.bias = -0.0002;
      light.shadow.normalBias = 0.02 * scale;   // the outer layer sits only 0.25-0.5px above the base
    } else {
      light.target.position.set(0, 18, 0);
      Object.assign(cam, { left: -30, right: 30, top: 40, bottom: -10, near: 1, far: 300 });
      light.shadow.bias = -0.0004;
      light.shadow.normalBias = 0.05;
    }
    cam.updateProjectionMatrix();
  }

  /** Thumbnail look for block scenes: depth-of-field (background soft, the character sharp) + a little bloom.
   *  opts: { dof: 0..1, bloom: 0..1 } or null for plain rendering (transparent / green / image backgrounds). */
  setPost(opts) {
    this.postOpts = opts && (opts.dof > 0 || opts.bloom > 0 || opts.ao > 0) ? opts : null;
    if (!this.postOpts) return;
    if (!this.composer) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      // Ambient occlusion: soft contact shadows in corners, under furniture and where blocks meet (Mine-imator's SSAO look).
      this.gtao = new GTAOPass(this.scene, this.camera, 512, 512);
      const hide = this.gtao._overrideVisibility;   // cut-out blocks (plants, glass) would shade as solid black cards
      this.gtao._overrideVisibility = function () { hide.call(this); this.scene.traverse((o) => { if (o.userData.noAO && o.visible) { o.visible = false; this._visibilityCache.push(o); } }); };
      this.gtao.updateGtaoMaterial({ radius: 10, distanceExponent: 1.5, thickness: 4, scale: 1, samples: 16 });
      this.composer.addPass(this.gtao);
      this.bokeh = new BokehPass(this.scene, this.camera, { focus: 100, aperture: 0, maxblur: 0 });
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0, 0.4, 3.0)   // HDR threshold: only real light sources (lanterns, glowstone, sun) glow, never lit white skin;
      this.composer.addPass(this.bokeh); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
      this.sizeComposer();
    }
    const { dof, bloom, ao = 0 } = this.postOpts;
    this.gtao.enabled = ao > 0;
    this.gtao.blendIntensity = ao;
    this.bokeh.enabled = dof > 0;
    this.bokeh.uniforms.aperture.value = dof * 0.00008;
    this.bokeh.uniforms.maxblur.value = dof * 0.012;
    this.bloom.enabled = bloom > 0;
    this.bloom.strength = bloom * 0.45;
  }
  sizeComposer() {
    if (!this.composer) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.composer.setPixelRatio(1);
    this.composer.setSize(size.x, size.y);
  }

  render() {
    this.beforeRender?.();
    this.controls.update();
    if (this.postOpts) {
      this.bokeh.uniforms.focus.value = this.camera.position.distanceTo(this.controls.target);
      this.composer.render();
    } else this.renderer.render(this.scene, this.camera);
  }
}
