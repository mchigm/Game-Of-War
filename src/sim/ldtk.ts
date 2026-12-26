/**
 * DOM-free importer: LDtk project JSON → a NetInfantry `MapDef` + `.gowmap`
 * manifest. Pure (no DOM, timers, or I/O) so it runs identically under Vitest
 * and in the browser map editor.
 *
 * Deliberately NOT imported by the game or worker entry points: `.ldtk` is an
 * authoring-time format, and `.gowmap` stays the canonical runtime artifact
 * (see ED-19 / ED-26).
 *
 * Mapping notes (see AUTHORING.md → "Importing from LDtk"):
 *  - Tiles come from a named IntGrid layer (`opts.layer`, default `tiles`).
 *  - LDtk reserves IntGrid value `0` for "empty"; the default value map treats
 *    empty as floor (matching this game's "unpainted = walkable floor"), and
 *    `opts.valueMap` can override/shift that.
 *  - Entities are read through `__grid` (cell coords), never pixel `px`/`__worldX`.
 *  - Player spawns are ordered row-major then by stable `iid`, so slot 0..N is
 *    deterministic.
 */

import {
  DEFAULT_TILE_DEFS,
  TILE_COVER,
  TILE_FLOOR,
  TILE_WALL,
  TILE_WATER,
  cellToWorld,
  type MapDef,
} from './map.ts';
import {
  GOWMAP_FORMAT,
  GOWMAP_VERSION,
  MAX_HEIGHT,
  MAX_WIDTH,
  type GowmapManifest,
} from './gowmap.ts';

// --- Minimal LDtk JSON view (only the fields this importer reads) -----------

interface LdtkFieldInstance {
  __identifier: string;
  __type?: string;
  __value?: unknown;
}

interface LdtkEntityInstance {
  __identifier: string;
  iid?: string;
  /** Grid cell coords `[cx, cy]` (level-relative). Preferred over `px`. */
  __grid?: [number, number];
}

interface LdtkLayerInstance {
  __identifier: string;
  __type?: string;
  __cWid?: number;
  __cHei?: number;
  intGridCsv?: number[];
  entityInstances?: LdtkEntityInstance[];
}

interface LdtkLevel {
  identifier?: string;
  uid?: number;
  layerInstances?: LdtkLayerInstance[];
  fieldInstances?: LdtkFieldInstance[];
}

interface LdtkProject {
  levels?: LdtkLevel[];
}

type SpawnCategory = 'players' | 'enemies' | 'items';

// --- Public API -------------------------------------------------------------

export interface LdtkImportOptions {
  /** Level identifier or uid to import. Defaults to the only level; errors if ambiguous. */
  level?: string;
  /** IntGrid layer identifier to read tiles from (default `tiles`). */
  layer?: string;
  /** Map IntGrid value → tile id. Default: 0=floor, 1=wall, 2=cover, 3=water. */
  valueMap?: Record<number, number>;
  /** World units per cell (default 1). */
  cellSize?: number;
  /** Override map/manifest id (default: level identifier). */
  id?: string;
  /** Override map/manifest name (default: level identifier). */
  name?: string;
  /** Map entity identifier → spawn category. */
  entityMap?: Record<string, SpawnCategory>;
}

export interface LdtkImportResult {
  map: MapDef;
  manifest: GowmapManifest;
  warnings: string[];
}

/**
 * LDtk reserves IntGrid value 0 for "empty"; here empty = walkable floor, so
 * unpainted cells become open ground (matching the game's floor-by-default
 * convention). Override via `opts.valueMap` to shift or extend.
 */
export const DEFAULT_LDTK_VALUE_MAP: Record<number, number> = {
  0: TILE_FLOOR,
  1: TILE_WALL,
  2: TILE_COVER,
  3: TILE_WATER,
};

export const DEFAULT_LDTK_ENTITY_MAP: Record<string, SpawnCategory> = {
  PlayerSpawn: 'players',
  EnemySpawn: 'enemies',
  ItemSpawn: 'items',
};

/** Convert one LDtk project JSON object into a MapDef + manifest. */
export function loadLdtkMap(json: unknown, opts: LdtkImportOptions = {}): LdtkImportResult {
  const project = json as LdtkProject;
  if (project === null || typeof project !== 'object' || !Array.isArray(project.levels)) {
    throw new Error('loadLdtkMap: not an LDtk project (missing `levels` array)');
  }
  if (project.levels.length === 0) throw new Error('loadLdtkMap: project has no levels');

  const level = selectLevel(project.levels, opts.level);
  const layerId = opts.layer ?? 'tiles';

  const intGrid = level.layerInstances?.find((l) => l.__type === 'IntGrid' && l.__identifier === layerId);
  if (!intGrid) {
    const available = (level.layerInstances ?? []).map((l) => l.__identifier).join(', ');
    throw new Error(`loadLdtkMap: IntGrid layer "${layerId}" not found (available layers: ${available || 'none'})`);
  }

  const width = intGrid.__cWid;
  const height = intGrid.__cHei;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width! <= 0 || height! <= 0) {
    throw new Error(`loadLdtkMap: invalid IntGrid dimensions ${String(width)}×${String(height)}`);
  }
  if (width! > MAX_WIDTH || height! > MAX_HEIGHT) {
    throw new Error(`loadLdtkMap: grid ${width}×${height} exceeds limits (${MAX_WIDTH}×${MAX_HEIGHT})`);
  }

  const csv = intGrid.intGridCsv;
  const cellCount = width! * height!;
  if (!Array.isArray(csv) || csv.length !== cellCount) {
    throw new Error(
      `loadLdtkMap: IntGrid layer "${layerId}" intGridCsv length ${csv?.length ?? '?'} != ${cellCount} (${width}×${height})`,
    );
  }

  const valueMap = opts.valueMap ?? DEFAULT_LDTK_VALUE_MAP;
  const tiles = new Uint8Array(cellCount);
  for (let i = 0; i < csv.length; i++) {
    const value = csv[i];
    if (!Number.isInteger(value)) {
      throw new Error(`loadLdtkMap: non-integer IntGrid value ${String(value)} at cell ${i}`);
    }
    const tile = valueMap[value!];
    if (tile === undefined) {
      const cx = i % width!;
      const cy = Math.floor(i / width!);
      throw new Error(`loadLdtkMap: unknown IntGrid value ${value} at cell (${cx}, ${cy}) — add it to opts.valueMap`);
    }
    tiles[i] = tile;
  }

  const cellSize = opts.cellSize ?? 1;
  const id = opts.id ?? level.identifier ?? `ldtk-${level.uid ?? 0}`;
  const name = opts.name ?? level.identifier ?? id;
  const warnings: string[] = [];

  const map: MapDef = {
    id,
    name,
    width: width!,
    height: height!,
    cellSize,
    tiles,
    tileDefs: DEFAULT_TILE_DEFS,
    spawns: { players: [], enemies: [], items: [] },
  };

  readEntities(level, map, opts.entityMap ?? DEFAULT_LDTK_ENTITY_MAP, warnings);

  const fields = readFields(level.fieldInstances);
  if (fields.seed !== undefined) map.seed = fields.seed;

  const manifest: GowmapManifest = {
    format: GOWMAP_FORMAT,
    version: GOWMAP_VERSION,
    id,
    name,
    packs: { modelpacks: [], resourcepacks: [], behaviorpacks: [] },
  };
  if (fields.seed !== undefined) {
    manifest.generation = { seed: fields.seed, width: map.width, height: map.height, slices: 1 };
  }
  if (fields.firstPersonOnly !== undefined) {
    manifest.settings = { camera: { firstPersonOnly: fields.firstPersonOnly } };
  }

  return { map, manifest, warnings };
}

// --- Internals --------------------------------------------------------------

function selectLevel(levels: LdtkLevel[], selector: string | undefined): LdtkLevel {
  if (selector !== undefined) {
    const match = levels.find((l) => l.identifier === selector || String(l.uid) === selector);
    if (!match) {
      throw new Error(
        `loadLdtkMap: level "${selector}" not found (available: ${levels.map((l) => l.identifier).join(', ')})`,
      );
    }
    return match;
  }
  if (levels.length === 1) return levels[0]!;
  throw new Error(
    `loadLdtkMap: multiple levels — choose one with opts.level (${levels.map((l) => l.identifier).join(', ')})`,
  );
}

interface SpawnSpot {
  cx: number;
  cy: number;
  iid: string;
  identifier: string;
}

function readEntities(
  level: LdtkLevel,
  map: MapDef,
  entityMap: Record<string, SpawnCategory>,
  warnings: string[],
): void {
  const entitiesLayer = level.layerInstances?.find((l) => l.__type === 'Entities');
  const spots: Record<SpawnCategory, SpawnSpot[]> = { players: [], enemies: [], items: [] };

  for (const ent of entitiesLayer?.entityInstances ?? []) {
    const cat = entityMap[ent.__identifier];
    if (!cat) continue;

    const grid = ent.__grid;
    if (!Array.isArray(grid) || grid.length < 2) {
      warnings.push(`entity "${ent.__identifier}" has no __grid — skipped`);
      continue;
    }
    const cx = grid[0];
    const cy = grid[1];
    if (!Number.isInteger(cx) || !Number.isInteger(cy)) {
      warnings.push(`entity "${ent.__identifier}" has a non-integer __grid — skipped`);
      continue;
    }
    if (cx! < 0 || cy! < 0 || cx! >= map.width || cy! >= map.height) {
      warnings.push(`entity "${ent.__identifier}" at (${cx}, ${cy}) is outside the grid — skipped`);
      continue;
    }
    spots[cat].push({ cx: cx!, cy: cy!, iid: ent.iid ?? '', identifier: ent.__identifier });
  }

  // Deterministic order: row-major (cy, cx), then stable iid as tiebreaker.
  const rowMajor = (a: SpawnSpot, b: SpawnSpot): number =>
    a.cy - b.cy || a.cx - b.cx || a.iid.localeCompare(b.iid);

  for (const cat of ['players', 'enemies', 'items'] as const) {
    const ordered = spots[cat].sort(rowMajor);
    const list = map.spawns?.[cat];
    if (!list) continue;
    for (const s of ordered) {
      const tile = map.tiles[s.cy * map.width + s.cx] ?? TILE_WALL;
      const solid = DEFAULT_TILE_DEFS[tile]?.solid ?? true;
      if (cat === 'players' && tile !== TILE_FLOOR) {
        warnings.push(`player spawn "${s.identifier}" at (${s.cx}, ${s.cy}) is on ${tileName(tile)}, not floor`);
      } else if (cat !== 'players' && solid) {
        warnings.push(`${cat.slice(0, -1)} spawn "${s.identifier}" at (${s.cx}, ${s.cy}) is on a solid tile`);
      }
      const [x, z] = cellToWorld(map, s.cx, s.cy);
      list.push([x, z]);
    }
  }
}

interface LevelFields {
  firstPersonOnly?: boolean;
  seed?: number;
}

function readFields(fieldInstances: LdtkFieldInstance[] | undefined): LevelFields {
  const out: LevelFields = {};
  for (const f of fieldInstances ?? []) {
    if (f.__identifier === 'firstPersonOnly' && typeof f.__value === 'boolean') {
      out.firstPersonOnly = f.__value;
    } else if (f.__identifier === 'seed' && typeof f.__value === 'number') {
      out.seed = f.__value;
    }
  }
  return out;
}

function tileName(id: number): string {
  return DEFAULT_TILE_DEFS[id]?.name ?? `tile ${id}`;
}
