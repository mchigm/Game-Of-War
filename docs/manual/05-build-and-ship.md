# 05 — Build, deploy, service worker, troubleshooting

## Build

- `pnpm build` = `pnpm typecheck && vite build` → `dist/`.
- Vite config (`vite.config.ts`) builds **two pages**: `index.html` (game) and
  `model-editor.html` (dev tool). Babylon is ~1.6 MB gzip after minification (documented;
  only the base glTF loader is registered to avoid the much larger full-loader barrel).
- Hashed assets go to `dist/assets/`; `public/` files are copied verbatim (models, audio,
  ui, icons, `sw.js`, `manifest.webmanifest`).

## Service worker (`public/sw.js`)

- `CACHE = 'netinfantry-v3'` — bump this when you change cached assets.
- **Navigations**: network-first (fresh deploys), fallback to cached `/`.
- **`/assets/*` and `/icons/*`**: cache-first (immutable/versioned).
- `PRECACHE` lists the app shell + models + audio + UI atlas; `assets/manifest.test.ts`
  asserts the precache list stays in sync with the manifest.
- Registered **only in production** (`!import.meta.env.DEV`) so dev/hot-reload is never
  polluted.

## Deploy

```bash
pnpm build
pnpm deploy   # = wrangler pages deploy dist  (needs a Cloudflare account + auth)
```

Zero-cost hosting on Cloudflare Pages; domain via `*.pages.dev`. The free-tier Durable
Object snapshot seed lives in `infra/seed-worker.ts` (deploy it separately, then point
`SnapshotSeed` at it).

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| HUD stuck on "loading…" | tab is in the background — `requestAnimationFrame` is paused | bring the tab forward |
| `backend webgl2` in diag | WebGPU unavailable | expected fallback; verify in `I` diagnostics |
| "model … not loaded" in console | file missing / name mismatch / compressed glTF | run `pnpm assets`; check `manifest.test.ts`; export without Draco/KTX2/meshopt |
| audio silent / diag shows `audio locked` | autoplay policy | click/keypress once to unlock; `M` toggles mute |
| storage "not persisted" | `persist()` is heuristic (often granted after PWA install) | install the PWA |
| storage "chain INVALID" | tampered/edited event log | expected; restore from a friend copy |
| two browsers never meet (each shows `host`) | Nostr relays unreachable (zero relay sockets) | network must reach public Nostr relays |
| host migration resets the world | MVP limitation (no authoritative-state handoff) | known; see `AGENTS.md` |
| stale assets after deploy | old service worker cache | bump `CACHE` in `sw.js` |
| `[Frame 0] Destroyed texture …` warnings at startup | Babylon 9.40 WebGPU macOS quirk | cosmetic, self-suppressing; WebGL2 fallback is clean |
| commit warns "Code changed without a developer-manual update" | pre-commit hook | update `docs/manual/` (or README/AGENTS/AUTHORING); set `MANUAL_STRICT=1` to block |
