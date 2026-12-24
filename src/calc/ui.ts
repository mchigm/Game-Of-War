/**
 * Scientific calculator UI — a draggable modal window opened from the
 * integrated menu (Calculator function). 3-line display, arrow-key cursor
 * control (native input), number-key typing, graphical buttons, mode tabs,
 * copy/paste, Ans, variables a–Z, FUNC menus and a statistic data table.
 * The math core is `src/calc/eval.ts` (pure, tested).
 */

import {
  evaluateWithContext,
  formatValue,
  type CalcValue,
  type FuncDef,
} from './eval.ts';

export type CalcMode = 'standard' | 'complex' | 'graphical' | 'logical' | 'statistic' | 'algebra';

const MODES: Array<[CalcMode, string]> = [
  ['standard', 'Standard'],
  ['complex', 'Complex'],
  ['graphical', 'Graphical'],
  ['logical', 'Logical'],
  ['statistic', 'Statistic'],
  ['algebra', 'Algebra / LinAlg / Calculus'],
];

/** Modes whose math is not implemented yet — show a reserved note. */
const RESERVED_MODES: ReadonlySet<CalcMode> = new Set(['graphical', 'algebra']);

let mode: CalcMode = 'standard';
let open = false;
let history: string[] = [];
let historyIndex = -1;
let ans: CalcValue | undefined;
const vars = new Map<string, CalcValue | FuncDef>();

// --- statistic data table ---------------------------------------------------
type TableDim = 1 | 2 | 3;
interface TableRow {
  id: number;
  values: number[]; // length = dim
  freq: number;
}
let tableDim: TableDim = 1;
let tableRows: TableRow[] = [];
let nextRowId = 1;

// --- FUNC menus ---------------------------------------------------------------
interface MenuItem {
  label: string;
  action: () => void;
}
interface Menu {
  title: string;
  items: MenuItem[];
}
let menuStack: Menu[] = [];
let menuSelection = 0;

const el = (id: string): HTMLElement | null => document.getElementById(id);
const exprInput = (): HTMLInputElement | null => el('calc-expr') as HTMLInputElement | null;

export function isCalcOpen(): boolean {
  return open;
}

export function openCalc(): void {
  open = true;
  const win = el('calc');
  if (win) win.hidden = false;
  setModeLine();
  const input = exprInput();
  if (input) input.focus();
}

export function closeCalc(): void {
  open = false;
  menuStack = [];
  renderMenu();
  const win = el('calc');
  if (win) win.hidden = true;
  // Release focus so game/menu hotkeys (I, etc.) work again immediately.
  const input = exprInput();
  if (input) input.blur();
}

function setModeLine(): void {
  const line = el('calc-line-mode');
  if (!line) return;
  const label = MODES.find(([m]) => m === mode)?.[1] ?? 'Standard';
  line.textContent = `${label} — Esc closes · ↑/↓ history · FUNC menu`;
}

function fmt(v: CalcValue): string {
  return formatValue(v);
}

function evaluateCurrent(): void {
  const input = exprInput();
  const resultLine = el('calc-line-result');
  if (!input || !resultLine) return;

  const raw = input.value.trim();
  const lower = raw.toLowerCase();
  if (lower === 'memory') {
    showTablePanel(true);
    resultLine.textContent = `memory: ${tableRows.length} entries`;
    return;
  }
  if (lower === 'vars') {
    const names = [...vars.keys()];
    resultLine.textContent = names.length ? `vars: ${names.join(', ')}` : 'no variables stored';
    return;
  }
  if (lower === 'ans' && ans !== undefined) {
    input.value = fmt(ans);
    return;
  }
  if (RESERVED_MODES.has(mode)) {
    resultLine.textContent = `${MODES.find(([m]) => m === mode)?.[1]} mode reserved — see issue #12.`;
    return;
  }
  try {
    const result = evaluateWithContext(raw, { ans, vars });
    ans = result.value;
    resultLine.textContent = result.note ? `${result.note} = ${fmt(result.value)}` : `= ${fmt(result.value)}`;
    history.push(raw);
    if (history.length > 50) history.shift();
    historyIndex = history.length;
    input.value = fmt(result.value);
  } catch (err) {
    resultLine.textContent = `error: ${err instanceof Error ? err.message : String(err)}`;
  }
}

function liveResult(): void {
  const input = exprInput();
  const resultLine = el('calc-line-result');
  if (!input || !resultLine || !input.value.trim()) {
    if (resultLine) resultLine.textContent = '';
    return;
  }
  if (RESERVED_MODES.has(mode)) {
    resultLine.textContent = 'reserved mode';
    return;
  }
  try {
    resultLine.textContent = `= ${fmt(evaluateWithContext(input.value, { ans, vars }).value)}`;
  } catch {
    resultLine.textContent = '';
  }
}

function insertAtCursor(text: string): void {
  const input = exprInput();
  if (!input) return;
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  input.value = input.value.slice(0, start) + text + input.value.slice(end);
  input.selectionStart = input.selectionEnd = start + text.length;
  input.focus();
  liveResult();
}

// --- FUNC menu -----------------------------------------------------------------
function pushMenu(menu: Menu): void {
  menuStack.push(menu);
  menuSelection = 0;
  renderMenu();
}

function popMenu(): void {
  menuStack.pop();
  menuSelection = 0;
  renderMenu();
}

function renderMenu(): void {
  const area = el('calc-func');
  if (!area) return;
  area.textContent = '';
  const menu = menuStack[menuStack.length - 1];
  if (!menu) {
    area.hidden = true;
    return;
  }
  area.hidden = false;
  const title = document.createElement('div');
  title.textContent = menu.title;
  title.style.cssText = 'font-weight:600;margin-bottom:4px;';
  area.appendChild(title);
  menu.items.forEach((item, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = `${i + 1}. ${item.label}`;
    btn.classList.toggle('active', i === menuSelection);
    btn.addEventListener('click', () => {
      menuSelection = i;
      renderMenu();
      item.action();
    });
    area.appendChild(btn);
  });
}

function selectMenuIndex(i: number): void {
  const menu = menuStack[menuStack.length - 1];
  if (!menu) return;
  menuSelection = Math.min(menu.items.length - 1, Math.max(0, i));
  renderMenu();
}

function confirmMenu(): void {
  const menu = menuStack[menuStack.length - 1];
  if (!menu) return;
  menu.items[menuSelection]?.action();
}

function openFuncMenu(): void {
  if (menuStack.length > 0) { popMenu(); return; }
  if (mode === 'statistic') {
    pushMenu({
      title: 'Statistic',
      items: [
        { label: 'Value', action: () => pushMenu(dimensionMenu()) },
        { label: 'Distribution', action: () => showNote('Distribution reserved — see issue #12.') },
      ],
    });
    return;
  }
  pushMenu({
    title: 'Functions',
    items: [
      { label: 'Ans (last result)', action: () => { if (ans !== undefined) { const input = exprInput(); if (input) { input.value = fmt(ans); liveResult(); } } } },
      { label: 'Memory (data table)', action: () => { showTablePanel(true); showNote(`memory: ${tableRows.length} entries`); } },
      { label: 'Variables', action: () => showNote([...vars.keys()].length ? `vars: ${[...vars.keys()].join(', ')}` : 'no variables stored') },
    ],
  });
}

function dimensionMenu(): Menu {
  return {
    title: 'Data dimension',
    items: [
      { label: '1-D — x (freq)', action: () => setTableDim(1) },
      { label: '2-D — x (freq); y (freq)', action: () => setTableDim(2) },
      { label: '3-D — x (freq); y (freq); z (freq)', action: () => setTableDim(3) },
    ],
  };
}

function setTableDim(dim: TableDim): void {
  tableDim = dim;
  popMenu();
  showTablePanel(true);
  showNote(`statistic table: ${dim}-D (edit rows below)`);
}

function showNote(text: string): void {
  const resultLine = el('calc-line-result');
  if (resultLine) resultLine.textContent = text;
}

// --- statistic data table ------------------------------------------------------
function showTablePanel(visible: boolean): void {
  const panel = el('calc-table');
  if (panel) panel.hidden = !visible;
  if (visible) renderTable();
}

function addTableRow(): void {
  tableRows.push({ id: nextRowId++, values: new Array(tableDim).fill(0), freq: 1 });
  renderTable();
}

function renderTable(): void {
  const panel = el('calc-table');
  if (!panel || panel.hidden) return;
  panel.textContent = '';
  const dims = ['x', 'y', 'z'] as const;

  for (const row of tableRows) {
    const rowEl = document.createElement('div');
    rowEl.style.cssText = 'display:flex;gap:4px;align-items:center;';
    const idEl = document.createElement('span');
    idEl.textContent = `#${row.id}`;
    idEl.style.cssText = 'min-width:26px;color:#7fd4a8;font:11px ui-monospace,monospace;';
    rowEl.appendChild(idEl);
    for (let d = 0; d < tableDim; d++) {
      const input = document.createElement('input');
      input.type = 'number';
      input.step = 'any';
      input.value = String(row.values[d] ?? 0);
      input.style.width = '52px';
      input.addEventListener('input', () => {
        row.values[d] = Number(input.value);
        renderStatsLine();
      });
      rowEl.appendChild(input);
      if (d < tableDim - 1) {
        const sep = document.createElement('span');
        sep.textContent = ';';
        sep.style.color = '#9fb0c0';
        rowEl.appendChild(sep);
      }
    }
    const freqInput = document.createElement('input');
    freqInput.type = 'number';
    freqInput.min = '1';
    freqInput.step = '1';
    freqInput.value = String(row.freq);
    freqInput.style.width = '40px';
    freqInput.title = 'freq';
    freqInput.addEventListener('input', () => {
      row.freq = Math.max(1, Math.round(Number(freqInput.value)));
      renderStatsLine();
    });
    rowEl.appendChild(freqInput);
    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = '✕';
    del.addEventListener('click', () => {
      tableRows = tableRows.filter((r) => r.id !== row.id);
      renderTable();
    });
    rowEl.appendChild(del);
    panel.appendChild(rowEl);
  }

  const add = document.createElement('button');
  add.type = 'button';
  add.textContent = '+ Add row';
  add.addEventListener('click', addTableRow);
  panel.appendChild(add);

  const hint = document.createElement('p');
  hint.textContent = `${dims.slice(0, tableDim).join(' (freq); ')} (freq) — values × freq are the weighted data.`;
  panel.appendChild(hint);

  renderStatsLine();
}

/** Weighted per-column stats: n, x̄, σ (population), s (sample). */
function renderStatsLine(): void {
  const panel = el('calc-table');
  if (!panel || panel.hidden) return;
  let line = panel.querySelector<HTMLElement>('.calc-stats');
  if (!line) {
    line = document.createElement('div');
    line.className = 'calc-stats';
    line.style.cssText = 'margin-top:6px;color:#7fd4a8;font:11px ui-monospace,monospace;';
    panel.appendChild(line);
  }
  const names = ['x', 'y', 'z'];
  const parts: string[] = [];
  for (let d = 0; d < tableDim; d++) {
    const expanded: number[] = [];
    for (const row of tableRows) {
      const v = row.values[d] ?? 0;
      for (let f = 0; f < Math.max(1, Math.round(row.freq)); f++) expanded.push(v);
    }
    if (expanded.length === 0) continue;
    const n = expanded.length;
    const mean = expanded.reduce((a, b) => a + b, 0) / n;
    const sigma = Math.sqrt(expanded.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
    const s = n > 1 ? Math.sqrt(expanded.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
    parts.push(`${names[d]}: n=${n} x̄=${mean.toFixed(4)} σ=${sigma.toFixed(4)} s=${s.toFixed(4)}`);
  }
  line.textContent = parts.length ? parts.join(' · ') : 'no data yet';
}

// --- buttons --------------------------------------------------------------------
const BUTTONS: string[] = [
  '7', '8', '9', '/', 'sin(',
  '4', '5', '6', '*', 'cos(',
  '1', '2', '3', '-', 'tan(',
  '0', '.', '+', '=', '^',
  '(', ')', '{', '}', 'sqrt(',
  ',', '!', '%', 'i', 'pi',
  'Ans', 'e', 'ln(', 'log(', 'abs(',
  'and', 'or', 'not', 'xor', '⌫',
  'C', '←', '→', 'copy', 'paste',
  'FUNC', 'memory', 'vars', 'mean(', 'sstd(',
];

export function initCalc(): void {
  const modes = el('calc-modes');
  if (modes) {
    for (const [m, label] of MODES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.classList.toggle('active', m === mode);
      btn.addEventListener('click', () => {
        mode = m;
        modes.querySelectorAll('button').forEach((b, i) => b.classList.toggle('active', i === MODES.findIndex(([mm]) => mm === m)));
        setModeLine();
        liveResult();
      });
      modes.appendChild(btn);
    }
  }

  const grid = el('calc-buttons');
  if (grid) {
    for (const label of BUTTONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.addEventListener('click', () => {
        const input = exprInput();
        if (!input) return;
        if (label === '=') { evaluateCurrent(); return; }
        if (label === 'FUNC') { openFuncMenu(); return; }
        if (label === 'Ans') { if (ans !== undefined) insertAtCursor(fmt(ans)); else showNote('Ans is empty'); return; }
        if (label === 'memory') { showTablePanel(true); showNote(`memory: ${tableRows.length} entries`); return; }
        if (label === 'vars') { showNote([...vars.keys()].length ? `vars: ${[...vars.keys()].join(', ')}` : 'no variables stored'); return; }
        if (label === '⌫') {
          const start = input.selectionStart ?? input.value.length;
          const end = input.selectionEnd ?? input.value.length;
          if (start === end && start > 0) {
            input.value = input.value.slice(0, start - 1) + input.value.slice(end);
            input.selectionStart = input.selectionEnd = start - 1;
          } else {
            input.value = input.value.slice(0, start) + input.value.slice(end);
            input.selectionStart = input.selectionEnd = start;
          }
          input.focus();
          liveResult();
          return;
        }
        if (label === 'C') { input.value = ''; liveResult(); input.focus(); return; }
        if (label === '←') { input.selectionStart = input.selectionEnd = Math.max(0, (input.selectionStart ?? 0) - 1); input.focus(); return; }
        if (label === '→') { input.selectionStart = input.selectionEnd = Math.min(input.value.length, (input.selectionEnd ?? 0) + 1); input.focus(); return; }
        if (label === 'copy') { void navigator.clipboard?.writeText(input.value).catch(() => undefined); return; }
        if (label === 'paste') {
          void navigator.clipboard?.readText().then((t) => insertAtCursor(t)).catch(() => undefined);
          return;
        }
        insertAtCursor(label);
      });
      grid.appendChild(btn);
    }
  }

  const close = el('calc-close');
  if (close) close.addEventListener('click', closeCalc);

  // Draggable window: drag by the header (buttons excluded).
  const win = el('calc-window');
  const head = el('calc-head');
  if (win && head) {
    let drag: { dx: number; dy: number } | null = null;
    head.addEventListener('pointerdown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('button')) return;
      drag = { dx: e.clientX - win.offsetLeft, dy: e.clientY - win.offsetTop };
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', (e) => {
      if (!drag) return;
      win.style.left = `${e.clientX - drag.dx}px`;
      win.style.top = `${e.clientY - drag.dy}px`;
      win.style.transform = 'none';
    });
    const release = (): void => { drag = null; };
    head.addEventListener('pointerup', release);
    head.addEventListener('pointercancel', release);
  }

  const input = exprInput();
  if (input) {
    input.addEventListener('input', liveResult);
    input.addEventListener('keydown', (e) => {
      // Keep game/menu listeners from reacting to typing.
      if (['Escape', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.stopPropagation();
      if (menuStack.length > 0) {
        if (e.key === 'Escape') { e.preventDefault(); popMenu(); return; }
        if (e.key === 'Enter') { e.preventDefault(); confirmMenu(); return; }
        const digit = /^[1-9]$/.exec(e.key);
        if (digit) { e.preventDefault(); selectMenuIndex(Number(digit[0]) - 1); return; }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        evaluateCurrent();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeCalc();
      } else if (e.key === 'ArrowUp' && history.length > 0) {
        e.preventDefault();
        historyIndex = Math.max(0, historyIndex - 1);
        input.value = history[historyIndex] ?? '';
        liveResult();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (historyIndex < history.length - 1) {
          historyIndex += 1;
          input.value = history[historyIndex] ?? '';
        } else {
          historyIndex = history.length;
          input.value = '';
        }
        liveResult();
      }
    });
  }
}
