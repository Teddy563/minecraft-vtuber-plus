// Block-built scenes around the avatar: a shader sky with rounded clouds, a grass field, a dark oak room and a
// gaming chair. Everything is made here (procedural 16x16 pixel textures), nothing is loaded.
// Units: 1 skin pixel = 1, so one block is 16 and the player (32 tall) is two blocks, as in game.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Particles, texBox } from './particles.js';
import { gearFiles } from './gear.js';
import { roomMap, roomProps, ROOMS } from './rooms.js';
import { loadBB } from './bbmodel.js';
import { buildMap, GRASS_TINT, FOLIAGE_TINT } from './mapmesh.js';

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
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const flat = (cols, seed) => tex(({ px, pick }) => each((x, y) => px(x, y, pick(cols))), seed);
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
  T.oakPlanks = tex(({ px, pick, r }) => {
    const off = [4, 12, 7, 1];
    each((x, y) => { const row = y >> 2; px(x, y, y % 4 === 3 || x === off[row] ? '#6e5332' : r() < 0.15 ? '#9c7f4e' : pick(['#b8945f', '#af8f55', '#a2824e', '#bc9862'])); });
  }, 15);
  T.black = flat(['#0f1014', '#121318', '#0d0e12'], 17); T.gray = flat(['#3a3d42', '#36393e'], 18);
  T.redWool = flat(['#9e2b25', '#a8302a', '#932722'], 19); T.grayWool = flat(['#3f4448', '#454a4e', '#3a3f43'], 20);
  T.glowstone = flat(['#f9d49c', '#e8b46a', '#ffe7b8', '#c98b45'], 21); T.pot = flat(['#7a3f2c', '#86472f'], 22);
  T.concrete = tex(({ px, r }) => each((x, y) => px(x, y, r() < 0.3 ? '#2b3246' : '#262d40')), 16);   // dark blue wall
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

/** A box from (x0,y0,z0) to (x1,y1,z1) in skin pixels, added to g; UVs tile the 16 px textures so nothing is stretched. */
function addBox(g, m, x0, y0, z0, x1, y1, z1, shadow = true) {
  const w = x1 - x0, h = y1 - y0, d = z1 - z0, geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / 16, uv.getY(i) * dims[f][1] / 16); }
  const mesh = new THREE.Mesh(geo, m); mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  mesh.castShadow = shadow; mesh.receiveShadow = true; g.add(mesh); return mesh;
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

const SKIES = {   // day: bright saturated blue like a sunny game screenshot
  day: { top: '#1458d0', mid: '#2f86ec', horizon: '#4f9fec', ground: '#4a86c8', sun: '#fff4d6', sunDir: [0.55, 0.62, -0.56], cloud: '#ffffff', cloudShade: '#c9d9ef', fog: '#6fb0ee' },   // deep thumbnail blue
  night: { top: '#04070f', mid: '#0a1026', horizon: '#18244a', ground: '#070b16', sun: '#dfe6ff', sunDir: [-0.35, 0.45, -0.82], cloud: '#2c3452', cloudShade: '#161b30', fog: '#0b1124', stars: 1 },
  sunset: { top: '#3a3f8f', mid: '#c46a9a', horizon: '#ffb36b', ground: '#6a4a6a', sun: '#ffd28a', sunDir: [-0.35, 0.12, -0.93], cloud: '#ffd0b8', cloudShade: '#8a6aa8', fog: '#e8a58a' },
};

function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, ground: { value: new THREE.Color() },
      sun: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, stars: { value: 0 },
    },
    vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
      uniform vec3 top, mid, horizon, ground, sun, sunDir; uniform float stars; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir); float h = d.y;
        vec3 c = h > 0.0 ? mix(mix(horizon, mid, smoothstep(0.0, 0.1, h)), top, smoothstep(0.1, 0.6, h)) : mix(horizon, ground, smoothstep(0.0, -0.25, h));
        float s = max(dot(d, normalize(sunDir)), 0.0);
        c += sun * (pow(s, 900.0) * 6.0 + pow(s, 24.0) * 0.35 + pow(s, 4.0) * 0.12);
        // Blocky Minecraft-style stars: hashed cells on a grid, only above the horizon
        vec3 cell = floor(d * 220.0);
        float st = step(0.9975, fract(sin(dot(cell, vec3(12.9898, 78.233, 45.164))) * 43758.5453));
        c += vec3(0.9, 0.93, 1.0) * st * stars * smoothstep(0.04, 0.3, h) * (0.6 + 0.4 * fract(cell.x * 0.37));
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

/** Minecraft clouds: the cloud map (the game's own clouds.png when available) as a layer of flat blocks, drifting. */
const CLOUD_CELL = 24, CLOUD_H = 8, CLOUD_Y = 118, CLOUD_N = 48;   // cells across; one cell = one cloud pixel
function cloudMask(img) {
  const n = CLOUD_N, mask = [];
  if (img) {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, n, n).data;
    for (let i = 0; i < n * n; i++) mask.push(d[i * 4 + 3] > 128);
  } else {
    const r = rng(41);
    const blobs = Array.from({ length: 40 }, () => [r() * n, r() * n, 1.5 + r() * 3.5]);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) mask.push(blobs.some(([bx, by, br]) => (x - bx) ** 2 + ((y - by) * 1.6) ** 2 < br * br));
  }
  return mask;
}
function makeClouds(mask) {
  const n = CLOUD_N, cells = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (mask[y * n + x]) cells.push([x, y]);
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#c9d9ef', emissiveIntensity: 0.75, roughness: 1, transparent: true, opacity: 0.92, fog: false });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(CLOUD_CELL, CLOUD_H, CLOUD_CELL), mat, cells.length * 2);
  const m4 = new THREE.Matrix4(), W = n * CLOUD_CELL;
  // Two copies side by side so the layer can wrap while drifting along +x.
  cells.forEach(([x, y], i) => {
    for (let k = 0; k < 2; k++) mesh.setMatrixAt(i * 2 + k, m4.makeTranslation((x + 0.5) * CLOUD_CELL - W + k * W, CLOUD_Y, (y + 0.5) * CLOUD_CELL - W * 0.85));
  });
  mesh.frustumCulled = false;
  mesh.userData.width = W;
  return mesh;
}

/** The game's own block textures (from the installed Minecraft, via the local server), tinted like a plains biome. */
async function loadMcTextures() {
  const img = (name) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = `/api/mc/${name}.png`; });
  const toTex = (canvas) => {
    const t = new THREE.CanvasTexture(canvas);
    t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  // First 16x16 frame (some textures are animation strips), optional tint, optional overlay drawn tinted on top.
  const draw = (base, tint, over, overTint) => {
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const ctx = c.getContext('2d');
    const layer = (im, t) => {
      const l = document.createElement('canvas'); l.width = l.height = 16;
      const lc = l.getContext('2d'); lc.drawImage(im, 0, 0, 16, 16, 0, 0, 16, 16);
      if (t) { lc.globalCompositeOperation = 'multiply'; lc.fillStyle = t; lc.fillRect(0, 0, 16, 16); lc.globalCompositeOperation = 'destination-in'; lc.drawImage(im, 0, 0, 16, 16, 0, 0, 16, 16); }
      ctx.drawImage(l, 0, 0);
    };
    layer(base, tint);
    if (over) layer(over, overTint);
    return toTex(c);
  };
  const names = ['grass_block_top', 'grass_block_side', 'grass_block_side_overlay', 'dirt', 'dark_oak_planks', 'dark_oak_log', 'dark_oak_log_top',
    'glass', 'bookshelf', 'oak_log', 'oak_log_top', 'oak_leaves', 'poppy', 'dandelion', 'oak_planks', 'white_concrete',
    'black_concrete', 'gray_concrete', 'red_wool', 'gray_wool', 'glowstone', 'flower_pot'];
  const I = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await img(`block/${n}`)])));
  const grassPlant = await img('block/short_grass').catch(() => img('block/grass'));
  const clouds = await img('environment/clouds').catch(() => null);
  return {
    T: {
      grassTop: draw(I.grass_block_top, GRASS_TINT), grassSide: draw(I.grass_block_side, null, I.grass_block_side_overlay, GRASS_TINT), dirt: draw(I.dirt),
      planks: draw(I.dark_oak_planks), logSide: draw(I.dark_oak_log), logTop: draw(I.dark_oak_log_top), glass: draw(I.glass), bookshelf: draw(I.bookshelf),
      oakLog: draw(I.oak_log), oakLogTop: draw(I.oak_log_top), leaves: draw(I.oak_leaves, FOLIAGE_TINT), poppy: draw(I.poppy), dandelion: draw(I.dandelion),
      tallGrass: draw(grassPlant, GRASS_TINT), oakPlanks: draw(I.oak_planks), concrete: draw(I.white_concrete, '#2a3350'),
      black: draw(I.black_concrete), gray: draw(I.gray_concrete), redWool: draw(I.red_wool), grayWool: draw(I.gray_wool),
      glowstone: draw(I.glowstone), pot: draw(I.flower_pot),
    },
    clouds,
  };
}

// Smooth value noise for patches (grass clumps, flower beds) and hills, so the field reads as composed, not scattered.
function noise2(seed) {
  const r = rng(seed), g = Array.from({ length: 64 * 64 }, r), at = (x, z) => g[((z & 63) << 6) | (x & 63)];
  const sm = (t) => t * t * (3 - 2 * t);
  return (x, z) => {
    const x0 = Math.floor(x), z0 = Math.floor(z), fx = sm(x - x0), fz = sm(z - z0);
    const a = at(x0, z0) + (at(x0 + 1, z0) - at(x0, z0)) * fx, b = at(x0, z0 + 1) + (at(x0 + 1, z0 + 1) - at(x0, z0 + 1)) * fx;
    return a + (b - a) * fz;
  };
}

/** Vanilla-shaped oak: trunk, two 5x5 leaf layers with random corners, a 3x3 layer and a plus on top. */
function oakTree(list, r, tx, ty, tz, h) {
  for (let y = 0; y < h; y++) list.push({ type: 'oakLog', x: tx, y: ty + y, z: tz });
  for (let y = h - 3; y <= h; y++) {
    const rad = y >= h - 1 ? 1 : 2;
    for (let dx = -rad; dx <= rad; dx++) for (let dz = -rad; dz <= rad; dz++) {
      if (dx === 0 && dz === 0 && y < h) continue;                                  // trunk
      const corner = Math.abs(dx) === rad && Math.abs(dz) === rad;
      if (corner && (y === h || r() < 0.5)) continue;                                 // round the corners like the game
      list.push({ type: 'leaves', x: tx + dx, y: ty + y, z: tz + dz });
    }
  }
}

/** room: false, or the floor area { x0, x1, z0, z1, floor, trees } that a building stands on. hole: the set's area (left empty). */
function grassField(mats, room, hole) {
  const r = rng(5), list = [], flora = [], clump = noise2(11), bed = noise2(23);
  for (let x = -20; x < 20; x++) for (let z = -30; z < 8; z++) {
    if (hole && x >= hole.x0 && x <= hole.x1 && z >= hole.z0 && z <= hole.z1) continue;
    const inRoom = room && x >= room.x0 && x <= room.x1 && z >= room.z0 && z <= room.z1;
    list.push({ type: inRoom ? room.floor : 'grass', x, y: -1, z });
    if (inRoom) continue;
    // Flat plains to the fogged horizon: stepped hills read as dirt walls behind the character.
    if (Math.abs(x + 0.5) < 2.5 && Math.abs(z + 0.5) < 2.5) continue;               // clear spot where you stand
    const c = clump(x * 0.35, z * 0.35), f = bed(x * 0.3 + 7, z * 0.3);
    const front = z > 2 ? 0.45 : 1;                                                   // keep the foreground light
    if (f > 0.78 && r() < 0.5 * front) flora.push({ type: (x + z) % 3 ? 'poppy' : 'dandelion', x, z });
    else if (c > 0.6 && r() < 0.75 * front) flora.push({ type: 'tallGrass', x, z });
    else if (r() < 0.03 * front) flora.push({ type: 'tallGrass', x, z });
  }
  if (!room || room.trees) {
    // Two trees framing the shot, then a loose tree line on the hills behind.
    for (const [tx, tz, th] of [[-10, -9, 5], [10, -12, 6], [-16, -15, 5], [16, -17, 5]]) oakTree(list, r, tx, 0, tz, th);
    for (let i = 0; i < 9; i++) {
      const tx = -19 + i * 4.6 + Math.floor(r() * 3), tz = -22 - Math.floor(r() * 6);
      if (Math.abs(tx) < 3) continue;
      oakTree(list, r, tx, 0, tz, 4 + Math.floor(r() * 3));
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

/** Minecraft studio room: dark oak floor, dark blue walls (concrete tinted to the app background) with dark oak pillars, a window behind the character,
 *  and an open front like a TV set, so every studio camera (even the Wide one outside) sees in. */
const MC_ROOM = { x0: -7, x1: 6, z0: -7, z1: 7, floor: 'planks', trees: true };
function mcRoom(mats) {
  const list = [], put = (type, x, y, z) => list.push({ type, x, y, z });
  const H = 6;   // wall height in blocks (ceiling on top)
  for (let x = -7; x <= 6; x++) for (let y = 0; y < H; y++) {   // back wall, window behind the head
    const win = x >= -2 && x <= 1 && y >= 2 && y <= 3;
    put(x === -7 || x === 6 ? 'log' : win ? 'glass' : y === 0 ? 'planks' : 'concrete', x, y, -7);
  }
  for (const x of [-7, 6]) for (let z = -6; z <= 5; z++) for (let y = 0; y < H; y++) {   // side walls
    const win = x === -7 && z >= -1 && z <= 1 && y >= 2 && y <= 3;   // small side window on the left
    put(z === 5 ? 'log' : win ? 'glass' : y === 0 ? 'planks' : 'concrete', x, y, z);
  }
  for (let x = -7; x <= 6; x++) for (let z = -7; z <= 5; z++) put('planks', x, H, z);   // ceiling
  return blocks(list, mats);
}

/** Webcam studio: a dark blue curved backdrop (floor sweeping up into the wall) with a soft pool of light
 *  behind the character, Mine-imator render style. */
function studioRoom() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d'), gr = ctx.createRadialGradient(128, 110, 10, 128, 128, 190);
  gr.addColorStop(0, '#262d40'); gr.addColorStop(0.5, '#1d2230'); gr.addColorStop(1, '#171b27');   // the app's default background colour, with a soft light pool
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 256, 256);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  // Cyclorama: floor (z from +160 to -60), quarter-circle bend (radius 40), wall up to y = 260.
  const R = 40, pts = [];
  for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI / 2; pts.push([-60 + R - Math.sin(a) * R, R - Math.cos(a) * R]); }
  const path = [[160, 0], ...pts, [-60, 260]];   // [z, y]
  const W = 600, pos = [], uv = [], idx = [];
  let len = 0; const L = [0];
  for (let i = 1; i < path.length; i++) L.push((len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1])));
  path.forEach(([z, y], i) => { for (const sx of [-1, 1]) { pos.push(sx * W / 2, y, z); uv.push(sx > 0 ? 1 : 0, 1 - L[i] / len); } });
  for (let i = 0; i < path.length - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 0.95, side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  return mesh;
}

/** The left-side set's area in blocks (x0..x1, z0..z1 inclusive): screen-left of the character, at least 3 blocks away.
 *  Inside the room / house it is clamped so it does not clash with their walls and shelves. */
function setRect(scene) {
  const dx = Math.min(0, Math.round(scene.setX || 0)), r = { x0: -9 + dx, x1: -3 + dx, z0: -5, z1: 2 };
  // inside a building: clear of its walls (room: also of the shelves / plant along the back wall)
  const inside = scene.world === 'room' ? { x0: MC_ROOM.x0 + 1, z0: -3, z1: 2 } : scene.world === 'house' ? { x0: -5, z0: -3, z1: 2 } : null;
  if (inside) { r.x0 = Math.max(r.x0, inside.x0); r.z0 = inside.z0; r.z1 = inside.z1; r.x1 = Math.max(r.x1, r.x0 + 3); }
  return r;
}

/** Left-side set: 'corner' (a cosy reading corner) or 'patch' (a bit of garden). Returns { group, box } (box in skin pixels). */
function buildSet(kind, mats, T, r) {
  const g = new THREE.Group(), list = [], flora = [], put = (type, x, y, z) => list.push({ type, x, y, z });
  const M = { wood: lit(T.planks), log: lit(T.logSide), oak: lit(T.oakPlanks), pot: lit(T.pot), leaves: lit(T.leaves, { alphaTest: 0.5 }), black: lit(T.black),
    lantern: new THREE.MeshStandardMaterial({ color: '#ffcf7a', emissive: '#ffa23d', emissiveIntensity: 2.4 }) };
  let H = 4, light;
  if (kind === 'corner') {
    for (let x = r.x0; x <= r.x1; x++) for (let z = r.z0; z <= r.z1; z++) put('oakPlanks', x, -1, z);
    for (let y = 0; y < H; y++) {
      for (let x = r.x0; x <= r.x1; x++) put(x === r.x0 || x === r.x1 ? 'log' : y === H - 1 && x === r.x0 + 3 ? 'glowstone' : 'planks', x, y, r.z0);   // back wall
      for (let z = r.z0 + 1; z <= r.z1; z++) put(z === r.z1 ? 'log' : 'planks', r.x0, y, z);                                                       // left wall
    }
    for (let y = 0; y < 3; y++) put('bookshelf', r.x0 + 1, y, r.z0 + 1);   // bookshelf column in the corner
    const B0 = r.x0 * B, Z0 = (r.z0 + 1) * B, dx = B0 + 2.5 * B;            // desk against the back wall
    addBox(g, M.wood, dx, 12, Z0, dx + 32, 14, Z0 + 14);
    for (const [x, z] of [[dx + 1, Z0 + 1], [dx + 29, Z0 + 1], [dx + 1, Z0 + 11], [dx + 29, Z0 + 11]]) addBox(g, M.log, x, 0, z, x + 2, 12, z + 2);
    addBox(g, M.black, dx + 22, 14, Z0 + 4, dx + 28, 15, Z0 + 10);               // lantern on the desk
    addBox(g, M.lantern, dx + 22.5, 15, Z0 + 4.5, dx + 27.5, 21, Z0 + 9.5, false);
    addBox(g, M.black, dx + 22, 21, Z0 + 4, dx + 28, 22, Z0 + 10);
    const px = B0 + B + 4, pz = (r.z1 - 1) * B + 4;                              // potted plant by the left wall
    addBox(g, M.pot, px, 0, pz, px + 8, 6, pz + 8); addBox(g, M.leaves, px - 1, 6, pz - 1, px + 9, 16, pz + 9);
    light = [dx + 25, 30, Z0 + 18];
  } else {
    const rand = rng(31), path = (x, z) => x === r.x0 + 4 || (x === r.x0 + 3 && z < r.z0 + 2);
    for (let x = r.x0; x <= r.x1; x++) for (let z = r.z0; z <= r.z1; z++) {
      put(path(x, z) ? 'dirt' : 'grass', x, -1, z);
      if (path(x, z) || (x === r.x0 + 1 && z <= r.z0 + 2) || z === r.z0) continue;   // path, tree trunk, fence row
      const v = rand();
      if (v < 0.22) flora.push({ type: v < 0.08 ? 'poppy' : v < 0.14 ? 'dandelion' : 'tallGrass', x, z });
    }
    H = 7; oakTree(list, rand, r.x0 + 1, 0, r.z0 + 1, 5);
    for (let x = r.x0; x <= r.x1; x++) {                                         // fence along the back
      const cx = x * B + 8, cz = r.z0 * B + 8;
      addBox(g, M.oak, cx - 2, 0, cz - 2, cx + 2, 16, cz + 2);
      if (x < r.x1) for (const y of [6, 12]) addBox(g, M.oak, cx + 2, y, cz - 1, cx + 14, y + 3, cz + 1);
    }
    light = [(r.x0 + 3) * B, 40, (r.z0 + 4) * B];
  }
  g.add(blocks(list, mats), plants(flora, mats));
  g.traverse((o) => { if (o.isInstancedMesh) o.castShadow = true; });
  const lamp = new THREE.PointLight('#ffb35c', kind === 'corner' ? 0.9 : 0.5, 160, 0);   // its own warm light, no shadow
  lamp.position.fromArray(light);
  g.add(lamp);
  g.position.y = 0.05;   // just above floors it overlaps (studio sweep, shadow floor)
  const box = new THREE.Box3(new THREE.Vector3(r.x0 * B, 0, r.z0 * B), new THREE.Vector3((r.x1 + 1) * B, H * B, (r.z1 + 1) * B));
  return { group: g, box };
}

/** The game's own chest (entity/chest/normal.png, 64 x 64 box layout), front towards +Z, centred, standing on y 0. */
function vanillaChest() {
  const t = new THREE.TextureLoader().load('/api/mc/entity/chest/normal.png');
  t.magFilter = t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 1 }), g = new THREE.Group();
  g.add(texBox(mat, 14, 10, 14, 0, 19, 64, 64, 0, 5, 0, true), texBox(mat, 14, 5, 14, 0, 0, 64, 64, 0, 12.5, 0, true), texBox(mat, 2, 4, 1, 0, 0, 64, 64, 0, 9, 7.5, true));
  g.traverse((m) => { m.castShadow = false; });
  return g;
}

export class World {
  /** Bounce light (a cheap stand-in for ray-traced global illumination): render the scene around the character
   *  into a small cube map once, blur it (PMREM) and use it as the environment, so walls, floor and sky
   *  colour the character's shadows the way light bouncing around a room would. */
  bake(intensity = 1) {
    const st = this.stage, sc = st.scene;
    if (!this.group.children.length || intensity <= 0) { sc.environment = null; return; }
    this.cubeRT ||= new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
    this.cubeCam ||= new THREE.CubeCamera(2, 3000, this.cubeRT);
    this.pmrem ||= new THREE.PMREMGenerator(st.renderer);
    this.cubeCam.position.set(0, 22, 0);
    const hidden = sc.children.filter((o) => o !== this.group && !o.isLight && o.visible);   // the character must not light itself
    hidden.forEach((o) => { o.visible = false; });
    const env = sc.environment; sc.environment = null;
    this.cubeCam.update(st.renderer, sc);
    hidden.forEach((o) => { o.visible = true; });
    this.envRT?.dispose();
    this.envRT = this.pmrem.fromCubemap(this.cubeRT.texture);
    sc.environment = this.envRT.texture;
    sc.environmentIntensity = intensity;
    env?.dispose?.();
  }

  /** Room furniture: a PC desk setup behind the character (right of the window), gaming chair, bookshelves, plant,
   *  rug under the character, glowstone ceiling lights and an LED strip. Sizes in skin pixels (1 block = 16). */
  furniture(T) {
    const g = new THREE.Group(), L = (map, extra) => lit(map, extra);
    const M = { wood: L(T.planks), log: L(T.logSide), black: L(T.black), gray: L(T.gray), red: L(T.redWool), rug: L(T.grayWool), pot: L(T.pot),
      leaves: lit(T.leaves, { alphaTest: 0.5 }), books: L(T.bookshelf),
      glow: lit(T.glowstone, { emissive: '#ffcf8a', emissiveIntensity: 1.6, emissiveMap: T.glowstone }),
      lantern: new THREE.MeshStandardMaterial({ color: '#ffcf7a', emissive: '#ffa23d', emissiveIntensity: 2.4 }),
      led: new THREE.MeshStandardMaterial({ color: '#4fd8ff', emissive: '#4fd8ff', emissiveIntensity: 2.5 }),
      rgb: new THREE.MeshStandardMaterial({ color: '#b86bff', emissive: '#b86bff', emissiveIntensity: 2.5 }) };
    this.screenMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveIntensity: 1, emissiveMap: this.screenTex(), roughness: 0.4 });
    M.screen = this.screenMat;
    const box = (...a) => addBox(g, ...a);
    const wall = -96;   // inner face of the back wall
    // Desk (dark oak) right of the window
    box(M.wood, 30, 12, wall, 90, 14, wall + 22);
    for (const [x, z] of [[31, wall + 1], [87, wall + 1], [31, wall + 19], [87, wall + 19]]) box(M.log, x, 0, z, x + 2, 12, z + 2);
    // Two monitors on stands, screens facing the room
    for (const [cx, ang] of [[48, 0.18], [72, -0.18]]) {
      const mon = new THREE.Group(); g.add(mon);
      const part = (m, x0, y0, z0, x1, y1, z1) => { const b = box(m, x0, y0, z0, x1, y1, z1); g.remove(b); mon.add(b); return b; };
      part(M.black, -1, 14, -2, 1, 19, 0);                 // stand
      part(M.black, -5, 14, -3, 5, 14.6, 2);               // foot
      part(M.black, -12, 18, -1.5, 12, 32, 0);             // bezel
      const scr = part(M.screen, -11.3, 18.7, 0, 11.3, 31.3, 0.15); scr.castShadow = false;
      mon.position.set(cx, 0, wall + 8); mon.rotation.y = ang;
    }
    const lampL = new THREE.PointLight('#9fc4ff', 0.9, 70, 0); lampL.position.set(60, 26, wall + 22); g.add(lampL);   // monitor glow on desk / wall
    box(M.gray, 44, 14, wall + 13, 70, 15, wall + 19);     // keyboard
    box(M.black, 76, 14, wall + 14, 80, 15.5, wall + 18);  // mouse
    // PC tower with RGB strip, on the floor right of the desk
    box(M.black, 92 - 10, 0, wall + 1, 92, 22, wall + 21);
    box(M.rgb, 81.6, 2, wall + 21, 82.4, 20, wall + 21.4, false);
    // Gaming chair, pulled out and turned toward the room (so it doesn't hide the monitors)
    {
      const before = g.children.length;
      box(M.black, -7, 0, -7, 7, 1.5, 7);              // base
      box(M.gray, -1, 1.5, -1, 1, 9, 1);               // post
      box(M.black, -8, 9, -8, 8, 11, 8);               // seat
      box(M.black, -8, 11, 6, 8, 33, 9);               // backrest
      box(M.red, -5, 13, 9, -3, 31, 9.3, false); box(M.red, 3, 13, 9, 5, 31, 9.3, false);
      for (const x of [-10, 8]) box(M.black, x, 15, -6, x + 2, 17, 6);   // armrests
      const chair = new THREE.Group();
      chair.add(...g.children.slice(before));
      chair.position.set(80, 0, wall + 46); chair.rotation.y = 1.2;
      g.add(chair);
    }
    // Bookshelves + plant left of the window
    box(M.books, -96, 0, wall, -64, 32, wall + 16);
    box(M.pot, -58, 0, wall + 4, -50, 6, wall + 12);
    box(M.leaves, -59, 6, wall + 3, -49, 16, wall + 13);
    // Rug under the character
    box(M.rug, -40, 0, -36, 40, 0.6, 30, false);
    box(M.red, -36, 0.6, -32, 36, 0.7, -30, false); box(M.red, -36, 0.6, 26, 36, 0.7, 28, false);
    // Glowstone ceiling lights + warm light
    for (const [x, z] of [[-48, -40], [48, -40], [0, 24]]) {
      box(M.glow, x - 8, 94, z - 8, x + 8, 96, z + 8, false);
      const p = new THREE.PointLight('#ffc98a', 0.45, 130, 0); p.position.set(x, 88, z); g.add(p);
    }
    // Hanging lanterns either side of the window (warm pools of light on the wall)
    for (const x of [-46, 46]) {
      box(M.black, x - 0.5, 72, wall + 7.5, x + 0.5, 96, wall + 8.5, false);                 // chain
      box(M.black, x - 3.5, 64, wall + 4.5, x + 3.5, 65, wall + 11.5);                       // cap
      box(M.lantern, x - 3, 57, wall + 5, x + 3, 64, wall + 11, false);                      // glowing body
      box(M.black, x - 3.5, 56, wall + 4.5, x + 3.5, 57, wall + 11.5);                       // base
      const p = new THREE.PointLight('#ffb560', 0.9, 90, 0); p.position.set(x, 58, wall + 14); g.add(p);
    }
    // Wall shelf right of the window with pots and books
    box(M.wood, 54, 58, wall, 94, 60, wall + 8);
    box(M.pot, 57, 60, wall + 1, 63, 65, wall + 7); box(M.leaves, 56, 65, wall, 64, 72, wall + 8);
    box(M.books, 68, 60, wall + 1, 80, 70, wall + 7);
    box(M.red, 83, 60, wall + 2, 87, 68, wall + 6); box(M.gray, 88, 60, wall + 2, 92, 66, wall + 6);
    // LED strip along the top of the back wall
    box(M.led, -96, 90, wall, 96, 91, wall + 0.6, false);
    return g;
  }

  /** Monitor picture: a Minecraft-ish scene until a screen is captured (Screen glow), then that screen. */
  screenTex() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 36;
    const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 36);
    gr.addColorStop(0, '#6fa3ff'); gr.addColorStop(0.6, '#bcd6ff'); x.fillStyle = gr; x.fillRect(0, 0, 64, 36);
    x.fillStyle = '#5a9a35'; x.fillRect(0, 24, 64, 4); x.fillStyle = '#7a5537'; x.fillRect(0, 28, 64, 8);
    x.fillStyle = '#3f7a2a'; x.fillRect(10, 12, 9, 9); x.fillStyle = '#5a4026'; x.fillRect(13, 21, 3, 3);
    x.fillStyle = '#fff'; x.fillRect(40, 5, 14, 3); x.fillRect(44, 3, 7, 2);
    x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(22, 31, 20, 4);   // hotbar
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
    return t;
  }

  /** Show a captured screen on the monitors (video element) or the default picture (null). */
  setScreen(video) {
    if (!this.screenMat) return;
    this.screenMat.emissiveMap = video ? Object.assign(new THREE.VideoTexture(video), { colorSpace: THREE.SRGBColorSpace }) : this.screenTex();
    this.screenMat.needsUpdate = true;
  }

  constructor(stage) {
    this.stage = stage;
    this.group = new THREE.Group();
    this.particles = new Particles();
    stage.scene.add(this.group);
    this.key = null;
    this.onChange = null;   // called once the game's textures arrive, to rebuild with them
  }

  /** scene: settings.scene. showSky: false when the background is transparent / green / an image. */
  apply(scene, modelScale, showSky) {
    const has = scene.world !== 'none' || (scene.set || 'none') !== 'none';
    if (has && !this.loading) {   // try the installed game's textures once; fall back to the drawn ones
      this.loading = loadMcTextures().then((r) => { this.mc = r; this.T = r.T; this.key = null; this.onChange?.(); })
        .catch(() => console.info('Minecraft textures not found: using the built-in drawn textures'));
    }
    const key = `${scene.world}|${scene.set}|${scene.setX}|${scene.sky}|${!!this.mc}` + (scene.world === 'import' ? `|${scene.map}|${scene.mapLight}` : scene.world === 'gamer' ? `|${this.room}|${gearFiles(this.gear)}|${scene.props}` : '');
    if (key !== this.key) this.build(scene);
    this.key = key;
    if (this.sky) this.sky.visible = has && showSky;
    if (this.clouds) this.clouds.visible = has && showSky;
    for (const m of this.mapMats || []) m.color.copy(m.userData.base).multiplyScalar(scene.mapBrightness ?? 1);
    const S = SKIES[scene.sky] || SKIES.day;
    this.stage.scene.fog = scene.world === 'grass' && showSky ? new THREE.Fog(S.fog, 420, 1400) : null;
    return scene.world !== 'none';   // a world replaces the shadow floor; the set alone keeps it
  }

  /** The streamer room: built from blocks (src/rooms.js) with Blockbench props in it, and the desk gear (models/bb/*.bbmodel). */
  async loadGamer(scene) {
    const token = this.mapToken, L = new GLTFLoader(), map = roomMap(this.room);
    const blocks = map && await buildMap(map, { skyLight: { day: 1, sunset: 0.75, night: 0.2 }[scene.sky] ?? 1 }).catch((e) => { console.warn('room', e); return null; });
    const gear = gearFiles(this.gear).filter((f) => this.room !== 'none' || !f.startsWith('bb/chair_'));   // just the desk: no chair
    const parts = await Promise.all([map ? null : ROOMS[this.room]?.[2], ...gear].map((f) => f && (f.startsWith('bb/') ? loadBB(`/models/${f}.bbmodel`) : L.loadAsync(`/models/${f}.glb`).then((g) => g.scene)).catch((e) => { console.warn(`models/${f}`, e); return null; })));
    const props = await Promise.all((scene.props === false ? [] : roomProps(this.room)).map(([m, x, y, z, yaw = 0]) => (m === 'chest' ? Promise.resolve(vanillaChest()) : loadBB(`/models/bb/${m}.bbmodel`)).then((o) => { o.position.set(x, y - 6, z); o.rotation.y = yaw * Math.PI / 180; return o; }).catch((e) => { console.warn(m, e); return null; })));
    if (token !== this.mapToken) return;   // another scene was picked meanwhile
    if (blocks) {
      blocks.group.position.y = -6;   // the desk and chair models stand on y = -6
      blocks.group.traverse((n) => { n.castShadow = false; });   // walls and ceiling would keep the sun off the character
      this.group.add(blocks.group); this.mapMats = blocks.mats;
      this.particles.set(blocks.fx.map((f) => ({ ...f, y: f.y - 6 }))); this.group.add(this.particles.group);
      for (const m of blocks.mats) if (m.emissiveMap) { m.emissiveIntensity = 0.5; m.userData.base.multiplyScalar(0.4); }   // lanterns, fire: bright, not blown out
    }
    for (const o of props) if (o) {
      o.traverse((n) => { if (n.isMesh) { n.castShadow = false; n.material.userData.base = n.material.color.clone(); this.mapMats.push(n.material); } });   // Room brightness slider
      this.group.add(o);
    }
    parts.forEach((o, i) => {
      if (!o) return;
      o.traverse((n) => {
        if (!n.isMesh) return;
        n.receiveShadow = true; n.castShadow = i > 0;
        const m = n.material;
        for (const t of [m.map, m.emissiveMap]) if (t) { t.magFilter = THREE.NearestFilter; t.anisotropy = 8; t.needsUpdate = true; }
        if (m.name === 'glow') { m.emissiveIntensity = 0.65; m.color.multiplyScalar(0.25); }   // lit from inside: light falling on it too would blow it out
        if (!i) { m.userData.base = m.color.clone(); this.mapMats.push(m); }   // Room brightness slider
      });
      this.group.add(o);
    });
    this.gearParts = Object.fromEntries(gear.map((f, k) => [f.slice(3).split('_')[0], parts[k + 1]]).filter(([, o]) => o));   // keyboard, mouse, pad, chair, ...
    this.tintGear(this.colors);
    this.mouse = this.group.getObjectByName('mouse') || null;
    const screens = gear.findIndex((f) => f.startsWith('bb/monitors_'));
    this.monitors = screens >= 0 ? parts[screens + 1] : null;
    if (this.mouse) this.mouseHome = this.mouse.position.clone();
    this.onChange?.();   // light it now that it is there
  }
  /** The monitors stand between the desk and a camera in front: only seen from the side and behind. */
  hideMonitors(cam) { if (this.monitors) this.monitors.visible = cam.position.z < 14; }
  /** Desk mouse, moved by the character's hand. */
  /** Desk gear colours: { keyboard: { tint: '#rrggbb', lights: bool }, mouse, pad, chair, desk, monitors, item }. White = as made. */
  tintGear(colors = {}) {
    this.colors = colors;
    for (const [kind, o] of Object.entries(this.gearParts || {})) {
      const c = colors[kind] || {}, tint = new THREE.Color(c.tint || '#ffffff'), lit = c.lights !== false;
      o.traverse((n) => {
        if (!n.isMesh) return;
        for (const m of [].concat(n.material)) {
          const u = m.userData;
          u.tint0 ||= m.color.clone(); u.emis0 ??= m.emissiveIntensity ?? 0;
          m.color.copy(u.tint0).multiply(tint);
          if (m.emissiveMap) { m.emissiveIntensity = lit ? u.emis0 : 0; if (!lit) m.color.multiplyScalar(2.5); }   // lights off: the glow strip shows its plain colour
        }
      });
    }
  }
  /** Particles move on (dt s); the Particles switch turns them off. */
  fx(dt, on, cam) { this.particles.update(dt, on, cam); }
  moveMouse(m) { if (this.mouse?.parent && m) this.mouse.position.set(this.mouseHome.x + m[0], this.mouseHome.y, this.mouseHome.z + m[1]); }

  build(scene) {
    this.mouse = null;
    for (const o of [...this.group.children]) { this.group.remove(o); o.traverse((n) => { n.geometry?.dispose(); }); }
    this.sky = this.clouds = this.setBox = null;
    this.mapCams = []; this.mapMats = []; this.mapToken = (this.mapToken || 0) + 1;   // a map still loading is dropped
    const world = scene.world, set = scene.set || 'none';
    if (world === 'none' && set === 'none') return;
    if (world === 'import') { this.addSky(scene); this.loadMap(scene); return; }   // no clouds (they cut through tall maps); the map is its own set
    const T = (this.T ||= makeTextures());
    const glass = lit(T.glass, { transparent: true, depthWrite: false });
    const cut = (map) => lit(map, { alphaTest: 0.5, side: THREE.DoubleSide });
    const six = (side, top, bottom = top) => [lit(side), lit(side), lit(top), lit(bottom), lit(side), lit(side)];
    const mats = {
      grass: six(T.grassSide, T.grassTop, T.dirt), dirt: lit(T.dirt), planks: lit(T.planks), log: six(T.logSide, T.logTop),
      glass, bookshelf: six(T.bookshelf, T.planks), oakLog: six(T.oakLog, T.oakLogTop || T.logTop), leaves: cut(T.leaves),
      poppy: cut(T.poppy), dandelion: cut(T.dandelion), tallGrass: cut(T.tallGrass),
      oakPlanks: lit(T.oakPlanks), concrete: lit(T.concrete),
      glowstone: lit(T.glowstone, { emissive: '#ffcf8a', emissiveIntensity: 1.4, emissiveMap: T.glowstone }),
    };
    this.T = T;
    if (scene.sky === 'night') for (const k of ['grass', 'dirt', 'leaves', 'oakLog', 'poppy', 'dandelion', 'tallGrass']) [].concat(mats[k]).forEach((m) => m.color.set('#2c3655'));   // moonlit outside
    const hole = set !== 'none' && setRect(scene);
    if (hole) { const S = buildSet(set, mats, T, hole); this.group.add(S.group); this.setBox = S.box; }
    if (world === 'none') return;
    if (world === 'gamer') { if (this.room !== 'none' && this.room !== 'studio') this.addSky(scene); this.loadGamer(scene); return; }
    if (world === 'studio') { this.group.add(studioRoom()); return; }   // no sky / clouds: a closed backdrop
    this.group.add(grassField(mats, world === 'house' ? { x0: -6, x1: 5, z0: -4, z1: 3, floor: 'planks' } : world === 'room' ? MC_ROOM : false, hole));
    if (world === 'house') this.group.add(darkOakRoom(mats));
    if (world === 'room') { this.group.add(mcRoom(mats)); this.group.add(this.furniture(T)); }
    const S = this.addSky(scene);
    this.clouds = makeClouds(cloudMask(this.mc?.clouds));
    this.clouds.material.color.set(S.cloud); this.clouds.material.emissive.set(S.cloudShade);
    this.group.add(this.clouds);
  }

  addSky(scene) {
    const S = SKIES[scene.sky] || SKIES.day, u = (this.sky = makeSky()).material.uniforms;
    for (const k of ['top', 'mid', 'horizon', 'ground', 'sun']) u[k].value.set(S[k]);
    u.sunDir.value.fromArray(S.sunDir).normalize();
    u.stars.value = S.stars || 0;
    this.group.add(this.sky);
    return S;
  }

  /** Imported Minecraft map (data/maps, see mcmap.js / mapmesh.js). Async: adds itself when ready, then onChange re-bakes. */
  async loadMap(scene) {
    const token = (this.mapToken = (this.mapToken || 0) + 1), name = scene.map;
    if (!name) return;
    try {
      this.mapCache ||= {};
      const map = (this.mapCache[name] ||= await fetch(`/api/map/${encodeURIComponent(name)}`).then(async (r) => { if (!r.ok) throw new Error(await r.text()); return r.json(); }));
      const r = await buildMap(map, { baked: scene.mapLight !== false, skyLight: { day: 1, sunset: 0.75, night: 0.2 }[scene.sky] ?? 1, onWarn: (m) => this.onWarn?.(m) });
      if (token !== this.mapToken) { r.group.traverse((n) => n.geometry?.dispose()); return; }
      this.group.add(r.group);
      this.mapMats = r.mats; this.mapCams = r.cams;
      this.particles.set(r.fx); this.group.add(this.particles.group);
      console.info(`Map ${name}: ${map.size.join('x')}, ${r.faces} faces, ${r.lights} lights, ${r.cams.length} cameras`);
      this.onChange?.(); this.onMap?.();
    } catch (e) {
      delete this.mapCache?.[name];
      console.warn('Map import failed:', e); this.onWarn?.(`Could not load map ${name}: ${e.message}`);
    }
  }

  /** Clouds drift slowly along +x and wrap, like in game. */
  tick(dt) {
    const c = this.clouds;
    if (!c?.visible) return;
    c.position.x = (c.position.x + dt * 3) % c.userData.width;
  }
}
