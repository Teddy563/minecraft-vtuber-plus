// Imported Minecraft maps (/api/map/<name>, see mcmap.js): one merged, face-culled mesh per texture, the game's own
// block textures, Minecraft-style baked light (sky + block light flood fill, smooth light + vertex AO) in vertex colours,
// warm point lights at emitters near the spawn, and the map's [cam:name] cameras.
// First version shapes: full cubes, plus slabs, stairs, carpets, snow layers, fence / wall posts, panes, doors and
// trapdoors as simple boxes; plants and torches as crossed quads; lanterns as small glowing boxes. Signs, rails,
// buttons, ladders, vines and the like are skipped.
import * as THREE from 'three';

const B = 16;
export const GRASS_TINT = '#91bd59', FOLIAGE_TINT = '#77ab2f';
const TINTS = { grass_block_top: GRASS_TINT, grass_block_side_overlay: GRASS_TINT, short_grass: GRASS_TINT, grass: GRASS_TINT, tall_grass_top: GRASS_TINT,
  tall_grass_bottom: GRASS_TINT, fern: GRASS_TINT, large_fern_top: GRASS_TINT, large_fern_bottom: GRASS_TINT, sugar_cane: GRASS_TINT,
  oak_leaves: FOLIAGE_TINT, jungle_leaves: FOLIAGE_TINT, acacia_leaves: FOLIAGE_TINT, dark_oak_leaves: FOLIAGE_TINT, mangrove_leaves: '#8db127',
  vine: FOLIAGE_TINT, spruce_leaves: '#619961', birch_leaves: '#80a755', water_still: '#3f76e4', lily_pad: '#208030' };

// Light emitted (0-15), as in game. Soul fire is dimmer and blue.
const EMIT = { torch: 14, wall_torch: 14, lantern: 15, glowstone: 15, sea_lantern: 15, shroomlight: 15, jack_o_lantern: 15, lava: 15,
  soul_torch: 10, soul_wall_torch: 10, soul_lantern: 10, end_rod: 14, beacon: 15, ochre_froglight: 15, verdant_froglight: 15, pearlescent_froglight: 15,
  magma_block: 3, crying_obsidian: 10, redstone_lamp: 15, campfire: 15, soul_campfire: 10, redstone_torch: 7, redstone_wall_torch: 7, glow_lichen: 7, fire: 15, soul_fire: 10, furnace_front_on: 13 };
const emits = (name, props) => (props.lit === 'false' || (name === 'redstone_lamp' && props.lit !== 'true')) ? 0 : EMIT[name] || 0;

const SKIP = /(^|_)(sign|banner|button|lever|rail|redstone_wire|tripwire|tripwire_hook|pressure_plate|ladder|vines?|lichen|item_frame|skull|head|scaffolding|cobweb|bubble_column)$/;
const CROSS = /(torch|sapling|tulip|orchid|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|dandelion|poppy|^short_grass|^grass$|^tall_grass|^fern|large_fern|dead_bush|^(red|brown|crimson|warped)_fungus|^(red|brown)_mushroom$|sugar_cane|_roots$|sprouts$|sweet_berry_bush|torchflower|pink_petals|bamboo_sapling|wheat|carrots|potatoes|beetroots)$/;
const SMALL = /(chest|_bed|^cake|flower_pot|^potted_|candle|campfire|anvil|enchanting_table|hopper|cauldron|brewing_stand|end_rod|^chain$|lectern|bell|grindstone|stonecutter|composter|daylight_detector|repeater|comparator|sea_pickle|turtle_egg|conduit|lightning_rod|dripstone|amethyst_cluster|_bud$|lily_pad|bamboo$)/;

/** What a block is: shape boxes (block units), how it's drawn, which texture per face slot. */
function blockInfo(name, props) {
  const I = { name, boxes: null, cross: false, opaque: false, mat: 'solid', cullSame: false, emit: emits(name, props), tex: null, special: null };
  if (name === 'air' || SKIP.test(name)) return null;
  const half = props.half === 'top' || props.type === 'top';
  if (name === 'lantern' || name === 'soul_lantern') { const h = props.hanging === 'true' ? 6 / 16 : 0; I.special = name; I.boxes = [[5 / 16, 1 / 16 + h, 5 / 16, 11 / 16, 8 / 16 + h, 11 / 16], [6 / 16, 8 / 16 + h, 6 / 16, 10 / 16, 10 / 16 + h, 10 / 16]]; return I; }
  if (CROSS.test(name)) { I.cross = true; I.mat = 'cutout'; I.tex = texCandidates(name, name, props); return I; }
  if (name === 'chain' || name === 'iron_chain') { I.cross = true; I.mat = 'cutout'; I.tex = { all: ['chain', 'iron_chain'] }; return I; }
  if (name === 'fire' || name === 'soul_fire') { I.cross = true; I.mat = 'cutout'; I.tex = { all: [`${name}_0`] }; return I; }
  let base = name;
  if (/_slab$/.test(name)) {
    base = name.replace(/_slab$/, '');
    I.boxes = [props.type === 'double' ? null : half ? [0, 0.5, 0, 1, 1, 1] : [0, 0, 0, 1, 0.5, 1]].filter(Boolean);
    if (props.type === 'double') { I.boxes = null; I.opaque = true; }
  } else if (/_stairs$/.test(name)) {
    base = name.replace(/_stairs$/, '');
    const [y0, y1] = half ? [0.5, 1] : [0, 0.5], [u0, u1] = half ? [0, 0.5] : [0.5, 1];   // slab part, then the high back half
    const back = { north: [0, u0, 0, 1, u1, 0.5], south: [0, u0, 0.5, 1, u1, 1], west: [0, u0, 0, 0.5, u1, 1], east: [0.5, u0, 0, 1, u1, 1] }[props.facing] || [0, u0, 0, 1, u1, 0.5];
    I.boxes = [[0, y0, 0, 1, y1, 1], back];
  } else if (/_carpet$/.test(name)) { base = name === 'moss_carpet' ? 'moss_block' : name.replace(/_carpet$/, '_wool'); I.boxes = [[0, 0, 0, 1, 1 / 16, 1]]; }
  else if (name === 'snow') { I.boxes = [[0, 0, 0, 1, (+props.layers || 1) / 8, 1]]; }
  else if (/_fence$/.test(name)) { base = name.replace(/_fence$/, ''); I.boxes = [[6 / 16, 0, 6 / 16, 10 / 16, 1, 10 / 16]]; }
  else if (/_fence_gate$/.test(name)) { base = name.replace(/_fence_gate$/, ''); I.boxes = [props.facing === 'east' || props.facing === 'west' ? [7 / 16, 5 / 16, 0, 9 / 16, 1, 1] : [0, 5 / 16, 7 / 16, 1, 1, 9 / 16]]; I.mat = 'cutout'; }
  else if (/_wall$/.test(name)) { base = name.replace(/_wall$/, ''); I.boxes = [[4 / 16, 0, 4 / 16, 12 / 16, 1, 12 / 16]]; }
  else if (/(_pane|iron_bars)$/.test(name)) {
    base = name.replace(/_pane$/, ''); I.mat = 'cutout'; I.cullSame = true;
    const ew = props.east === 'true' || props.west === 'true', ns = props.north === 'true' || props.south === 'true';
    I.boxes = [];
    if (ew || !ns) I.boxes.push([0, 0, 7 / 16, 1, 1, 9 / 16]);
    if (ns) I.boxes.push([7 / 16, 0, 0, 9 / 16, 1, 1]);
  } else if (/_door$/.test(name)) {
    I.tex = { all: [`${name}_${props.half === 'upper' ? 'top' : 'bottom'}`] }; I.mat = 'cutout';
    const t = 3 / 16;   // closed door sits on the side opposite its facing
    I.boxes = [{ north: [0, 0, 1 - t, 1, 1, 1], south: [0, 0, 0, 1, 1, t], west: [1 - t, 0, 0, 1, 1, 1], east: [0, 0, 0, t, 1, 1] }[props.facing] || [0, 0, 0, 1, 1, t]];
  } else if (/_trapdoor$/.test(name)) {
    I.mat = 'cutout';
    const t = 3 / 16;
    I.boxes = [props.open === 'true' ? ({ north: [0, 0, 1 - t, 1, 1, 1], south: [0, 0, 0, 1, 1, t], west: [1 - t, 0, 0, 1, 1, 1], east: [0, 0, 0, t, 1, 1] }[props.facing] || [0, 0, 0, 1, 1, t])
      : half ? [0, 1 - t, 0, 1, 1, 1] : [0, 0, 0, 1, t, 1]];
  } else if (name === 'enchanting_table') { I.boxes = [[0, 0, 0, 1, 12 / 16, 1]]; I.mat = 'cutout';
  } else if (SMALL.test(name)) { I.boxes = [[1 / 16, 0, 1 / 16, 15 / 16, 14 / 16, 15 / 16]]; if (/^potted_/.test(name)) base = 'flower_pot'; I.mat = 'cutout'; }
  else if (/leaves$/.test(name)) I.mat = 'cutout';
  else if (/(^|_)glass$/.test(name)) { I.mat = /stained|tinted/.test(name) ? 'blend' : 'cutout'; I.cullSame = true; }
  else if (/^(ice|slime_block|honey_block)$/.test(name)) { I.mat = 'blend'; I.cullSame = true; }
  else if (name === 'water' || name === 'bubble_column') { I.mat = 'blend'; I.cullSame = true; I.tex = { all: ['water_still'] }; }
  else if (name === 'lava') { I.cullSame = true; I.tex = { all: ['lava_still'] }; }
  else if (/(^|_)(mangrove_roots|spawner|trial_spawner|vault)$/.test(name)) I.mat = 'cutout';
  else I.opaque = true;
  if (!I.boxes && !I.opaque && I.mat === 'solid') I.opaque = true;
  if (I.boxes) I.opaque = false;
  if (!I.tex) I.tex = texCandidates(name, base, props);
  return I;
}

/** Texture candidates per face slot, most specific first. */
function texCandidates(name, base, props) {
  const wood = /^(stripped_)?(.+)_(wood|hyphae)$/.exec(name);
  if (wood) { const log = name.replace(/_wood$/, '_log').replace(/_hyphae$/, '_stem'); return { all: [log] }; }
  if (name === 'grass_block') return { top: ['grass_block_top'], bottom: ['dirt'], side: ['grass_block_side'] };
  if (/^(podzol|mycelium|dirt_path|farmland)$/.test(name)) return { top: [`${name}_top`, name], bottom: ['dirt'], side: [`${name}_side`, 'dirt'] };
  if (name === 'snow') return { all: ['snow'] };
  if (name === 'redstone_lamp' && props.lit === 'true') return { all: ['redstone_lamp_on'] };
  const derived = base === name ? [] : [base, base + 's', base + '_planks', base + '_block', base.replace(/_brick$/, '_bricks'), base.replace(/_tile$/, '_tiles')];
  const n = name;
  return {
    side: [n, `${n}_side`, `${n}_front`, ...derived],
    top: [`${n}_top`, `${n}_end`, n, `${n}_side`, ...derived.flatMap((d) => [`${d}_top`, d])],
    bottom: [`${n}_bottom`, `${n}_top`, `${n}_end`, n, `${n}_side`, ...derived.flatMap((d) => [`${d}_bottom`, `${d}_top`, d])],
  };
}

// ---- Textures from the installed game (first animation frame, biome tint) ---------------------------------------
const texCache = new Map();
let indexP;
const loadIndex = () => (indexP ||= fetch('/api/mc/index.json').then((r) => r.json()).then((a) => new Set(a)).catch(() => new Set()));
function loadTex(name) {
  if (!texCache.has(name)) {
    texCache.set(name, new Promise((ok) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = c.height = 16;
        const ctx = c.getContext('2d'), w = img.width;
        const layer = (im, tint) => {
          const l = document.createElement('canvas'); l.width = l.height = 16;
          const lc = l.getContext('2d'); lc.drawImage(im, 0, 0, w, w, 0, 0, 16, 16);
          if (tint) { lc.globalCompositeOperation = 'multiply'; lc.fillStyle = tint; lc.fillRect(0, 0, 16, 16); lc.globalCompositeOperation = 'destination-in'; lc.drawImage(im, 0, 0, w, w, 0, 0, 16, 16); }
          ctx.drawImage(l, 0, 0);
        };
        layer(img, TINTS[name]);
        const done = () => {
          const t = new THREE.CanvasTexture(c);
          t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
          ok(t);
        };
        if (name !== 'grass_block_side') return done();
        const o = new Image(); o.onload = () => { layer(o, GRASS_TINT); done(); }; o.onerror = done; o.src = '/api/mc/block/grass_block_side_overlay.png';
      };
      img.onerror = () => ok(null);
      img.src = `/api/mc/block/${name}.png`;
    }));
  }
  return texCache.get(name);
}

// ---- Light ---------------------------------------------------------------------------------------------------
/** Flood fill: light drops by 1 per block through non-opaque cells (bucket queue, brightest first). */
function flood(light, opaque, X, Y, Z) {
  const buckets = Array.from({ length: 16 }, () => []), XZ = X * Z;
  for (let i = 0; i < light.length; i++) if (light[i] > 1) buckets[light[i]].push(i);
  for (let l = 15; l > 1; l--) {
    const q = buckets[l];
    for (let k = 0; k < q.length; k++) {
      const i = q[k];
      if (light[i] !== l) continue;
      const x = i % X, z = ((i / X) | 0) % Z, y = (i / XZ) | 0;
      const nb = [x > 0 && i - 1, x < X - 1 && i + 1, z > 0 && i - X, z < Z - 1 && i + X, y > 0 && i - XZ, y < Y - 1 && i + XZ];
      for (const n of nb) if (n !== false && !opaque[n] && light[n] < l - 1) { light[n] = l - 1; buckets[l - 1].push(n); }
    }
  }
}

// Minecraft lightmap with brightness "Bright": level 0-15 -> 0..1.
const LUT = Array.from({ length: 16 }, (_, l) => { const f = l / 15, b = f / (4 - 3 * f); return 0.04 + 0.96 * (1 - (1 - b) ** 4); });

// ---- Faces ---------------------------------------------------------------------------------------------------
// Per face: normal axis/sign, the 4 corners (CCW seen from outside) as functions of the box, and uv rects.
const FACES = [
  { d: [1, 0, 0], slot: 'side', c: (b) => [[b[3], b[1], b[5]], [b[3], b[1], b[2]], [b[3], b[4], b[2]], [b[3], b[4], b[5]]], uv: (b) => [1 - b[5], 1 - b[2], b[1], b[4]] },
  { d: [-1, 0, 0], slot: 'side', c: (b) => [[b[0], b[1], b[2]], [b[0], b[1], b[5]], [b[0], b[4], b[5]], [b[0], b[4], b[2]]], uv: (b) => [b[2], b[5], b[1], b[4]] },
  { d: [0, 1, 0], slot: 'top', c: (b) => [[b[0], b[4], b[5]], [b[3], b[4], b[5]], [b[3], b[4], b[2]], [b[0], b[4], b[2]]], uv: (b) => [b[0], b[3], 1 - b[5], 1 - b[2]] },
  { d: [0, -1, 0], slot: 'bottom', c: (b) => [[b[0], b[1], b[2]], [b[3], b[1], b[2]], [b[3], b[1], b[5]], [b[0], b[1], b[5]]], uv: (b) => [b[0], b[3], b[2], b[5]] },
  { d: [0, 0, 1], slot: 'side', c: (b) => [[b[0], b[1], b[5]], [b[3], b[1], b[5]], [b[3], b[4], b[5]], [b[0], b[4], b[5]]], uv: (b) => [b[0], b[3], b[1], b[4]] },
  { d: [0, 0, -1], slot: 'side', c: (b) => [[b[3], b[1], b[2]], [b[0], b[1], b[2]], [b[0], b[4], b[2]], [b[3], b[4], b[2]]], uv: (b) => [1 - b[3], 1 - b[0], b[1], b[4]] },
];
const FULL = [0, 0, 0, 1, 1, 1];
// Lantern texture: [body, cap] x [sides, top and bottom], as [u0, u1, v0, v1]
const LANTERN_UV = [[[0, 6 / 16, 7 / 16, 14 / 16], [0, 6 / 16, 1 / 16, 7 / 16]], [[1 / 16, 5 / 16, 14 / 16, 1], [1 / 16, 5 / 16, 2 / 16, 6 / 16]]];
const onEdge = (f, b) => (f.d[0] > 0 ? b[3] === 1 : f.d[0] < 0 ? b[0] === 0 : f.d[1] > 0 ? b[4] === 1 : f.d[1] < 0 ? b[1] === 0 : f.d[2] > 0 ? b[5] === 1 : b[2] === 0);

/**
 * Build the map. Returns { group, cams: [{ name, pos, target }], lights: n } with everything already moved so the
 * [vtuber] spawn is at the origin facing +Z. opts: { baked, skyLight (0..1, sky brightness for day / night), onWarn }
 */
export async function buildMap(map, opts = {}) {
  const [X, Y, Z] = map.size, XZ = X * Z, N = X * Y * Z;
  const bytes = Uint8Array.from(atob(map.data), (ch) => ch.charCodeAt(0));
  const data = new Uint16Array(bytes.buffer);
  const infos = map.palette.map((p) => blockInfo(p.name, p.props || {}));
  // Textures: first candidate that exists in the game; grey when none (logged once per block).
  const have = await loadIndex(), missing = new Set();
  const pick = (cands, name) => { const t = cands.find((c) => have.has(c)); if (!t) missing.add(name); return t || null; };
  for (const I of infos) {
    if (!I) continue;
    if (I.special) continue;
    const t = I.tex, all = t.all && pick(t.all, I.name);
    I.faces = { side: all || (t.side && pick(t.side, I.name)), top: all || pick(t.top || t.side, I.name), bottom: all || pick(t.bottom || t.side, I.name) };
    if (I.cross) I.faces.side = all || pick([I.name, `${I.name}_top`, I.name.replace(/^potted_/, ''), I.name.replace('wall_', '')], I.name);
  }
  if (missing.size) console.warn(`Map: no texture for ${missing.size} block(s), drawn grey:`, [...missing].join(', '));
  const texNames = new Set();
  for (const I of infos) if (I?.special) texNames.add(I.special);
  for (const I of infos) if (I?.faces) for (const v of Object.values(I.faces)) if (v) texNames.add(v);
  const tex = Object.fromEntries(await Promise.all([...texNames].map(async (n) => [n, await loadTex(n)])));

  // Grid: opaque cells and light
  const opaque = new Uint8Array(N), sky = new Uint8Array(N), blk = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const I = infos[data[i]]; if (I?.opaque) opaque[i] = 1; if (I?.emit) blk[i] = I.emit; }
  if (opts.baked !== false) {
    for (let x = 0; x < X; x++) for (let z = 0; z < Z; z++) for (let y = Y - 1; y >= 0; y--) { const i = x + z * X + y * XZ; if (opaque[i]) break; sky[i] = 15; }
    // Outside the box counts as open air: cells on the sides see the sky through it.
    for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) for (let z = 0; z < Z; z++) {
      if (x && z && x < X - 1 && z < Z - 1) continue;
      const i = x + z * X + y * XZ; if (!opaque[i] && sky[i] < 14) sky[i] = 14;
    }
    flood(sky, opaque, X, Y, Z); flood(blk, opaque, X, Y, Z);
  }
  const skyMul = opts.skyLight ?? 1;
  const cell = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= X || y >= Y || z >= Z ? -1 : x + z * X + y * XZ);
  const col = (s, b, ao, out) => {   // sky + warm block light, AO; to linear for three.js
    const S = LUT[s | 0] * skyMul + (LUT[Math.ceil(s)] - LUT[s | 0]) * (s % 1) * skyMul, Bl = LUT[b | 0] + (LUT[Math.ceil(b)] - LUT[b | 0]) * (b % 1);
    const r = Math.max(S, Bl), g = Math.max(S, Bl * 0.93), bl = Math.max(S, Bl * 0.8);
    out.push((r * ao) ** 2.2, (g * ao) ** 2.2, (bl * ao) ** 2.2);
  };
  const lightAt = (i) => (i < 0 ? [15, 0] : [sky[i], blk[i]]);

  // Spawn (block the sign stood in) -> origin; facing snapped to 90 degrees.
  let sp = map.markers?.spawn;
  if (!sp) {
    const x = X >> 1, z = Z >> 1; let y = Y;
    while (y > 0 && !opaque[cell(x, y - 1, z)]) y--;
    sp = { x, y, z, facing: 0 };
    opts.onWarn?.('No [vtuber] sign in this map: standing in the middle');
  }
  const ox = sp.x + 0.5, oy = sp.y, oz = sp.z + 0.5;

  const groups = new Map();   // key -> { pos, nrm, uv, col, idx, mat }
  const G = (key) => { let g = groups.get(key); if (!g) groups.set(key, (g = { pos: [], nrm: [], uv: [], col: [], idx: [] })); return g; };
  const quad = (g, corners, n, uv, cols, flip) => {
    const v0 = g.pos.length / 3;
    for (const [x, y, z] of corners) { g.pos.push((x - ox) * B, (y - oy) * B, (z - oz) * B); g.nrm.push(...n); }
    g.uv.push(uv[0], uv[2], uv[1], uv[2], uv[1], uv[3], uv[0], uv[3]);
    g.col.push(...cols);
    if (flip) g.idx.push(v0 + 1, v0 + 2, v0 + 3, v0 + 1, v0 + 3, v0); else g.idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
  };
  const emitters = [], fx = [];
  let faces = 0;
  const ONE = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], baked = opts.baked !== false;
  for (let y = 0; y < Y; y++) for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) {
    const i = x + z * X + y * XZ, I = infos[data[i]];
    if (!I) continue;
    const fk = /enchanting_table/.test(I.name) ? 'enchant' : /campfire|^(soul_)?fire$/.test(I.name) ? 'smoke' : /torch$/.test(I.name) ? 'flame' : null;
    if (fk) fx.push({ kind: fk, x: (x - ox + 0.5) * B, y: (y - oy) * B, z: (z - oz + 0.5) * B });
    if (I.emit >= 10) emitters.push({ x, y, z, emit: I.emit, soul: I.name.startsWith('soul') });
    const own = lightAt(i), flat = [];
    if (baked) for (let k = 0; k < 4; k++) col(own[0], own[1], 1, flat);
    if (I.cross) {
      const g = G(`${I.faces.side}|cutout${/fire/.test(I.name) ? '|glow' : ''}`), a = 0.15, b2 = 0.85;
      if (/chain$/.test(I.name)) {   // the game's chain: two 3 px strips crossed at 45 degrees, links from the left 6 px of the texture
        const h = 1.5 / 16 / Math.SQRT2, lo = 0.5 - h, hi = 0.5 + h;
        quad(g, [[x + lo, y, z + lo], [x + hi, y, z + hi], [x + hi, y + 1, z + hi], [x + lo, y + 1, z + lo]], [0.7, 0, -0.7], [0, 3 / 16, 0, 1], baked ? flat : ONE);
        quad(g, [[x + lo, y, z + hi], [x + hi, y, z + lo], [x + hi, y + 1, z + lo], [x + lo, y + 1, z + hi]], [0.7, 0, 0.7], [3 / 16, 6 / 16, 0, 1], baked ? flat : ONE);
        faces += 2; continue;
      }
      quad(g, [[x + a, y, z + a], [x + b2, y, z + b2], [x + b2, y + 1, z + b2], [x + a, y + 1, z + a]], [0.7, 0, -0.7], [0, 1, 0, 1], baked ? flat : ONE);
      quad(g, [[x + a, y, z + b2], [x + b2, y, z + a], [x + b2, y + 1, z + a], [x + a, y + 1, z + b2]], [0.7, 0, 0.7], [0, 1, 0, 1], baked ? flat : ONE);
      faces += 2; continue;
    }
    for (const b of I.boxes || [FULL]) {
      const bx = [x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5]];
      for (const f of FACES) {
        const edge = onEdge(f, b), n = edge ? cell(x + f.d[0], y + f.d[1], z + f.d[2]) : i;
        if (edge && n >= 0) { if (opaque[n]) continue; if (I.cullSame && infos[data[n]]?.name === I.name) continue; }
        const key = I.special ? I.special : `${I.faces[f.slot]}|${I.mat}${I.emit && !I.boxes ? '|glow' : ''}`;
        const corners = f.c(bx);
        let cols = ONE, flip = false;
        if (baked && edge && !I.boxes) {
          // Smooth light + AO (0fps): the 3 cells around each corner in the layer the face looks into.
          cols = []; const ao = [];
          const ax = f.d[0] ? [1, 2] : f.d[1] ? [0, 2] : [0, 1];   // tangent axes
          const nc = [x + f.d[0], y + f.d[1], z + f.d[2]];
          for (const c of corners) {
            const s = ax.map((a) => (c[a] > [x, y, z][a] + 0.5 ? 1 : -1));
            const p1 = [...nc], p2 = [...nc]; p1[ax[0]] += s[0]; p2[ax[1]] += s[1];
            const p3 = [...nc]; p3[ax[0]] += s[0]; p3[ax[1]] += s[1];
            const c1 = cell(...p1), c2 = cell(...p2), c3 = cell(...p3);
            const o1 = c1 >= 0 && opaque[c1], o2 = c2 >= 0 && opaque[c2], o3 = c3 >= 0 && opaque[c3];
            const a = o1 && o2 ? 0 : 3 - o1 - o2 - o3;
            let ss = 0, sb = 0, k = 0;
            for (const [cc, oo] of [[n, 0], [c1, o1], [c2, o2], [c3, o1 && o2 ? 1 : o3]]) if (!oo) { const L = lightAt(cc); ss += L[0]; sb += L[1]; k++; }
            ao.push(a);
            col(ss / k, sb / k, [0.45, 0.62, 0.8, 1][a], cols);
          }
          flip = ao[0] + ao[2] < ao[1] + ao[3];
        } else if (baked) { const L = lightAt(n); cols = []; for (let k = 0; k < 4; k++) col(L[0], L[1], 1, cols); }
        quad(G(key), corners, f.d, I.special ? LANTERN_UV[b[3] - b[0] < 0.3 ? 1 : 0][f.slot === 'side' ? 0 : 1] : f.uv(b), cols, flip);
        faces++;
      }
    }
  }

  // Meshes
  const group = new THREE.Group(), mats = [];
  for (const [key, g] of groups) {
    const [tn, kind, glow] = key.split('|'), map_ = tex[tn] || null;
    let m;
    if (key === 'lantern' || key === 'soul_lantern') m = new THREE.MeshStandardMaterial({ map: map_, color: map_ ? '#ffffff' : '#ffcf7a', emissive: '#ffffff', emissiveMap: map_, emissiveIntensity: map_ ? 0.9 : 0.4 });
    else {
      m = new THREE.MeshStandardMaterial({ map: map_, color: map_ ? '#ffffff' : '#8a8a8a', roughness: 1, metalness: 0, vertexColors: true });
      if (kind === 'cutout') Object.assign(m, { alphaTest: 0.5, side: THREE.DoubleSide });
      if (kind === 'blend') Object.assign(m, { transparent: true, depthWrite: false, opacity: map_ ? 1 : 0.5 });
      if (glow) Object.assign(m, { emissive: new THREE.Color('#ffffff'), emissiveMap: map_, emissiveIntensity: 0.9 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 3));
    geo.setIndex(g.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(g.idx, 1) : new THREE.Uint16BufferAttribute(g.idx, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = kind !== 'blend'; mesh.receiveShadow = true;
    if (kind === 'cutout') mesh.userData.noAO = true;
    if (kind === 'blend') mesh.renderOrder = 1;
    m.userData.base = m.color.clone();
    group.add(mesh); mats.push(m);
  }
  const rot = Math.round((sp.facing || 0) / 90) * (Math.PI / 2);
  group.rotation.y = rot;
  // Warm lights at the brightest emitters nearest the spawn (the baked light can't reach the character)
  emitters.sort((a, b) => Math.hypot(a.x - sp.x, a.y - sp.y, a.z - sp.z) - Math.hypot(b.x - sp.x, b.y - sp.y, b.z - sp.z));
  const lights = emitters.filter((e) => Math.hypot(e.x - sp.x, e.y - sp.y, e.z - sp.z) < 24).slice(0, 6);
  for (const e of lights) {
    const l = new THREE.PointLight(e.soul ? '#8fd8ff' : '#ffcf9a', e.soul ? 0.45 : 0.6 * e.emit / 15, 160, 0);   // soft warm: a saturated orange turned the character's shaded side red
    l.position.set((e.x + 0.5 - ox) * B, (e.y + 0.5 - oy) * B, (e.z + 0.5 - oz) * B);
    group.add(l);
  }
  const up = new THREE.Vector3(0, 1, 0);
  const cams = (map.markers?.cams || []).map((c) => ({
    name: c.name,
    pos: new THREE.Vector3((c.x + 0.5 - ox) * B, (c.y + 0.5 + (c.dy || 0) - oy) * B, (c.z + 0.5 - oz) * B).applyAxisAngle(up, rot).toArray().map((v) => +v.toFixed(2)),
    target: [0, 26, 0],
  }));
  if (faces > 1.5e6) opts.onWarn?.(`Big map: ${faces} faces, it may run slowly`);
  return { group, mats, cams, faces, fx, lights: lights.length };
}
