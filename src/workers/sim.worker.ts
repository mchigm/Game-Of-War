import { World } from '../sim/world.ts';
import { mapFromJson } from '../sim/gowmap.ts';
import { TICK_MS } from '../sim/tick.ts';
import type { InputState, WorkerIn, WorkerOut } from '../sim/protocol.ts';

/** DedicatedWorkerGlobalScope, accessed through a minimal surface to avoid DOM `Window` typing. */
const ctx = self as unknown as {
  postMessage(m: WorkerOut): void;
  addEventListener(type: 'message', l: (e: MessageEvent<WorkerIn>) => void): void;
};

let world: World | null = null;
const inputs = new Map<number, InputState>();
let timer: ReturnType<typeof setInterval> | null = null;

ctx.addEventListener('message', (event) => {
  const msg = event.data;
  if (msg.type === 'init') {
    const map = msg.map ? mapFromJson(msg.map) : undefined;
    world = new World({
      seed: msg.seed,
      playerCount: msg.playerCount,
      map,
      enemyCount: msg.enemyCount,
      itemCount: msg.itemCount,
      loadout: msg.loadout,
      afterSpecial: msg.afterSpecial,
    });
    inputs.clear();
    ctx.postMessage({ type: 'ready' });
    if (timer) clearInterval(timer);
    timer = setInterval(step, TICK_MS);
  } else if (msg.type === 'input') {
    inputs.set(msg.playerId, msg.input);
  } else if (msg.type === 'inventory-move') {
    world?.moveInventoryItem(msg.playerId, msg.from, msg.to);
  } else if (msg.type === 'get-state') {
    if (world) ctx.postMessage({ type: 'state', state: world.serializeState() });
  } else if (msg.type === 'restore-state') {
    const map = world ? world.map : new World({ seed: msg.state.seed, playerCount: 0 }).map;
    world = World.deserialize(msg.state, map);
    inputs.clear();
    ctx.postMessage({ type: 'ready' });
    if (!timer) timer = setInterval(step, TICK_MS);
  } else if (msg.type === 'pause') {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  } else if (msg.type === 'resume') {
    if (world && !timer) timer = setInterval(step, TICK_MS);
  }
});

function step(): void {
  if (!world) return;
  world.step(inputs);
  ctx.postMessage({
    type: 'snapshot',
    tick: world.currentTick,
    score: world.scoreValue,
    scores: world.getScores(),
    entities: world.snapshot(),
    held: world.heldSnapshot(),
  });
}
