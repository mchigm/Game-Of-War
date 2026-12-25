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
import {
  DEFAULT_LOADOUT,
  emptySlots,
  fitsSlot,
  itemDef,
  makeInstance,
  specialEligible,
  type AfterSpecial,
  type DrawnSlot,
  type HeldPhase,
  type HeldSummary,
  type InventorySlots,
  type ItemDef,
  type SelectableSlot,
  type Slot,
} from './items.ts';

const TICK_SECONDS = 1 / 30;
// Gameplay tuning shared with the Pyxel sandbox (design/tuning.json) —
// tune in Pyxel, press S to save, and the engine picks up the same values.
const PLAYER_SPEED = tuning.playerSpeed;
const SPRINT_SPEED = tuning.sprintSpeed;
const ENEMY_SPEED = tuning.enemySpeed;
const PICKUP_RADIUS = tuning.pickupRadius;
const DEFAULT_ENEMY_COUNT = tuning.enemyCount;
const DEFAULT_ITEM_COUNT = tuning.itemCount;
const MAX_HP = 100;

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

/**
 * Per-player inventory + held-item state machine. Three slots (one item each,
 * no stacking); `prev` stores last tick's control levels so the sim detects
 * press/hold/release itself. Pure data — serialized into `WorldState` so host
 * migration resumes mid-draw / mid-use.
 */
export interface InventoryState {
  slots: InventorySlots;
  selected: SelectableSlot;
  drawn: DrawnSlot;
  phase: HeldPhase;
  phaseTicks: number;
  /** Slot to draw after the current holster finishes (Tab swap). */
  pendingDraw: Slot | null;
  /** Slot to return to after the special finishes when afterSpecial = 'restore'. */
  restore: Slot | null;
  /** True when the current draw/use was triggered by Space (runs to completion). */
  autoUse: boolean;
  afterSpecial: AfterSpecial;
  prev: { draw: boolean; cycle: boolean; special: boolean };
}

export interface WorldConfig {
  seed: number;
  /** Number of player-controlled entities (ids 0..playerCount-1). Defaults to 1. */
  playerCount?: number;
  enemyCount?: number;
  itemCount?: number;
  /** Map to simulate on. Defaults to a flat 48×48 arena (preserves legacy behaviour). */
  map?: MapDef;
  /** Starting inventory per slot (item def ids). Defaults to DEFAULT_LOADOUT. */
  loadout?: Partial<Record<Slot, string>>;
  /** Default after-special behaviour (overridden per tick by InputState.afterSpecial). */
  afterSpecial?: AfterSpecial;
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
  /** Per-player inventory + held-item state machine (keyed by playerId). */
  inventories: Array<{ playerId: number } & InventoryState>;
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
  private readonly inventories = new Map<number, InventoryState>();
  private readonly loadout: Partial<Record<Slot, string>>;
  private readonly afterSpecial: AfterSpecial;
  private nextId = 1;
  private tick = 0;

  constructor(config: WorldConfig) {
    this.seed = config.seed;
    this.map = config.map ?? flatMap();
    this.rand = mulberry32(config.seed);
    this.loadout = config.loadout ?? DEFAULT_LOADOUT;
    this.afterSpecial = config.afterSpecial ?? 'holster';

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

  /** Held-item summary per player for the renderer and HUD. */
  heldSnapshot(): HeldSummary[] {
    const out: HeldSummary[] = [];
    for (const [playerId, inv] of this.inventories) {
      const player = this.entities.get(playerId);
      if (!player) continue;
      const def = this.drawnDef(inv);
      const instances: HeldSummary['instances'] = [];
      for (const slot of ['primary', 'secondary', 'special', 'alternative'] as const) {
        const inst = inv.slots[slot];
        if (inst) instances.push({ slot, defId: inst.defId, stats: { ...inst.stats } });
      }
      out.push({
        playerId,
        selected: inv.selected,
        drawn: inv.drawn,
        defId: def?.id ?? null,
        phase: inv.phase,
        phaseTicks: inv.phaseTicks,
        slots: {
          primary: inv.slots.primary?.defId ?? null,
          secondary: inv.slots.secondary?.defId ?? null,
          special: inv.slots.special?.defId ?? null,
          alternative: inv.slots.alternative?.defId ?? null,
        },
        instances,
        specialEligible: specialEligible(this.slotDef(inv, 'special'), player.hp),
      });
    }
    return out;
  }

  /**
   * Move an item between inventory slots (drag & drop in the IM Items pane).
   * Authoritative: the main thread / clients send this as a command, the host's
   * worker applies it. Swapping is allowed only when both items fit each
   * other's slots; a move touching the drawn or selected slot re-holsters.
   */
  moveInventoryItem(playerId: number, from: Slot, to: Slot): { ok: true } | { ok: false; reason: string } {
    if (from === to) return { ok: true };
    const inv = this.inventories.get(playerId);
    if (!inv) return { ok: false, reason: 'no inventory' };
    const fromInst = inv.slots[from];
    if (!fromInst) return { ok: false, reason: 'empty slot' };
    const fromDef = itemDef(fromInst.defId);
    if (!fromDef) return { ok: false, reason: 'unknown item' };

    const toInst = inv.slots[to];
    if (toInst) {
      const toDef = itemDef(toInst.defId);
      if (!toDef || !fitsSlot(fromDef, to) || !fitsSlot(toDef, from)) {
        return { ok: false, reason: 'not allowed (slot class mismatch)' };
      }
      inv.slots[from] = toInst;
      inv.slots[to] = fromInst;
    } else {
      if (!fitsSlot(fromDef, to)) return { ok: false, reason: 'not allowed (slot class mismatch)' };
      inv.slots[from] = null;
      inv.slots[to] = fromInst;
    }

    // Handled item moved (or its destination changed): stow cleanly.
    if (inv.drawn === from || inv.drawn === to) {
      inv.drawn = 'none';
      inv.phase = 'holstered';
      inv.phaseTicks = 0;
      inv.pendingDraw = null;
      inv.restore = null;
      inv.autoUse = false;
    }
    return { ok: true };
  }

  step(inputs: ReadonlyMap<number, InputState>): void {
    this.tick++;
    const dt = TICK_SECONDS;

    for (const [playerId, input] of inputs) {
      const player = this.entities.get(playerId);
      if (player && player.kind === 'player') this.movePlayer(player, input, dt);
    }

    for (const ai of this.enemyAi.values()) this.wander(ai, dt);
    this.tickInventories(inputs);
    this.resolvePickups();
  }

  snapshot(): EntitySnapshot[] {
    const out: EntitySnapshot[] = [];
    for (const e of this.entities.values()) {
      out.push({ id: e.id, kind: e.kind, x: e.x, y: e.y, z: e.z, yaw: e.yaw, hp: e.hp, alive: e.alive });
    }
    return out;
  }

  /** Serialize the full world state (entities, inventories, scores, AI, RNG, tick) for handoff. */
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
      inventories: [...this.inventories.entries()].map(([playerId, inv]) => ({
        playerId,
        ...inv,
        slots: { ...inv.slots },
        prev: { ...inv.prev },
      })),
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
    for (const inv of state.inventories ?? []) {
      const { playerId, ...rest } = inv;
      w.inventories.set(playerId, {
        ...rest,
        slots: { ...rest.slots },
        prev: { ...rest.prev },
      });
    }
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

  // --- held items / inventory ------------------------------------------------

  private slotDef(inv: InventoryState, slot: Slot): ItemDef | undefined {
    const inst = inv.slots[slot];
    return inst ? itemDef(inst.defId) : undefined;
  }

  private drawnDef(inv: InventoryState): ItemDef | undefined {
    return inv.drawn === 'none' ? undefined : this.slotDef(inv, inv.drawn);
  }

  private tickInventories(inputs: ReadonlyMap<number, InputState>): void {
    for (const [playerId, inv] of this.inventories) {
      const player = this.entities.get(playerId);
      if (!player || !player.alive) continue;
      const input = inputs.get(playerId);
      if (input?.afterSpecial === 'holster' || input?.afterSpecial === 'restore') {
        inv.afterSpecial = input.afterSpecial;
      }
      this.tickInventory(player, inv, {
        draw: input?.draw === true,
        cycle: input?.cycle === true,
        special: input?.special === true,
        use: input?.use === true,
      });
    }
  }

  private tickInventory(
    player: Entity,
    inv: InventoryState,
    ctl: { draw: boolean; cycle: boolean; special: boolean; use: boolean },
  ): void {
    const drawPressed = ctl.draw && !inv.prev.draw;
    const cyclePressed = ctl.cycle && !inv.prev.cycle;
    const specialPressed = ctl.special && !inv.prev.special;
    inv.prev.draw = ctl.draw;
    inv.prev.cycle = ctl.cycle;
    inv.prev.special = ctl.special;

    const settled = inv.phase === 'holstered' || inv.phase === 'ready';

    if (settled) {
      if (specialPressed) {
        // Space: auto-draw + use the special when its event condition holds.
        const specialDef = this.slotDef(inv, 'special');
        if (specialDef && specialEligible(specialDef, player.hp)) {
          if (inv.drawn === 'special' && inv.phase === 'ready') {
            inv.autoUse = true;
          } else {
            inv.restore = inv.drawn !== 'none' && inv.drawn !== 'special' ? inv.drawn : null;
            inv.drawn = 'special';
            inv.phase = 'drawing';
            inv.phaseTicks = specialDef.drawTicks;
            inv.autoUse = true;
            inv.pendingDraw = null;
          }
        }
      } else if (drawPressed) {
        if (inv.phase === 'holstered') {
          const def = this.slotDef(inv, inv.selected);
          if (def) {
            inv.drawn = inv.selected;
            inv.phase = 'drawing';
            inv.phaseTicks = def.drawTicks;
            inv.restore = null;
            inv.pendingDraw = null;
            inv.autoUse = false;
          }
        } else {
          const def = this.drawnDef(inv);
          inv.phase = 'holstering';
          inv.phaseTicks = def?.holsterTicks ?? 0;
          inv.pendingDraw = null;
          inv.restore = null;
          inv.autoUse = false;
        }
      } else if (cyclePressed) {
        // Tab cycles primary ↔ secondary (never the special); swapping while
        // drawn goes through holster → draw instead of an instant switch.
        const other: SelectableSlot = inv.selected === 'primary' ? 'secondary' : 'primary';
        if (this.slotDef(inv, other)) {
          inv.selected = other;
          if (inv.phase === 'ready') {
            const def = this.drawnDef(inv);
            inv.pendingDraw = other;
            inv.phase = 'holstering';
            inv.phaseTicks = def?.holsterTicks ?? 0;
            inv.restore = null;
            inv.autoUse = false;
          }
        }
      }
    }

    // Ready: start a (continuous) use when LMB is held, or when Space queued one.
    if (inv.phase === 'ready') {
      const def = this.drawnDef(inv);
      if (def && ((inv.autoUse && inv.drawn === 'special') || ctl.use)) {
        inv.phase = 'using';
        inv.phaseTicks = Math.max(1, def.useTicks);
      }
    }

    if (
      inv.phase === 'drawing' ||
      inv.phase === 'holstering' ||
      inv.phase === 'using' ||
      inv.phase === 'recovering'
    ) {
      // LMB released mid-use cancels back to ready; a Space-triggered use
      // (autoUse) runs to completion.
      if (inv.phase === 'using' && !ctl.use && !inv.autoUse) {
        inv.phase = 'ready';
        inv.phaseTicks = 0;
        return;
      }
      inv.phaseTicks -= 1;
      if (inv.phaseTicks > 0) return;
      const def = this.drawnDef(inv);
      switch (inv.phase) {
        case 'drawing': {
          if (!def) {
            inv.drawn = 'none';
            inv.phase = 'holstered';
            inv.phaseTicks = 0;
            inv.autoUse = false;
          } else if (inv.autoUse && inv.drawn === 'special') {
            inv.phase = 'using';
            inv.phaseTicks = Math.max(1, def.useTicks);
          } else {
            inv.phase = 'ready';
            inv.phaseTicks = 0;
          }
          break;
        }
        case 'using': {
          if (def) this.completeUse(player, inv, def);
          inv.autoUse = false;
          inv.phase = 'recovering';
          inv.phaseTicks = def?.recoverTicks ?? 0;
          break;
        }
        case 'recovering': {
          if (inv.drawn === 'special') {
            const prev = inv.restore;
            inv.restore = null;
            const prevDef = prev ? this.slotDef(inv, prev) : undefined;
            if (inv.afterSpecial === 'restore' && prev && prevDef) {
              inv.drawn = prev;
              if (prev === 'primary' || prev === 'secondary') inv.selected = prev;
              inv.phase = 'drawing';
              inv.phaseTicks = prevDef.drawTicks;
            } else {
              inv.drawn = 'none';
              inv.phase = 'holstered';
              inv.phaseTicks = 0;
            }
          } else {
            inv.phase = 'ready';
            inv.phaseTicks = 0;
          }
          break;
        }
        case 'holstering': {
          const pending = inv.pendingDraw;
          inv.pendingDraw = null;
          const pendingDef = pending ? this.slotDef(inv, pending) : undefined;
          if (pending && pendingDef) {
            inv.drawn = pending;
            if (pending === 'primary' || pending === 'secondary') inv.selected = pending;
            inv.phase = 'drawing';
            inv.phaseTicks = pendingDef.drawTicks;
          } else {
            inv.drawn = 'none';
            inv.phase = 'holstered';
            inv.phaseTicks = 0;
            inv.restore = null;
            inv.autoUse = false;
          }
          break;
        }
      }
    }
  }

  /** Fires when a continuous use completes — behaviour-defined effect. */
  private completeUse(player: Entity, inv: InventoryState, def: ItemDef): void {
    if (def.behaviour === 'bandage') {
      if (def.heal) player.hp = Math.min(MAX_HP, player.hp + def.heal);
      if (inv.drawn === 'none') return;
      const inst = inv.slots[inv.drawn];
      if (!inst) return;
      inst.uses -= 1;
      if (inst.uses <= 0) inv.slots[inv.drawn] = null;
    }
    // 'hold' is a placeholder actuator for future weapons/tools (no effect yet).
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
    const entity: Entity = { id, kind: 'player', x, y: 0, z, yaw: 0, hp: MAX_HP, alive: true };
    this.entities.set(id, entity);
    this.scores.set(id, 0);
    this.inventories.set(id, this.startingInventory());
  }

  /** Build the starting inventory from the configured loadout (invalid entries ignored). */
  private startingInventory(): InventoryState {
    const slots = emptySlots();
    for (const slot of ['primary', 'secondary', 'special'] as const) {
      const defId = this.loadout[slot];
      if (!defId) continue;
      const def = itemDef(defId);
      if (def && def.slot === slot) slots[slot] = makeInstance(def);
    }
    return {
      slots,
      selected: 'primary',
      drawn: 'none',
      phase: 'holstered',
      phaseTicks: 0,
      pendingDraw: null,
      restore: null,
      autoUse: false,
      afterSpecial: this.afterSpecial,
      prev: { draw: false, cycle: false, special: false },
    };
  }

  private spawn(kind: EntityKind, x: number, z: number): Entity {
    const entity: Entity = { id: this.nextId++, kind, x, y: 0, z, yaw: 0, hp: MAX_HP, alive: true };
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
