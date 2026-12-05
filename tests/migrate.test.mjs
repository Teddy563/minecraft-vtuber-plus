// Settings migration check: node tests/migrate.test.mjs
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/settings.js', import.meta.url), 'utf8');   // package is CommonJS: load the ES module from source
const { mergeImported, DEFAULTS } = await import('data:text/javascript,' + encodeURIComponent(src));
const assert = (c, m) => { if (!c) throw new Error(m); };
const v5 = { version: 5, model: { outerStyle: 'flat' }, face: { eyeHeight: 1.4, trackOpenness: true, pupilSize: 0.5 }, perf: { shadowSize: 1024 } };
const a = mergeImported(v5);
assert(a.model.outerStyle === 'flat', 'v5 keeps outerStyle');
assert(a.face.pupilSize === 0.5, 'v5 keeps pupilSize');
assert(a.face.eyeHeight === 1.4, 'v5 keeps eyeHeight (v5 step already ran)');
assert(a.face.trackOpenness === false && a.perf.shadowSize === 4096, 'v6 step resets');
const old = mergeImported({ model: { outerStyle: 'flat', scale: 2 }, face: { eyeHeight: 1.4 } });
assert(old.model.outerStyle === 'voxel' && old.model.scale === 2 && old.face.eyeHeight === 1, 'v0 gets all steps, keeps others');
const again = mergeImported(a);
assert(JSON.stringify(again) === JSON.stringify(a), 'idempotent');
assert(mergeImported(DEFAULTS()).version === DEFAULTS().version, 'current untouched');
assert(mergeImported({ version: 6, lighting: { edgeShadow: 0.3, edgeGlimmer: 0.9 } }).lighting.edgeShadow === 0, 'v7 zeroes edgeShadow');
assert(mergeImported({ version: 6, lighting: { edgeGlimmer: 0.9 } }).lighting.edgeGlimmer === 0.9, 'v7 keeps glimmer');
console.log('migrations ok');
