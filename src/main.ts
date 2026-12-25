// 2026 MCHIGM all right served
// built by Claude Sonnet 5.6 + DeepSeek V4 Pro

import { Camera } from "./render/camera.ts";
import { HeadLook } from "./render/headlook.ts";
import { createBabylonRenderer } from "./render/babylon-scene.ts";
import { Minimap } from "./render/minimap.ts";
import type { Renderer, RenderEntity } from "./render/renderer.ts";
import type { EntityKind } from "./sim/types.ts";
import { flatMap, type MapDef } from "./sim/map.ts";
import { mapToJson, unpackGowmap } from "./sim/gowmap.ts";
import type { InputState, SnapshotMessage, WorkerOut } from "./sim/protocol.ts";
import type { HeldSummary } from "./sim/items.ts";
import { DEFAULT_LOADOUT, itemDef } from "./sim/items.ts";
import { TICK_MS } from "./sim/tick.ts";
import { bindInput } from "./input.ts";
import type { MoveState } from "./input.ts";
import { StorageService } from "./storage/storage.ts";
import { MatchSession } from "./net/session.ts";
import type { NetSnapshot } from "./net/messages.ts";
import { createPeerBindings, type PeerBindings } from "./net/bindings.ts";
import { WorldGossip } from "./world/gossip.ts";
import { audio } from "./audio/audio.ts";
import { BUILTIN_TRACKS } from "./audio/playlist.ts";
import { initMusicPlayer, type MusicPlayerUI } from "./audio/player-ui.ts";
import { ASSET_FILES, AUDIO_ASSETS, MODEL_ASSETS } from "./assets/manifest.ts";
import {
  BACKPACK_HOLD_MS,
  backpackHoldFraction,
  closeIm,
  initIm,
  isImOpen,
  toggleIm,
  refreshIm,
  IM_TABS,
} from "./menu/im.ts";
import {
  DEFAULT_CONTROL_SETTINGS,
  DEFAULT_DEBUG_SETTINGS,
  DEFAULT_IM_SETTINGS,
  DEFAULT_ITEM_SETTINGS,
  DEFAULT_KEYBINDINGS,
  DEFAULT_MOVEMENT_SETTINGS,
  DEFAULT_VIEW_SETTINGS,
  keyLabel,
  loadControlSettings,
  loadDebugSettings,
  loadImSettings,
  loadItemSettings,
  loadKeybindings,
  loadMovementSettings,
  loadViewSettings,
  saveControlSettings,
  saveDebugSettings,
  saveImSettings,
  saveItemSettings,
  saveKeybindings,
  saveMovementSettings,
  saveViewSettings,
  SENSITIVITY_MAX,
  SENSITIVITY_MIN,
  type Keybindings,
} from "./settings.ts";
import { collisionBoxFor } from "./sim/hitbox.ts";
import type { DebugBox } from "./render/renderer.ts";
import { initCalc } from "./calc/ui.ts";
import { isTouchDevice, openKeyboardMap } from "./settings/keyboard-map.ts";
import { createOp } from "./world/crdt.ts";
import { importPublicKey, signPayload } from "./storage/identity.ts";
import { createNetworkMonitor, createReplicationGuard } from "./net/network.ts";
import type { WorldState } from "./sim/world.ts";

const stageEl = document.querySelector<HTMLCanvasElement>("#stage");
const hudEl = document.querySelector<HTMLDivElement>("#hud");
const storageEl = document.querySelector<HTMLDivElement>("#storage");
const exportBtn = document.querySelector<HTMLButtonElement>("#export");
const importBtn = document.querySelector<HTMLButtonElement>("#import");
const importFile = document.querySelector<HTMLInputElement>("#import-file");
const exitBtn = document.querySelector<HTMLButtonElement>("#exit");
const musicFile = document.querySelector<HTMLInputElement>("#music-file");
const diagEl = document.querySelector<HTMLDivElement>("#diag");
const minimapEl = document.querySelector<HTMLCanvasElement>("#minimap");
const hotbarEl = document.querySelector<HTMLDivElement>("#hotbar");
if (
  !stageEl ||
  !hudEl ||
  !storageEl ||
  !exportBtn ||
  !importBtn ||
  !importFile ||
  !exitBtn ||
  !musicFile ||
  !diagEl ||
  !minimapEl ||
  !hotbarEl
) {
  throw new Error("Missing #stage, #hud, or UI elements");
}
const stage: HTMLCanvasElement = stageEl;
const hud: HTMLDivElement = hudEl;
const storageStatus: HTMLDivElement = storageEl;
const exportButton: HTMLButtonElement = exportBtn;
const importButton: HTMLButtonElement = importBtn;
const importInput: HTMLInputElement = importFile;
const exitButton: HTMLButtonElement = exitBtn;
const musicInput: HTMLInputElement = musicFile;
const diagBox: HTMLDivElement = diagEl;
const minimapCanvas: HTMLCanvasElement = minimapEl;
const hotbar: HTMLDivElement = hotbarEl;

const COLOR: Record<EntityKind, [number, number, number]> = {
  player: [0.3, 0.8, 0.4],
  enemy: [0.85, 0.3, 0.3],
  item: [0.9, 0.8, 0.2],
};
const SELF_COLOR: [number, number, number] = [0.3, 0.8, 0.4];
const OTHER_PLAYER_COLOR: [number, number, number] = [0.35, 0.6, 0.95];
const SCALE: Record<EntityKind, number> = { player: 1, enemy: 1, item: 0.35 };
/** Keyboard view-control rates (rad/s): arrows turn/look, E+arrows lean. */
const VIEW_YAW_RATE = 2.4;
const VIEW_PITCH_RATE = 1.6;
/** View prefs (invert axes + sensitivity), persisted in localStorage. */
const viewSettings = loadViewSettings();
/** Movement prefs (invert axes + per-key speed), persisted in localStorage. */
const movementSettings = loadMovementSettings();
/** Control prefs (double-tap gestures), persisted in localStorage. */
const controlSettings = loadControlSettings();
/** Keybindings (rebindable in Settings → Keybinds), read live by the input layer. */
const keybindings = loadKeybindings();
/** Debug toggles (e.g. show collision boxes). */
const debugSettings = loadDebugSettings();
/** Item preferences (after-special behaviour), persisted in localStorage. */
const itemSettings = loadItemSettings();

/**
 * Apply movement settings to raw key input: per-key speed factors (keyed on
 * the pressed key — W/S/A/D) then the invert options. The sim multiplies the
 * resulting vector by the tuning base speed.
 */
function applyMovementSettings(m: MoveState): MoveState {
  const s = movementSettings.sensitivity;
  const zFactor = (m.z > 0 ? s.forward : s.back) * s.overall;
  // x > 0 = A (strafe left), x < 0 = D (strafe right) — matches the key labels.
  const xFactor = (m.x > 0 ? s.left : s.right) * s.overall;
  let z = m.z * zFactor * (movementSettings.invertForwardBack ? -1 : 1);
  // Double-tap S tip-walk: slow the backward movement to the configured factor.
  if (m.tiptoe && z < 0) z *= controlSettings.tiptoeSpeed;
  return {
    x: m.x * xFactor * (movementSettings.invertStrafe ? -1 : 1),
    z,
    sprint: m.sprint,
    tiptoe: m.tiptoe,
  };
}

type Mode = "local" | "host" | "client";
const MAX_PLAYERS = 10;

const camera = new Camera();
/** Head/body split: the view belongs to the head; the body drives movement. */
const headLook = new HeadLook();
const storage = new StorageService();
let storageReady = false;
let lastScore = 0;
let renderer: Renderer | null = null;
let prev: SnapshotMessage | null = null;
let curr: SnapshotMessage | null = null;
let prevAt = 0;let currAt = 0;

let mode: Mode = "local";
let session: MatchSession | null = null;
let selfPlayerId = 0;
let roomCode = "";
let slotByPeer = new Map<string, number>();
let nextSlot = 1;
let bindings: PeerBindings | null = null;
let worldGossip: WorldGossip | null = null;
let gossipSeq = 0;
let gossipLamport = 0;
let qualityScale = 1;
let frameEma = 16.7;
let lastQualityChangeAt = 0;
let lastFrameAt = 0;
let diagVisible = false;
let gpuInfo = "unknown";
let worldMap: MapDef = flatMap();
let minimap: Minimap | null = null;
let latestPeerState: { tick: number; state: WorldState } | null = null;

const networkState = createNetworkMonitor();
const replicationGuard = createReplicationGuard(networkState);

function deviceRatio(): number {
  return Math.min(window.devicePixelRatio || 1, 2) * qualityScale;
}

/** Sets the canvas backing size from its CSS size — call before renderer creation. */
function sizeCanvas(): void {
  const w = Math.max(1, Math.floor(stage.clientWidth * deviceRatio()));
  const h = Math.max(1, Math.floor(stage.clientHeight * deviceRatio()));
  stage.width = w;
  stage.height = h;
}

function resize(): void {
  if (!renderer) return;
  const w = Math.max(1, Math.floor(stage.clientWidth * deviceRatio()));
  const h = Math.max(1, Math.floor(stage.clientHeight * deviceRatio()));
  if (stage.width !== w || stage.height !== h) {
    stage.width = w;
    stage.height = h;
    renderer.resize(w, h);
  }
}

const worker = new Worker(new URL("./workers/sim.worker.ts", import.meta.url), {
  type: "module",
});

function applySnapshot(msg: SnapshotMessage): void {
  prev = curr;
  curr = msg;
  prevAt = currAt;
  currAt = performance.now();
  if (msg.score > lastScore) {
    const delta = msg.score - lastScore;
    lastScore = msg.score;
    if (storageReady)
      void storage.appendPrivate("p:score", {
        score: msg.score,
        tick: msg.tick,
      });
    void audio.playSfx("pickup");
    if (mode === "host") void recordGlobalPickup(delta);
  }
}

function toNetSnapshot(msg: SnapshotMessage): NetSnapshot {
  return {
    k: "snap",
    tick: msg.tick,
    score: msg.score,
    scores: msg.scores,
    entities: msg.entities,
    held: msg.held,
  };
}

function fromNetSnapshot(snap: NetSnapshot): SnapshotMessage {
  return {
    type: "snapshot",
    tick: snap.tick,
    score: snap.score,
    scores: snap.scores,
    entities: snap.entities,
    held: snap.held ?? [],
  };
}

/** Held-item summary for the local player from the latest snapshot. */
function selfHeld(): HeldSummary | undefined {
  const id = selfId();
  return curr?.held.find((h) => h.playerId === id);
}

worker.addEventListener("message", (event: MessageEvent<WorkerOut>) => {
  const msg = event.data;
  if (msg.type === "snapshot") {
    // In client mode the local worker is not authoritative: render host
    // snapshots only (they arrive via session.onSnapshot), never the local
    // single-player world the worker keeps ticking in the background.
    if (mode === "client") return;
    applySnapshot(msg);
    if (mode === "host" && session)
      session.broadcastSnapshot(toNetSnapshot(msg));
  } else if (msg.type === "state") {
    // Heartbeat broadcast: ship the authoritative state so a promoted host can
    // resume; clients bank the latest state via session.onState.
    if (mode === "host" && session)
      session.broadcastState({ k: "state", tick: msg.state.tick, state: msg.state });
  }
});

const input = bindInput({
  onToggle() {
    // Maps may lock the camera to first person (manifest settings.camera.firstPersonOnly).
    if (!mapFirstPersonOnly) camera.toggleMode();
  },
  getKeymap: () => keybindings,
  getControlPrefs: () => controlSettings,
  isMenuOpen: () => isImOpen(),
  useTarget: stage,
});

/** Quit the game: stop the loop, worker, session and audio; show the quit screen. */
let quit = false;
/** Items tab UI state: backpack opened via the 3.0 s press-and-hold button (session-only). */
let backpackOpen = false;
/** Music player HUD widget (built in start(); updated each frame). */
let musicPlayer: MusicPlayerUI | null = null;
/** Host/Join buttons rendered inside the Settings tab (null until opened). */
let settingsHostButton: HTMLButtonElement | null = null;
let settingsJoinButton: HTMLButtonElement | null = null;
function exitGame(): void {
  if (quit) return;
  quit = true;
  closeIm();
  input.dispose();
  void session?.leave();
  worker.terminate();
  audio.stopMusic();
  const overlay = document.querySelector<HTMLDivElement>("#quit");
  if (overlay) overlay.hidden = false;
}

function selfId(): number {
  return mode === "client" ? selfPlayerId : 0;
}

function buildEntities(now: number): RenderEntity[] {
  if (!curr) return [];
  const snap = curr;
  const elapsed = currAt - prevAt;
  const alpha = elapsed > 0 ? clamp((now - prevAt) / elapsed, 0, 1) : 1;
  return snap.entities.map((e) => {
    const before = prev?.entities.find((p) => p.id === e.id);
    const x = lerp(before?.x ?? e.x, e.x, alpha);
    const y = lerp(before?.y ?? e.y, e.y, alpha);
    const z = lerp(before?.z ?? e.z, e.z, alpha);
    const color =
      e.kind === "player"
        ? e.id === selfId()
          ? SELF_COLOR
          : OTHER_PLAYER_COLOR
        : COLOR[e.kind];
    // Drawn item: attach its model at the hand anchor while held (not holstered).
    let held: RenderEntity["held"];
    if (e.kind === "player") {
      const h = snap.held.find((s) => s.playerId === e.id);
      const def = h?.defId ? itemDef(h.defId) : undefined;
      if (h && def && h.phase !== "holstered") {
        held = { model: "item", anchor: [def.anchor.x, def.anchor.y, def.anchor.z] };
      }
    }
    return {
      id: e.id,
      pos: [x, y, z] as [number, number, number],
      yaw: e.yaw,
      scale: SCALE[e.kind],
      color,
      model: e.kind,
      held,
    };
  });
}

function playerPos(): [number, number, number] {
  const p = curr?.entities.find((e) => e.id === selfId());
  return p ? [p.x, p.y, p.z] : [0, 0, 0];
}

/** Point the spatial-audio listener at the camera so sources pan as you move/turn. */
function updateAudioListener(): void {
  const pose = camera.poseFor(playerPos());
  const fx = pose.target[0] - pose.eye[0];
  const fy = pose.target[1] - pose.eye[1];
  const fz = pose.target[2] - pose.eye[2];
  const len = Math.hypot(fx, fy, fz) || 1;
  audio.setListener(
    { x: pose.eye[0], y: pose.eye[1], z: pose.eye[2] },
    { x: fx / len, y: fy / len, z: fz / len },
    { x: 0, y: 1, z: 0 },
  );
}

function updateHud(): void {
  if (!renderer) return;
  let suffix = "";
  if (mode === "host") suffix = ` | host (code ${roomCode})`;
  else if (mode === "client")
    suffix = selfPlayerId >= 0 ? ` | player ${selfPlayerId}` : " | spectator";
  hud.textContent =
    `NetInfantry — ${renderer.backend} | camera ${camera.mode}${mapFirstPersonOnly ? " (map-locked)" : ""}${suffix} | map ${worldMap.name} | ` +
    `score ${curr?.score ?? 0} | ` +
    `${keyLabel(keybindings.forward)}${keyLabel(keybindings.back)}${keyLabel(keybindings.left)}${keyLabel(keybindings.right)} move · ` +
    `${keyLabel(keybindings.lookLeft)}${keyLabel(keybindings.lookRight)}${keyLabel(keybindings.lookUp)}${keyLabel(keybindings.lookDown)} look · ` +
    `${keyLabel(keybindings.lean)}+${keyLabel(keybindings.lookLeft)}${keyLabel(keybindings.lookRight)}${keyLabel(keybindings.lookUp)}${keyLabel(keybindings.lookDown)} lean · ` +
    `${keyLabel(keybindings.sprint)} sprint · ${keyLabel(keybindings.camera)} camera · ` +
    `${keyLabel(keybindings.itemDraw)} draw · ${keyLabel(keybindings.itemCycle)} cycle · LMB use · ` +
    `${keyLabel(keybindings.itemSpecial)} special`;
}

const SLOT_LABEL: Record<"primary" | "secondary" | "special", string> = {
  primary: "Primary",
  secondary: "Secondary",
  special: "Special",
};

/**
 * Bottom hotbar: three slots (primary / secondary / special) + held state +
 * Space prompt. Shown only while the IM is open — during active play the HUD
 * stays clean (the drawn item is visible on the character's hand model).
 */
function updateHotbar(): void {
  if (!isImOpen()) {
    if (!hotbar.hidden) {
      hotbar.hidden = true;
      hotbar.dataset.key = "";
    }
    return;
  }
  const h = selfHeld();
  if (!h) {
    hotbar.textContent = "";
    return;
  }
  hotbar.hidden = false;
  const key = `${h.selected}|${h.drawn}|${h.phase}|${h.phaseTicks}|${h.defId}|${h.slots.primary}|${h.slots.secondary}|${h.slots.special}|${h.specialEligible}`;
  if (hotbar.dataset.key === key) return;
  hotbar.dataset.key = key;
  hotbar.textContent = "";
  for (const slot of ["primary", "secondary", "special"] as const) {
    const cell = document.createElement("span");
    cell.className = "slot";
    if (slot === h.selected) cell.classList.add("selected");
    if (slot === h.drawn) cell.classList.add("drawn");
    const def = h.slots[slot] ? itemDef(h.slots[slot]!) : undefined;
    cell.textContent = `${SLOT_LABEL[slot]}: ${def ? def.name : "—"}`;
    hotbar.appendChild(cell);
  }
  const status = document.createElement("span");
  status.className = "status";
  status.textContent =
    h.phase === "holstered"
      ? "holstered"
      : h.phase === "ready"
        ? "ready"
        : `${h.phase} (${h.phaseTicks})`;
  hotbar.appendChild(status);
  if (h.specialEligible) {
    const prompt = document.createElement("span");
    prompt.className = "prompt";
    const specialDef = h.slots.special ? itemDef(h.slots.special) : undefined;
    prompt.textContent = `${keyLabel(keybindings.itemSpecial)}: use ${specialDef?.name ?? "special"}`;
    hotbar.appendChild(prompt);
  }
}

function drawMinimap(): void {
  if (!minimap || !curr) return;
  minimap.draw(
    curr.entities
      .filter((e) => e.kind === "player")
      .map((e) => ({ x: e.x, z: e.z, self: e.id === selfId() })),
  );
}

/** Frame-time driven quality tiers: drop render resolution when slow, recover when fast. */
function adjustQuality(now: number): void {
  // Cooldown stops the resolution (and swapchain) from flip-flopping when frame
  // time hovers around a threshold, which otherwise flashes the screen.
  if (now - lastQualityChangeAt < 1000) return;
  if (frameEma > 24 && qualityScale > 0.5) {
    qualityScale -= 0.25;
    lastQualityChangeAt = now;
  } else if (frameEma < 13 && qualityScale < 1) {
    qualityScale += 0.25;
    lastQualityChangeAt = now;
  }
}

function updateDiag(): void {
  if (!diagVisible) return;
  const fps = frameEma > 0 ? Math.round(1000 / frameEma) : 0;
  const audioState = audio.isUnlocked ? (audio.isMuted ? "muted" : "on") : "locked";
  const musicLabel = audio.currentTitle ? ` (${audio.currentTitle})` : "";
  const assetCount =
    ASSET_FILES.audio.length + ASSET_FILES.models.length + ASSET_FILES.ui.length + ASSET_FILES.maps.length;
  diagBox.textContent =
    `backend ${renderer?.backend ?? "—"} | gpu ${gpuInfo} | fps ${fps} | ` +
    `quality ${qualityScale.toFixed(2)} | mode ${mode} | self ${selfPlayerId} | peers ${session?.peerIds.length ?? 0} | ` +
    `tick ${curr?.tick ?? 0} | models ${Object.keys(MODEL_ASSETS).length} | audio ${audioState}${musicLabel} | ` +
    `assets ${assetCount} | events ${storage.privateEventCount} | map ${worldMap.id} | id ${storage.identity?.fingerprint.slice(0, 12) ?? "—"} | no telemetry`;
}

async function updateStorageStatus(): Promise<void> {
  const status = await storage.status();
  const chainOk = await storage.verifyPrivateChain();
  const mb = (n: number): string => (n / (1024 * 1024)).toFixed(2);
  storageStatus.textContent =
    `storage: ${status.persisted ? "persistent" : "not persisted"} | ` +
    `${mb(status.usage)} MB / ${mb(status.quota)} MB | events ${storage.privateEventCount} | ` +
    `chain ${chainOk ? "valid" : "INVALID"} | id ${status.fingerprint ? status.fingerprint.slice(0, 12) : "—"}`;
}

function download(filename: string, text: string): void {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Add a user-supplied audio file to the music playlist and play it. Local-only:
 * the bytes are decoded via Web Audio and never leave the device (session-only).
 */
async function addMusicTrack(file: File): Promise<void> {
  try {
    await audio.addUserTrack(file);
    musicPlayer?.render();
    storageStatus.textContent = `Music: ${file.name} — added to playlist.`;
  } catch {
    storageStatus.textContent = `Music: ${file.name} could not be decoded (MP3/WAV work everywhere).`;
  }
}

function isAudioFile(file: File): boolean {
  return file.type.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(file.name);
}

function randomCode(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 4; i++)
    out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function routeFromHash(): void {
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash || session) return;
  if (hash === "host") void startHost();
  else if (hash.startsWith("join="))
    void startClientWithCode(hash.slice("join=".length).toUpperCase());
}

function initHostWorker(): void {
  postInit(MAX_PLAYERS);
}

function restoreState(state: WorldState): void {
  worker.postMessage({ type: "restore-state", state });
}

function postInit(playerCount?: number, enemyCount?: number, itemCount?: number): void {
  worker.postMessage({
    type: "init",
    seed: 1337,
    playerCount,
    enemyCount,
    itemCount,
    loadout: { ...DEFAULT_LOADOUT },
    afterSpecial: itemSettings.afterSpecial,
    map: mapToJson(worldMap),
  });
}

/** Map camera setting (from the .gowmap manifest): locks 3rd person out when true. */
let mapFirstPersonOnly = false;

async function loadMap(): Promise<MapDef> {
  const id = new URLSearchParams(window.location.search).get("map");
  if (id) {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}maps/${id}.gowmap`);
      if (res.ok) {
        const bytes = new Uint8Array(await res.arrayBuffer());
        const archive = unpackGowmap(bytes);
        mapFirstPersonOnly = archive.manifest.settings?.camera?.firstPersonOnly === true;
        return archive.map;
      }
      console.warn(`map "${id}" not found — using flat arena`);
    } catch (err) {
      console.warn(`failed to load map "${id}":`, err);
    }
  }
  mapFirstPersonOnly = false;
  return flatMap();
}

/** Read demo/scaling overrides from the URL query string (single-player). */
function parseSpawnOverrides(): { enemyCount?: number; itemCount?: number } {
  const q = new URLSearchParams(window.location.search);
  const out: { enemyCount?: number; itemCount?: number } = {};
  if (q.has("enemies")) {
    const n = Number(q.get("enemies"));
    if (Number.isInteger(n) && n >= 0) out.enemyCount = n;
  }
  if (q.has("items")) {
    const n = Number(q.get("items"));
    if (Number.isInteger(n) && n >= 0) out.itemCount = n;
  }
  return out;
}

function assignSlot(peerId: string): void {
  if (mode !== "host" || !session) return;
  const slot = nextSlot < MAX_PLAYERS ? nextSlot++ : -1;
  slotByPeer.set(peerId, slot);
  session.assignSlot(peerId, slot);
}

async function recordGlobalPickup(delta: number): Promise<void> {
  const identity = storage.identity;
  if (!identity || !worldGossip || delta <= 0) return;
  const op = await createOp(
    {
      kind: "inc",
      key: "pickups",
      delta,
      owner: identity.fingerprint,
      seq: ++gossipSeq,
      lamport: ++gossipLamport,
    },
    (data) => signPayload(identity.privateKey, data),
  );
  worldGossip.applyOp("0:0", op);
}

async function pinMyBackup(peerId: string): Promise<void> {
  if (!bindings || !storage.identity) return;
  const bytes = await storage.privateSaveBytes();
  if (bytes)
    await bindings.pinBackup(
      peerId,
      `private:${storage.identity.fingerprint}`,
      bytes,
    );
}

async function announceTo(peerId: string): Promise<void> {
  if (!bindings) return;
  await bindings.announce(peerId);
  await pinMyBackup(peerId);
}

function setupPeerSync(): void {
  const sessionNow = session;
  const identity = storage.identity;
  const backupKey = storage.backupKey;
  if (!sessionNow || !identity || !backupKey) return;

  worldGossip = new WorldGossip();
  const knownKeys = new Map<string, CryptoKey>();
  knownKeys.set(identity.fingerprint, identity.publicKey);

  sessionNow.broadcastHello({
    fingerprint: identity.fingerprint,
    publicJwk: identity.publicJwk,
  });
  sessionNow.onHello((_peerId, hello) => {
    void importPublicKey(hello.publicJwk).then((key) =>
      knownKeys.set(hello.fingerprint, key),
    );
  });

  bindings = createPeerBindings({
    replication: sessionNow.replicationTransport(),
    gossip: sessionNow.gossipTransport(),
    store: storage.friendLogs(),
    backupKey,
    resolveKey: (owner) => knownKeys.get(owner) ?? null,
    world: worldGossip,
    guard: replicationGuard,
  });

  for (const peerId of sessionNow.peerIds) void announceTo(peerId);
  setInterval(() => {
    if (session)
      for (const peerId of session.peerIds) void announceTo(peerId);
  }, 10000);

  // Heartbeat: the host re-broadcasts its authoritative state every tick-interval
  // so idleness/liveness is detectable and a promoted host can resume the world.
  setInterval(() => {
    if (session && mode === "host") worker.postMessage({ type: "get-state" });
  }, 250);
}

async function becomeHost(): Promise<void> {
  // Host migration: resume the last authoritative state if we banked one from a
  // peer (heartbeat handoff), so the match continues instead of resetting.
  mode = "host";
  selfPlayerId = 0;
  slotByPeer = new Map();
  nextSlot = 1;
  if (latestPeerState && latestPeerState.state.mapId === worldMap.id) {
    restoreState(latestPeerState.state);
  } else {
    initHostWorker();
  }
  if (session) for (const peerId of session.peerIds) assignSlot(peerId);
}

function wireSession(): void {
  if (!session) return;
  session.onInput((_peerId, playerId, input) => {
    if (mode === "host") worker.postMessage({ type: "input", playerId, input });
  });
  session.onSnapshot((snap) => {
    if (mode === "client") applySnapshot(fromNetSnapshot(snap));
  });
  session.onAssign((playerId) => {
    selfPlayerId = playerId;
  });
  session.onState((_peerId, state) => {
    // Receive a peer's authoritative state (heartbeat + handoff). The host's own
    // worker state is authoritative for the snapshot flow; clients bank the
    // latest state so a promoted host can resume from it (WireMessage.state).
    if (state.state.mapId === worldMap.id) {
      latestPeerState = { tick: state.tick, state: state.state };
    }
  });
}

async function startHost(): Promise<void> {
  mode = "host";
  selfPlayerId = 0;
  slotByPeer = new Map();
  nextSlot = 1;
  roomCode = randomCode();
  let joined: MatchSession | null = null;
  joined = await MatchSession.join(roomCode, {
    onPeerJoin: (peerId) => {
      assignSlot(peerId);
      void announceTo(peerId);
    },
    onPeerLeave: (peerId) => {
      slotByPeer.delete(peerId);
    },
    onHostChange: (hostId) => {
      // `joined` is null during construction (initial election): any callback
      // then means someone smaller is host, so we are a client.
      if (joined && hostId === joined.selfId) void becomeHost();
      else {
        mode = "client";
        // Drop the stale player id from when we were host — otherwise we'd keep
        // steering the host's own player (the "same player" bug).
        selfPlayerId = -1;
      }
    },
  });
  session = joined;
  wireSession();
  initHostWorker();
  setupPeerSync();
  if (settingsHostButton) settingsHostButton.disabled = true;
  if (settingsJoinButton) settingsJoinButton.disabled = true;
}

async function startClientWithCode(code: string): Promise<void> {
  mode = "client";
  selfPlayerId = -1;
  roomCode = code;
  let joined: MatchSession | null = null;
  joined = await MatchSession.join(code, {
    onPeerJoin: (peerId) => void announceTo(peerId),
    onHostChange: (hostId) => {
      if (joined && hostId === joined.selfId) void becomeHost();
      else {
        mode = "client";
        selfPlayerId = -1; // spectator until the new host assigns a slot
      }
    },
  });
  session = joined;
  // We may have won the election immediately (smallest id): take over hosting.
  if (joined.isHost) void becomeHost();
  wireSession();
  setupPeerSync();
  if (settingsHostButton) settingsHostButton.disabled = true;
  if (settingsJoinButton) settingsJoinButton.disabled = true;
}

async function startClient(): Promise<void> {
  const code = (window.prompt("Enter room code") ?? "").trim().toUpperCase();
  if (!code) return;
  await startClientWithCode(code);
}

let lastSent = 0;
function frame(now: number): void {
  if (quit) return;
  const dt = lastFrameAt > 0 ? now - lastFrameAt : 16.7;
  lastFrameAt = now;
  frameEma = frameEma * 0.9 + Math.min(dt, 200) * 0.1;
  adjustQuality(now);

  // Arrow keys steer the HEAD; the body follows past ±85°; E + Left/Right
  // leans. Base rates are rad/s, scaled by the Settings sliders (overall ×
  // per-direction) and flipped by the invert options. Sprint locks the view
  // to the body and turns the body directly. While the menu is open the
  // arrows switch tabs instead, so the view controls are suspended (but
  // movement keeps flowing — you can walk with the menu open).
  if (!isImOpen()) {
    const v = input.view();
    const m = input.move();
    const dtSec = dt / 1000;
    const sens = viewSettings.sensitivity;
    let turnDelta = 0;
    if (v.turnLeft !== 0) {
      const dir = v.turnLeft > 0 ? sens.left : sens.right;
      const rate = VIEW_YAW_RATE * sens.overall * dir;
      // Base: turnLeft = +1 (Left) → negative yaw (turn left).
      turnDelta = v.turnLeft * rate * (viewSettings.invertX ? 1 : -1) * dtSec;
    }
    headLook.update(turnDelta, m.sprint, dtSec);
    camera.yaw = headLook.headYaw;
    if (v.lookUp !== 0) {
      const dir = v.lookUp > 0 ? sens.up : sens.down;
      const rate = VIEW_PITCH_RATE * sens.overall * dir;
      camera.addPitch(v.lookUp * rate * (viewSettings.invertY ? -1 : 1) * dtSec);
    }
    camera.setLean(lerp(camera.lean, v.leanRight, Math.min(1, dtSec * 10)));
    camera.setLeanY(lerp(camera.leanY, v.leanUp, Math.min(1, dtSec * 10)));
  }

  // Movement input flows even while the menu is open (walk in the dark).
  if (now - lastSent >= TICK_MS) {
    lastSent = now;
    const m = applyMovementSettings(input.move());
    // Item controls are held levels; input.items() returns all-false while the
    // IM is open, so the sim suspends them but movement keeps flowing.
    const it = input.items();
    const state: InputState = {
      moveX: m.x,
      moveZ: m.z,
      yaw: headLook.bodyYaw, // movement is relative to the BODY, not the head
      sprint: m.sprint,
      draw: it.draw,
      cycle: it.cycle,
      use: it.use,
      special: it.special,
      afterSpecial: itemSettings.afterSpecial,
    };
    if (mode === "host" || mode === "local") {
      worker.postMessage({ type: "input", playerId: 0, input: state });
    } else if (mode === "client" && session && selfPlayerId >= 0) {
      session.sendInput(selfPlayerId, state);
    }
  }

  if (renderer && curr) {
    resize();
    // Debug: wireframe collision boxes for humanoids (players + enemies).
    const boxes: DebugBox[] = debugSettings.showCollision
      ? curr.entities
          .filter((e) => e.kind === "player" || e.kind === "enemy")
          .map((e) => {
            const c = collisionBoxFor({ x: e.x, y: e.y, z: e.z, yaw: e.yaw });
            return {
              id: e.id,
              center: [
                (c.min[0] + c.max[0]) / 2,
                (c.min[1] + c.max[1]) / 2,
                (c.min[2] + c.max[2]) / 2,
              ],
              size: [c.max[0] - c.min[0], c.max[1] - c.min[1], c.max[2] - c.min[2]],
            };
          })
      : [];
    renderer.setDebugBoxes(boxes);
    renderer.render({
      camera: camera.poseFor(playerPos()),
      entities: buildEntities(now),
    });
  }
  updateHud();
  updateHotbar();
  updateAudioListener();
  musicPlayer?.update();
  drawMinimap();
  requestAnimationFrame(frame);
}

async function start(): Promise<void> {
  sizeCanvas();
  renderer = await createBabylonRenderer(stage);
  worldMap = await loadMap();
  renderer.setMap(worldMap);
  minimap = new Minimap(minimapCanvas, worldMap);

  // Map camera settings: first-person-only maps start in first person and
  // ignore the V camera toggle (see the sample map for an enabled example).
  if (mapFirstPersonOnly) camera.mode = "first";

  await storage.init();
  await storage.appendPrivate("p:session", {
    startedAt: Date.now(),
    backend: renderer.backend,
  });
  storageReady = true;
  await updateStorageStatus();
  setInterval(() => void updateStorageStatus(), 5000);

  // Audio: unlock on first user gesture, then start the music playlist. Telemetry-free.
  audio.setFiles(Object.fromEntries(Object.entries(AUDIO_ASSETS).map(([name, asset]) => [name, asset.file])));
  audio.initMusicPlaylist(BUILTIN_TRACKS);
  const unlockAudio = (): void => {
    void audio.unlock().then(async () => {
      await audio.preloadMusic();
      audio.play();
      void audio.loadSfx("pickup");
    });
    window.removeEventListener("pointerdown", unlockAudio);
    window.removeEventListener("keydown", unlockAudio);
  };
  window.addEventListener("pointerdown", unlockAudio);
  window.addEventListener("keydown", unlockAudio);

  // Local diagnostics (telemetry-free: never sent anywhere). Toggle with I.
  try {
    if (navigator.gpu) {
      const adapter = await navigator.gpu.requestAdapter();
      gpuInfo = adapter
        ? `${adapter.info.vendor ?? "?"}/${adapter.info.architecture ?? "?"}`
        : "webgl2";
    } else {
      gpuInfo = "webgl2";
    }
  } catch {
    gpuInfo = "webgl2";
  }
  // Integrated menu: I opens the pane (the game keeps running — you can walk
  // while the menu is open; ←/→ arrows switch tabs). Esc/I close it.
  initIm({
    onClose() {
      backpackOpen = false; // closing the IM stows the backpack again
    },
  });
  // Scientific calculator (IM → Calculator function).
  initCalc();
  // Music player HUD widget (play/pause/next/prev/seek/shuffle/repeat/volume).
  musicPlayer = initMusicPlayer({ onAdd: () => musicInput.click() });

  window.addEventListener("keydown", (e) => {
    // Don't react to keystrokes aimed at text fields (calculator input, etc.).
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
    if (e.code === "KeyI") {
      toggleIm(); // I: integrated menu (pauses the game)
    } else if (e.code === "Escape") {
      if (isImOpen()) closeIm(); // Esc: close the menu
    } else if (e.code === "F1") {
      diagVisible = !diagVisible;
      diagBox.style.display = diagVisible ? "block" : "none";
    }
  });
  setInterval(updateDiag, 1000);

  // Settings tab: grouped sections with a scroll-spy category nav on the right.
  const settingsTab = IM_TABS.find((t) => t.id === "settings");
  if (settingsTab) {
    settingsTab.render = (panel) => {
      const wrap = document.createElement("div");
      wrap.style.cssText = "display:flex;gap:10px;align-items:flex-start;";

      const scrollBox = document.createElement("div");
      scrollBox.style.cssText =
        "flex:1;min-width:0;max-height:44vh;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding-right:4px;";

      const nav = document.createElement("div");
      nav.style.cssText = "display:flex;flex-direction:column;gap:2px;min-width:118px;position:sticky;top:0;";

      const sections: Array<{ id: string; el: HTMLElement }> = [];
      const navItems: Array<{ id: string; btn: HTMLButtonElement }> = [];

      const addSection = (id: string, title: string): HTMLElement => {
        const sec = document.createElement("div");
        sec.dataset.section = id;
        const heading = document.createElement("p");
        heading.textContent = title;
        heading.style.cssText = "font-weight:600;margin:0 0 4px;";
        sec.append(heading);
        sections.push({ id, el: sec });
        scrollBox.appendChild(sec);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = title;
        btn.addEventListener("click", () => {
          sec.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        navItems.push({ id, btn });
        nav.appendChild(btn);
        return sec;
      };

      // Scroll-spy: highlight the nav item of the section at the top of the view.
      const highlight = (): void => {
        const top = scrollBox.scrollTop + 24;
        let current = sections[0]?.id ?? "";
        for (const s of sections) {
          if (s.el.offsetTop <= top) current = s.id;
        }
        for (const n of navItems) n.btn.classList.toggle("active", n.id === current);
      };
      scrollBox.addEventListener("scroll", highlight);

      // Shared row helpers (append into a given section container).
      const toggle = (
        container: HTMLElement,
        label: string,
        initial: boolean,
        apply: (on: boolean) => void,
      ): void => {
        const btn = document.createElement("button");
        btn.type = "button";
        const set = (on: boolean): void => {
          btn.textContent = `${on ? "✓ " : ""}${label}`;
        };
        set(initial);
        btn.addEventListener("click", () => {
          const next = !btn.textContent.startsWith("✓");
          set(next);
          apply(next);
        });
        container.appendChild(btn);
      };
      const displays: Array<{ span: HTMLSpanElement; text: () => string }> = [];
      const refreshDisplays = (): void => {
        for (const d of displays) d.span.textContent = d.text();
      };
      const slider = (
        container: HTMLElement,
        label: string,
        initial: number,
        onChange: (v: number) => void,
        text: () => string,
        min = SENSITIVITY_MIN,
        max = SENSITIVITY_MAX,
        step = 0.05,
      ): void => {
        const row = document.createElement("label");
        row.style.cssText =
          "display:flex;gap:8px;align-items:center;color:#dfe6ee;font:12px system-ui,sans-serif;";
        const name = document.createElement("span");
        name.style.width = "96px";
        name.textContent = label;
        const input = document.createElement("input");
        input.type = "range";
        input.min = String(min);
        input.max = String(max);
        input.step = String(step);
        input.value = String(initial);
        input.style.flex = "1";
        const value = document.createElement("span");
        value.style.width = "64px";
        value.style.textAlign = "right";
        displays.push({ span: value, text });
        input.addEventListener("input", () => {
          onChange(Number(input.value));
          refreshDisplays();
        });
        row.append(name, input, value);
        container.appendChild(row);
      };

      // --- Multiplayer ---
      const mpSec = addSection("multiplayer", "Multiplayer");
      const hostBtn = document.createElement("button");
      hostBtn.type = "button";
      hostBtn.textContent = "Host";
      hostBtn.disabled = session !== null;
      hostBtn.addEventListener("click", () => {
        closeIm();
        void startHost();
      });
      const joinBtn = document.createElement("button");
      joinBtn.type = "button";
      joinBtn.textContent = "Join";
      joinBtn.disabled = session !== null;
      joinBtn.addEventListener("click", () => {
        closeIm();
        void startClient();
      });
      settingsHostButton = hostBtn;
      settingsJoinButton = joinBtn;
      mpSec.append(hostBtn, joinBtn);

      // --- Controls ---
      const ctrlSec = addSection("controls", "Controls");
      toggle(ctrlSec, "Invert strafe left/right", movementSettings.invertStrafe, (on) => {
        movementSettings.invertStrafe = on;
        saveMovementSettings(movementSettings);
      });
      toggle(ctrlSec, "Invert forward/back", movementSettings.invertForwardBack, (on) => {
        movementSettings.invertForwardBack = on;
        saveMovementSettings(movementSettings);
      });
      const msens = movementSettings.sensitivity;
      slider(ctrlSec, "Overall ×", msens.overall, (v) => {
        msens.overall = v;
        saveMovementSettings(movementSettings);
      }, () => `${msens.overall.toFixed(2)}×`);
      slider(ctrlSec, "Forward (W)", msens.forward, (v) => {
        msens.forward = v;
        saveMovementSettings(movementSettings);
      }, () => `${(msens.overall * msens.forward).toFixed(2)}×`);
      slider(ctrlSec, "Back (S)", msens.back, (v) => {
        msens.back = v;
        saveMovementSettings(movementSettings);
      }, () => `${(msens.overall * msens.back).toFixed(2)}×`);
      slider(ctrlSec, "Strafe left (A)", msens.left, (v) => {
        msens.left = v;
        saveMovementSettings(movementSettings);
      }, () => `${(msens.overall * msens.left).toFixed(2)}×`);
      slider(ctrlSec, "Strafe right (D)", msens.right, (v) => {
        msens.right = v;
        saveMovementSettings(movementSettings);
      }, () => `${(msens.overall * msens.right).toFixed(2)}×`);
      // Double-tap gestures: 2×W sprints, 2×S tip-walks backwards.
      slider(ctrlSec, "Double-tap window", controlSettings.doubleTapWindowMs, (v) => {
        controlSettings.doubleTapWindowMs = v;
        saveControlSettings(controlSettings);
      }, () => `${controlSettings.doubleTapWindowMs.toFixed(0)} ms`, 100, 600, 10);
      slider(ctrlSec, "Tip-walk speed ×", controlSettings.tiptoeSpeed, (v) => {
        controlSettings.tiptoeSpeed = v;
        saveControlSettings(controlSettings);
      }, () => `${controlSettings.tiptoeSpeed.toFixed(2)}×`, 0.1, 1, 0.05);

      // --- Keybinds ---
      const kbSec = addSection("keybinds", "Keybinds");
      const kbHint = document.createElement("p");
      kbHint.textContent = "Click a binding, then press the new key (Esc cancels).";
      kbSec.appendChild(kbHint);
      const KEYBIND_ROWS: Array<[keyof Keybindings, string]> = [
        ['forward', 'Move forward'],
        ['back', 'Move back'],
        ['left', 'Strafe left'],
        ['right', 'Strafe right'],
        ['sprint', 'Sprint'],
        ['lookUp', 'Look up'],
        ['lookDown', 'Look down'],
        ['lookLeft', 'Look left'],
        ['lookRight', 'Look right'],
        ['lean', 'Lean'],
        ['camera', 'Camera toggle'],
        ['itemDraw', 'Draw / holster item'],
        ['itemCycle', 'Cycle item slot'],
        ['itemSpecial', 'Use special item'],
      ];

      // PC: show a visual keyboard map instead of the flat list (popup modal).
      if (!isTouchDevice()) {
        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.textContent = "Open keyboard map…";
        openBtn.addEventListener("click", () => {
          void openKeyboardMap(keybindings, (next) => {
            Object.assign(keybindings, next);
            saveKeybindings(keybindings);
          });
        });
        kbSec.appendChild(openBtn);
        const mapHint = document.createElement("p");
        mapHint.textContent =
          "Hover a key to see its action, click a bound key to rebind. (Mobile/touch keeps the list below.)";
        kbSec.appendChild(mapHint);
      }

      for (const [action, label] of KEYBIND_ROWS) {
        const row = document.createElement("label");
        row.style.cssText =
          "display:flex;gap:8px;align-items:center;color:#dfe6ee;font:12px system-ui,sans-serif;";
        const name = document.createElement("span");
        name.style.width = "110px";
        name.textContent = label;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = keyLabel(keybindings[action]);
        btn.addEventListener("click", () => {
          btn.textContent = "Press a key…";
          const onKey = (e: KeyboardEvent): void => {
            e.preventDefault();
            e.stopImmediatePropagation();
            window.removeEventListener("keydown", onKey, true);
            if (e.code === "Escape") {
              btn.textContent = keyLabel(keybindings[action]);
              return;
            }
            keybindings[action] = e.code;
            saveKeybindings(keybindings);
            btn.textContent = keyLabel(e.code);
          };
          window.addEventListener("keydown", onKey, true);
        });
        row.append(name, btn);
        kbSec.appendChild(row);
      }

      // --- Menu ---
      const menuSec = addSection("menu", "Menu");
      const menuRow = document.createElement("label");
      menuRow.style.cssText =
        "display:flex;gap:8px;align-items:center;color:#dfe6ee;font:12px system-ui,sans-serif;";
      const menuName = document.createElement("span");
      menuName.style.width = "110px";
      menuName.textContent = "Default tab";
      const tabSelect = document.createElement("select");
      for (const tab of IM_TABS) {
        const opt = document.createElement("option");
        opt.value = tab.id;
        opt.textContent = tab.label;
        tabSelect.appendChild(opt);
      }
      tabSelect.value = loadImSettings().defaultTab;
      tabSelect.addEventListener("change", () => {
        saveImSettings({ defaultTab: tabSelect.value });
      });
      menuRow.append(menuName, tabSelect);
      menuSec.appendChild(menuRow);

      // --- Items ---
      const itemSec = addSection("items", "Items");
      const afterRow = document.createElement("label");
      afterRow.style.cssText =
        "display:flex;gap:8px;align-items:center;color:#dfe6ee;font:12px system-ui,sans-serif;";
      const afterName = document.createElement("span");
      afterName.style.width = "110px";
      afterName.textContent = "After special";
      const afterSelect = document.createElement("select");
      for (const [value, text] of [
        ["holster", "Holster (default)"],
        ["restore", "Return to previous item"],
      ] as const) {
        const opt = document.createElement("option");
        opt.value = value;
        opt.textContent = text;
        afterSelect.appendChild(opt);
      }
      afterSelect.value = itemSettings.afterSpecial;
      afterSelect.addEventListener("change", () => {
        itemSettings.afterSpecial = afterSelect.value === "restore" ? "restore" : "holster";
        saveItemSettings(itemSettings);
      });
      afterRow.append(afterName, afterSelect);
      itemSec.appendChild(afterRow);
      const itemHint = document.createElement("p");
      itemHint.textContent =
        "LMB is fixed to use. The Actions menu will be able to override this per tab (future feature).";
      itemSec.appendChild(itemHint);

      // --- Audio ---
      const audioSec = addSection("audio", "Audio");
      toggle(audioSec, "Mute", audio.isMuted, (on) => audio.setMuted(on));
      const musicBtn = document.createElement("button");
      musicBtn.type = "button";
      musicBtn.textContent = "Add music…";
      musicBtn.addEventListener("click", () => musicInput.click());
      audioSec.appendChild(musicBtn);

      // --- View ---
      const viewSec = addSection("view", "View");
      toggle(viewSec, "Invert left/right", viewSettings.invertX, (on) => {
        viewSettings.invertX = on;
        saveViewSettings(viewSettings);
      });
      toggle(viewSec, "Invert up/down", viewSettings.invertY, (on) => {
        viewSettings.invertY = on;
        saveViewSettings(viewSettings);
      });
      const sens = viewSettings.sensitivity;
      slider(viewSec, "Overall ×", sens.overall, (v) => {
        sens.overall = v;
        saveViewSettings(viewSettings);
      }, () => `${sens.overall.toFixed(2)}×`);
      slider(viewSec, "Turn left", sens.left, (v) => {
        sens.left = v;
        saveViewSettings(viewSettings);
      }, () => `${(VIEW_YAW_RATE * sens.overall * sens.left).toFixed(2)} rad/s`);
      slider(viewSec, "Turn right", sens.right, (v) => {
        sens.right = v;
        saveViewSettings(viewSettings);
      }, () => `${(VIEW_YAW_RATE * sens.overall * sens.right).toFixed(2)} rad/s`);
      slider(viewSec, "Look up", sens.up, (v) => {
        sens.up = v;
        saveViewSettings(viewSettings);
      }, () => `${(VIEW_PITCH_RATE * sens.overall * sens.up).toFixed(2)} rad/s`);
      slider(viewSec, "Look down", sens.down, (v) => {
        sens.down = v;
        saveViewSettings(viewSettings);
      }, () => `${(VIEW_PITCH_RATE * sens.overall * sens.down).toFixed(2)} rad/s`);

      // --- Reserved common categories ---
      for (const [id, title] of [
        ['graphics', 'Graphics'],
        ['sound', 'Sound'],
        ['network', 'Network'],
        ['accessibility', 'Accessibility'],
        ['about', 'About'],
      ] as const) {
        const sec = addSection(id, title);
        const p = document.createElement("p");
        p.textContent = "Reserved — coming soon.";
        sec.appendChild(p);
      }

      // --- Debug ---
      const dbgSec = addSection("debug", "Debug");
      toggle(dbgSec, "Show collision boxes", debugSettings.showCollision, (on) => {
        debugSettings.showCollision = on;
        saveDebugSettings(debugSettings);
      });

      // --- Reset ---
      const resetSec = addSection("reset", "Reset");
      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.textContent = "Reset all settings to defaults";
      resetBtn.addEventListener("click", () => {
        viewSettings.invertX = DEFAULT_VIEW_SETTINGS.invertX;
        viewSettings.invertY = DEFAULT_VIEW_SETTINGS.invertY;
        Object.assign(viewSettings.sensitivity, DEFAULT_VIEW_SETTINGS.sensitivity);
        movementSettings.invertStrafe = DEFAULT_MOVEMENT_SETTINGS.invertStrafe;
        movementSettings.invertForwardBack = DEFAULT_MOVEMENT_SETTINGS.invertForwardBack;
        Object.assign(movementSettings.sensitivity, DEFAULT_MOVEMENT_SETTINGS.sensitivity);
        Object.assign(keybindings, DEFAULT_KEYBINDINGS);
        debugSettings.showCollision = DEFAULT_DEBUG_SETTINGS.showCollision;
        controlSettings.doubleTapWindowMs = DEFAULT_CONTROL_SETTINGS.doubleTapWindowMs;
        controlSettings.tiptoeSpeed = DEFAULT_CONTROL_SETTINGS.tiptoeSpeed;
        itemSettings.afterSpecial = DEFAULT_ITEM_SETTINGS.afterSpecial;
        saveViewSettings(viewSettings);
        saveMovementSettings(movementSettings);
        saveKeybindings(keybindings);
        saveImSettings(DEFAULT_IM_SETTINGS);
        saveDebugSettings(debugSettings);
        saveControlSettings(controlSettings);
        saveItemSettings(itemSettings);
        refreshIm(); // rebuild the Settings UI (and tabs) with the defaults
      });
      const resetHint = document.createElement("p");
      resetHint.textContent = "Restores view, movement, keybinds, menu, items, debug and control settings.";
      resetSec.append(resetBtn, resetHint);

      refreshDisplays();
      wrap.append(scrollBox, nav);
      panel.appendChild(wrap);
      highlight();
    };
  }

  // Items tab: the "Inventory" section (three slots from the live snapshot)
  // with a press-and-hold button right under it that must be held for 3.0 s to
  // open the backpack. The backpack itself is a future feature (issue #16), so
  // opening shows the reserved contents panel. UI state only — the sim keeps
  // running while the IM is open; holding the mouse on the button never fires
  // LMB item use (item controls are suspended while the IM is open).
  const itemsTab = IM_TABS.find((t) => t.id === "items");
  if (itemsTab) {
    itemsTab.render = (panel) => {
      const draw = (): void => {
        panel.textContent = "";

        const heading = document.createElement("p");
        heading.textContent = "Inventory";
        heading.style.cssText = "font-weight:600;margin:0;";
        panel.appendChild(heading);

        const h = selfHeld();
        for (const [slot, label] of [
          ["primary", "Primary"],
          ["secondary", "Secondary"],
          ["special", "Special"],
        ] as const) {
          const row = document.createElement("p");
          const defId = h?.slots[slot];
          const def = defId ? itemDef(defId) : undefined;
          const marks: string[] = [];
          if (h && slot === h.selected) marks.push("selected");
          if (h && slot === h.drawn) {
            marks.push(h.phase === "ready" ? "drawn" : `${h.phase} ${h.phaseTicks}`);
          }
          row.textContent = `${label}: ${def ? def.name : "—"}${marks.length ? ` (${marks.join(", ")})` : ""}`;
          panel.appendChild(row);
        }

        if (backpackOpen) {
          const bp = document.createElement("div");
          bp.dataset.section = "backpack";
          bp.style.cssText =
            "display:flex;flex-direction:column;gap:6px;margin-top:6px;padding:6px;border:1px solid #4a5568;border-radius:4px;";
          const bpHead = document.createElement("p");
          bpHead.textContent = "Backpack";
          bpHead.style.cssText = "font-weight:600;margin:0;";
          const bpNote = document.createElement("p");
          bpNote.textContent =
            "Backpack open — contents are reserved for the future backpack feature (issue #16).";
          const closeBtn = document.createElement("button");
          closeBtn.type = "button";
          closeBtn.textContent = "Close backpack";
          closeBtn.addEventListener("click", () => {
            backpackOpen = false;
            draw();
          });
          bp.append(bpHead, bpNote, closeBtn);
          panel.appendChild(bp);
          return;
        }

        const holdBtn = document.createElement("button");
        holdBtn.type = "button";
        holdBtn.dataset.action = "open-backpack";
        holdBtn.style.cssText = "margin-top:4px;";
        const idleText = `Hold ${(BACKPACK_HOLD_MS / 1000).toFixed(1)} s to open backpack`;
        const setLabel = (elapsed: number): void => {
          const fraction = backpackHoldFraction(elapsed);
          holdBtn.textContent =
            elapsed > 0
              ? `Opening backpack… ${(elapsed / 1000).toFixed(1)} / ${(BACKPACK_HOLD_MS / 1000).toFixed(1)} s`
              : idleText;
          const pct = Math.round(fraction * 100);
          holdBtn.style.background =
            pct > 0 ? `linear-gradient(90deg, #3b82f6 ${pct}%, #2d3748 ${pct}%)` : "";
        };
        setLabel(0);

        let holding = false;
        let startedAt = 0;
        let raf = 0;
        const stop = (): void => {
          holding = false;
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          setLabel(0);
        };
        const tick = (): void => {
          if (!holding) return;
          // Switching tab or closing the IM removes the button → cancel the hold.
          if (!holdBtn.isConnected || !isImOpen()) {
            stop();
            return;
          }
          const elapsed = performance.now() - startedAt;
          if (backpackHoldFraction(elapsed) >= 1) {
            holding = false;
            raf = 0;
            backpackOpen = true;
            const statusEl = document.getElementById("im-status");
            if (statusEl) statusEl.textContent = "Backpack opened.";
            draw();
            return;
          }
          setLabel(elapsed);
          raf = requestAnimationFrame(tick);
        };
        const start = (): void => {
          if (holding) return;
          holding = true;
          startedAt = performance.now();
          setLabel(0);
          raf = requestAnimationFrame(tick);
        };

        holdBtn.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          start();
        });
        holdBtn.addEventListener("pointerup", stop);
        holdBtn.addEventListener("pointerleave", stop);
        holdBtn.addEventListener("pointercancel", stop);
        holdBtn.addEventListener("keydown", (e) => {
          if (e.code !== "Space" && e.code !== "Enter") return;
          e.preventDefault();
          if (!e.repeat) start();
        });
        holdBtn.addEventListener("keyup", (e) => {
          if (e.code === "Space" || e.code === "Enter") stop();
        });
        holdBtn.addEventListener("blur", stop);
        panel.appendChild(holdBtn);
      };
      draw();
    };
  }

  // Top bar: save management + quit, kept outside the IM for quick access
  // (the pane never covers the bar — it sits above with a higher z-index).
  exportButton.addEventListener("click", () => {
    void storage.exportPrivate().then((json) => {
      if (json) {
        download("netinfantry-save.json", json);
        storageStatus.textContent = "Exported netinfantry-save.json";
      }
    });
  });
  importButton.addEventListener("click", () => importInput.click());
  exitButton.addEventListener("click", exitGame);

  importInput.addEventListener("change", () => {
    const file = importInput.files?.[0];
    if (!file) return;
    void file.text().then(async (text) => {
      const ok = await storage.importPrivate(text);
      storageStatus.textContent = ok
        ? "Import OK — save restored."
        : "Import FAILED (invalid or tampered).";
      await updateStorageStatus();
    });
    importInput.value = "";
  });

  // Music player: pick a local MP3/WAV/OGG (or drop it anywhere) to add to the
  // playlist. Files are decoded locally and never uploaded (session-only).
  musicInput.addEventListener("change", () => {
    const file = musicInput.files?.[0];
    if (file) void addMusicTrack(file);
    musicInput.value = "";
  });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (!isAudioFile(file)) {
      storageStatus.textContent = "Drop an MP3/WAV/OGG file to add it to the playlist.";
      return;
    }
    void addMusicTrack(file);
  });

  // URL shortcuts: #host creates a room; #join=CODE joins one.
  routeFromHash();
  window.addEventListener("hashchange", routeFromHash);

  // Local single-player world (the default mode). ?enemies / ?items override the
  // tuning defaults for demo/custom play (e.g. ?enemies=0&items=4 = no enemies).
  const demo = parseSpawnOverrides();
  postInit(undefined, demo.enemyCount, demo.itemCount);

  resize();
  requestAnimationFrame(frame);
}

if ("serviceWorker" in navigator && !import.meta.env.DEV) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  });
}

void start();

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
