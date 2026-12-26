# 02 — Architecture

## The runtime loop

```
requestAnimationFrame
  └─ frame(now)
       ├─ send input @30 Hz ──────────► worker.postMessage({type:'input', playerId, input})
       ├─ interpolate prev/curr snapshots (buildEntities)
       ├─ renderer.render({ camera: camera.poseFor(playerPos()), entities })
       ├─ updateHud()  +  updateDiag() (1 s)
       └─ requestAnimationFrame(frame)

worker (sim.worker.ts)
  ├─ setInterval(TICK_MS)  →  World.step(inputs)  →  postMessage(snapshot)
  └─ main receives snapshot → applySnapshot (store prev/curr + timestamps)
```

- **The main thread never mutates sim state** — it only interpolates between the
  last two snapshots and renders. All state changes happen in the worker.
- `TICK_MS = 1000/30` (30 Hz). Input is sent at the same rate.

## Mode state machine

`main.ts` has `mode: 'local' | 'host' | 'client'`:

| Mode | Snapshot source | Input sink |
|---|---|---|
| `local` (default) | own worker (`playerCount: 1`) | own worker (`playerId: 0`) |
| `host` | own worker (`playerCount: 10`) + `session.broadcastSnapshot` | own worker + peer inputs routed to worker |
| `client` | `session.onSnapshot` (from host) | `session.sendInput(selfPlayerId, …)` |

- `selfPlayerId` is the slot the host assigned (`assign` message); `-1` = spectator.
- URL shortcuts: `#host` creates a room, `#join=CODE` joins one (also via `hashchange`).

## Simulation (`src/sim`, `src/workers`)

- `TickClock` — fixed-step accumulator (pure, tested).
- `MapDef` (`src/sim/map.ts`) — pure tile map: grid of tile ids + tile defs (floor/wall/
  cover/water: solid + move cost), `fromASCII`, world↔cell mapping, axis-separated
  `resolveMove`, `mapHash`. `World` takes an optional `MapDef` (default flat 48×48 arena).
- `World` — pure deterministic rules, advanced exactly one tick per `step()`:
  - player movement: `forward = +Z`, `screen-right = -X` at yaw 0 (matches the
    renderer; the A/D convention was deliberately fixed to `vx = moveZ·sin − moveX·cos`).
  - collision: `resolveMove` cancels an axis against solid tiles (out-of-bounds = solid);
    water slows movement via `moveCost`.
  - enemies: random-walk AI (re-aims on a timer, at bounds, or when blocked).
  - pickups: any player within `PICKUP_RADIUS` scores; the item respawns on a walkable cell.
  - bounds from the map half-extents; per-player scores via `scores` map.
  - **inventory + held items** (`src/sim/items.ts`, `World.tickInventory`): four hand
    slots per player — primary, secondary, special (event-conditional) and the
    size-limited **alternative** off-hand — one item instance per slot (no stacking,
    no counts). `ItemDef` is the single source of truth linking physics (`mass`, `bulk`,
    `collider`), behaviour (`hold`/`bandage`, per-instance `uses`, `heal`), model
    (`model` + hand `anchor`), allowed slots (`fitsSlot` — the AK-47 fits primary and
    secondary), reserved add-on slots and per-instance inspection `defaultStats`.
    The held-item state machine is
    `holstered → drawing → ready → using → recovering → holstering`, all timings in sim
    ticks. Controls are **held levels** in `InputState` (`draw` Q, `cycle` Tab, `use`
    LMB, `special` Space) — the sim detects press/hold/release itself against the
    previous tick, so repeats/duplicates are harmless and hold-to-use/charging work.
    Q toggles draw; Tab cycles primary↔secondary (a swap while drawn goes through
    holster → draw, empty slots are skipped, the special is never selectable); LMB
    holds to use (releasing mid-use cancels); Space auto-draws + uses the special when
    its event condition holds (`specialEligible`, e.g. bandage `hpBelow 40`). After the
    special, the player stays holstered by default or re-draws the previous item when
    `afterSpecial = 'restore'`. `World.moveInventoryItem(playerId, from, to)` performs
    authoritative moves/swaps between hand slots (both items must fit each other's
    slots; touching the drawn slot re-holsters) — driven by IM drag & drop via the
    `inventory-move` worker message / net `inv` action. `canHold` models the three
    pickup rejections (`too-big` → `too-heavy` → `full`) — ground pickups are a future
    issue, so walking over the existing score pickups never adds to the inventory.
    Inventory + held state is serialized in `WorldState` (host migration resumes
    mid-draw/mid-use) and feeds the lockstep checksum; the snapshot carries
    `HeldSummary` per player (slot contents + instance stats).
- Determinism: seeded `mulberry32` (`src/core/rng.ts`); same seed → identical snapshot.
- `src/sim/gen.ts`: deterministic map generator (`generateMap`) — integer-hash value noise
  (no `Math.sin/cos`) so a future Python port matches; emits a `MapDef`.
- `mapToBytes`/`mapFromBytes` (`src/sim/map.ts`): compact deterministic binary form of a
  `MapDef` (in-memory/worker transfer).
- `.gowmap` container (`src/sim/gowmap.ts`): ZIP (via `fflate`) of `manifest.json` +
  `map.json` + optional `generation.txt`; `packGowmap`/`unpackGowmap`/`validateGowmap`
  (dims ≤ 32768², per-entry ≤ 0.5 GB). `pnpm map:pack <id>` packs `design/maps/<id>/`
  → `assets-src/maps/<id>.gowmap` → synced to `public/maps/<id>.gowmap` by the asset
  scanner. **Map settings** (`manifest.settings.camera.firstPersonOnly`): locks the
  camera to first person (start mode + `V` toggle ignored, HUD shows "map-locked");
  the sample map enables it, the demo map declares `false`.
- **Demo map**: `design/maps/demo/` showcases every implemented map feature
  (`pnpm map:demo` regenerates + packs it; `?map=demo` plays it). Coverage is
  enforced by `src/sim/demo.test.ts` — new map features must be added to both the
  generator (`tools/make-demo-map.mjs`) and the test.
- Protocol (`protocol.ts`): `InitMessage { seed, playerCount?, map?, loadout?, afterSpecial? }`,
  `InputMessage { playerId, input }`,
  `SnapshotMessage { tick, score, scores, entities, held }` (`held: HeldSummary[]`).
- Gameplay constants come from `design/tuning.json` (shared with Pyxel — see 03).

## Rendering (`src/render`)

- **Humanoid hitboxes** (`src/sim/hitbox.ts`, pure): every humanoid (players and
  enemies alike) shares one layout — legs (2 boxes .10×.175×.95), body (oval
  .225×.15×.6), neck (cylinder .05³), head (ellipsoid .15×.175×.10), arms (4 boxes:
  per side .075×.10×.15 upper + .025×.20×.5 forearm). The whole-body collision
  footprint is `0.75 × totalWidth` (person width .375 ± .1875 lean) × 0.22 deep × the
  pose's current height (standing 1.7), and is **oriented by the body yaw**: the
  `Aabb` returned by `collisionBoxFor` is the axis-aligned bound of the rotated
  footprint, so a sideways character has a sideways footprint. **The head part
  rotates with the view**: `HumanoidPose.headYaw` (defaults to the body yaw) rotates
  the head ellipsoid independently — e.g. the freelook head offset. Arms/legs are
  static for now (issues #10/#11). `pointInPart`/`aabbOverlap`/`orientedFootprintsOverlap`
  (SAT, yaw-aware) are the shape-aware hit tests; `collisionFootprint` exposes the
  oriented footprint; `World.hitboxesForEntity(id)` exposes each entity's parts + box.
  Settings → Debug → **Show collision boxes** (or the `#hitbox` Text command)
  renders wireframes via `Renderer.setDebugBoxes`: the whole-body collision box
  (magenta) **plus the per-part hitboxes** (legs/body/neck/head/arms as oriented
  boxes, bright green — `DebugBox` carries a `yaw` and `color`, so each part
  follows the body). The local player's **head hitbox follows the view**
  (`headLook.headYaw`), while the body follows the entity yaw, which turns to
  catch up past the ±85° head offset.

- `Renderer` interface: `{ backend, setMap(map), resize, render(frame), dispose }`.
- `babylon-scene.ts` — the only active renderer:
  - engine factory: `new Engine(canvas)` (WebGL2) by default; WebGPU opt-in via `?webgpu=1`
    (flaky swapchain on macOS).
  - `UniversalCamera` positioned/targeted from `CameraPose` each frame (1st/3rd person).
  - hemisphere + directional light.
  - `setMap(map)` builds the static map: chunked tile ground (a `DynamicTexture` per 16×16
    chunk, nearest sampling → crisp tiles) + walls/cover as **thin instances** (one box
    mesh, one matrix per cell).
  - loads each `MODEL_ASSETS[kind].file` once via `SceneLoader.ImportMeshAsync`, plays
    animation groups looped; per-entity nodes are cloned from the loaded root, positioned/
    rotated/scaled each frame, and **disposed when they leave the frame** (picked items).
  A player's drawn item is attached at the `ItemDef` hand anchor as a held child of the
  player node (`RenderEntity.held`), driven by the snapshot's `HeldSummary`; while no
  dedicated held-item model exists it reuses the `item` model.
  - a code-side "bob" on entity id 0 stands in for real animation (replaced by authored
    glTF animation in M2).
- `Minimap` (`src/render/minimap.ts`) + `src/render/palette.ts`: 2D overlay drawn from a
  downsampled tile grid + player dots; map name/id shown in the HUD/diagnostics.
- Map loading: `?map=<id>` fetches `public/maps/<id>.gowmap` (else the flat arena); the map
  JSON is sent to the worker in `InitMessage.map`.
- `Camera` (`camera.ts`): yaw/pitch, `poseFor(playerPos)` → eye/target/fov; toggle `V`.
- **Superseded but kept**: `webgpu.ts`, `webgl2.ts`, `math.ts` (the original custom
  renderer + matrix/cube code). Not imported by `main.ts`; `math.test.ts` still covers the
  matrix math.
- Auto-quality: a frame-time EMA (`frameEma`) scales `deviceRatio()` (→ `qualityScale`
  1 → 0.5) when slow and recovers when fast, with a 1s cooldown so the resolution (and
  swapchain) doesn't flip-flop around a threshold.
- Resize: `resize()` calls `engine.setSize(w, h)` with the high-DPI backing-store size
  (not `engine.resize()`, which read the CSS size and mis-sized the WebGPU swapchain —
  flashing + crash on window resize). WebGPU init is raced against a 4s timeout so a hung
  adapter falls back to WebGL2.

## Input (`src/input.ts`)

- Keys tracked in a `Map<code, 1>`; `blur` clears held keys (no stuck movement on alt-tab).
- Keyboard-only look: arrows turn the view (↑ look up, ↓ look down, ← look left,
  → look right); **E + ←/→** leans the view (camera shifts sideways in screen
  space — the sim convention: screen-right = −X at yaw 0). Rates are rad/s
  (`VIEW_YAW_RATE` / `VIEW_PITCH_RATE` in `main.ts`); lean eases back to upright.
- No mouse/pointer-lock: the mouse controls only the page UI.
- **Head/body split view** (`src/render/headlook.ts`): the view (camera yaw) is
  the HEAD — it turns freely ±85° relative to the body; beyond that the body
  is forced to turn (3.5 rad/s) until the body↔head angle is ≤15°. Movement and
  the player model follow the BODY, the camera follows the head (freelook).
- **Sprinting** (`src/render/headlook.ts`) has two directional modes:
  - **View-directed** (double-tap forward): the body rotates to face the view,
    then head + body stay locked together — turning rotates both, so you sprint
    toward where you're looking.
  - **Body-directed** (holding Shift): the body keeps its facing and you sprint
    in that direction, while the head stays free to keep looking around.
- **Lean** (`E` + arrows): Left/Right lean sideways (corrected base: E+→ leans
  right), Up leans up (look over), Down leans down (focus ground). Vertical
  lean raises/lowers the eye height (0.45 m first-person, 0.8 m third-person).
- **Double-tap gestures** (Settings → Controls: window + tip-walk speed):
  2× **W** sprints toward the view (the body rotates to face the view) while W
  stays held; 2× **S** tip-walks backwards at the configured speed multiplier
  (default 0.4×) while S stays held.
- Keys: WASD move (A strafes left, D strafes right — corrected base; the Settings
  invert toggles flip either axis), Shift sprint, `V` camera, `I` menu, `Esc` close menu,
  `F1` diagnostics. The music player (top-right HUD widget) exposes play/pause, prev/next,
  seek, shuffle, repeat and music volume; the keyboard's media keys (previous / play-pause
  / next / stop / volume up-down / mute) drive it too, and mute is a toggle in Settings → Audio.
- **Inventory controls**: `Q` draw/holster the selected item (toggle), `Tab` cycle
  primary ↔ secondary, `LMB` use the drawn item (held; fixed binding — every PC has a
  left mouse button, no pointer lock needed because look stays on the arrows), `Space`
  auto-draw + use the event-conditional special (only when its condition holds — the
  hotbar shows the prompt). `z x c f` are deliberately left unbound for future
  distinct features. Item controls are sampled as held levels with a one-tick latch
  (a sub-tick tap still reaches the sim) and are **suspended while the IM is open**,
  so `Tab` and clicks operate the menu; movement keeps flowing.
  **Hotbar**: bottom-centre three-slot strip (Primary / Secondary / Special, selected
  outline, drawn highlight, phase + ticks, Space prompt when the special is eligible),
  **shown only while the IM is open** — hidden during active play so the HUD stays
  clean (the drawn item remains visible on the hand model).
  The local `ItemSettings` (`Settings → Items → After special`) picks `holster`
  (default) or `restore`; the Actions-menu override is a future issue. Playback
  defaults come from `DEFAULT_LOADOUT` (rifle / pistol / bandage).

- **Physics toolkit** (`src/core/physics.ts`): pure SI-unit conversion + computation
  module (no DOM/timers): **time** (ms/s/tick conversions at a given Hz), **length**
  (mm/cm/m/km), **mass** (g/kg + **mol** with Avogadro and molar-mass relations),
  **temperature** (°C/K/°F + thermal energy via Boltzmann, in joules = kg·m²·s⁻²),
  **density** (kg/m³, g/cm³, kg/cm³ relations + hydrostatic gradient ρ·g in Pa/m).
  Mechanics formulas: velocity/displacement under acceleration, kinetic energy,
  momentum, force (F=ma), pressure, work, power, weight, free-fall time/impact
  speed, and buoyant force — with standard gravity 9.81 m/s². Scientific notation
  formatting supports **1e-7 … 1e+9** (`toScientific`). Fully unit-tested.

## Calculator (`src/calc`)

- Opened from the integrated menu (**Calculator** function). A **draggable** modal
  scientific calculator with a **3-line display**
  (mode, expression input, live result), **arrow-key cursor control**, number-key
  typing, and **graphical buttons**. Closing it releases focus, so the IM and
  game hotkeys keep working.
- **Ans** (previous result), **variables a–Z** (`x = 21`, then `x * 2`; case
  sensitive; list with `vars`), and **lambda-style function definitions**
  (`f(z) = z^2 + 1`, call with `f(3)`) — all stored per session.
- **FUNC button**: opens a mode-specific menu on the screen ("1. Value; 2.
  Distribution" for statistics) — select by click, the matching number key, or
  Enter (calculator cursor OK); submenus open from selections. Contents change
  per mode (Ans / Memory / Variables elsewhere).
- **Statistic data entry**: Value → pick the dimension — 1-D `x (freq)`,
  2-D `x (freq); y (freq)`, 3-D `x (freq); y (freq); z (freq)` — then edit the
  frequency-weighted table (add/remove rows, editable values, IDs). Typing
  `memory` (or FUNC → Memory) opens the same table for viewing/editing; a live
  stats line shows per-column `n, x̄, σ, s`. Distribution is reserved (#12).
- Modes: **Standard, Complex, Graphical, Logical, Statistic,
  Algebra | Linear Algebra | Calculus** — Graphical and Algebra are reserved
  (issue #12); the others evaluate. **Wolfram and LaTeX input** are preprocessed
  (`Sin[x]`, `\frac{a}{b}`, `\sqrt{x}`, `\cdot`, `\pi`, …) and calculated.
- Evaluator (`src/calc/eval.ts`, pure): arithmetic, scientific notation,
  complex numbers (`i`), lists + statistics (mean/median/mode/variance/stddev),
  logic and bitwise ops, constants and common functions; PC **copy/paste** works
  natively (the expression is a real input) plus dedicated copy/paste buttons.
- **View & control settings** (`src/settings.ts`): invert options for view axes
  (left/right, up/down) and movement axes (strafe A/D, forward/back W/S), plus
  five-slider banks for each — view sensitivity in rad/s (base yaw 2.4 / pitch
  1.6 × overall × direction) and movement speed multipliers (tuning base speed ×
  overall × pressed key). Persisted in localStorage (sanitized on load, no
  telemetry). Configured in the Settings tab → Controls / View.

## Text window (`src/text`)

- Opened from the integrated menu (**Text** function — a launch action: it closes
  the IM and opens the Text window focused; the window stays usable when the IM
  is closed, like the calculator). One draggable window for **chat, the `#` CLI
  and `@` targets** with a bounded session log (~200 lines) and sent-history
  (↑/↓ recall). Typing captures the keyboard (existing `INPUT` guards), so
  gameplay keys never fire while the input is focused; clicking the canvas
  defocuses it.
- **Modes** (pure parser `src/text/parse.ts`): plain text → chat to the default
  destination; `#…` → command/CLI (never leaves as chat); `@<target> <message>`
  → target mode. Targets: `all`/`public` (broadcast), `0–9` (player slot),
  `group:` (reserved — issue #17); a payload starting with `!` is a special-event
  hook (catalogue is future work). The input's left **mode chip** + placeholder
  always show where the line will go before Enter.
- **Autocomplete** (pure `src/text/autocomplete.ts`): progressive Tab completion
  for command names, per-command arguments (item ids, slots, setting keys),
  boolean/enum setting values, `@` targets from the live roster and `!` events;
  ↑/↓ browse, Enter accepts only after browsing (otherwise sends), Esc dismisses,
  clicking accepts.
- **Chat transport** (host-relayed, star topology): clients upload `NetTextUp`
  over the room's `text` action; the host stamps `from` (player slot or
  spectator) and relays `NetChat` — broadcast to all peers for `all`, to the
  target player's peer for direct slots (pure routing in
  `src/net/text-router.ts`). Local single-player mode just echoes to the log.
- **`#` CLI** (`src/text/commands.ts`): `help`, `clear`, `echo`, `whoami`,
  `players`, plus **session-only settings tuning** — `settings [filter]`, `get`,
  `set`, `unset`, `reset`. `#set` mutates the live settings objects via the
  typed registry (`src/settings/registry.ts`) and records the override; it never
  writes localStorage, and everything resets to saved values on a new game
  (`postInit`) or via `#reset`. The Settings pane shows the effective values and
  a **“Session overrides (N)” banner** with a reset button.
- **Helper + debug commands**: `cmds` (alias for `help`), `about` (game/build
  info), `state` (mode/slot/roster) are helpers; `fps`, `map`, `id` (device
  fingerprint), `diag` (one-block dump), `net` (session/peer state), and
  `hitbox [on|off]` (toggle the collision-box wireframes — same setting as
  Settings → Debug, applied as a session override) are debug. They read optional
  hooks on `CommandContext` (`fps`/`mapId`/`identity`/`sessionInfo`) injected by
  `main.ts`, and degrade to a clean "unavailable" notice when a hook is absent —
  so the module stays pure and node-testable.
- **Quick toggles** (Settings → Quick toggles): optional convenience keys —
  **all disabled by default**; the user assigns a key per action (Assign →
  press key, Esc cancels; Clear disables; conflicts with gameplay keys and
  other toggles are rejected). Actions: **Toggle Text window**, **Music: add
  track** (the old `O`), **Music: mute** (the old `M`), **Music: next track**
  (the old `B`), **Music: play/pause**. Persisted in localStorage under
  `netinfantry.quickToggles`.

## Integrated menu (IM) (`src/menu`)

- `I` expands the top pane — **the game keeps running**: movement (WASD) still
  flows while the menu is open ("walk in the dark" — the Map tab will show a
  live radar, issue #9), and **←/→ arrows switch tabs**, so the look controls
  are suspended while the pane is open. `I`, `Esc`, or the **Quit game** function
  close it.
- Layout is **table-style**: a horizontal **tab bar** across the top (six tabs:
  Map, Action, Home, Items, Cosmetics, Settings) is the header row;
  the vertical **function list** (ten fixed functions: Select/Deselect ALL,
  Quit game, Calculator, Text, Select, Expand, and four reserved slots) is the left
  header column; each tab's **content panel** fills the body cell
  (`ImTab.render` builds it lazily); tabs without one show a placeholder.
  **←/→ arrows switch tabs** while the menu is open, and opening always lands
  on the configured **default tab** (Settings → Menu; default `home`).
- **Items tab = inventory grid + backpack access** (`src/inventory/`): a 4×4 grid —
  hand slots (Primary / Secondary / Special / Alternative) · supplementary slots
  (vest, shared by both hands) · application slots on their carriers (app1–3 vest,
  app4 coat, app5 appliqué vest, app6 armbag, app7 trousers, app8 belt). Slots only
  appear when their carrier is equipped (coat is off this stage → app4 shows
  "not equipped"; Cosmetics toggles carriers later, issue #29). Occupied hand slots
  render a **dynamic item tile**: item name (+ `TESTING` badge for placeholders),
  reserved add-on slots, the 2-D side-view **silhouette shadow** (CSS mask over
  `assets-src/ui/<id>.shape.svg`) + **full-colour icon** (`<id>.icon.svg`), the item
  description, and **inspection tiles** (ammo `17 / 30` style on hover/click; barrel
  state word `new/used/faulty/broken/suffocated`; heat tiles are reserved with a
  progressive `hot → ~°C → °C` reveal and a red/orange/yellow glow). Hover/click
  reveals; leaving or clicking again cancels. Items are **dragged between hand slots**
  (swap when both fit); moves route to `World.moveInventoryItem`. The AK-47 is the
  current testing placeholder (fits primary + secondary, ammo 14/14, barrel "new",
  no heat info, no add-ons yet). Below the grid: the available-pickups placeholder
  (issue #13) and the **press-and-hold button that must be held for 3.0 s** to open
  the backpack (`BACKPACK_HOLD_MS`/`backpackHoldFraction` in `src/menu/im.ts`).
  Opening reveals the reserved Backpack panel (contents are future work, issue #16);
  closing the IM stows it again. The former “Backpack & Cosmetics” tab is now
  **Cosmetics** (id `cosmetics`).
- **Settings is grouped into categories** — Multiplayer, Controls, Keybinds,
  Menu, **Items**, **Text**, **Quick toggles**, Audio, View, plus reserved
  Graphics/Sound/Network/Accessibility/About
  and **Reset** (restores view, movement, keybinds, menu, item, text, quick-toggle,
  debug and control settings to defaults and re-renders the pane). Items → After special chooses
  `holster` (default) or `restore`, stored locally as `ItemSettings`. Text sets the
  chat default destination (public / direct player #). Quick toggles assign the
  optional convenience keys. A **category nav sits on the right**:
  scrolling the sections highlights the current category, and clicking a nav
  item smooth-jumps to that section. Keybinds rebind all gameplay keys. On **PC** the
  Keybinds section shows an **"Open keyboard map…"** button that pops up a visual
  keyboard (`src/settings/keyboard-map.ts`): hover a key to see its action, click a
  bound key to rebind (next keydown), with real key caps read from
  `navigator.keyboard.getLayoutMap()` (falls back to `KeyboardEvent.code`; the browser
  exposes only the active layout, so per-device selection isn't available). On touch
  the flat action list is kept instead. Bindings persist and are read live by
  `src/input.ts` — the **HUD key hint** reflects the live bindings too.
- The always-on **top-right bar** keeps **Export save / Import save / Quit game**
  (Quit game tears the game down: worker terminated, session left, loop stopped,
  audio stopped, "Game closed" screen). The bar sits above the IM pane
  (higher z-index), so it stays clickable while the menu is open.
- Mod contract (`src/menu/im.ts`): tabs live in the extensible `IM_TABS`
  registry — mods may add tabs; the ten functions in `IM_FUNCTIONS` are a
  **fixed** contract that behaviour packs tune per tab via `handlers` (a `'*'`
  wildcard runs on every tab). Unimplemented functions show a "reserved" status;
  tracking issues are filed on GitHub (IM: Select
  drag-rectangle, Expand contextual menu, per-tab Select All, slots 7–10,
  multiplayer pause semantics).

## Storage & identity (`src/storage`)

- **Identity**: ECDSA P-256, non-extractable, stored in IndexedDB. `fingerprint` = SHA-256
  of the canonical public key. A separate AES-GCM **backup key** is also persisted.
- **Events**: `SignedEvent { seq, prevHash, ts, type, payload, sig }`; `createEvent` signs
  canonical bytes; `verifyChain` checks signatures + hash links + contiguous `seq`.
- **Layers** (`layers.ts`): `private` / `friend-history` / `global-resource` framing via
  `p:` / `fh:` / `g:` event-type prefixes.
- **Save export/import** (`save.ts`): self-verifying — the export embeds the public JWK,
  so it verifies on any device; tampered logs are rejected.
- **DB** (`db.ts`): minimal IndexedDB key/value wrapper. **BlobRepo** (`repo.ts`):
  content-addressed (SHA-256) files over OPFS.
- **StorageService** (`storage.ts`): init, `appendPrivate`, `verifyPrivateChain`,
  `putBlob/getBlob`, `status`, `exportPrivate/importPrivate`, `privateSaveBytes`,
  `friendLogs` (a `LogStore` over the `fh:` prefix).
- **Backups** (`backup.ts`): AES-256-GCM; decrypt with the wrong key / tampered data → `null`.
- **Sync** (`sync.ts`): anti-entropy — `headOf`, `planSync` (send missing tail / request /
  deterministic fork resolution), `applyRemoteEntries` (verify + merge).
- **Retention** (`retention.ts`): `shouldReplicate` (Wi-Fi/charging gate) + `retentionWindow`.
- Type gotcha: byte arrays are `Bytes = Uint8Array<ArrayBuffer>` (WebCrypto rejects
  `Uint8Array<ArrayBufferLike>` under the strict typed-array generics).

## Networking (`src/net`)

- **Session** (`session.ts`): Trystero `joinRoom({ appId, password: code, rtcConfig (STUN),
  turnConfig }, 'p2-match')`. Actions: `input`, `snapshot`, `assign`, `hello`
  (public-key exchange), `repl` (replication), `gossip`. Host election = smallest peer id,
  recomputed on peer join/leave → `onHostChange`.
- **Wire messages** (`messages.ts`, `transport.ts`): `NetInput`/`NetSnapshot`/`NetAssign`,
  `ReplicationMessage`, `GossipMessage`, `HelloMessage`.
- **Replication** (`replication.ts`): `ReplicationEngine` — head exchange, send/request/
  entries, encrypted-backup pin/restore, `maxEntriesPerSync` bandwidth cap, per-`logId`
  `verifyLog`, and a `guard` (battery/Wi-Fi).
- **Bindings** (`bindings.ts`): `createPeerBindings` glues the engine + `GossipPeer` over
  the transports; `resolveKey` (fed by `hello`) verifies ops/logs; `announce` = send heads
  + gossip summary + pin own private backup.
- **Config** (`config.ts`): `NET_CONFIG` — free `stun:stun.cloudflare.com`; `turnServers`
  empty unless a free-quota TURN deployment exists. `network.ts` reads Network/Battery APIs
  (no telemetry) → `createReplicationGuard`.
- **Resilient host** (`replicated-host.ts`, step 1): `ReplicatedHost` tracks per-peer
  `lastHeard`, elects the smallest responsive peer id, and promotes on leader silence;
  `World.serializeState`/`deserialize` hand the new host the full state (entities, scores,
  AI, RNG, tick) so migration no longer resets the match.
- **Lockstep mesh** (`lockstep.ts`, step 2): `LockstepMesh` runs a deterministic `World`
  from tick-sequenced inputs broadcast to all peers (no leader); idle peers get neutral
  input so they never block; `stateChecksum()` gives a quantized hash for resync detection.
- **Transport wiring**: `session.ts` adds a `state` action (`broadcastState`/`onState`);
  the host heartbeat-broadcasts its `WorldState` (via the worker `get-state`/`state`
  reply), and a promoted host resumes it via `restore-state` (`World.deserialize`).
- **Host/client wiring** (in `main.ts`): slot assignment (`nextSlot`), spectator `-1`,
  announce on peer join + every 10 s, `recordGlobalPickup` (signed `inc` CRDT op), host
  migration (MVP: re-init a fresh world + reassign slots). A host that loses the election
  drops to `client` and resets `selfPlayerId` to `-1` (spectator) so it doesn't keep
  steering the new host's own player. The `I` overlay shows `mode`, `self`, `peers`, and
  the latest `tick` for debugging.
- **Known limits**: live two-browser WebRTC is only validatable on a network with reachable
  Nostr relays; host migration resumes from the last `WorldState` (no full lockstep mesh yet).

## Global world (`src/world`)

- **CRDT** (`crdt.ts`): signed ops (`set`/`inc`/`add`/`remove`) over LWW-register,
  G-counter, and observe-remove set; `applyOps` dedups by id and sorts by
  (lamport, owner, seq) so state converges regardless of arrival order.
- **Sectors** (`sector.ts`): `sectorIdFor(x, z, size)`, `sectorsNear` (nearby-shard sync).
- **Gossip** (`gossip.ts`): `WorldGossip` (per-sector op store + per-owner seq vectors),
  `diffSummaries` (what to pull/push), `GossipPeer`, `MemoryGossipTransport`,
  `worldToBytes`/`worldFromBytes`, `mergeWorld`.
- **Anchor** (`anchor.ts`): `SnapshotSeed` interface, `MemorySnapshotSeed`, `Anchor`
  (periodic `persist` + `restoreFromSeed`). Production seed = `infra/seed-worker.ts`
  (Cloudflare Worker + SQLite Durable Object; a separate deployable, not in the app tsconfig).
