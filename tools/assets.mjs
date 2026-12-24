// Asset pipeline orchestrator — run via `pnpm assets`.
// 1. Generates placeholder .gltf models into assets-src/models/ (node).
// 2. Renders Pyxel chiptune SFX/music to WAV into assets-src/audio/ (via the
//    conda env, non-fatal if absent).
// 3. Scans assets-src/{audio,models,ui}: copies to public/assets/, regenerates
//    the manifest and the service-worker precache.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scanAssets } from './scan-assets.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const toolsDir = fileURLToPath(new URL('.', import.meta.url));

function run(cmd, args) {
  const result = spawnSync(cmd, args, { stdio: 'inherit', cwd: root });
  return result.status === 0;
}

// 1. Models.
run(process.execPath, [fileURLToPath(new URL('./make-models.mjs', import.meta.url))]);

// 2. Pyxel audio export (best-effort — the generated WAVs are committed, so a
//    missing conda env just skips regeneration).
const exportPy = fileURLToPath(new URL('./export-pyxel.py', import.meta.url));
const pythonCandidates = [
  '/opt/anaconda3/envs/netinfantry-pyxel/bin/python',
  '/usr/local/anaconda3/envs/netinfantry-pyxel/bin/python',
  '/opt/homebrew/anaconda3/envs/netinfantry-pyxel/bin/python',
].filter((p) => p);

let exported = false;
for (const python of pythonCandidates) {
  if (run(python, [exportPy])) {
    exported = true;
    break;
  }
}
if (!exported) {
  // Last resort: `conda run` (needs conda on PATH).
  if (run('conda', ['run', '-n', 'netinfantry-pyxel', 'python', exportPy])) exported = true;
}
if (!exported) {
  console.warn('Pyxel audio export skipped: conda env "netinfantry-pyxel" not found. Existing WAVs (if any) are used as-is.');
}

// 3. Sync assets-src/ -> public/assets/ and regenerate the manifest + precache.
await scanAssets();
void toolsDir;
