// The package is CommonJS and settings.js imports sibling modules (poses.js, facerig.js), so a data: URL can't load it:
// copy the modules into a throwaway ES-module folder inside the repo (so `three` resolves) and import from there.
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { join } from 'node:path';
const repo = fileURLToPath(new URL('../', import.meta.url));
export const SETTINGS_DEPS = ['settings.js', 'poses.js', 'facerig.js'];
export async function loadSrc(file, deps = SETTINGS_DEPS) {
  const tmp = mkdtempSync(join(repo, 'tests', '.tmp-'));
  process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
  writeFileSync(join(tmp, 'package.json'), '{"type":"module"}');
  for (const f of new Set([file, ...deps])) copyFileSync(join(repo, 'src', f), join(tmp, f));
  return import(pathToFileURL(join(tmp, file)).href);
}
