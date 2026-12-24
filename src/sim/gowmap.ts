/**
 * `.gowmap` container — a ZIP archive (like Minecraft's `.mcworld`) bundling a
 * map, its JSON manifest, and optional human-readable generation settings. Pure
 * (no DOM/timers); uses `fflate` (tiny, works in node + browser + worker).
 *
 * Entries (v1):
 *   manifest.json    metadata + generation + reserved packs
 *   map.json         the MapDef as JSON (tiles as a compact hex string)
 *   generation.txt   optional authoring settings
 */

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { DEFAULT_TILE_DEFS, type MapDef, type MapSpawns } from './map.ts';

export const GOWMAP_FORMAT = 'gowmap';
export const GOWMAP_VERSION = 1;
export const MAX_WIDTH = 32768;
export const MAX_HEIGHT = 32768;
export const MAX_SLICES = 1024;
/** Per-file cap (0.5 GB) — the largest single entry a `.gowmap` may contain. */
export const MAX_FILE_BYTES = 0.5 * 1024 * 1024 * 1024;

/** Tile ids 0..15 → hex chars. */
const TILE_ALPHABET = '0123456789abcdef';

export interface GowmapManifest {
  format: typeof GOWMAP_FORMAT;
  version: number;
  id: string;
  name?: string;
  createdAt?: string;
  author?: string;
  generation?: Record<string, unknown>;
  packs?: { modelpacks?: string[]; resourcepacks?: string[]; behaviorpacks?: string[] };
  /** Map settings the engine applies at load time. */
  settings?: { camera?: { firstPersonOnly?: boolean } };
  extensions?: Record<string, unknown>;
}

export interface GowmapArchive {
  map: MapDef;
  manifest: GowmapManifest;
  generationTxt?: string;
}

/** JSON form of a `MapDef` (tiles as a compact hex string, row-major). */
export interface MapJson {
  id: string;
  name: string;
  width: number;
  height: number;
  cellSize: number;
  seed?: number;
  tiles: string;
  spawns?: MapSpawns;
}

export function mapToJson(map: MapDef): MapJson {
  let tiles = '';
  for (const t of map.tiles) {
    if (t < 0 || t >= TILE_ALPHABET.length) throw new Error(`mapToJson: tile id ${t} out of range`);
    tiles += TILE_ALPHABET[t];
  }
  return {
    id: map.id,
    name: map.name,
    width: map.width,
    height: map.height,
    cellSize: map.cellSize,
    seed: map.seed,
    tiles,
    spawns: map.spawns,
  };
}

export function mapFromJson(json: MapJson): MapDef {
  if (!Number.isInteger(json.width) || json.width <= 0 || !Number.isInteger(json.height) || json.height <= 0) {
    throw new Error('mapFromJson: invalid dimensions');
  }
  if (json.tiles.length !== json.width * json.height) {
    throw new Error('mapFromJson: tiles length does not match dimensions');
  }
  const tiles = new Uint8Array(json.width * json.height);
  for (let i = 0; i < json.tiles.length; i++) {
    const id = TILE_ALPHABET.indexOf(json.tiles[i]!);
    if (id < 0) throw new Error(`mapFromJson: invalid tile char "${json.tiles[i]}"`);
    tiles[i] = id;
  }
  return {
    id: json.id,
    name: json.name,
    width: json.width,
    height: json.height,
    cellSize: json.cellSize,
    tiles,
    tileDefs: DEFAULT_TILE_DEFS,
    spawns: json.spawns,
    seed: json.seed,
  };
}

/** Pack a map + manifest (+ optional generation.txt) into `.gowmap` bytes. */
export function packGowmap(input: { map: MapDef; manifest: GowmapManifest; generationTxt?: string }): Uint8Array {
  const files: Record<string, Uint8Array> = {
    'manifest.json': strToU8(JSON.stringify(input.manifest)),
    'map.json': strToU8(JSON.stringify(mapToJson(input.map))),
  };
  if (input.generationTxt !== undefined) files['generation.txt'] = strToU8(input.generationTxt);
  return zipSync(files, { level: 6 });
}

/** Unpack `.gowmap` bytes into a map + manifest (+ generation.txt). */
export function unpackGowmap(bytes: Uint8Array): GowmapArchive {
  const unzipped = unzipSync(bytes);
  const manifestBytes = unzipped['manifest.json'];
  const mapBytes = unzipped['map.json'];
  if (!manifestBytes || !mapBytes) throw new Error('unpackGowmap: missing manifest.json or map.json');
  const manifest = JSON.parse(strFromU8(manifestBytes)) as GowmapManifest;
  const map = mapFromJson(JSON.parse(strFromU8(mapBytes)) as MapJson);
  const generationTxt = unzipped['generation.txt'] ? strFromU8(unzipped['generation.txt']) : undefined;
  return { map, manifest, generationTxt };
}

/** First-pass validator: format/version, id consistency, dimensions, per-file cap. */
export function validateGowmap(bytes: Uint8Array): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  let archive: GowmapArchive;
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch (err) {
    return { ok: false, errors: [`not a zip: ${err instanceof Error ? err.message : String(err)}`] };
  }
  if (!entries['manifest.json'] || !entries['map.json']) {
    errors.push('missing manifest.json or map.json');
    return { ok: false, errors };
  }
  try {
    archive = unpackGowmap(bytes);
  } catch (err) {
    errors.push(`parse error: ${err instanceof Error ? err.message : String(err)}`);
    return { ok: false, errors };
  }

  const { map, manifest } = archive;
  if (manifest.format !== GOWMAP_FORMAT) errors.push(`manifest.format must be "${GOWMAP_FORMAT}"`);
  if (manifest.version !== GOWMAP_VERSION) errors.push(`manifest.version must be ${GOWMAP_VERSION}`);
  if (manifest.id !== map.id) errors.push(`manifest.id "${manifest.id}" != map.id "${map.id}"`);
  if (map.width > MAX_WIDTH) errors.push(`width ${map.width} exceeds ${MAX_WIDTH}`);
  if (map.height > MAX_HEIGHT) errors.push(`height ${map.height} exceeds ${MAX_HEIGHT}`);
  if (map.width <= 0 || map.height <= 0) errors.push('dimensions must be positive');
  const slices = manifest.generation?.slices;
  if (typeof slices === 'number' && (slices <= 0 || slices > MAX_SLICES)) {
    errors.push(`generation.slices ${slices} outside 1..${MAX_SLICES}`);
  }
  for (const [path, data] of Object.entries(entries)) {
    if (data.length > MAX_FILE_BYTES) errors.push(`entry "${path}" exceeds ${MAX_FILE_BYTES} bytes`);
  }
  return { ok: errors.length === 0, errors };
}
