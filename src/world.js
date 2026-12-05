// Block-built scenes around the avatar: a shader sky with rounded clouds, a grass field, a dark oak room and a
// gaming chair. Everything is made here (procedural 16x16 pixel textures), nothing is loaded.
// Units: 1 skin pixel = 1, so one block is 16 and the player (32 tall) is two blocks, as in game.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const B = 16;

function rng(seed) {   // mulberry32: same scene every load
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function tex(draw, seed = 1) {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const ctx = c.getContext('2d'), r = rng(seed);
  const px = (x, y, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, 1, 1); };
  const pick = (a) => a[Math.floor(r() * a.length)];
  draw({ ctx, px, pick, r });
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const each = (f) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) f(x, y); };

const GRASS = ['#5f9f35', '#6aab3c', '#559530', '#74b545', '#4e8a2b'];
const DIRT = ['#866043', '#79553a', '#93694a', '#6b4a31', '#9a7352'];
const DARK_OAK = ['#4f3420', '#45301c', '#563a24', '#4a311e'];

function makeTextures() {
  const T = {};
  T.grassTop = tex(({ px, pick }) => each((x, y) => px(x, y, pick(GRASS))), 2);
  T.dirt = tex(({ px, pick }) => each((x, y) => px(x, y, pick(DIRT))), 3);
  T.grassSide = tex(({ px, pick, r }) => each((x, y) => px(x, y, y < 2 || (y < 4 && r() < (y === 2 ? 0.6 : 0.3)) ? pick(GRASS) : pick(DIRT))), 4);
  T.planks = tex(({ px, pick, r }) => {
    const off = [3, 11, 6, 14];
    each((x, y) => { const row = y >> 2; px(x, y, y % 4 === 3 || x === off[row] ? '#2e1f12' : r() < 0.15 ? '#3b2817' : pick(DARK_OAK)); });
  }, 5);
  T.logSide = tex(({ px, pick, r }) => {
    const cols = Array.from({ length: 16 }, () => pick(['#3b2a1a', '#2f2114', '#46321f', '#33241a']));
    each((x, y) => px(x, y, r() < 0.12 ? '#20160c' : cols[x]));
  }, 6);
  T.logTop = tex(({ px }) => each((x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    px(x, y, d > 6.5 ? '#33241a' : ['#6b4a2c', '#5a3d23'][Math.floor(d) % 2]);
  }), 7);
  T.glass = tex(({ ctx, px }) => {
    ctx.clearRect(0, 0, 16, 16);
    each((x, y) => { if (x === 0 || y === 0 || x === 15 || y === 15) px(x, y, '#dbe9ee'); });
    for (const [x, y] of [[3, 4], [4, 3], [5, 2], [10, 9], [11, 8], [12, 7], [11, 10]]) px(x, y, '#f4fbff');
  }, 8);
  T.bookshelf = tex(({ px, pick, r }) => {
    const books = ['#7a2b22', '#2d4f7a', '#3f6b2a', '#8a6b2a', '#5b2d6b', '#9c4a24', '#2a6b66'];
    each((x, y) => {
      if (y === 0 || y === 15 || y === 7 || y === 8) return px(x, y, y === 8 || y === 15 ? '#2e1f12' : pick(DARK_OAK));
      if (x === 0 || x === 15) return px(x, y, '#3b2817');
    });
    for (const [y0, y1] of [[1, 6], [9, 14]]) {
      let x = 1;
      while (x < 15) {
        const w = 1 + Math.floor(r() * 2), col = pick(books), top = y0 + Math.floor(r() * 2);
        for (let i = 0; i < w && x < 15; i++, x++) for (let y = y0; y <= y1; y++) px(x, y, y < top ? '#1d140b' : y === top + 1 ? '#d9c79a' : col);
        if (r() < 0.25 && x < 15) { for (let y = y0; y <= y1; y++) px(x, y, '#1d140b'); x++; }
      }
    }
  }, 9);
  T.oakLog = tex(({ px, pick, r }) => {
    const cols = Array.from({ length: 16 }, () => pick(['#6b5333', '#5a4529', '#7a603c', '#4f3c23']));
    each((x, y) => px(x, y, r() < 0.1 ? '#3a2b18' : cols[x]));
  }, 10);
  T.leaves = tex(({ ctx, px, pick, r }) => {
    ctx.clearRect(0, 0, 16, 16);
    each((x, y) => { if (r() > 0.18) px(x, y, pick(['#3f7a2a', '#4a8a33', '#376b24', '#2f5e1f', '#559638'])); });
  }, 11);
  const plant = (petals, petalCols, seed) => tex(({ ctx, px, pick }) => {
    ctx.clearRect(0, 0, 16, 16);
    for (let y = 7; y < 16; y++) px(7, y, '#3d7a22');
    px(6, 11, '#4f9a2c'); px(8, 13, '#4f9a2c'); px(5, 10, '#4f9a2c'); px(9, 12, '#4f9a2c');
    for (const [x, y] of petals) px(x, y, pick(petalCols));
  }, seed);
  T.poppy = plant([[6, 4], [7, 4], [8, 4], [5, 5], [6, 5], [7, 5], [8, 5], [9, 5], [6, 6], [7, 6], [8, 6], [7, 3]], ['#c8281e', '#e0352a', '#a51c14'], 12);
  T.dandelion = plant([[7, 5], [6, 5], [8, 5], [7, 4], [7, 6], [6, 6], [8, 4]], ['#f2d22b', '#ffe75c', '#d9b51c'], 13);
  T.tallGrass = tex(({ ctx, px, pick, r }) => {
    ctx.clearRect(0, 0, 16, 16);
    for (const x0 of [1, 3, 4, 6, 8, 9, 11, 12, 14]) {
      const h = 5 + Math.floor(r() * 9);
      for (let y = 15; y > 15 - h; y--) px(x0 + (y < 15 - h / 2 && r() < 0.3 ? (r() < 0.5 ? -1 : 1) : 0), y, pick(GRASS));
    }
  }, 14);
  return T;
}

const lit = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0, ...extra });

/** Instanced cubes, one InstancedMesh per block type. list: [{ type, x, y, z }] in block coordinates. */
function blocks(list, mats, receive = true) {
  const g = new THREE.Group(), box = new THREE.BoxGeometry(B, B, B), m4 = new THREE.Matrix4();
  const byType = {};
  for (const b of list) (byType[b.type] ||= []).push(b);
  for (const [type, items] of Object.entries(byType)) {
    const mesh = new THREE.InstancedMesh(box, mats[type], items.length);
    items.forEach((b, i) => mesh.setMatrixAt(i, m4.makeTranslation((b.x + 0.5) * B, (b.y + 0.5) * B, (b.z + 0.5) * B)));
    mesh.receiveShadow = receive;
    g.add(mesh);
  }
  return g;
}

/** Crossed-quad plants (flowers, tall grass). */
function plants(list, mats) {
  const g = new THREE.Group(), m4 = new THREE.Matrix4();
  const a = new THREE.PlaneGeometry(B * 0.9, B * 0.9).translate(0, B * 0.45, 0), b2 = a.clone();
  a.rotateY(Math.PI / 4); b2.rotateY(-Math.PI / 4);
  const cross = mergeGeometries([a, b2]);
  const byType = {};
  for (const p of list) (byType[p.type] ||= []).push(p);
  for (const [type, items] of Object.entries(byType)) {
    const mesh = new THREE.InstancedMesh(cross, mats[type], items.length);
    items.forEach((p, i) => mesh.setMatrixAt(i, m4.makeTranslation((p.x + 0.5) * B, 0, (p.z + 0.5) * B)));
    g.add(mesh);
  }
  return g;
}

const SKIES = {
  day: { top: '#3f78d8', mid: '#86b6f0', horizon: '#d9ecff', ground: '#9fb8cf', sun: '#fff4d6', sunDir: [0.55, 0.62, -0.56], cloud: '#ffffff', cloudShade: '#b9cbe6', fog: '#cfe3f7' },
  sunset: { top: '#3a3f8f', mid: '#c46a9a', horizon: '#ffb36b', ground: '#6a4a6a', sun: '#ffd28a', sunDir: [-0.35, 0.12, -0.93], cloud: '#ffd0b8', cloudShade: '#8a6aa8', fog: '#e8a58a' },
};

function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, ground: { value: new THREE.Color() },
      sun: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() },
    },
    vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
      uniform vec3 top, mid, horizon, ground, sun, sunDir; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir); float h = d.y;
        vec3 c = h > 0.0 ? mix(mix(horizon, mid, smoothstep(0.0, 0.22, h)), top, smoothstep(0.18, 0.85, h)) : mix(horizon, ground, smoothstep(0.0, -0.25, h));
        float s = max(dot(d, normalize(sunDir)), 0.0);
        c += sun * (pow(s, 900.0) * 6.0 + pow(s, 24.0) * 0.35 + pow(s, 4.0) * 0.12);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), mat);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}

/** Puffy rounded clouds (shader-pack style): clusters of soft spheres far behind the player. */
function makeClouds() {
  const r = rng(77), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const puffs = [];
  for (let c = 0; c < 24; c++) {
    const ang = -Math.PI / 2 + (r() - 0.5) * Math.PI * 1.4, dist = 330 + r() * 230, cy = 55 + r() * 85;
    const cx = Math.cos(ang) * dist, cz = Math.sin(ang) * dist, R = 16 + r() * 16, n = 5 + Math.floor(r() * 6);
    for (let i = 0; i < n; i++) {
      const pr = R * (0.55 + r() * 0.55);
      puffs.push([cx + (r() - 0.5) * R * 3.4, cy + r() * R * 0.45 + pr * 0.2, cz + (r() - 0.5) * R * 1.4, pr]);
    }
  }
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#b9cbe6', emissiveIntensity: 0.7, roughness: 1, fog: false });
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 12), mat, puffs.length);
  puffs.forEach(([x, y, z, pr], i) => mesh.setMatrixAt(i, m4.compose(v.set(x, y, z), q, sc.set(pr * 1.25, pr * 0.8, pr))));
  mesh.frustumCulled = false;
  return mesh;
}

function grassField(mats, room) {
  const r = rng(5), list = [], flora = [];
  for (let x = -16; x < 16; x++) for (let z = -22; z < 8; z++) {
    const inRoom = room && x >= -6 && x <= 5 && z >= -4 && z <= 3;
    list.push({ type: inRoom ? 'planks' : 'grass', x, y: -1, z });
    if (!inRoom && z < -13) {   // rolling hills at the back
      const h = Math.max(0, Math.round(Math.sin(x * 0.35 + 1) * 1.3 + Math.sin(x * 0.17 + z * 0.4) * 1.2 + (-13 - z) * 0.25));
      for (let y = 0; y < h; y++) list.push({ type: y === h - 1 ? 'grass' : 'dirt', x, y, z });
      if (h) continue;
    }
    if (inRoom || (Math.abs(x + 0.5) < 2 && Math.abs(z + 0.5) < 2)) continue;
    const p = r();
    if (p < 0.05) flora.push({ type: 'poppy', x, z }); else if (p < 0.09) flora.push({ type: 'dandelion', x, z }); else if (p < 0.2) flora.push({ type: 'tallGrass', x, z });
  }
  if (!room) for (const [tx, tz, th] of [[-9, -15, 5], [7, -17, 6], [-15, -10, 5], [14, -12, 4]]) {   // oak trees
    for (let y = 0; y < th; y++) list.push({ type: 'oakLog', x: tx, y, z: tz });
    for (let y = th - 2; y <= th + 1; y++) {
      const rad = y >= th ? 1 : 2;
      for (let dx = -rad; dx <= rad; dx++) for (let dz = -rad; dz <= rad; dz++) {
        if ((dx === 0 && dz === 0 && y < th) || (Math.abs(dx) === rad && Math.abs(dz) === rad && (y === th + 1 || r() < 0.5))) continue;
        list.push({ type: 'leaves', x: tx + dx, y, z: tz + dz });
      }
    }
  }
  const g = new THREE.Group();
  g.add(blocks(list, mats), plants(flora, mats));
  return g;
}

function darkOakRoom(mats) {
  const list = [], put = (type, x, y, z) => list.push({ type, x, y, z });
  for (let x = -6; x <= 5; x++) for (let y = 0; y <= 5; y++) {   // back wall
    const win = (x === -4 || x === -3 || x === 2 || x === 3) && (y === 1 || y === 2);
    const shelf = (x === -1 || x === 0) && y <= 1;
    put(x === -6 || x === 5 || y === 4 ? 'log' : win ? 'glass' : shelf ? 'bookshelf' : 'planks', x, y, -4);
  }
  for (const x of [-6, 5]) for (let z = -3; z <= 3; z++) for (let y = 0; y <= 5; y++) put(z === 3 || y === 4 ? 'log' : 'planks', x, y, z);   // side walls
  for (let x = -6; x <= 5; x++) for (let z = -4; z <= 3; z++) put('planks', x, 5, z);   // ceiling
  const g = blocks(list, mats);
  // Hanging lantern: warm light for the room.
  const lantern = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color: '#2b2b30', roughness: 0.6, metalness: 0.4 });
  const glow = new THREE.MeshStandardMaterial({ color: '#ffcf7a', emissive: '#ffae3d', emissiveIntensity: 2.2 });
  lantern.add(new THREE.Mesh(new THREE.BoxGeometry(6, 7, 6), glow), new THREE.Mesh(new THREE.BoxGeometry(7, 1.5, 7), frame).translateY(4),
    new THREE.Mesh(new THREE.BoxGeometry(1, 8, 1), frame).translateY(9));
  lantern.position.set(-30, 63, -36);
  const lamp = new THREE.PointLight('#ffb35c', 1.1, 160, 0);
  lamp.position.set(-30, 60, -30);
  g.add(lantern, lamp);
  return g;
}

/** Gaming chair facing the camera (+z). Seat top at y = SEAT_TOP. */
export const SEAT_TOP = 6;
function gamingChair() {
  const g = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({ color: '#1c1d22', roughness: 0.75 });
  const red = new THREE.MeshStandardMaterial({ color: '#c8202e', roughness: 0.7 });
  const metal = new THREE.MeshStandardMaterial({ color: '#4a4d55', roughness: 0.4, metalness: 0.6 });
  const box = (mat, w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  box(black, 14, 2.5, 13, 0, SEAT_TOP - 2.5, 0.5);             // seat
  box(red, 2, 3, 13, -7.5, SEAT_TOP - 2.5, 0.5); box(red, 2, 3, 13, 7.5, SEAT_TOP - 2.5, 0.5);   // seat bolsters
  box(metal, 2, SEAT_TOP - 3.5, 2, 0, 1, 0);                     // gas lift
  for (let i = 0; i < 5; i++) {                                  // star base + wheels
    const a = (i / 5) * Math.PI * 2, leg = box(metal, 1.6, 1, 9, Math.sin(a) * 4.5, 0.8, Math.cos(a) * 4.5);
    leg.rotation.y = a;
    box(black, 1.6, 1.4, 1.6, Math.sin(a) * 9, 0, Math.cos(a) * 9);
  }
  box(black, 14, 21, 2.5, 0, SEAT_TOP, -4);                      // backrest
  box(red, 2.5, 19, 3.5, -7.4, SEAT_TOP + 1, -3.8); box(red, 2.5, 19, 3.5, 7.4, SEAT_TOP + 1, -3.8);   // side wings
  box(red, 8, 3, 1, 0, SEAT_TOP + 17, -2.6);                     // neck pillow
  box(black, 10, 4, 2.5, 0, SEAT_TOP + 21, -4);                  // headrest
  for (const s of [-1, 1]) {                                     // armrests
    box(metal, 1.2, 6, 1.2, s * 9.6, SEAT_TOP - 1.5, 0);
    box(black, 2.4, 1.2, 8, s * 9.6, SEAT_TOP + 4.5, 0.5);
  }
  return g;
}

export class World {
  constructor(stage) {
    this.stage = stage;
    this.group = new THREE.Group();
    stage.scene.add(this.group);
    this.key = null;
  }

  /** scene: settings.scene. showSky: false when the background is transparent / green / an image. */
  apply(scene, modelScale, showSky) {
    const key = `${scene.world}|${scene.sky}|${scene.sit}|${modelScale}`;
    if (key !== this.key) this.build(scene, modelScale);
    this.key = key;
    const has = scene.world !== 'none';
    if (this.sky) this.sky.visible = this.clouds.visible = has && showSky;
    const S = SKIES[scene.sky] || SKIES.day;
    this.stage.scene.fog = has && scene.world === 'grass' && showSky ? new THREE.Fog(S.fog, 180, 520) : null;
    return has;
  }

  build(scene, modelScale) {
    for (const o of [...this.group.children]) { this.group.remove(o); o.traverse((n) => { n.geometry?.dispose(); }); }
    this.sky = this.clouds = null;
    const world = scene.world;
    if (world !== 'none') {
      const T = (this.T ||= makeTextures());
      const glass = lit(T.glass, { transparent: true, depthWrite: false });
      const cut = (map) => lit(map, { alphaTest: 0.5, side: THREE.DoubleSide });
      const six = (side, top, bottom = top) => [lit(side), lit(side), lit(top), lit(bottom), lit(side), lit(side)];
      const mats = {
        grass: six(T.grassSide, T.grassTop, T.dirt), dirt: lit(T.dirt), planks: lit(T.planks), log: six(T.logSide, T.logTop),
        glass, bookshelf: six(T.bookshelf, T.planks), oakLog: six(T.oakLog, T.logTop), leaves: cut(T.leaves),
        poppy: cut(T.poppy), dandelion: cut(T.dandelion), tallGrass: cut(T.tallGrass),
      };
      mats.grass[2].color = new THREE.Color('#ffffff');
      this.group.add(grassField(mats, world === 'house'));
      if (world === 'house') this.group.add(darkOakRoom(mats));
      const S = SKIES[scene.sky] || SKIES.day, u = (this.sky = makeSky()).material.uniforms;
      for (const k of ['top', 'mid', 'horizon', 'ground', 'sun']) u[k].value.set(S[k]);
      u.sunDir.value.fromArray(S.sunDir).normalize();
      this.clouds = makeClouds();
      this.clouds.material.color.set(S.cloud); this.clouds.material.emissive.set(S.cloudShade);
      this.group.add(this.sky, this.clouds);
    }
    if (scene.sit) { const c = gamingChair(); c.scale.setScalar(modelScale); this.group.add(c); }
  }

  /** Slow cloud drift. */
  tick(dt) { if (this.clouds?.visible) this.clouds.rotation.y += dt * 0.004; }
}
