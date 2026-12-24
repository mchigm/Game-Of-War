/**
 * Scientific calculator UI — a modal window opened from the integrated menu
 * (Calculator function). 3-line display, arrow-key cursor control (native
 * input), number-key typing, graphical buttons, mode tabs, copy/paste.
 * The math core is `src/calc/eval.ts` (pure, tested).
 */

import { evaluateInput, formatValue } from './eval.ts';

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
  const win = el('calc');
  if (win) win.hidden = true;
}

function setModeLine(): void {
  const line = el('calc-line-mode');
  if (!line) return;
  const label = MODES.find(([m]) => m === mode)?.[1] ?? 'Standard';
  line.textContent = `${label} — Esc closes · ↑/↓ history`;
}

function evaluateCurrent(): void {
  const input = exprInput();
  const resultLine = el('calc-line-result');
  if (!input || !resultLine) return;
  if (RESERVED_MODES.has(mode)) {
    resultLine.textContent = `${MODES.find(([m]) => m === mode)?.[1]} mode reserved — see issue #12.`;
    return;
  }
  try {
    const v = evaluateInput(input.value);
    const text = formatValue(v);
    resultLine.textContent = `= ${text}`;
    history.push(input.value);
    if (history.length > 50) history.shift();
    historyIndex = history.length;
    input.value = text;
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
    resultLine.textContent = `= ${formatValue(evaluateInput(input.value))}`;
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

const BUTTONS: string[] = [
  '7', '8', '9', '/', 'sin',
  '4', '5', '6', '*', 'cos',
  '1', '2', '3', '-', 'tan',
  '0', '.', '+', '=', '^',
  '(', ')', '{', '}', 'sqrt(',
  ',', '!', '%', 'i', 'pi',
  'e', 'ln(', 'log(', 'abs(', 'exp(',
  'and', 'or', 'not', 'xor', '⌫',
  'C', '←', '→', 'copy', 'paste',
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
        if (label === 'copy') {
          void navigator.clipboard?.writeText(input.value).catch(() => undefined);
          return;
        }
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

  const input = exprInput();
  if (input) {
    input.addEventListener('input', liveResult);
    input.addEventListener('keydown', (e) => {
      // Keep game/menu listeners from reacting to typing (arrows switch IM
      // tabs otherwise), while leaving the native cursor movement intact.
      if (['Escape', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.stopPropagation();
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
