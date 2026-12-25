/**
 * Inventory pane UI — the IM Items tab grid (hand / supplementary / application
 * slots) with dynamic item tiles, drag & drop between hand slots, inspection
 * tile reveals, and the hold-to-open backpack section.
 *
 * All game-state decisions stay in the sim: drag & drop only calls
 * `host.moveItem(from, to)`, which routes a command to the authoritative
 * worker (or the host, in client mode). DOM code only; no DOM at module scope.
 */

import {
  BACKPACK_HOLD_MS,
  backpackHoldFraction,
  isImOpen,
} from '../menu/im.ts';
import {
  itemDef,
  type HeldSummary,
  type ItemStats,
  type Slot,
} from '../sim/items.ts';
import {
  DEFAULT_CARRIERS,
  PANE_ROWS,
  carrierLabel,
  slotDef,
} from './slots.ts';
import { inspectionsFor, inspectReveal, heatLevel, type InspectionDef } from './inspection.ts';
import { itemArt } from './art.ts';

export interface InventoryUIHost {
  /** Held summary for the local player (from the latest snapshot). */
  held(): HeldSummary | undefined;
  /** Request an item move (routed to the authoritative worker / host). */
  moveItem(from: Slot, to: Slot): void;
}

let host: InventoryUIHost | null = null;
let panelEl: HTMLElement | null = null;
let lastKey = '';
let backpackOpen = false;

/** Closing the IM stows the backpack again (UI-only session state). */
export function closeBackpack(): void {
  backpackOpen = false;
}

/** Build the Items tab content (called by the IM tab render). */
export function renderItemsPane(panel: HTMLElement, uiHost: InventoryUIHost): void {
  host = uiHost;
  panelEl = panel;
  draw();
}

/** Live refresh while the IM is open and the Items tab is active. */
export function refreshItemsPane(): void {
  if (!panelEl || !panelEl.isConnected || !host) return;
  const key = JSON.stringify(host.held()?.instances ?? null);
  if (key !== lastKey) draw();
}

function draw(): void {
  if (!panelEl || !host) return;
  const held = host.held();
  lastKey = JSON.stringify(held?.instances ?? null);
  panelEl.textContent = '';

  const heading = document.createElement('p');
  heading.textContent = 'Inventory';
  heading.style.cssText = 'font-weight:600;margin:0;';
  panelEl.appendChild(heading);

  const grid = document.createElement('div');
  grid.className = 'inv-grid';
  for (const row of PANE_ROWS) {
    for (const slotId of row) {
      if (!slotId) {
        const note = document.createElement('div');
        note.className = 'inv-cell inv-shared';
        note.textContent = 'vest supplementary slots are shared by both hands';
        grid.appendChild(note);
        continue;
      }
      grid.appendChild(renderSlotCell(slotId, held));
    }
  }
  panelEl.appendChild(grid);

  const pickups = document.createElement('div');
  pickups.className = 'inv-pickups';
  pickups.textContent = 'Available pickups — not implemented yet (issue #13).';
  panelEl.appendChild(pickups);

  appendBackpackSection();
}

function renderSlotCell(slotId: string, held: HeldSummary | undefined): HTMLElement {
  const def = slotDef(slotId);
  const cell = document.createElement('div');
  cell.className = 'inv-cell';

  const head = document.createElement('div');
  head.className = 'inv-slot-head';
  cell.appendChild(head);

  if (!def) {
    head.textContent = slotId;
    return cell;
  }

  if (def.kind === 'hand') {
    head.textContent = def.label;
    const instance = held?.instances.find((i) => i.slot === slotId);
    cell.classList.add('inv-hand');
    cell.dataset.slot = slotId;
    if (instance) {
      const tileDef = itemDef(instance.defId);
      cell.appendChild(tileDef ? itemTile(slotId as Slot, tileDef, instance.stats) : emptyTile());
    } else {
      cell.appendChild(emptyTile());
    }
    wireDropTarget(cell);
    return cell;
  }

  // Body slots (supplementary / application).
  head.textContent = def.label;
  const carrierEquipped = def.carrier ? (DEFAULT_CARRIERS[def.carrier] ?? false) : true;
  const sub = document.createElement('div');
  sub.className = carrierEquipped ? 'inv-body-empty' : 'inv-body-missing';
  if (def.carrier) {
    sub.textContent = carrierEquipped
      ? `${carrierLabel(def.carrier)} · —`
      : `${carrierLabel(def.carrier)} · not equipped`;
  } else {
    sub.textContent = '—';
  }
  cell.appendChild(sub);
  // Reserved: body slots accept items once issue #27 defines their classes.
  cell.dataset.slot = slotId;
  wireDropTarget(cell, /* body */ true);
  return cell;
}

function emptyTile(): HTMLElement {
  const empty = document.createElement('div');
  empty.className = 'item-empty';
  empty.textContent = '—';
  return empty;
}

function itemTile(slotId: Slot, def: NonNullable<ReturnType<typeof itemDef>>, stats: ItemStats): HTMLElement {
  const tile = document.createElement('div');
  tile.className = 'item-tile';
  tile.draggable = true;
  tile.addEventListener('dragstart', (e) => {
    e.dataTransfer?.setData('text/plain', slotId);
    e.dataTransfer!.effectAllowed = 'move';
    tile.classList.add('dragging');
  });
  tile.addEventListener('dragend', () => tile.classList.remove('dragging'));

  const nameRow = document.createElement('div');
  nameRow.className = 'item-name';
  const name = document.createElement('span');
  name.textContent = def.name;
  nameRow.appendChild(name);
  if (def.testing) {
    const badge = document.createElement('span');
    badge.className = 'item-testing';
    badge.textContent = 'TESTING';
    nameRow.appendChild(badge);
  }
  tile.appendChild(nameRow);

  if (def.addonSlots && def.addonSlots.length > 0) {
    const addons = document.createElement('div');
    addons.className = 'item-addons';
    for (const slot of def.addonSlots) {
      const s = document.createElement('span');
      s.className = 'item-addon';
      s.textContent = `${slot} —`;
      addons.appendChild(s);
    }
    tile.appendChild(addons);
  }

  const art = itemArt(def.id);
  const artRow = document.createElement('div');
  artRow.className = 'item-art-row';
  if (art.shape) {
    const shape = document.createElement('div');
    shape.className = 'item-shape';
    shape.style.webkitMaskImage = `url("${art.shape}")`;
    shape.style.maskImage = `url("${art.shape}")`;
    artRow.appendChild(shape);
  } else {
    const fallback = document.createElement('div');
    fallback.className = 'item-shape-fallback';
    fallback.textContent = def.name[0] ?? '?';
    artRow.appendChild(fallback);
  }
  if (art.icon) {
    const icon = document.createElement('img');
    icon.className = 'item-icon';
    icon.src = art.icon;
    icon.alt = def.name;
    artRow.appendChild(icon);
  }
  const info = document.createElement('div');
  info.className = 'item-info';
  info.textContent = def.description ?? '';
  artRow.appendChild(info);
  tile.appendChild(artRow);

  const inspections = inspectionsFor(def.id);
  if (inspections.length > 0) {
    const row = document.createElement('div');
    row.className = 'item-inspections';
    for (const inspection of inspections) row.appendChild(inspectionTile(inspection, stats));
    tile.appendChild(row);
  }

  return tile;
}

function inspectionTile(def: InspectionDef, stats: ItemStats): HTMLElement {
  const tile = document.createElement('div');
  tile.className = `item-insp t-${def.tone}`;
  const label = document.createElement('span');
  label.className = 'item-insp-label';
  label.textContent = def.label;
  tile.appendChild(label);

  if (def.kind === 'heat') {
    const raw = stats[def.id];
    const temp = typeof raw === 'number' ? raw : undefined;
    const level = heatLevel(temp);
    tile.classList.add(`heat-${level}`);
  }

  let timer: ReturnType<typeof setInterval> | null = null;
  let startedAt = 0;
  let pinned = false;

  const stop = (): void => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    label.textContent = def.label;
    tile.classList.remove('revealed');
  };
  const start = (): void => {
    if (timer) return;
    startedAt = performance.now();
    tile.classList.add('revealed');
    const step = (): void => {
      label.textContent = inspectReveal(def, stats, performance.now() - startedAt);
    };
    step();
    timer = setInterval(step, 200);
  };

  // Hover reveals; leaving resets unless the tile is pinned by a click.
  tile.addEventListener('pointerenter', start);
  tile.addEventListener('pointerleave', () => {
    if (!pinned) stop();
  });
  tile.addEventListener('click', () => {
    if (pinned) {
      pinned = false;
      stop();
    } else {
      pinned = true;
      start();
    }
  });

  return tile;
}

function wireDropTarget(cell: HTMLElement, body = false): void {
  cell.addEventListener('dragover', (e) => {
    e.preventDefault();
    cell.classList.add('drop-target');
  });
  cell.addEventListener('dragleave', () => cell.classList.remove('drop-target'));
  cell.addEventListener('drop', (e) => {
    e.preventDefault();
    cell.classList.remove('drop-target');
    const from = e.dataTransfer?.getData('text/plain');
    const to = cell.dataset.slot;
    if (!from || !to || from === to || !host) return;
    if (body) {
      // Reserved: body-slot drops need item classes (issue #27).
      return;
    }
    host.moveItem(from as Slot, to as Slot);
  });
}

function appendBackpackSection(): void {
  if (!panelEl) return;

  if (backpackOpen) {
    const bp = document.createElement('div');
    bp.className = 'inv-backpack';
    const head = document.createElement('p');
    head.textContent = 'Backpack';
    head.style.cssText = 'font-weight:600;margin:0;';
    const note = document.createElement('p');
    note.textContent = 'Backpack open — contents are reserved for the future backpack feature (issue #16).';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = 'Close backpack';
    closeBtn.addEventListener('click', () => {
      backpackOpen = false;
      draw();
    });
    bp.append(head, note, closeBtn);
    panelEl.appendChild(bp);
    return;
  }

  const holdBtn = document.createElement('button');
  holdBtn.type = 'button';
  holdBtn.className = 'inv-backpack-hold';
  const idleText = `Hold ${(BACKPACK_HOLD_MS / 1000).toFixed(1)} s to open backpack`;
  const setLabel = (elapsed: number): void => {
    const fraction = backpackHoldFraction(elapsed);
    holdBtn.textContent =
      elapsed > 0
        ? `Opening backpack… ${(elapsed / 1000).toFixed(1)} / ${(BACKPACK_HOLD_MS / 1000).toFixed(1)} s`
        : idleText;
    const pct = Math.round(fraction * 100);
    holdBtn.style.background =
      pct > 0 ? `linear-gradient(90deg, #3b82f6 ${pct}%, #2d3748 ${pct}%)` : '';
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
    if (!holdBtn.isConnected || !isImOpen()) {
      stop();
      return;
    }
    const elapsed = performance.now() - startedAt;
    if (backpackHoldFraction(elapsed) >= 1) {
      holding = false;
      raf = 0;
      backpackOpen = true;
      const statusEl = document.getElementById('im-status');
      if (statusEl) statusEl.textContent = 'Backpack opened.';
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

  holdBtn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    start();
  });
  holdBtn.addEventListener('pointerup', stop);
  holdBtn.addEventListener('pointerleave', stop);
  holdBtn.addEventListener('pointercancel', stop);
  holdBtn.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' && e.code !== 'Enter') return;
    e.preventDefault();
    if (!e.repeat) start();
  });
  holdBtn.addEventListener('keyup', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') stop();
  });
  holdBtn.addEventListener('blur', stop);
  panelEl.appendChild(holdBtn);
}
