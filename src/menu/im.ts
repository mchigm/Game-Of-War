/**
 * Integrated Menu (IM) — the in-game pane opened with `I` (closed with `I`,
 * `Esc`, or the Exit function). Opening it pauses the simulation via the
 * worker's pause/resume messages.
 *
 * Structure (data-driven so mods can extend it):
 *  - Horizontal tabs: `IM_TABS` is extensible — mods may push new tabs
 *    (stage-2 behavior packs map functions onto them).
 *  - Vertical functions: `IM_FUNCTIONS` is a FIXED list of ten — mods cannot
 *    add functions, but each function's per-tab behaviour is fine-tuned via
 *    `handlers` (a `'*'` wildcard applies to every tab). Unimplemented
 *    functions show a "reserved" status; see the tracking issues on GitHub.
 */

import { loadImSettings } from "../settings.ts";
import { openCalc } from "../calc/ui.ts";
import { openText } from "../text/ui.ts";

export interface ImTab {
  id: string;
  label: string;
  /**
   * Builds the tab's content panel when the tab is opened. Called lazily on
   * each activation with a fresh panel. Undefined → the pane shows a
   * "no content yet" placeholder. Mods supply their own render when adding
   * tabs; built-in tabs are wired from `main.ts`.
   */
  render?: (panel: HTMLElement) => void;
}

export interface ImContext {
  /** Show a one-line status in the pane. */
  status(text: string): void;
  /** Close the menu (equivalent to `I` / `Esc` / the Exit function). */
  close(): void;
}

export interface ImFunction {
  id: string;
  label: string;
  /** Per-tab handler; missing entry = reserved for future development. */
  handlers: Partial<Record<string, (tab: ImTab, ctx: ImContext) => void>>;
}

export const IM_TABS: ImTab[] = [
  { id: 'map', label: 'Map' },
  { id: 'action', label: 'Action' },
  { id: 'home', label: 'Home' },
  { id: 'items', label: 'Items' },
  { id: 'cosmetics', label: 'Cosmetics' },
  { id: 'settings', label: 'Settings' },
];

/** How long the Inventory pane's backpack button must be held to open the backpack. */
export const BACKPACK_HOLD_MS = 3000;

/** Press-and-hold progress for the backpack button: 0 → 1 over BACKPACK_HOLD_MS. */
export function backpackHoldFraction(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return Math.min(1, elapsedMs / BACKPACK_HOLD_MS);
}

const reserved = (feature: string): Partial<Record<string, (tab: ImTab, ctx: ImContext) => void>> => ({
  '*': (tab, ctx) => ctx.status(`${feature} on ${tab.label}: reserved — future feature.`),
});

export const IM_FUNCTIONS: readonly ImFunction[] = [
  {
    id: 'selectAll',
    label: 'Select/Deselect ALL',
    handlers: {
      '*': (tab, ctx) => {
        const next = !selectedAll.has(tab.id);
        if (next) selectedAll.add(tab.id);
        else selectedAll.delete(tab.id);
        ctx.status(`${tab.label}: ALL ${next ? 'selected' : 'deselected'} (UI state — per-tab game selection is a future feature).`);
      },
    },
  },
  { id: 'exit', label: 'Quit game', handlers: { '*': (_tab, ctx) => ctx.close() } },
  { id: 'calc', label: 'Calculator', handlers: { '*': () => openCalc() } },
  {
    id: 'text',
    label: 'Text',
    handlers: {
      '*': (_tab, ctx) => {
        // Launch action: close the IM and open the Text window focused, so the
        // game keeps running with the Text window usable while the IM is closed.
        ctx.close();
        openText();
      },
    },
  },
  { id: 'select', label: 'Select', handlers: reserved('Select (drag-rectangle selection)') },
  { id: 'expand', label: 'Expand', handlers: reserved('Expand (contextual menu)') },
  { id: 'reserved7', label: 'Reserved 7', handlers: reserved('Function slot 7') },
  { id: 'reserved8', label: 'Reserved 8', handlers: reserved('Function slot 8') },
  { id: 'reserved9', label: 'Reserved 9', handlers: reserved('Function slot 9') },
  { id: 'reserved10', label: 'Reserved 10', handlers: reserved('Function slot 10') },
];

/** Per-tab "select all" UI state (placeholder until game selection lands). */
const selectedAll = new Set<string>();

// ---------------------------------------------------------------------------
// DOM wiring (browser-only; registry above is import-safe in node).
// ---------------------------------------------------------------------------
let activeTab: ImTab = IM_TABS[0]!;
let open = false;
let onOpen: () => void = () => undefined;
let onClose: () => void = () => undefined;

const pane = (): HTMLElement | null => document.getElementById('im');
const statusLine = (): HTMLElement | null => document.getElementById('im-status');

export function isImOpen(): boolean {
  return open;
}

/** Id of the currently active IM tab (null while the IM is closed). */
export function activeImTabId(): string | null {
  return open ? activeTab.id : null;
}

/** Re-render the pane (tabs + content + functions) — used after settings resets. */
export function refreshIm(): void {
  refresh();
}

export function openIm(): void {
  if (open) return;
  open = true;
  // Reset to the configured default tab on every open (Settings → Menu).
  const prefs = loadImSettings();
  activeTab =
    IM_TABS.find((t) => t.id === prefs.defaultTab) ??
    IM_TABS.find((t) => t.id === 'home') ??
    IM_TABS[0]!;
  const el = pane();
  if (el) el.hidden = false;
  refresh();
  setStatus(`IM open — tab ${activeTab.label}.`);
  onOpen();
}

export function closeIm(): void {
  if (!open) return;
  open = false;
  const el = pane();
  if (el) el.hidden = true;
  onClose();
}

export function toggleIm(): void {
  if (open) closeIm();
  else openIm();
}

function setStatus(text: string): void {
  const line = statusLine();
  if (line) line.textContent = text;
}

const ctx: ImContext = {
  status: setStatus,
  close: closeIm,
};

function renderContent(): void {
  const panel = document.getElementById('im-content');
  if (!panel) return;
  panel.textContent = '';
  if (activeTab.render) {
    activeTab.render(panel);
  } else {
    const p = document.createElement('p');
    p.textContent = `No content yet — ${activeTab.label} is reserved for future development.`;
    panel.appendChild(p);
  }
}

function renderTabs(): void {
  const bar = document.getElementById('im-tabs');
  if (!bar) return;
  bar.textContent = '';
  for (const tab of IM_TABS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = tab.label;
    btn.classList.toggle('active', tab.id === activeTab.id);
    btn.addEventListener('click', () => {
      activeTab = tab;
      renderTabs();
      renderContent();
      setStatus(`tab ${tab.label}.`);
    });
    bar.appendChild(btn);
  }
}

function renderFunctions(): void {
  const list = document.getElementById('im-functions');
  if (!list) return;
  list.textContent = '';
  for (const fn of IM_FUNCTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = fn.label;
    if (selectedAll.has(activeTab.id) && fn.id === 'selectAll') {
      btn.textContent = `${fn.label} ✓`;
    }
    btn.addEventListener('click', () => {
      const handler = fn.handlers[activeTab.id] ?? fn.handlers['*'];
      if (handler) handler(activeTab, ctx);
      else setStatus(`${fn.label} on ${activeTab.label}: reserved — future feature.`);
    });
    list.appendChild(btn);
  }
}

function refresh(): void {
  renderTabs();
  renderContent();
  renderFunctions();
}

/**
 * Build the pane and its controls. Call once after the DOM exists.
 * `onOpen`/`onClose` (optional) run around the menu's open state — by default
 * the game keeps running while the menu is open (walking continues; the ←/→
 * arrows switch tabs instead of steering the view).
 */
export function initIm(opts?: { onOpen?(): void; onClose?(): void }): void {
  onOpen = opts?.onOpen ?? (() => undefined);
  onClose = opts?.onClose ?? (() => undefined);
  refresh();

  // Arrow keys switch tabs while the menu is open (hardcoded — the menu
  // navigation is not rebindable; look keys stay gameplay-only).
  document.addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.code !== 'ArrowLeft' && e.code !== 'ArrowRight') return;
    const dir = e.code === 'ArrowRight' ? 1 : -1;
    const idx = IM_TABS.indexOf(activeTab);
    activeTab = IM_TABS[(idx + dir + IM_TABS.length) % IM_TABS.length]!;
    refresh();
    setStatus(`tab ${activeTab.label}.`);
    e.preventDefault(); // keep the page from scrolling with the arrow key
  });
}
