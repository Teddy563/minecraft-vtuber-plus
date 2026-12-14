// Rooms for the streamer desk, built from Minecraft blocks and drawn like an imported map (mapmesh.js).
// Block coordinates: the chair is on block (0, 0, 0), y 0 stands on the floor, -Z is the back wall the camera sees.
// Any block texture name works as a block; "<texture>_slab / _stairs / _carpet / _fence" are its shapes.
const X = 11, Y0 = -2, Y1 = 8, Z0 = -16, Z1 = 4;   // the grid: x -11..11
const SX = 2 * X + 1, SY = Y1 - Y0 + 1, SZ = Z1 - Z0 + 1;

function grid() {
  const palette = [{ name: 'air', props: {} }], ids = new Map([['air{}', 0]]), data = new Uint16Array(SX * SY * SZ);
  let seed = 7;
  const g = {
    rnd: () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    at(x, y, z) { return x < -X || x > X || y < Y0 || y > Y1 || z < Z0 || z > Z1 ? 'stone' : palette[data[x + X + (z - Z0) * SX + (y - Y0) * SX * SZ]].name; },
    put(name, x, y, z, props = {}) {
      if (x < -X || x > X || y < Y0 || y > Y1 || z < Z0 || z > Z1) return;
      const key = name + JSON.stringify(props);
      if (!ids.has(key)) { ids.set(key, palette.length); palette.push({ name, props }); }
      data[x + X + (z - Z0) * SX + (y - Y0) * SX * SZ] = ids.get(key);
    },
    /** name: a block, or a function (x, y, z) => block | null */
    fill(name, x0, y0, z0, x1, y1, z1, props) {
      for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const n = typeof name === 'function' ? name(x, y, z) : name;
        if (n) g.put(n, x, y, z, props);
      }
    },
    /** Closed room: floor, four walls, ceiling. */
    shell(w, back, h, floor, wall, ceil) {
      g.fill(floor, -w, -1, back, w, -1, Z1);
      g.fill(wall, -w, 0, back, w, h - 1, back); g.fill(wall, -w, 0, Z1, w, h - 1, Z1);
      g.fill(wall, -w, 0, back, -w, h - 1, Z1); g.fill(wall, w, 0, back, w, h - 1, Z1);
      if (ceil) g.fill(ceil, -w, h, back, w, h, Z1);
    },
    tree(x, y, z, h, log, leaves) {
      g.fill((a, b, c) => (Math.abs(a - x) === 2 && Math.abs(c - z) === 2 ? null : leaves), x - 2, y + h - 2, z - 2, x + 2, y + h - 1, z + 2);
      g.fill(leaves, x - 1, y + h, z - 1, x + 1, y + h, z + 1); g.put(leaves, x, y + h + 1, z);
      g.fill(log, x, y, z, x, y + h - 1, z);
    },
    map() {
      const b = new Uint8Array(data.buffer); let s = '';
      for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
      return { size: [SX, SY, SZ], palette, data: btoa(s), markers: { spawn: { x: X, y: -Y0, z: -Z0, facing: 0 } } };
    },
  };
  return g;
}

const EW = { east: 'true', west: 'true' };
const window_ = (g, x0, y0, x1, y1, z) => g.fill('glass_pane', x0, y0, z, x1, y1, z, EW);
/** The wall behind the desk camera (seen over the character's shoulder): a window in the middle (the door is a prop). */
const front = (g, wood) => { window_(g, -1, 1, 1, 3, Z1); window_(g, 4, 1, 5, 3, Z1); };
const pick = (g, odds) => { let r = g.rnd(); for (const [n, p] of odds) if ((r -= p) < 0) return n; return null; };
/** A lantern hanging on a chain that reaches the ceiling (the chain is filled in once the room is built). */
const hang = (g, x, y, z) => { g.put('lantern', x, y, z, { hanging: 'true' }); (g.hangs ||= []).push([x, y, z]); };

const BUILD = {
  cabin(g) {
    g.fill('powder_snow', -X, -1, Z0, X, -1, -8);
    for (const [x, z, h] of [[-9, -13, 6], [4, -13, 5], [8, -11, 4], [1, -15, 6]]) g.tree(x, 0, z, h, 'spruce_log', 'spruce_leaves');
    g.shell(7, -7, 5, 'spruce_planks', (x, y) => (y === 0 ? 'cobblestone' : 'stripped_spruce_log'), 'dark_oak_planks');
    for (const x of [-7, -2, 2, 7]) g.fill('spruce_log', x, 0, -7, x, 4, -7);
    for (const z of [-6, -3, 0]) g.fill('dark_oak_log', -6, 4, z, 6, 4, z);                     // beams
    g.fill('stone_bricks', -6, 0, -7, -3, 5, -6); g.fill('air', -5, 0, -6, -4, 1, -6);           // fireplace
    g.fill('bricks', -5, 0, -7, -4, 1, -7); g.fill('fire', -5, 0, -6, -4, 0, -6);
    g.fill('cobblestone_slab', -6, 0, -5, -3, 0, -5); g.fill('spruce_slab', -6, 2, -5, -3, 2, -5, { type: 'top' });
    g.put('lantern', -6, 3, -5);
    window_(g, 3, 1, 6, 3, -7); g.put('spruce_log', 2, 1, -7);
    g.fill('spruce_stairs', 3, 0, -6, 6, 0, -6, { facing: 'south', half: 'top' }); g.put('red_carpet', 4, 1, -6); g.put('red_carpet', 5, 1, -6);   // window seat
    g.fill('bookshelf', 6, 0, -5, 6, 1, -4); g.fill('bookshelf', -6, 0, -3, -6, 2, -2); g.put('barrel', 6, 0, -2); g.put('barrel', 6, 1, -2); g.put('barrel', 6, 0, -1);
    g.put('lantern', 6, 2, -4); g.put('jack_o_lantern', 6, 0, -3);
    hang(g, 4, 3, -3); front(g, 'spruce');
  },
  bedroom(g) {
    g.shell(7, -7, 5, 'dark_oak_planks', (x, y) => (y === 0 ? 'dark_oak_planks' : 'blue_terracotta'), 'dark_oak_planks');
    g.fill((x, y, z) => ((x + z) % 2 ? 'pearlescent_froglight' : 'sea_lantern'), -6, 4, -7, 6, 4, -7); g.fill('pearlescent_froglight', -6, 4, Z1, 6, 4, Z1); hang(g, -4, 3, 2);   // light strips
    for (const x of [-7, 7]) g.fill('dark_oak_log', x, 0, -7, x, 4, -7);
    for (const x of [3, 6]) g.put('spruce_planks', x, 0, -6); g.put('lantern', 6, 1, -6);              // either side of the bed
    g.fill('purple_wool', 3, 0, -7, 6, 2, -7); g.fill('dark_oak_log', 7, 0, -3, 7, 4, -3); g.fill('dark_oak_log', -7, 0, -3, -7, 4, -3);
    g.fill('glass_pane', 7, 1, -6, 7, 3, -5, { north: 'true' }); g.fill('glass_pane', -7, 1, -1, -7, 3, 1, { north: 'true' });
    front(g, 'dark_oak');
  },
  mine(g) {
    const ores = ['iron_ore', 'gold_ore', 'diamond_ore', 'coal_ore', 'copper_ore', 'emerald_ore', 'redstone_ore'];
    g.fill(() => { const r = g.rnd(); return r < 0.06 ? ores[Math.floor(g.rnd() * ores.length)] : r < 0.2 ? 'andesite' : r < 0.32 ? 'cobblestone' : r < 0.4 ? 'tuff' : 'stone'; }, -X, -2, -13, X, 8, Z1);
    g.fill((x, y, z) => { const d = Math.hypot(x / 8.3, (y - 1) / 5.2, (z + 3) / 7.6); return d < 0.82 || (d < 1 && g.rnd() < 0.6) ? 'air' : null; }, -10, 0, -11, 10, 6, 3);
    g.fill('air', -3, 0, -3, 3, 4, 3); g.fill((x, y, z) => ((x * 3 + z * 5) % 4 ? null : 'gravel'), -7, -1, -9, 7, -1, 2);
    for (const z of [-3, -7]) { for (const x of [-6, 6]) g.fill('oak_log', x, 0, z, x, 3, z); g.fill('oak_planks', -6, 4, z, 6, 4, z); }   // mine supports
    for (const x of [-4, 4]) { g.put('lantern', x, 3, -3); g.put('lantern', x, 3, -7); }
    for (const [x, y, z] of [[-6, 0, -6], [6, 0, -7], [0, 0, -8]]) g.put('torch', x, y, z);
    g.fill('amethyst_block', -7, 0, -8, -6, 1, -8); g.put('amethyst_block', -6, 0, -7); g.put('pearlescent_froglight', -7, 1, -7);
    g.put('barrel', 7, 0, -6); g.put('crafting_table', 5, 0, -7); g.put('furnace_front_on', -5, 0, -5); g.put('cobblestone_slab', -5, 1, -5);
    g.put('diamond_ore', 3, 0, -9); g.put('diamond_ore', 3, 1, -9); g.fill('air', -1, 0, 2, 1, 2, Z1); g.fill('oak_log', -2, 0, 3, -2, 2, 3); g.fill('oak_log', 2, 0, 3, 2, 2, 3); g.fill('oak_planks', -2, 3, 3, 2, 3, 3); g.put('diamond_ore', -4, 1, Z1 - 1); g.put('gold_ore', 4, 2, Z1 - 1); g.put('torch', 1, 0, 3);
    g.put('lava', -8, 0, -5); g.put('lava', -8, 0, -6); g.put('lava', -8, 1, -6);
  },
  library(g) {
    g.shell(7, -8, 7, 'dark_oak_planks', (x, y) => (y >= 5 ? 'dark_oak_planks' : y === 0 ? 'dark_oak_log' : 'bookshelf'), 'dark_oak_planks');
    for (const x of [-7, -4, 4, 7]) g.fill('dark_oak_log', x, 0, -8, x, 6, -8);
    for (const z of [-5, -2]) for (const x of [-7, 7]) g.fill('dark_oak_log', x, 0, z, x, 6, z);
    g.fill('dark_oak_planks', -3, 0, -8, 3, 5, -8); g.fill('purple_stained_glass_pane', -2, 1, -8, 2, 4, -8, EW); g.fill('magenta_stained_glass_pane', -1, 2, -8, 1, 3, -8, EW);   // stained window
    g.fill('red_carpet', -1, 0, -7, 1, 0, 1); for (let z = -7; z <= 1; z++) { g.put('yellow_carpet', -2, 0, z); g.put('yellow_carpet', 2, 0, z); }
    g.fill('obsidian', -5, 0, -6, -5, 0, -6); g.put('enchanting_table', -5, 1, -6); g.put('enchanting_table', 5, 0, -6);
    g.fill('bookshelf', 4, 0, -4, 4, 1, -4); g.fill('bookshelf', 6, 0, -6, 6, 2, -6); g.fill('bookshelf', -6, 0, -4, -6, 1, -3);
    g.put('lantern', 4, 2, -4); g.put('lantern', -6, 2, -3); g.put('lantern', 6, 3, -6);
    for (const x of [-4, 4]) hang(g, x, 4, -6); hang(g, 0, 5, -5);
    g.put('amethyst_block', 5, 0, -4); g.fill('purple_stained_glass_pane', 0, 1, Z1, 2, 4, Z1, EW); hang(g, -5, 3, 2); hang(g, 5, 3, 2); g.put('lantern', -6, 0, 0);
  },
  beach(g) {
    g.fill('water', -X, -1, Z0, X, -1, -8); g.fill('sand', -X, -2, Z0, X, -2, Z1);
    g.fill('sand', -X, -1, -8, X, -1, Z1); g.fill((x, y, z) => (Math.sin(x * 0.8) * 1.2 + z < -7.4 ? 'water' : null), -X, -1, -9, X, -1, -7);
    g.fill('stripped_jungle_log', -5, -1, -5, 5, -1, Z1);                                        // deck
    for (const x of [-5, 5]) { for (const z of [-5, 2]) g.fill('jungle_log', x, 0, z, x, 4, z); g.fill('jungle_fence', x, 0, -4, x, 0, 0); }
    g.fill('jungle_planks', -5, 4, -5, 5, 4, -5); g.fill((x) => (x % 2 ? 'hay_block_side' : 'bamboo_planks'), -6, 5, -6, 6, 5, Z1);
    for (const x of [-4, 4]) g.put('lantern', x, 3, -5); for (const x of [-3, -2, 2, 3]) g.put('jungle_fence', x, 0, -5);
    const palm = (x, z, h, d) => { for (let y = 0; y < h; y++) g.put('jungle_log', x + (y > 2 ? d : 0), y, z); const c = x + d; for (let k = -2; k <= 2; k++) { g.put('jungle_leaves', c + k, h, z); g.put('jungle_leaves', c, h, z + k); } for (const [a, b] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) g.put('jungle_leaves', c + a, h - 1, z + b); };
    palm(-8, -7, 5, 1); palm(8, -8, 6, -1); palm(10, -6, 4, 0);
    g.put('melon', 4, 0, -5);
    g.fill('sand', -X, -1, Z0, -7, -1, -14); g.fill('sand', -X, 0, Z0, -9, 0, Z0); g.tree(-10, 0, -15, 4, 'jungle_log', 'jungle_leaves');
  },
  garden(g) {
    g.fill('grass_block', -X, -1, Z0, X, -1, Z1); g.fill('spruce_planks', -3, -1, -2, 3, -1, Z1);
    g.fill((x, y, z) => (Math.hypot((x - 6) / 2.6, (z + 6) / 1.8) < 1 ? 'water' : null), 2, -1, -9, 10, -1, -3); g.put('lantern', 3, 0, -7);
    for (let z = -13; z <= -3; z++) g.put(z % 2 ? 'gravel' : 'stone_bricks', Math.round(Math.sin(z * 0.6)), -1, z);   // path
    for (const [x, z, h] of [[-6, -6, 4], [6, -11, 5], [-9, -11, 5], [10, -5, 4], [0, -14, 6], [-4, -15, 5]]) g.tree(x, 0, z, h, 'cherry_log', 'cherry_leaves');
    g.fill((x, y, z) => (g.rnd() < 0.22 && Math.abs(x) > 1 && !(x > 2 && z > -10) ? ['short_grass', 'pink_tulip', 'allium', 'oxeye_daisy', 'fern'][Math.floor(g.rnd() * 5)] : null), -X, 0, -13, X, 0, -3);
    for (const x of [-3, 3]) g.fill('crimson_stem', x, 0, -10, x, 3, -10); g.fill('crimson_planks', -4, 4, -10, 4, 4, -10); g.fill('crimson_planks_slab', -5, 5, -10, 5, 5, -10); g.fill('crimson_planks', -3, 2, -10, 3, 2, -10);   // gate
    for (const x of [-5, 4]) { g.put('stone_brick_wall', x, 0, -4); g.put('lantern', x, 1, -4); }
    g.fill('spruce_fence', -X, 0, Z0, X, 0, Z0); g.fill('cherry_leaves', -X, 0, Z0, X, 1, Z0);
  },
  nether(g) {
    g.shell(8, -10, 7, (x, y, z) => ((x * 7 + z * 3) % 5 ? 'polished_blackstone_bricks' : 'cracked_polished_blackstone_bricks'), (x, y, z) => (y === 0 || y === 5 ? 'polished_blackstone' : (x * 5 + y * 3 + z) % 7 ? 'nether_bricks' : 'cracked_nether_bricks'), 'nether_bricks');
    for (const [x, z] of [[-5, -9], [5, -9], [-7, -4], [7, -4]]) g.fill('polished_basalt_side', x, 0, z, x, 6, z);
    for (const x of [-7, 7]) { g.fill('lava', x, 0, -9, x, 5, -9); g.fill('lava', x, -1, -8, x, -1, -5); g.fill('lava', x - Math.sign(x), -1, -8, x - Math.sign(x), -1, -7); }   // lava falls
    g.fill('air', -2, 1, -10, 2, 4, -10); g.fill('crying_obsidian', -2, 0, -10, 2, 5, -10); g.fill('purple_stained_glass', -1, 1, -10, 1, 4, -10); g.fill('pearlescent_froglight', -1, 1, -11, 1, 4, -11);   // portal
    g.fill('crimson_nylium', -7, -1, -4, -6, -1, -2); g.put('crimson_fungus', -6, 0, -3); g.put('crimson_fungus', -7, 0, -2); g.put('crimson_roots', -7, 0, -4);
    g.put('gold_block', 6, 0, -6); g.put('gold_block', 6, 1, -6); g.put('gilded_blackstone', 5, 0, -6); g.put('ancient_debris_side', -6, 0, -6); g.fill('crimson_stem', -2, 0, Z1, -2, 3, Z1); g.fill('crimson_stem', 2, 0, Z1, 2, 3, Z1); g.fill('red_stained_glass', -1, 0, Z1, 1, 3, Z1); for (const x of [-6, -4, 4, 6]) g.fill(x % 4 ? 'lava' : 'shroomlight', x, x % 4 ? 0 : 3, Z1, x, 3, Z1); hang(g, -5, 4, 1);
    g.put('shroomlight', -5, 5, -8); g.put('shroomlight', 5, 5, -8); hang(g, -3, 4, -4); hang(g, 3, 4, -4);
    g.put('magma', 3, -1, -6); g.put('magma', -3, -1, -5); g.put('magma', 2, -1, -8);
  },
  modern(g) {
    g.fill('grass_block', -X, -1, Z0, X, -1, -8); g.fill('oak_leaves', -X, 0, Z0, X, 1, Z0); g.fill('water', -8, -1, -12, -3, -1, -10); g.fill('smooth_stone', -9, -1, -13, -2, -1, -13);   // garden and pool
    for (const [x, z, h] of [[-10, -14, 5], [0, -14, 5], [6, -13, 4]]) g.tree(x, 0, z, h, 'birch_log', 'azalea_leaves');
    g.shell(7, -7, 5, 'birch_planks', 'white_concrete', 'white_concrete');
    g.fill('gray_concrete', 2, 0, -7, 7, 4, -7); g.fill((x) => (x % 2 ? 'stripped_dark_oak_log' : 'dark_oak_planks'), 3, 0, -7, 6, 4, -7);   // slatted wall
    g.fill('glass_pane', -6, 0, -7, 1, 3, -7, EW); for (const x of [-7, -3, 1]) g.fill('black_concrete', x, 0, -7, x, 4, -7); g.fill('black_concrete', -7, 4, -7, 1, 4, -7);
    for (const z of [-5, -2, 1]) for (const x of [-5, 0, 5]) g.put('sea_lantern', x, 5, z);
    g.fill('glass_pane', 7, 1, -5, 7, 3, -3, { north: 'true' }); g.fill('quartz_block_bottom', -7, 0, -6, -7, 4, 3); g.fill('bookshelf', -7, 1, -4, -7, 1, -2); g.fill('bookshelf', -7, 3, -4, -7, 3, -2);
    g.fill('glass_pane', -2, 0, Z1, 2, 3, Z1, EW); g.fill('black_concrete', -3, 0, Z1, -3, 4, Z1); g.fill('black_concrete', 3, 0, Z1, 3, 4, Z1);
  },
  village(g) {
    g.fill('grass_block', -X, -1, Z0, X, -1, Z1); for (const [x, z, h] of [[-9, -12, 5], [8, -13, 5]]) g.tree(x, 0, z, h, 'oak_log', 'oak_leaves');
    for (let z = Z0; z <= -8; z++) g.fill('dirt_path', -6, -1, z, -4, -1, z);
    g.fill('cobblestone', -1, 0, -15, 5, 1, -13); g.fill('oak_planks', -1, 2, -15, 5, 3, -13); for (let k = 0; k < 4; k++) g.fill('spruce_planks', -2 + k, 4 + k, -15, 6 - k, 4 + k, -12); g.fill('glass_pane', 1, 2, -13, 3, 2, -13, EW);   // the neighbours
    g.fill((x, y, z) => pick(g, [['short_grass', 0.2], ['poppy', 0.05], ['dandelion', 0.05], ['oxeye_daisy', 0.04]]), -X, 0, -11, X, 0, -8);
    g.shell(7, -7, 5, 'oak_planks', (x, y) => (y === 0 ? 'cobblestone' : 'oak_planks'), 'spruce_planks');
    for (const x of [-7, -2, 2, 7]) g.fill('oak_log', x, 0, -7, x, 4, -7); for (const x of [-7, 7]) for (const z of [-3, 1]) g.fill('oak_log', x, 0, z, x, 4, z);
    for (const z of [-5, -1]) g.fill('stripped_oak_log', -6, 4, z, 6, 4, z);
    g.fill('white_terracotta', 3, 1, -7, 6, 4, -7); g.fill('white_terracotta', -6, 1, -7, -3, 4, -7);
    window_(g, -5, 1, -4, 2, -7); window_(g, 4, 2, 5, 3, -7); g.fill('glass_pane', -7, 1, -2, -7, 2, -1, { north: 'true' });
    g.put('crafting_table', -6, 0, -6); g.put('furnace_front_on', -6, 0, -5); g.put('smoker_front_on', -6, 0, -4); g.fill('cobblestone', -6, 1, -5, -6, 3, -4); g.put('barrel', -3, 0, -6); g.fill('hay_block_side', -6, 0, -2, -6, 0, -2);
    g.put('lantern', -2, 3, -6); g.put('lantern', 2, 3, -6); g.fill('bookshelf', 6, 0, -3, 6, 1, -3); hang(g, 4, 3, -3); front(g, 'oak');
  },
  treehouse(g) {
    g.fill((x, y, z) => (Math.sin(x * 1.3 + z) + Math.cos(z * 0.9 - x * 0.4) + y * 0.9 < -1.2 ? 'oak_leaves' : null), -X, -2, Z0, X, 0, -9); g.fill('oak_leaves', -X, -2, Z0, X, -2, -7);   // the wood's top
    for (const [x, z, h] of [[-9, -14, 5], [2, -15, 4], [9, -13, 6], [6, -16, 5]]) g.tree(x, -1, z, h, 'oak_log', 'oak_leaves');
    g.fill('spruce_planks', -6, -1, -6, 6, -1, Z1); g.fill('stripped_spruce_log', -6, -1, -6, 6, -1, -6); for (const x of [-6, 6]) g.fill('stripped_spruce_log', x, -1, -6, x, -1, Z1);
    g.fill('oak_log', -6, -2, -6, -4, 7, -4); g.fill('oak_log', -3, -2, -5, -3, 1, -5); g.put('oak_log', -5, 0, -3); g.put('shroomlight', -4, 4, -4);   // the trunk
    for (const [x, z] of [[6, -6], [6, 2], [-6, 2], [1, -6]]) g.fill('spruce_log', x, 0, z, x, 4, z);
    for (let x = -2; x <= 5; x++) if (x !== 1) g.put('spruce_trapdoor', x, 0, -6, { open: 'true', facing: 'north' }); for (let z = -5; z <= 1; z++) g.put('spruce_trapdoor', 6, 0, z, { open: 'true', facing: 'east' }); for (let z = -2; z <= 1; z++) g.put('spruce_trapdoor', -6, 0, z, { open: 'true', facing: 'west' });
    g.fill('spruce_log', -6, 4, -6, 6, 4, -6); g.fill('spruce_planks', -6, 5, -6, 6, 5, Z1); for (let z = -6; z <= Z1; z += 3) g.fill('stripped_spruce_log', -5, 4, z + 1, 5, 4, z + 1);
    g.fill((x, y, z) => (g.rnd() < 0.75 ? 'oak_leaves' : null), -8, 4, -8, 8, 6, -7); g.fill(() => (g.rnd() < 0.6 ? 'oak_leaves' : null), -8, 3, -6, -7, 6, -2); g.fill(() => (g.rnd() < 0.35 ? 'oak_leaves' : null), 2, 3, -7, 7, 3, -7); g.fill(() => (g.rnd() < 0.6 ? 'oak_leaves' : null), 7, 3, -7, 8, 5, 2);
    hang(g, 4, 2, -5); g.put('spruce_fence', 4, 4, -5); hang(g, -1, 3, -5); g.fill('spruce_planks', -6, 0, Z1, 6, 4, Z1); window_(g, -1, 1, 1, 3, Z1);
    g.put('barrel', 5, 0, -5); g.put('barrel', 5, 1, -5); g.put('barrel', 4, 0, -5);
  },
};

/** Blockbench props (models/bb/<model>.bbmodel) in each room: [model, x, y, z, yaw degrees]. Pixels: y 0 is the floor, a block is
 *  16, block (x, y, z) is centred on 16x, 16z. Yaw 0 faces the desk camera (+Z), 90 looks to +X. */
const PROPS = {
  cabin: [['door_spruce', -62, 0, 56, 180], ['rug_red', -56, 0, -48, 0], ['guitar', 42, 0, -82, -15], ['plant_pot', -56, 48, -80], ['bookpile', -84, 48, -80, 20], ['plush', 72, 17, -92, -10], ['chest', 80, 0, -38, -90], ['poster_sunset', -87.9, 42, -20, 90], ['curtains_red', 6, 14, 56, 180], ['tub_oak', 92, 0, 44], ['poster_bear', 34, 36, 56, 180], ['bookcase_spruce', -96, 0, 22, 90]],
  bedroom: [['door_dark_oak', 56, 0, 56, 180], ['bed_light_blue', 66, 0, -84], ['bed_light_blue', 82, 0, -72], ['shelf', 80, 34, -104], ['tv', -62, 0, -95], ['pc', 47, 16, -92, 15], ['arcade', -91, 0, -72, 55], ['rug_blue', -58, 0, -50], ['plush', 80, 9, -88, -15], ['poster_bear', 103.9, 46, -44, -90], ['guitar', 92, 0, -34, -60], ['curtains_blue', 0, 14, 56, 180], ['wardrobe_spruce', -70, 0, 46, 180], ['fern', 92, 0, 10], ['poster_sunset', -103.9, 40, -38, 90], ['floorlamp', 94, 0, 44]],
  modern: [['door_dark_oak', -86, 0, 56, 180], ['sofa_gray', -60, 0, -84, 15], ['coffeetable', -66, 0, -52, 15], ['tv', 72, 0, -94], ['fern', 36, 0, -94], ['tub_azalea', -94, 0, -92], ['rug_gray', -56, 0, -44, 25], ['floorlamp', -96, 0, -36], ['poster_sunset', 103.9, 40, -20, -90], ['kitchen', 78, 0, 46, 180], ['poster_bear', -62, 40, 56, 180]],
  village: [['door_oak', -62, 0, 56, 180], ['bed_red', 72, 0, -86], ['bed_red', 88, 0, -86], ['chest', 50, 0, -96], ['curtains_white', 70, 14, -104], ['rug_red', -56, 0, -44], ['plant_pot', -48, 16, -96], ['bookpile', -96, 64, -68], ['poster_sunset', 103.9, 42, -22, -90], ['tub_oak', -94, 0, 44], ['wardrobe_birch', 94, 0, 30, -90], ['chest', -94, 0, 8, 90], ['curtains_red', 0, 14, 56, 180], ['floorlamp', 96, 0, -62]],
  treehouse: [['door_spruce', -62, 0, 56, 180], ['ladder', -64, 0, -56], ['tub_azalea', 76, 0, -52], ['bookpile', -60, 0, -44, 20], ['chest', -32, 0, -76, 10], ['bookcase_spruce', -80, 0, 12, 90], ['tub_azalea', 80, 0, 30], ['lanternchain', -44, 80, -44], ['poster_bear', 40, 36, 56, 180], ['guitar', 82, 0, 4, -80], ['plant_pot', 80, 32, -80]],
  library: [['door_dark_oak', -48, 0, 56, 180], ['bookpile', -58, 0, -56, 30], ['bookcase_spruce', 94, 0, -48, -90], ['jukebox', -90, 0, -28, 60], ['floorlamp', 56, 0, -92], ['bookpile', 46, 0, -56, -20], ['lanternchain', -60, 112, -70], ['lanternchain', 60, 112, -70], ['poster_sword', 60, 40, 56, 180], ['tub_oak', -94, 0, 40]],
  mine: [['minecart', -62, 0, -58, 55], ['chest', 66, 0, -62, -25], ['pickaxe', 50, 0, -78, 10], ['lanternchain', -44, 80, -70], ['bookpile', 88, 0, -36], ['bed_red', 70, 0, 32, 90]],
  garden: [['jukebox', -60, 0, -50, 25], ['chest', -98, 0, -56, 40], ['tub_azalea', 80, 0, -64], ['plant_pot', 70, 0, -30], ['plant_pot', -50, 0, -30], ['tub_azalea', -46, 0, -84]],
  beach: [['parasol', -96, 0, -50], ['beachchair', -58, 0, -48, 30], ['surfboard', 60, 0, -48, -15], ['chest', 52, 0, -60, -20], ['hammock', 110, 0, -20, -90], ['tub_oak', -64, 0, 24], ['plant_pot', 60, 16, -80]],
  nether: [['brazier', -62, 0, -104], ['brazier', 62, 0, -104], ['swords', -112, 44, -40, 90], ['chest', 84, 0, -70, -40], ['lanternchain', -72, 112, -60], ['lanternchain', 72, 112, -60], ['brazier', -60, 0, 40], ['brazier', 60, 0, 40], ['bookpile', -82, 0, -88]],
  scifi: [],
};
export const roomProps = (id) => PROPS[id] || [];

/** Rooms to pick from: id -> [label, sky, model]. With a model the room is models/<model>.glb (made by models/build.py), the rest are built here. */
export const ROOMS = {
  cabin: ['🪵 Cozy cabin', 'sunset'], bedroom: ['🎮 Gamer bedroom', 'night'], modern: ['🏡 Modern house', 'day'], village: ['🏘 Village house', 'day'], treehouse: ['🌳 Treehouse', 'sunset'], library: ['📚 Magic library', 'night'], mine: ['⛏ Mine', 'night'],
  garden: ['🌸 Cherry garden', 'day'], beach: ['🏝 Beach hut', 'sunset'], nether: ['🔥 Nether', 'night'], scifi: ['🧪 Sci-fi lab', 'day', 'room'],
  studio: ['🎬 Plain studio', 'day'], none: ['◻ Just the desk', 'day'],
};
/** The room as a block map for buildMap(), or null for a model room. */
export function roomMap(id) {
  if (!BUILD[id]) return null;
  const g = grid(); BUILD[id](g);
  // A lantern with air under it hangs: every one gets a chain up to whatever is above it (ceiling, beam, leaves).
  for (let y = Y0 + 1; y <= Y1; y++) for (let z = Z0; z <= Z1; z++) for (let x = -X; x <= X; x++)
    if (/lantern$/.test(g.at(x, y, z)) && !/sea_|jack_/.test(g.at(x, y, z)) && g.at(x, y - 1, z) === 'air') { g.put(g.at(x, y, z), x, y, z, { hanging: 'true' }); (g.hangs ||= []).push([x, y, z]); }
  for (const [x, y, z] of g.hangs || []) for (let k = y + 1; k <= Y1 && g.at(x, k, z) === 'air'; k++) g.put('chain', x, k, z);
  return g.map();
}
