#!/usr/bin/env node
/**
 * Pack a map source folder into a `.gowmap` archive in the drop-in asset
 * folder, then sync it to public/maps/ via the asset scanner.
 *
 *   pnpm map:pack <map-id>
 *
 * Reads  design/maps/<id>/manifest.json  (required)
 *        design/maps/<id>/map.json       (required — MapDef as JSON, tiles = hex string)
 *        design/maps/<id>/generation.txt (optional)
 * Writes assets-src/maps/<id>.gowmap, copied to public/maps/<id>.gowmap.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { scanAssets } from './scan-assets.mjs';

const root = process.cwd();
const MAX_FILE_BYTES = 0.5 * 1024 * 1024 * 1024;
const MAX_WIDTH = 32768;
const MAX_HEIGHT = 32768;
const MAX_SLICES = 1024;

function fail(msg) {
  console.error('map-pack: ' + msg);
  process.exit(1);
}

const id = process.argv[2];
if (!id) fail('usage: pnpm map:pack <map-id>');

const srcDir = resolve(root, 'design/maps', id);
const manifestPath = resolve(srcDir, 'manifest.json');
const mapPath = resolve(srcDir, 'map.json');
const genPath = resolve(srcDir, 'generation.txt');
if (!existsSync(manifestPath)) fail(`missing ${manifestPath}`);
if (!existsSync(mapPath)) fail(`missing ${mapPath}`);

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const map = JSON.parse(readFileSync(mapPath, 'utf8'));

const errors = [];
if (manifest.format !== 'gowmap') errors.push('manifest.format must be "gowmap"');
if (manifest.version !== 1) errors.push('manifest.version must be 1');
if (manifest.id !== map.id) errors.push(`manifest.id "${manifest.id}" != map.id "${map.id}"`);
if (!Number.isInteger(map.width) || map.width <= 0 || map.width > MAX_WIDTH) errors.push(`width ${map.width} out of range`);
if (!Number.isInteger(map.height) || map.height <= 0 || map.height > MAX_HEIGHT) errors.push(`height ${map.height} out of range`);
if (typeof map.tiles !== 'string' || map.tiles.length !== map.width * map.height) {
  errors.push(`tiles length ${typeof map.tiles === 'string' ? map.tiles.length : '?'} must equal width*height (${map.width * map.height})`);
}
const slices = manifest.generation?.slices;
if (typeof slices === 'number' && (slices <= 0 || slices > MAX_SLICES)) errors.push(`generation.slices ${slices} out of range`);
if (errors.length) fail(errors.join('; '));

const files = {
  'manifest.json': strToU8(JSON.stringify(manifest)),
  'map.json': strToU8(JSON.stringify(map)),
};
if (existsSync(genPath)) files['generation.txt'] = strToU8(readFileSync(genPath, 'utf8'));
for (const [p, data] of Object.entries(files)) {
  if (data.length > MAX_FILE_BYTES) fail(`entry "${p}" exceeds 0.5 GB`);
}

const bytes = zipSync(files, { level: 6 });
const outDir = resolve(root, 'assets-src/maps');
mkdirSync(outDir, { recursive: true });
const outPath = resolve(outDir, `${id}.gowmap`);
writeFileSync(outPath, bytes);
console.log(`wrote ${outPath} (${bytes.length} bytes)`);
for (const [p, data] of Object.entries(files)) console.log(`  ${p}: ${data.length} bytes`);

// Sync the drop-in asset folder (assets-src/maps → public/maps, plus the
// manifest/precache bookkeeping).
await scanAssets({ verbose: false });
console.log('synced public/maps/ via the asset scanner');
