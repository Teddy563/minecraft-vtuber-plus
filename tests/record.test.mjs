// Recording sizes and the Discord size plan: node tests/record.test.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { recordSize } = await import('data:text/javascript,' + encodeURIComponent(readFileSync(new URL('../src/recorder.js', import.meta.url), 'utf8')));
const { fitPlan } = createRequire(import.meta.url)('../video.js');
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)}`); };
const win = [2327, 1135];
eq(recordSize('1080p', 'window', win), [1920, 1080], '1080p'); eq(recordSize('720p', '16:9', win), [1280, 720], '720p');
eq(recordSize('1080p', '9:16', win), [1080, 1920], 'vertical'); eq(recordSize('720p', '9:16', win), [720, 1280], 'vertical 720p'); eq(recordSize('1080p', '1:1', win), [1080, 1080], 'square');
eq(recordSize('window', '1:1', win), [1136, 1136], 'window square'); eq(recordSize('window', 'window', win).every((v) => v % 2 === 0), true, 'even sizes');
for (const s of [5, 30, 120, 600]) { const p = fitPlan(10, s, 60, true); if (p.kbps > 80 && p.kbps < 16000 && (p.kbps + p.ak) * s / 8000 > 10) throw new Error('over 10 MB at ' + s); }
eq(fitPlan(10, 10, 60, false).short >= 1080, true, 'short clips stay sharp'); eq(fitPlan(10, 60, 60, false).fps, 30, 'a minute drops to 30 fps');
console.log('record ok');
