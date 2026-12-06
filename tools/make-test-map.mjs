// Writes data/maps/test.schem (Sponge v3): a 9x5x9 stone brick room, oak plank floor, glass window behind the
// spawn, a hanging lantern, a [vtuber] spawn sign in the middle and a [cam:wide] sign in the front corner.
//   node tools/make-test-map.mjs
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { writeNbt, T } = require('../mcmap.js');

const X = 9, Y = 5, Z = 9, states = ['minecraft:air'], idx = new Array(X * Y * Z).fill(0);
const put = (x, y, z, s) => { let i = states.indexOf(s); if (i < 0) i = states.push(s) - 1; idx[x + z * X + y * X * Z] = i; };
for (let x = 0; x < X; x++) for (let y = 0; y < Y; y++) for (let z = 0; z < Z; z++) {
  const wall = x === 0 || x === X - 1 || z === 0 || z === Z - 1;
  if (y === 0) put(x, y, z, wall ? 'minecraft:stone_bricks' : 'minecraft:oak_planks');
  else if (y === Y - 1 || wall) put(x, y, z, 'minecraft:stone_bricks');
}
for (let x = 3; x <= 5; x++) for (let y = 2; y <= 3; y++) put(x, y, 0, 'minecraft:glass');   // back wall window
for (let z = 3; z <= 5; z++) put(0, 2, z, 'minecraft:glass');                              // side window
put(2, 3, 2, 'minecraft:lantern[hanging=true,waterlogged=false]');
put(6, 1, 1, 'minecraft:bookshelf');
put(4, 1, 4, 'minecraft:oak_sign[rotation=0,waterlogged=false]');      // spawn, text facing south (+Z)
put(7, 1, 7, 'minecraft:oak_sign[rotation=6,waterlogged=false]');      // camera
const sign = (x, y, z, lines) => ({ Pos: T.intArray([x, y, z]), Id: T.string('minecraft:sign'),
  Data: T.compound({ front_text: T.compound({ messages: T.list(8, lines.map((l) => JSON.stringify(l))) }) }) });
const varints = Buffer.from(idx.flatMap((v) => (v < 128 ? [v] : [(v & 127) | 128, v >> 7])));
const buf = writeNbt(T.compound({ Schematic: T.compound({ Version: T.int(3), DataVersion: T.int(3953),
  Width: T.short(X), Height: T.short(Y), Length: T.short(Z),
  Blocks: T.compound({ Palette: T.compound(Object.fromEntries(states.map((s, i) => [s, T.int(i)]))), Data: T.byteArray(varints),
    BlockEntities: T.list(10, [sign(4, 1, 4, ['[vtuber]', '', '', '']), sign(7, 1, 7, ['[cam:wide]', '+1', '', ''])]) }) }) }));
const out = new URL('../data/maps/test.schem', import.meta.url);
mkdirSync(new URL('.', out), { recursive: true });
writeFileSync(out, buf);
console.log('wrote', out.pathname, buf.length, 'bytes');
