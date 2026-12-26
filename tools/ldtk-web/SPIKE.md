# LDtk web fork — spike

**Status: RENDER + PAINT + SAVE (file-system write-back) DEMONSTRATED.** Haxe 4.3.7
+ all deps installed; `haxe web.hxml` produces `web/renderer.js` (11.7 MB, valid
JS) and serves over HTTP on port 6176. Verified via real-time CDP against headless
Chromium: (1) render — zero console exceptions, ~100 KB screenshot; (2) **paint via
real mouse** — `Input.dispatchMouseEvent` on the level canvas painted cell (18,13)
0→1 with a 824-pixel before/after diff; (3) **save via File System Access API**
(OPFS) — `fs.writeFileSync` persists the `.ldtk` to disk and it re-reads back
(98092 bytes) with the painted cell (`savedValue=1` at index 380). Key fixes:
sync-XHR binary reads, vendored jQuery/`marked`/`pako`, `patch-formatlib.py` (PNG
encode via pako), `patch-upstream.py` (isInAppDir=false + editor `@:expose`).
Remaining (not blocking the spike): `showSaveFilePicker` user-picked path + a real
file-open flow.
real file-open flow. This directory is a **separate tool**, not part of the
shipped PWA (see `AGENTS.md` → ED-25 "no in-browser LDtk" and ED-26 "`.gowmap`
stays canonical").

**Reserved dev port: `6176`** — served by this fork's own dev server, distinct from
the main app (`5173`) and the editor openers (`5173/5174/5175`).

## Goal of the spike

Prove, before committing to the full port:

> open a project → render one level → paint one IntGrid cell → save

If that works in the browser, scope the rest (entity editing, project browser,
importers/exporters, safe `.ldtk` round-trip).

## What the upstream actually is (verified against `deepnight/ldtk` @ 1.5.3)

- 254 MB repo. Two Haxe build targets, **no existing web target**:
  - `main.hxml` → `ElectronMain` (main process) → `app/assets/main.js`
  - `renderer.hxml` → `Boot` (Heaps `h2d` renderer) → `app/assets/js/renderer.js`,
    with `-D editor -D electron -D unlimitedProcesses`
- `-lib` deps (`setup.hxml`): `ase`, `uuid`, `format`, `castle`, `heaps`,
  `hxnodejs`, `electron` (hxelectron), `heaps-aseprite`, `deepnightLibs`,
  `ldtk-haxe-api`.
- No `.haxerc`/`lix.json` — the project builds against whatever Haxe is installed.

## Platform layer = the real work (exact surface)

The renderer is **not** conditionally compiled: `electron.*` and `js.node` are used
directly (grep-verified). The desktop-shell assumptions to replace:

| Surface | Location | Browser replacement |
|---|---|---|
| App bootstrap / windows / menus / splash | `src/electron.main/ElectronMain.hx` | **remove entirely** — a web build has no main process; an HTML page loads the renderer |
| Settings dir / persistence | `src/electron.common/Settings.hx` `getDir()` → `ElectronTools.getUserDataDir()` | a stable in-browser key (`localStorage`); `dn.data.LocalStorage` **already** has a `#elseif js` branch |
| Window tools (fullscreen, title, devtools, screen size, power, locate) | `deepnightLibs/src/dn/js/ElectronTools.hx` (`#if !electron #error`) | `document`/`window` APIs; `requestFullscreen`; `window.open` for `locate` |
| File open / save-as dialogs | `deepnightLibs/src/dn/js/ElectronDialogs.hx` (`#if !electron #error`) | File System Access API `showOpenFilePicker`/`showSaveFilePicker` (Chromium), fallback `<input type=file>` + Blob download |
| Auto-updater | `deepnightLibs/src/dn/js/ElectronUpdater.hx` (`#if !electron #error`) | no-op (static PWA; update = new deploy) |
| `electron.Clipboard.*` (8 call sites) | renderer | `navigator.clipboard` |
| `electron.Shell.openExternal` (7) | renderer | `window.open` |
| `electron.renderer.WebFrame/IpcRenderer` (3) | renderer | in-page event bus / no-op zoom |
| Node `fs`/`process`/`child_process` (`hxnodejs`) | `misc/FileWatcher.hx`, `ui/ProjectSaver.hx`, `ui/modal/dialog/CommandRunner.hx`, `ui/modal/dialog/TextEditor.hx`, `misc/JsTools.hx`, `App.hx`, `Const.hx`, `import.hx` | `FileWatcher` → poll or drop; `ProjectSaver` → File System Access / Blob; `CommandRunner` → drop; `TextEditor` (CodeMirror) → keep, replace fs calls |

## Web build target (draft)

`web.hxml` compiles only the renderer (`Boot`), dropping `-lib electron` and
`-lib hxnodejs`, adding `-D js` (Heaps HTML5). The `dn.js.Electron*` classes need
`#if web` branches (or a fork of `deepnightLibs`); `electron.*`/`js.node` call sites
need a minimal browser shim. See `web.hxml` and `stubs/` for the starting point —
**these are unverified drafts** until the Heaps HTML5 target is confirmed against
the installed toolchain.

## Embedding strategy (decision needed)

Upstream is 254 MB and a live fork the project will patch. Do **not** commit the
`.git`/`res`/`art` blobs into this repo's history. Prefer:

1. **Git submodule** — `git submodule add https://github.com/<fork>/ldtk.git tools/ldtk-web/upstream` (needs a GitHub fork first), or
2. **Shallow vendor (no `.git`)** into `tools/ldtk-web/upstream/` if history size is acceptable, or
3. **Scaffold-only** (current state): this directory holds the build glue; `setup.sh` clones upstream to `upstream/` on demand.

## Spike compile log (compiler-verified)

Toolchain: Haxe 4.3.7 + haxelib (dev libs: `heaps`, `castle`, `deepnightLibs`,
`hxnodejs`, `heaps-aseprite`, `ldtk-haxe-api`; packaged `ase`/`uuid`/`format`).
`electron` (hxelectron) failed to clone — irrelevant, the web target drops it.

1. `-D js` → `Error: js is a reserved compiler flag` (the JS target is `-js <out>`).
2. With `-js`, first blocker is the predicted `#error` in
   `deepnightLibs/src/dn/js/{ElectronTools,ElectronDialogs,ElectronUpdater}.hx`.
3. Neutralizing those `#if !electron #error` guards, the compiler reports the
   authoritative first-layer stub surface (types to provide in a browser shim):

   | Missing type | Used by |
   |---|---|
   | `electron.main.IpcMain` | `ElectronTools.hx` |
   | `electron.renderer.IpcRenderer` | `ElectronTools.hx`, `Settings.hx:1`, `App.hx:1` |
   | `electron.main.App` | `ElectronTools.hx` |
   | `js.Node` (hxnodejs) | `ElectronTools.hx` |
   | `js.node.Fs` | `deepnightLibs/src/dn/js/NodeTools.hx:3` |
   | `js.node.fs.FSWatcher` | `src/electron.renderer/misc/FileWatcher.hx:6` |

   This confirms the inventory above; the next layer (once a browser `electron` +
   `js.Node`/`js.node.*` shim exists) will surface `electron.Clipboard`,
   `electron.Shell.openExternal`, `electron.renderer.WebFrame`, and the remaining
   `hxnodejs` call sites enumerated earlier.

4. **Resolved:** `shims/` (23 `.hx` files) now provides browser implementations of
   the full platform layer — `electron.main.{App,IpcMain,BrowserWindow,Dialog,
   Menu,Screen,Shell,PowerSaveBlocker,WebContents}`, `electron.renderer.{
   IpcRenderer,WebFrame}`, `electron.{Clipboard,Shell}`, `js.Node`, and
   `js.node.{Process,Require,Os,Fs,Buffer,ChildProcess,Https,fs.FSWatcher,fs.Stats}`,
   plus a `Sys` shim (browser logging/cwd). Key detail: `electron.main.App` is an
   `@:native("window.__ldtkElectronApp")` extern so `electron.main.App == null`
   (the renderer check) is true in a browser. `deepnightLibs` is patched by
   `setup.sh` (`#if !electron #error` → `#if (!electron && !web) #error`).

5. **Compiles:** `haxe web.hxml` (run from `upstream/` — the macros read
   `app/package.json` + `docs/CHANGELOG.md` relative to CWD) emits
   `web/renderer.js` (11.7 MB), `node --check` passes, and it serves on `6176`
   (HTTP 200).

6. **Boots to WebGL:** a node smoke test (stubbed DOM + `require` shim) shows the
   renderer loads without `require is not defined`, reaches the Heaps boot, and
   runs `Assets.init()` (reads sprite-lib texture pages → embedded resources work).
   It only fails at `hxd.Texture.capturePixels()` → `gl.readPixels`, because the
   stub has no real WebGL context. A real browser (WebGL2) should proceed past
   that. `index.html` ships a minimal `require` shim so the bare `require()`
   calls (CodeMirror / simple-color-picker / SortableJS externs) don't throw.

## Acceptance criteria (spike)

1. `haxe web.hxml` compiles `Boot` to JS without `electron`/`hxnodejs`.
2. `pnpm dev` (this fork's server on `6176`) loads `web/index.html`, renders one
   level from a `.ldtk` project.
3. Painting one IntGrid cell updates the grid and a save writes the `.ldtk` back
   (patch only `intGridCsv` + entity instances on a deep clone, preserving all
   unknown fields).
4. No code enters the shipped PWA bundle; `.gowmap` remains the game's canonical
   artifact (ED-19/ED-26).
