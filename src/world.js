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
  T.oakPlanks = tex(({ px, pick, r }) => {
    const off = [4, 12, 7, 1];
    each((x, y) => { const row = y >> 2; px(x, y, y % 4 === 3 || x === off[row] ? '#6e5332' : r() < 0.15 ? '#9c7f4e' : pick(['#b8945f', '#af8f55', '#a2824e', '#bc9862'])); });
  }, 15);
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
  day: { top: '#2f7fe0', mid: '#5fa8f0', horizon: '#b4dcff', ground: '#8fb3d6', sun: '#fff4d6', sunDir: [0.55, 0.62, -0.56], cloud: '#ffffff', cloudShade: '#c9d9ef', fog: '#b4dcff' },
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
const GRASS_TINT = '#91bd59', FOLIAGE_TINT = '#77ab2f';
async function loadMcTextures() {
  const img = (name) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = `/api/mc/${name}.png`; });
  const toTex = (canvas) => {
    const t = new THREE.CanvasTexture(canvas);
    t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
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
    'glass', 'bookshelf', 'oak_log', 'oak_log_top', 'oak_leaves', 'poppy', 'dandelion', 'oak_planks', 'white_concrete'];
  const I = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await img(`block/${n}`)])));
  const grassPlant = await img('block/short_grass').catch(() => img('block/grass'));
  const clouds = await img('environment/clouds').catch(() => null);
  return {
    T: {
      grassTop: draw(I.grass_block_top, GRASS_TINT), grassSide: draw(I.grass_block_side, null, I.grass_block_side_overlay, GRASS_TINT), dirt: draw(I.dirt),
      planks: draw(I.dark_oak_planks), logSide: draw(I.dark_oak_log), logTop: draw(I.dark_oak_log_top), glass: draw(I.glass), bookshelf: draw(I.bookshelf),
      oakLog: draw(I.oak_log), oakLogTop: draw(I.oak_log_top), leaves: draw(I.oak_leaves, FOLIAGE_TINT), poppy: draw(I.poppy), dandelion: draw(I.dandelion),
      tallGrass: draw(grassPlant, GRASS_TINT), oakPlanks: draw(I.oak_planks), concrete: draw(I.white_concrete, '#2a3350'),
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

/** room: false, or the floor area { x0, x1, z0, z1, floor, trees } that a building stands on. */
function grassField(mats, room) {
  const r = rng(5), list = [], flora = [], clump = noise2(11), bed = noise2(23);
  for (let x = -20; x < 20; x++) for (let z = -30; z < 8; z++) {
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

  constructor(stage) {
    this.stage = stage;
    this.group = new THREE.Group();
    stage.scene.add(this.group);
    this.key = null;
    this.onChange = null;   // called once the game's textures arrive, to rebuild with them
  }

  /** scene: settings.scene. showSky: false when the background is transparent / green / an image. */
  apply(scene, modelScale, showSky) {
    const has = scene.world !== 'none';
    if (has && !this.loading) {   // try the installed game's textures once; fall back to the drawn ones
      this.loading = loadMcTextures().then((r) => { this.mc = r; this.T = r.T; this.key = null; this.onChange?.(); })
        .catch(() => console.info('Minecraft textures not found: using the built-in drawn textures'));
    }
    const key = `${scene.world}|${scene.sky}|${!!this.mc}`;
    if (key !== this.key) this.build(scene);
    this.key = key;
    if (this.sky) this.sky.visible = this.clouds.visible = has && showSky;
    const S = SKIES[scene.sky] || SKIES.day;
    this.stage.scene.fog = has && scene.world === 'grass' && showSky ? new THREE.Fog(S.fog, 420, 1400) : null;
    return has;
  }

  build(scene) {
    for (const o of [...this.group.children]) { this.group.remove(o); o.traverse((n) => { n.geometry?.dispose(); }); }
    this.sky = this.clouds = null;
    const world = scene.world;
    if (world === 'none') return;
    const T = (this.T ||= makeTextures());
    const glass = lit(T.glass, { transparent: true, depthWrite: false });
    const cut = (map) => lit(map, { alphaTest: 0.5, side: THREE.DoubleSide });
    const six = (side, top, bottom = top) => [lit(side), lit(side), lit(top), lit(bottom), lit(side), lit(side)];
    const mats = {
      grass: six(T.grassSide, T.grassTop, T.dirt), dirt: lit(T.dirt), planks: lit(T.planks), log: six(T.logSide, T.logTop),
      glass, bookshelf: six(T.bookshelf, T.planks), oakLog: six(T.oakLog, T.oakLogTop || T.logTop), leaves: cut(T.leaves),
      poppy: cut(T.poppy), dandelion: cut(T.dandelion), tallGrass: cut(T.tallGrass),
      oakPlanks: lit(T.oakPlanks), concrete: lit(T.concrete),
    };
    if (world === 'studio') { this.group.add(studioRoom()); return; }   // no sky / clouds: a closed backdrop
    this.group.add(grassField(mats, world === 'house' ? { x0: -6, x1: 5, z0: -4, z1: 3, floor: 'planks' } : world === 'room' ? MC_ROOM : false));
    if (world === 'house') this.group.add(darkOakRoom(mats));
    if (world === 'room') this.group.add(mcRoom(mats));
    const S = SKIES[scene.sky] || SKIES.day, u = (this.sky = makeSky()).material.uniforms;
    for (const k of ['top', 'mid', 'horizon', 'ground', 'sun']) u[k].value.set(S[k]);
    u.sunDir.value.fromArray(S.sunDir).normalize();
    this.clouds = makeClouds(cloudMask(this.mc?.clouds));
    this.clouds.material.color.set(S.cloud); this.clouds.material.emissive.set(S.cloudShade);
    this.group.add(this.sky, this.clouds);
  }

  /** Clouds drift slowly along +x and wrap, like in game. */
  tick(dt) {
    const c = this.clouds;
    if (!c?.visible) return;
    c.position.x = (c.position.x + dt * 3) % c.userData.width;
  }
}
