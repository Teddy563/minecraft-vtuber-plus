// Minecraft map files -> one compact block grid for the page. No dependencies: gunzip + a small NBT reader.
//   .schem  WorldEdit / Sponge schematic v2 (root = Schematic) and v3 (root.Schematic.Blocks)
//   .nbt    vanilla structure block file (palette + blocks[{pos, state, nbt}])
// Output: { size:[x,y,z], palette:[{name, props}], data: base64 Uint16LE, markers }
//   data[i] = palette index of block (x, y, z), i = x + z*X + y*X*Z  (x fastest, then z, then y; same as Sponge).
//   name has no "minecraft:" prefix (other namespaces are kept). palette[0] is always air.
//   markers: signs whose first line is "[vtuber]" (spawn, facing in degrees: 0 = south/+Z, 90 = west, 180 = north,
//   270 = east, the way the sign's text faces) or "[cam:name]" (camera; line 2 like "+3" = height offset in blocks).
//   Marker signs are replaced by air.
const zlib = require('zlib');

// ---- NBT ------------------------------------------------------------------------------------
function readNbt(buf) {
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf);
  let p = 0;
  const str = () => { const n = buf.readUInt16BE(p); p += 2; const s = buf.toString('utf8', p, p + n); p += n; return s; };
  const read = (t) => {
    switch (t) {
      case 1: return buf.readInt8(p++);
      case 2: p += 2; return buf.readInt16BE(p - 2);
      case 3: p += 4; return buf.readInt32BE(p - 4);
      case 4: p += 8; return Number(buf.readBigInt64BE(p - 8));
      case 5: p += 4; return buf.readFloatBE(p - 4);
      case 6: p += 8; return buf.readDoubleBE(p - 8);
      case 7: { const n = buf.readInt32BE(p); p += 4; const a = buf.subarray(p, p + n); p += n; return a; }
      case 8: return str();
      case 9: { const et = buf[p++], n = buf.readInt32BE(p); p += 4; const a = []; for (let i = 0; i < n; i++) a.push(read(et)); return a; }
      case 10: { const o = {}; for (;;) { const ct = buf[p++]; if (ct === 0) return o; const k = str(); o[k] = read(ct); } }
      case 11: { const n = buf.readInt32BE(p); p += 4; const a = []; for (let i = 0; i < n; i++, p += 4) a.push(buf.readInt32BE(p)); return a; }
      case 12: { const n = buf.readInt32BE(p); p += 4; const a = []; for (let i = 0; i < n; i++, p += 8) a.push(Number(buf.readBigInt64BE(p))); return a; }
      default: throw new Error(`bad NBT tag ${t} at ${p}`);
    }
  };
  if (buf[p++] !== 10) throw new Error('not an NBT file');
  str();   // root name
  return read(10);
}

// Writer for tests and tools: values made with the T helpers.
const T = {
  byte: (v) => [1, v], short: (v) => [2, v], int: (v) => [3, v], string: (v) => [8, v],
  list: (et, a) => [9, a, et], compound: (o) => [10, o], byteArray: (a) => [7, a], intArray: (a) => [11, a],
};
function writeNbt(root, name = '') {
  const parts = [];
  const u8 = (v) => parts.push(Buffer.from([v & 255]));
  const b = (n, f) => { const x = Buffer.alloc(n); f(x); parts.push(x); };
  const str = (s) => { const x = Buffer.from(s, 'utf8'); b(2, (o) => o.writeUInt16BE(x.length)); parts.push(x); };
  const val = ([t, v, et]) => {
    if (t === 1) b(1, (o) => o.writeInt8(v));
    else if (t === 2) b(2, (o) => o.writeInt16BE(v));
    else if (t === 3) b(4, (o) => o.writeInt32BE(v));
    else if (t === 7) { b(4, (o) => o.writeInt32BE(v.length)); parts.push(Buffer.from(v)); }
    else if (t === 8) str(v);
    else if (t === 9) { u8(et); b(4, (o) => o.writeInt32BE(v.length)); for (const e of v) val([et, e]); }
    else if (t === 10) { for (const [k, c] of Object.entries(v)) { u8(c[0]); str(k); val(c); } u8(0); }
    else if (t === 11) { b(4, (o) => o.writeInt32BE(v.length)); for (const e of v) b(4, (o) => o.writeInt32BE(e)); }
  };
  u8(10); str(name); val(root);
  return zlib.gzipSync(Buffer.concat(parts));
}
// Lists of compounds hold plain objects of tagged values: T.list(10, [{ a: T.int(1) }]) works because val([10, obj]).

// ---- Blocks ---------------------------------------------------------------------------------
const EMPTY = new Set(['air', 'cave_air', 'void_air', 'light', 'barrier', 'structure_void']);

/** "minecraft:oak_stairs[facing=east,half=bottom]" -> { name: 'oak_stairs', props: { facing: 'east', half: 'bottom' } } */
function parseState(s) {
  const m = /^([^[\]]+)(?:\[(.*)\])?$/.exec(String(s).trim());
  if (!m) return null;
  const props = {};
  if (m[2]) for (const kv of m[2].split(',')) { const [k, v] = kv.split('='); if (k && v !== undefined) props[k.trim()] = v.trim(); }
  return { name: m[1].replace(/^minecraft:/, ''), props };
}

/** Sign line -> plain text. Lines are JSON strings ('"hi"', '{"text":"hi"}'), plain strings, or (1.21.5+) NBT components. */
function flatText(v) {
  if (v == null) return '';
  if (typeof v === 'string') {
    const t = v.trim();
    if (/^["{[]/.test(t)) { try { return flatText(JSON.parse(t)); } catch {} }
    return v;
  }
  if (Array.isArray(v)) return v.map(flatText).join('');
  if (typeof v === 'object') return flatText(v.text ?? v[''] ?? '') + (v.extra ? flatText(v.extra) : '');
  return String(v);
}
function signLines(be) {
  const d = be.Data || be;   // Sponge v3 nests block entity data under Data
  const ft = d.front_text;
  if (ft && Array.isArray(ft.messages)) return ft.messages.map(flatText);
  if ('Text1' in d) return [d.Text1, d.Text2, d.Text3, d.Text4].map(flatText);
  return null;
}
const WALL = { south: 0, west: 90, north: 180, east: 270 };
function signFacing(props) {
  if (props.rotation !== undefined) return (+props.rotation * 22.5) % 360;
  return WALL[props.facing] ?? 0;
}

// ---- Formats --------------------------------------------------------------------------------
function readVarints(bytes, n) {
  const out = new Uint32Array(n);
  let p = 0;
  for (let i = 0; i < n; i++) {
    let v = 0, shift = 0, b;
    do { if (p >= bytes.length) throw new Error('BlockData too short'); b = bytes[p++]; v |= (b & 127) << shift; shift += 7; } while (b & 128);
    out[i] = v;
  }
  return out;
}

const MAX_BLOCKS = 16e6;

/** -> { size, states: [string], idx: Uint32Array (state index per block), entities: [{ x, y, z, nbt }] } */
function fromSchem(root) {
  const s = root.Schematic || root;
  const X = s.Width & 0xffff, Y = s.Height & 0xffff, Z = s.Length & 0xffff;
  if (!X || !Y || !Z) throw new Error('schematic has no size');
  if (X * Y * Z > MAX_BLOCKS) throw new Error(`map too large (${X}x${Y}x${Z})`);
  const B = s.Blocks || s;   // v3: Blocks { Palette, Data, BlockEntities }; v2: Palette, BlockData, BlockEntities on the root
  const pal = B.Palette, bytes = B.Data || B.BlockData;
  if (!pal || !bytes) throw new Error('schematic has no blocks (palette / data missing)');
  const states = [];
  for (const [k, i] of Object.entries(pal)) states[i] = k;
  const idx = readVarints(bytes, X * Y * Z);
  const entities = (B.BlockEntities || s.TileEntities || []).map((e) => ({ x: e.Pos[0], y: e.Pos[1], z: e.Pos[2], nbt: e }));
  return { size: [X, Y, Z], states, idx, entities };
}

function fromStructure(root) {
  const [X, Y, Z] = root.size || [];
  if (!X || !Y || !Z) throw new Error('structure has no size');
  if (X * Y * Z > MAX_BLOCKS) throw new Error(`map too large (${X}x${Y}x${Z})`);
  const pal = root.palette || root.palettes?.[0] || [];
  const states = pal.map((p) => p.Name + (p.Properties ? `[${Object.entries(p.Properties).map(([k, v]) => `${k}=${v}`).join(',')}]` : ''));
  const air = states.length; states.push('minecraft:air');   // the structure file leaves unset cells out (structure void)
  const idx = new Uint32Array(X * Y * Z).fill(air), entities = [];
  for (const b of root.blocks || []) {
    const [x, y, z] = b.pos;
    if (x < 0 || y < 0 || z < 0 || x >= X || y >= Y || z >= Z) continue;
    idx[x + z * X + y * X * Z] = b.state;
    if (b.nbt) entities.push({ x, y, z, nbt: b.nbt });
  }
  return { size: [X, Y, Z], states, idx, entities };
}

/** Parse a .schem / .nbt buffer into the page's compact map. */
function parseMap(buf, file = '') {
  const root = readNbt(buf);
  const raw = /\.nbt$/i.test(file) || (root.palette || root.palettes) && root.blocks ? fromStructure(root) : fromSchem(root);
  const [X, Y, Z] = raw.size;
  // Palette: air first, unknown / unparsable states become air (logged).
  const palette = [{ name: 'air', props: {} }], key = new Map([['air|{}', 0]]), remap = new Uint16Array(raw.states.length);
  raw.states.forEach((st, i) => {
    let p = st == null ? null : parseState(st);
    if (!p) { console.warn(`  map ${file}: unknown block state ${JSON.stringify(st)}, using air`); p = { name: 'air', props: {} }; }
    if (EMPTY.has(p.name)) p = { name: 'air', props: {} };
    const k = p.name + '|' + JSON.stringify(p.props);
    if (!key.has(k)) { if (palette.length >= 65535) throw new Error('palette too large'); key.set(k, palette.length); palette.push(p); }
    remap[i] = key.get(k);
  });
  const data = new Uint16Array(X * Y * Z);
  for (let i = 0; i < data.length; i++) data[i] = remap[raw.idx[i]] ?? 0;
  // Markers from signs
  const markers = { spawn: null, cams: [] };
  for (const e of raw.entities) {
    let lines; try { lines = signLines(e.nbt); } catch { lines = null; }
    if (!lines) continue;
    const first = lines[0].trim().toLowerCase(), i = e.x + e.z * X + e.y * X * Z, block = palette[data[i]] || { props: {} };
    let m;
    if (first === '[vtuber]') markers.spawn = { x: e.x, y: e.y, z: e.z, facing: signFacing(block.props) };
    else if ((m = /^\[cam:\s*([^\]]{1,32})\]$/.exec(lines[0].trim()))) markers.cams.push({ name: m[1].trim(), x: e.x, y: e.y, z: e.z, dy: parseFloat((lines[1] || '').replace(/\s/g, '')) || 0 });
    else continue;
    data[i] = 0;   // marker signs are hidden
  }
  return { size: [X, Y, Z], palette, data: Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('base64'), markers };
}

module.exports = { readNbt, writeNbt, T, parseState, flatText, parseMap };
