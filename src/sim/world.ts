import { mulberry32, type StatefulRng } from '../core/rng.ts';
import type { EntityKind, EntitySnapshot } from './types.ts';
import type { InputState } from './protocol.ts';
import {
  flatMap,
  cellToWorld,
  isSolidAtWorld,
  mapHalfExtents,
  moveCostAtWorld,
  resolveMove,
  type MapDef,
} from './map.ts';
import tuning from '../../design/tuning.json';
import { hitboxesFor, type Aabb, type TransformedPart } from './hitbox.ts';

const TICK_SECONDS = 1 / 30;
// Gameplay tuning shared with the Pyxel sandbox (design/tuning.json) —
// tune in Pyxel, press S to save, and the engine picks up the same values.
const PLAYER_SPEED = tuning.playerSpeed;
const SPRINT_SPEED = tuning.sprintSpeed;
const ENEMY_SPEED = tuning.enemySpeed;
const PICKUP_RADIUS = tuning.pickupRadius;
const DEFAULT_ENEMY_COUNT = tuning.enemyCount;
const DEFAULT_ITEM_COUNT = tuning.itemCount;

interface Entity {
  id: number;
  kind: EntityKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  alive: boolean;
}

interface EnemyAi {
  dirX: number;
  dirZ: number;
  timer: number;
}

export interface WorldConfig {
  seed: number;
  /** Number of player-controlled entities (ids 0..playerCount-1). Defaults to 1. */
  playerCount?: number;
  enemyCount?: number;
  itemCount?: number;
  /** Map to simulate on. Defaults to a flat 48×48 arena (preserves legacy behaviour). */
  map?: MapDef;
}

/** Full serializable world state — enough to resume a match on another peer. */
export interface WorldState {
  seed: number;
  tick: number;
  nextId: number;
  mapId: string;
  entities: Array<{ id: number; kind: EntityKind; x: number; y: number; z: number; yaw: number; hp: number; alive: boolean }>;
  scores: Array<[number, number]>;
  enemies: Array<{ id: number; dirX: number; dirZ: number; timer: number }>;
  /** mulberry32 internal state. */
  rand: number;
}

/**
 * Pure, deterministic simulation. No DOM, no timers: advance exactly one fixed
 * tick per `step()` call so it runs identically on the main thread, in a
 * worker, and under test. Supports multiple players for 5v5.
 */
export class World {
  readonly seed: number;
  readonly map: MapDef;
  private readonly rand: StatefulRng;
  private readonly entities = new Map<number, Entity>();
  private readonly enemyAi = new Map<number, EnemyAi>();
  private readonly scores = new Map<number, number>();
  private nextId = 1;
  private tick = 0;

  constructor(config: WorldConfig) {
    this.seed = config.seed;
    this.map = config.map ?? flatMap();
    this.rand = mulberry32(config.seed);

    const playerCount = config.playerCount ?? 1;
    for (let i = 0; i < playerCount; i++) {
      this.spawnPlayer(i, playerCount);
    }
    // Player entities occupy ids 0..playerCount-1; enemies/items must start
    // after them or they would overwrite player entities in the id-keyed map.
    this.nextId = playerCount;

    const enemyCount = config.enemyCount ?? DEFAULT_ENEMY_COUNT;
    for (let i = 0; i < enemyCount; i++) {
      const [x, z] = this.spawnPoint('enemy', i);
      this.spawn('enemy', x, z);
    }

    const itemCount = config.itemCount ?? DEFAULT_ITEM_COUNT;
    for (let i = 0; i < itemCount; i++) {
      const [x, z] = this.spawnPoint('item', i);
      this.spawn('item', x, z);
    }
  }

  get currentTick(): number {
    return this.tick;
  }

  /** Humanoid hitboxes for an entity — players and enemies share the same layout.
   * `headYaw` (optional) rotates the head part with the view; the sim itself
   * only knows the body yaw, so it defaults to the body facing. */
  hitboxesForEntity(id: number, headYaw?: number): { parts: TransformedPart[]; collision: Aabb } | null {
    const e = this.entities.get(id);
    if (!e || !e.alive) return null;
    return hitboxesFor({ x: e.x, y: e.y, z: e.z, yaw: e.yaw, headYaw });
  }

  /** Total pickups across all players. */
  get scoreValue(): number {
    let sum = 0;
    for (const v of this.scores.values()) sum += v;
    return sum;
  }

  /** Per-player score, indexed by player id. */
  getScores(): number[] {
    const out: number[] = [];
    for (const [id, score] of this.scores) out[id] = score;
    return out;
  }

  /** @internal exposed for tests. */
  spawnItem(x: number, z: number): void {
    this.spawn('item', x, z);
  }

  step(inputs: ReadonlyMap<number, InputState>): void {
    this.tick++;
    const dt = TICK_SECONDS;

    for (const [playerId, input] of inputs) {
      const player = this.entities.get(playerId);
      if (player && player.kind === 'player') this.movePlayer(player, input, dt);
    }

    for (const ai of this.enemyAi.values()) this.wander(ai, dt);
    this.resolvePickups();
  }

  snapshot(): EntitySnapshot[] {
    const out: EntitySnapshot[] = [];
    for (const e of this.entities.values()) {
      out.push({ id: e.id, kind: e.kind, x: e.x, y: e.y, z: e.z, yaw: e.yaw, hp: e.hp, alive: e.alive });
    }
    return out;
  }

  /** Serialize the full world state (entities, scores, AI, RNG, tick) for handoff. */
  serializeState(): WorldState {
    return {
      seed: this.seed,
      tick: this.tick,
      nextId: this.nextId,
      mapId: this.map.id,
      entities: [...this.entities.values()].map((e) => ({
        id: e.id, kind: e.kind, x: e.x, y: e.y, z: e.z, yaw: e.yaw, hp: e.hp, alive: e.alive,
      })),
      scores: [...this.scores.entries()],
      enemies: [...this.enemyAi.entries()].map(([id, ai]) => ({ id, dirX: ai.dirX, dirZ: ai.dirZ, timer: ai.timer })),
      rand: this.rand.state(),
    };
  }

  /** Rebuild a World from a serialized state (same map). */
  static deserialize(state: WorldState, map: MapDef): World {
    if (map.id !== state.mapId) throw new Error(`deserialize: map "${map.id}" != state "${state.mapId}"`);
    const w = new World({ seed: state.seed, playerCount: 0, enemyCount: 0, itemCount: 0, map });
    w.tick = state.tick;
    w.nextId = state.nextId;
    for (const e of state.entities) w.entities.set(e.id, { ...e });
    for (const [id, score] of state.scores) w.scores.set(id, score);
    for (const en of state.enemies) w.enemyAi.set(en.id, { dirX: en.dirX, dirZ: en.dirZ, timer: en.timer });
    w.rand.setState(state.rand);
    return w;
  }

  private movePlayer(player: Entity, input: InputState, dt: number): void {
    const speed = input.sprint ? SPRINT_SPEED : PLAYER_SPEED;
    player.yaw = input.yaw;
    const sin = Math.sin(input.yaw);
    const cos = Math.cos(input.yaw);
    // forward = +Z and screen-right = -X at yaw 0 (matches the renderer's view).
    const vx = (input.moveZ * sin - input.moveX * cos) * speed;
    const vz = (input.moveZ * cos + input.moveX * sin) * speed;
    // Terrain move cost (water = slow), then axis-separated collision vs walls/bounds.
    const cost = moveCostAtWorld(this.map, player.x, player.z);
    const [nx, nz] = resolveMove(this.map, player.x, player.z, (vx * dt) / cost, (vz * dt) / cost);
    player.x = nx;
    player.z = nz;
  }

  private wander(ai: EnemyAi, dt: number): void {
    const entity = this.enemyAiEntity(ai);
    if (!entity) return;
    const [hx, hz] = mapHalfExtents(this.map);
    ai.timer -= dt;
    const nextX = entity.x + ai.dirX * ENEMY_SPEED * dt;
    const nextZ = entity.z + ai.dirZ * ENEMY_SPEED * dt;
    const blocked = isSolidAtWorld(this.map, nextX, nextZ);
    if (ai.timer <= 0 || Math.abs(entity.x) > hx || Math.abs(entity.z) > hz || blocked) {
      const angle = this.rand() * Math.PI * 2;
      ai.dirX = Math.cos(angle);
      ai.dirZ = Math.sin(angle);
      ai.timer = 1 + this.rand() * 3;
      entity.x = clamp(entity.x, -hx, hx);
      entity.z = clamp(entity.z, -hz, hz);
    }
    entity.x = clamp(entity.x + ai.dirX * ENEMY_SPEED * dt, -hx, hx);
    entity.z = clamp(entity.z + ai.dirZ * ENEMY_SPEED * dt, -hz, hz);
  }

  private resolvePickups(): void {
    const players = [...this.entities.values()].filter((e) => e.kind === 'player');
    for (const [id, item] of [...this.entities]) {
      if (item.kind !== 'item') continue;
      for (const player of players) {
        const dx = item.x - player.x;
        const dz = item.z - player.z;
        if (dx * dx + dz * dz <= PICKUP_RADIUS * PICKUP_RADIUS) {
          this.entities.delete(id);
          this.scores.set(player.id, (this.scores.get(player.id) ?? 0) + 1);
          const [x, z] = this.randomSpawn();
          this.spawn('item', x, z);
          break;
        }
      }
    }
  }

  private spawnPlayer(id: number, total: number): void {
    // Authored spawn if provided, else spread players along X so they don't overlap.
    const spawn = this.map.spawns?.players?.[id];
    const x = spawn ? spawn[0] : (id - (total - 1) / 2) * 3;
    const z = spawn ? spawn[1] : 0;
    const entity: Entity = { id, kind: 'player', x, y: 0, z, yaw: 0, hp: 100, alive: true };
    this.entities.set(id, entity);
    this.scores.set(id, 0);
  }

  private spawn(kind: EntityKind, x: number, z: number): Entity {
    const entity: Entity = { id: this.nextId++, kind, x, y: 0, z, yaw: 0, hp: 100, alive: true };
    this.entities.set(entity.id, entity);
    if (kind === 'enemy') {
      const angle = this.rand() * Math.PI * 2;
      this.enemyAi.set(entity.id, { dirX: Math.cos(angle), dirZ: Math.sin(angle), timer: 1 + this.rand() * 3 });
    }
    return entity;
  }

  private enemyAiEntity(ai: EnemyAi): Entity | undefined {
    for (const [id, e] of this.entities) {
      if (this.enemyAi.get(id) === ai) return e;
    }
    return undefined;
  }

  /** Authored spawn point for a kind/occurrence, else a random walkable cell. */
  private spawnPoint(kind: 'enemy' | 'item', index: number): [number, number] {
    const list = kind === 'enemy' ? this.map.spawns?.enemies : this.map.spawns?.items;
    if (list && list.length > 0) return list[index % list.length]!;
    return this.randomSpawn();
  }

  private randomSpawn(): [number, number] {
    // Sample random cells until walkable (bounded), then place at the cell center.
    for (let i = 0; i < 64; i++) {
      const cx = Math.floor(this.rand() * this.map.width);
      const cy = Math.floor(this.rand() * this.map.height);
      const [x, z] = cellToWorld(this.map, cx, cy);
      if (!isSolidAtWorld(this.map, x, z)) return [x, z];
    }
    return [0, 0];
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
