/**
 * Text window UI — draggable, non-modal, survives the IM closing. One window
 * for chat, the `#` CLI and `@` targets, with progressive autocomplete.
 *
 * DOM code lives here only; parsing/completion/commands are pure modules.
 * No DOM access at module scope, so importing this module is node-safe
 * (the IM registry imports `openText` for the Text function slot).
 */

import { parseText, previewMode, resolveTarget, type ParsedText } from './parse.ts';
import { completeInput, type Completion, type CompletionContext, type CompletionItem } from './autocomplete.ts';
import { runCommand, type CommandContext } from './commands.ts';
import { LogStore, type LogKind } from './log.ts';

export interface TextHost {
  /** Command execution context (log, roster, settings registry, mode). */
  ctx: CommandContext;
  /** Autocomplete context (commands, args, `@` targets, `!` events). */
  completion: CompletionContext;
  /** Default chat destination from Text settings. */
  chatDefaultDest(): { to: 'all' | number };
  /** Send chat (the host performs local echo + network delivery). */
  sendChat(to: 'all' | number, body: string): void;
  /** Optional hook for `@<target> !event` (events catalogue is future work). */
  event?(to: 'all' | number, target: string, event: string): void;
}

const el = (id: string): HTMLElement | null => document.getElementById(id);
const win = (): HTMLElement | null => el('text');
const inputEl = (): HTMLInputElement | null => el('text-input') as HTMLInputElement | null;
const logEl = (): HTMLElement | null => el('text-log');
const acEl = (): HTMLElement | null => el('text-ac');
const chipEl = (): HTMLElement | null => el('text-mode');

let host: TextHost | null = null;
let open = false;
let logStore = new LogStore(200);
let history: string[] = [];
let historyIndex = -1;
let completion: Completion | null = null;
let browsed = -1; // -1 = not browsed with arrows (Enter sends)

export function isTextOpen(): boolean {
  return open;
}

export function openText(): void {
  if (!host) return;
  open = true;
  const w = win();
  if (w) w.hidden = false;
  const input = inputEl();
  if (input) {
    input.focus();
    input.scrollIntoView({ block: 'nearest' });
  }
  updateChip();
}

export function closeText(): void {
  open = false;
  closeSuggestions();
  const w = win();
  if (w) w.hidden = true;
}

export function toggleText(): void {
  if (open) closeText();
  else openText();
}

/** Clear the log (used by the `#clear` command). */
export function clearTextLog(): void {
  logStore.clear();
  const log = logEl();
  if (log) log.textContent = '';
}

/** Append one line to the log (external callers: chat, system notices). */
export function logLine(kind: LogKind, text: string): void {
  logStore.append(kind, text);
  renderLine({ kind, text });
}

function renderLine(entry: { kind: LogKind; text: string }): void {
  const log = logEl();
  if (!log) return;
  const atBottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 8;
  const div = document.createElement('div');
  div.className = `t-line t-${entry.kind}`;
  div.textContent = entry.text;
  log.appendChild(div);
  while (log.childElementCount > 250) log.firstElementChild?.remove();
  if (atBottom) log.scrollTop = log.scrollHeight;
}

function pushHistory(raw: string): void {
  if (history[history.length - 1] === raw) return;
  history.push(raw);
  if (history.length > 100) history.shift();
  historyIndex = -1;
}

function recallHistory(dir: 1 | -1): void {
  const input = inputEl();
  if (!input) return;
  if (history.length === 0) return;
  if (historyIndex === -1) historyIndex = dir === -1 ? history.length - 1 : 0;
  else historyIndex = Math.max(0, Math.min(history.length - 1, historyIndex + dir));
  input.value = history[historyIndex] ?? '';
  input.setSelectionRange(input.value.length, input.value.length);
  updateChip();
}

function updateChip(): void {
  const input = inputEl();
  const chip = chipEl();
  if (!input || !chip || !host) return;
  const dest = host.chatDefaultDest().to === 'all' ? 'Public' : `Player ${host.chatDefaultDest().to}`;
  const preview = previewMode(input.value, dest);
  switch (preview.kind) {
    case 'chat':
      chip.textContent = `CHAT → ${preview.dest}`;
      input.placeholder = `Message (${preview.dest}) — # command · @ target`;
      break;
    case 'command':
      chip.textContent = 'CLI';
      input.placeholder = '#command … (try #help)';
      break;
    case 'target':
      chip.textContent = preview.target ? `→ ${preview.target}` : 'TARGET';
      input.placeholder = '@<target> <message> — all · 0–9 (group: reserved)';
      break;
    case 'event':
      chip.textContent = preview.target ? `EVENT → ${preview.target}` : 'EVENT';
      input.placeholder = '!event … (catalogue is a future feature)';
      break;
  }
}

function refreshSuggestions(): void {
  const input = inputEl();
  if (!input || !host) return;
  browsed = -1;
  const caret = input.selectionStart ?? input.value.length;
  completion = completeInput(input.value, caret, host.completion);
  renderSuggestions();
}

function closeSuggestions(): void {
  completion = null;
  browsed = -1;
  const ac = acEl();
  if (ac) {
    ac.hidden = true;
    ac.textContent = '';
  }
}

function renderSuggestions(): void {
  const ac = acEl();
  if (!ac) return;
  ac.textContent = '';
  if (!completion || completion.items.length === 0) {
    ac.hidden = true;
    return;
  }
  ac.hidden = false;
  completion.items.slice(0, 8).forEach((item, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 't-ac';
    if (i === browsed) btn.classList.add('active');
    const label = document.createElement('span');
    label.textContent = item.text;
    btn.appendChild(label);
    if (item.hint) {
      const hint = document.createElement('span');
      hint.className = 't-hint';
      hint.textContent = item.hint;
      btn.appendChild(hint);
    }
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      applySuggestion(item);
    });
    ac.appendChild(btn);
  });
}

function currentSuggestion(): CompletionItem | null {
  if (!completion || completion.items.length === 0) return null;
  const index = browsed >= 0 ? browsed : 0;
  return completion.items[Math.min(index, completion.items.length - 1)] ?? null;
}

function applySuggestion(item: CompletionItem): void {
  const input = inputEl();
  if (!input || !completion) return;
  input.value =
    input.value.slice(0, completion.start) + item.text + input.value.slice(completion.end);
  const caret = completion.start + item.text.length;
  input.setSelectionRange(caret, caret);
  input.focus();
  refreshSuggestions();
}

function submit(raw: string): void {
  if (!host) return;
  const parsed = parseText(raw);
  switch (parsed.kind) {
    case 'chat':
      host.sendChat(host.chatDefaultDest().to, parsed.body);
      break;
    case 'command': {
      logLine('out', `#${parsed.raw}`);
      runCommand(parsed.raw, host.ctx);
      break;
    }
    case 'target':
      handleTarget(parsed);
      break;
    case 'error':
      logLine('err', parsed.message);
      break;
  }
  pushHistory(raw);
  const input = inputEl();
  if (input) input.value = '';
  updateChip();
  closeSuggestions();
}

function handleTarget(parsed: Extract<ParsedText, { kind: 'target' }>): void {
  if (!host) return;
  const resolved = resolveTarget(parsed.target);
  if ('error' in resolved) {
    logLine('err', resolved.error);
    return;
  }
  if (parsed.payload.startsWith('!')) {
    const eventName = parsed.payload.slice(1).trim();
    logLine('sys', `!${eventName} → ${parsed.target}: special events are a future feature`);
    host.event?.(resolved.to, parsed.target, eventName);
    return;
  }
  host.sendChat(resolved.to, parsed.payload);
}

/** Wire the window up. Call once after the DOM exists. */
export function initText(textHost: TextHost): void {
  host = textHost;
  const input = inputEl();
  if (!input) return;

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (completion && browsed >= 0) {
        const item = currentSuggestion();
        if (item) {
          applySuggestion(item);
          return;
        }
      }
      submit(input.value);
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      if (!completion) {
        refreshSuggestions();
        if (!completion) return;
      }
      const item = currentSuggestion();
      if (item) applySuggestion(item);
      return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if (completion) {
        e.preventDefault();
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        browsed = (browsed + delta + completion.items.length) % completion.items.length;
        renderSuggestions();
      } else {
        e.preventDefault();
        recallHistory(e.key === 'ArrowUp' ? -1 : 1);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (completion) closeSuggestions();
      else closeText();
      return;
    }
  });

  input.addEventListener('input', () => {
    updateChip();
    refreshSuggestions();
  });
  input.addEventListener('focus', () => updateChip());
  input.addEventListener('blur', () => closeSuggestions());

  const closeBtn = el('text-close');
  if (closeBtn) closeBtn.addEventListener('click', closeText);

  // Drag the window by its header (the *window*, not the outer #text wrapper).
  const head = el('text-head');
  const windowEl = el('text-window');
  if (head && windowEl) {
    let dragging = false;
    let offsetX = 0;
    let offsetY = 0;
    head.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest('#text-close')) return; // let ✕ click through
      e.preventDefault();
      dragging = true;
      head.setPointerCapture(e.pointerId);
      const rect = windowEl.getBoundingClientRect();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
    });
    const move = (e: PointerEvent): void => {
      if (!dragging) return;
      windowEl.style.left = `${Math.max(4, e.clientX - offsetX)}px`;
      windowEl.style.top = `${Math.max(4, e.clientY - offsetY)}px`;
      windowEl.style.right = 'auto';
    };
    const release = (): void => {
      dragging = false;
    };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', release);
    head.addEventListener('pointercancel', release);
  }

  // Resize the window from its bottom-right handle.
  const resize = el('text-resize');
  if (resize && windowEl) {
    let resizing = false;
    let startW = 0;
    let startH = 0;
    let startX = 0;
    let startY = 0;
    resize.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      resizing = true;
      resize.setPointerCapture(e.pointerId);
      const rect = windowEl.getBoundingClientRect();
      startW = rect.width;
      startH = rect.height;
      startX = e.clientX;
      startY = e.clientY;
    });
    const onMove = (e: PointerEvent): void => {
      if (!resizing) return;
      windowEl.style.width = `${Math.max(240, startW + (e.clientX - startX))}px`;
      windowEl.style.height = `${Math.max(120, startH + (e.clientY - startY))}px`;
    };
    const stop = (): void => {
      resizing = false;
    };
    resize.addEventListener('pointermove', onMove);
    resize.addEventListener('pointerup', stop);
    resize.addEventListener('pointercancel', stop);
  }
}
