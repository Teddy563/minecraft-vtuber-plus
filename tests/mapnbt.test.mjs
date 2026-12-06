// Map import parser check (Sponge .schem v2 / v3, vanilla structure .nbt): node tests/mapnbt.test.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { writeNbt, T, parseMap, readNbt } = require('../mcmap.js');
const assert = (c, m) => { if (!c) throw new Error(m); };
const quiet = console.warn; console.warn = () => {};

// 3 x 2 x 2 box: stone floor (y = 0), a spawn sign at (1,1,0) facing east, a camera sign at (2,1,1), the rest air.
const X = 3, Y = 2, Z = 2, at = (x, y, z) => x + z * X + y * X * Z;
const states = { 'minecraft:air': 0, 'minecraft:stone': 1, 'minecraft:oak_wall_sign[facing=east,waterlogged=false]': 2, 'minecraft:oak_sign[rotation=8]': 3, 'minecraft:big_thing_300': 300 };
const idx = new Array(X * Y * Z).fill(0);
for (let x = 0; x < X; x++) for (let z = 0; z < Z; z++) idx[at(x, 0, z)] = 1;
idx[at(1, 1, 0)] = 2; idx[at(2, 1, 1)] = 3; idx[at(0, 1, 1)] = 300;   // 300 needs a two-byte varint
const varints = Buffer.from(idx.flatMap((v) => (v < 128 ? [v] : [(v & 127) | 128, v >> 7])));
const palette = T.compound(Object.fromEntries(Object.entries(states).map(([k, v]) => [k, T.int(v)])));
const spawnSign = { Pos: T.intArray([1, 1, 0]), Id: T.string('minecraft:sign'),
  front_text: T.compound({ messages: T.list(8, ['"[vtuber]"', '""', '""', '""']) }) };   // 1.20 JSON strings
const camSign = { Pos: T.intArray([2, 1, 1]), Id: T.string('minecraft:sign'), Text1: T.string('{"text":"[cam:wide]"}'), Text2: T.string('{"text":"","extra":["+3"]}') };   // pre-1.20

function check(map, label) {
  assert(JSON.stringify(map.size) === '[3,2,2]', `${label}: size`);
  const data = new Uint16Array(Uint8Array.from(Buffer.from(map.data, 'base64')).buffer);
  const name = (x, y, z) => map.palette[data[at(x, y, z)]].name;
  assert(map.palette[0].name === 'air', `${label}: air first`);
  assert(name(0, 0, 0) === 'stone' && name(2, 0, 1) === 'stone', `${label}: floor`);
  assert(name(1, 1, 1) === 'air', `${label}: air`);
  assert(name(1, 1, 0) === 'air' && name(2, 1, 1) === 'air', `${label}: marker signs hidden`);
  assert(name(0, 1, 1) === 'big_thing_300', `${label}: two-byte varint / index`);
  const s = map.markers.spawn;
  assert(s && s.x === 1 && s.y === 1 && s.z === 0 && s.facing === 270, `${label}: spawn ${JSON.stringify(s)}`);
  const c = map.markers.cams[0];
  assert(map.markers.cams.length === 1 && c.name === 'wide' && c.x === 2 && c.y === 1 && c.z === 1 && c.dy === 3, `${label}: cam ${JSON.stringify(c)}`);
}

// Sponge v2: root named Schematic
const v2 = writeNbt(T.compound({ Version: T.int(2), Width: T.short(X), Height: T.short(Y), Length: T.short(Z), PaletteMax: T.int(5),
  Palette: palette, BlockData: T.byteArray(varints), BlockEntities: T.list(10, [spawnSign, camSign]) }), 'Schematic');
check(parseMap(v2, 'a.schem'), 'schem v2');

// Sponge v3: root { Schematic: { Blocks: { Palette, Data, BlockEntities[{ Pos, Id, Data }] } } }
const v3 = writeNbt(T.compound({ Schematic: T.compound({ Version: T.int(3), Width: T.short(X), Height: T.short(Y), Length: T.short(Z),
  Blocks: T.compound({ Palette: palette, Data: T.byteArray(varints), BlockEntities: T.list(10, [
    { Pos: spawnSign.Pos, Id: spawnSign.Id, Data: T.compound({ front_text: spawnSign.front_text }) },
    { Pos: camSign.Pos, Id: camSign.Id, Data: T.compound({ front_text: T.compound({ messages: T.list(10, [{ text: T.string('[cam:wide]') }, { text: T.string('+3') }, {}, {}]) }) }) },   // 1.21.5 NBT components
  ]) }) }) }));
check(parseMap(v3, 'a.schem'), 'schem v3');

// Vanilla structure .nbt: palette list, blocks with pos/state/nbt, unset cells = air
const pal = [{ Name: T.string('minecraft:stone') }, { Name: T.string('minecraft:oak_wall_sign'), Properties: T.compound({ facing: T.string('east') }) },
  { Name: T.string('minecraft:oak_sign'), Properties: T.compound({ rotation: T.string('8') }) }, { Name: T.string('minecraft:big_thing_300') }];
const blocks = [];
for (let x = 0; x < X; x++) for (let z = 0; z < Z; z++) blocks.push({ pos: T.list(3, [x, 0, z]), state: T.int(0) });
blocks.push({ pos: T.list(3, [1, 1, 0]), state: T.int(1), nbt: T.compound({ id: T.string('minecraft:sign'), front_text: spawnSign.front_text }) });
blocks.push({ pos: T.list(3, [2, 1, 1]), state: T.int(2), nbt: T.compound({ id: T.string('minecraft:sign'), front_text: T.compound({ messages: T.list(8, ['[cam:wide]', '+3', '', '']) }) }) });   // plain strings
blocks.push({ pos: T.list(3, [0, 1, 1]), state: T.int(3) });
const nbt = writeNbt(T.compound({ DataVersion: T.int(3700), size: T.list(3, [X, Y, Z]), palette: T.list(10, pal), blocks: T.list(10, blocks), entities: T.list(10, []) }));
check(parseMap(nbt, 'a.nbt'), 'structure nbt');

// Garbage never crashes the parser silently: it throws, and the server answers 400.
let threw = false; try { parseMap(Buffer.from('nope')); } catch { threw = true; }
assert(threw, 'bad file throws');
assert(readNbt(v2).Width === 3, 'readNbt');
console.warn = quiet;
console.log('mapnbt: ok');
