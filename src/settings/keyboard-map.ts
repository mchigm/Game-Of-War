/**
 * Keyboard map for Settings → Keybinds. Replaces the flat "action → key" list
 * with a visual keyboard: each physical key shows what it's bound to, hovering a
 * key reveals the full action name, and clicking a bound key lets you rebind it.
 *
 * The map pops up only on PC (fine pointer + hover). Touch devices keep the
 * simple action list. The real key caps are read from the Keyboard API
 * (`navigator.keyboard.getLayoutMap()`) so AZERTY/Dvorak/etc. layouts render
 * their actual legends; when unavailable we fall back to `KeyboardEvent.code`
 * labels. Note: the browser exposes only the *active* layout (there is no
 * standard "enumerate keyboards" API), so per-device selection isn't possible —
 * the map always reflects the currently attached/active layout.
 */

import { keyLabel, type Keybindings } from '../settings.ts';

/** Physical keyboard layout (rows of `KeyboardEvent.code`), QWERTY ANSI shape. */
export const KEYBOARD_ROWS: readonly (readonly string[])[] = [
  ['Escape', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'],
  ['Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal', 'Backspace'],
  ['Tab', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight', 'Backslash'],
  ['CapsLock', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote', 'Enter'],
  ['ShiftLeft', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash', 'ShiftRight'],
  ['ControlLeft', 'MetaLeft', 'AltLeft', 'Space', 'AltRight', 'ControlRight'],
];

export const ARROW_BLOCK: readonly (readonly string[])[] = [
  ['ArrowUp'],
  ['ArrowLeft', 'ArrowDown', 'ArrowRight'],
];

/** Keys drawn wider than a single cap. */
const WIDE_KEYS = new Set<string>([
  'Backspace', 'Tab', 'CapsLock', 'Enter', 'ShiftLeft', 'ShiftRight', 'Space',
]);

/** Human labels for each rebindable action. */
export const ACTION_LABELS: Record<keyof Keybindings, string> = {
  forward: 'Move forward',
  back: 'Move back',
  left: 'Strafe left',
  right: 'Strafe right',
  sprint: 'Sprint',
  lookUp: 'Look up',
  lookDown: 'Look down',
  lookLeft: 'Look left',
  lookRight: 'Look right',
  lean: 'Lean',
  camera: 'Camera toggle',
  itemDraw: 'Draw / holster item',
  itemCycle: 'Cycle item slot',
  itemSpecial: 'Use special item',
};

/** Reverse map: physical `code` → list of action ids bound to it. */
export function buildCodeToActions(bindings: Keybindings): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const [action, code] of Object.entries(bindings) as Array<[keyof Keybindings, string]>) {
    const list = map.get(code);
    if (list) list.push(action);
    else map.set(code, [action]);
  }
  return map;
}

/** PC vs touch detection (injectable for tests). */
export interface DeviceProbe {
  maxTouchPoints: number;
  pointerFine: boolean;
}

export function isTouchDevice(probe?: DeviceProbe): boolean {
  if (probe) return probe.maxTouchPoints > 0 && !probe.pointerFine;
  const maxTouchPoints = (navigator as Navigator).maxTouchPoints ?? 0;
  const fine = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
  return maxTouchPoints > 0 && !fine;
}

interface KeyboardApi {
  getLayoutMap(): Promise<Map<string, string>>;
}

/** Read the active physical layout (code → key cap), empty when unsupported. */
export async function loadLayoutMap(): Promise<Map<string, string>> {
  const kb = (navigator as unknown as { keyboard?: KeyboardApi }).keyboard;
  if (kb && typeof kb.getLayoutMap === 'function') {
    try {
      return await kb.getLayoutMap();
    } catch {
      // getLayoutMap requires a secure context + user gesture in some browsers.
    }
  }
  return new Map();
}

/**
 * Open the keyboard-map modal (appended to `document.body`). Hovering a key
 * shows a tooltip with its action; clicking a bound key starts a rebind (next
 * keydown becomes that action's new key). Returns `{ close }`.
 */
export async function openKeyboardMap(
  bindings: Keybindings,
  onChange: (next: Keybindings) => void,
): Promise<{ close(): void }> {
  const layout = await loadLayoutMap();

  const overlay = document.createElement('div');
  overlay.style.cssText =
    'position:fixed;inset:0;background:rgba(10,12,16,0.82);display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:9999;';

  const panel = document.createElement('div');
  panel.style.cssText =
    'background:#1a1e24;border:1px solid #4a5568;border-radius:8px;padding:16px;max-width:92vw;';

  const title = document.createElement('p');
  title.textContent = 'Keyboard map — hover a key to see its action, click to rebind';
  title.style.cssText = 'margin:0 0 8px;color:#dfe6ee;font:13px system-ui,sans-serif;';

  const deviceHint = document.createElement('p');
  deviceHint.textContent = layout.size > 0
    ? `Active layout detected (${layout.size} keys).`
    : 'Standard layout (the browser only exposes the active layout — per-device selection is not available).';
  deviceHint.style.cssText = 'margin:0 0 10px;color:#9fb0c0;font:11px system-ui,sans-serif;';

  const kb = document.createElement('div');
  kb.style.cssText = 'display:flex;flex-direction:column;gap:5px;align-items:center;';

  const tooltip = document.createElement('div');
  tooltip.style.cssText =
    'position:fixed;pointer-events:none;background:#0e1117;border:1px solid #4a5568;border-radius:4px;padding:4px 8px;color:#dfe6ee;font:12px system-ui,sans-serif;display:none;z-index:10000;';

  const status = document.createElement('p');
  status.style.cssText = 'margin:10px 0 0;color:#7fd4a8;font:12px system-ui,sans-serif;min-height:16px;';

  const codeToActions = buildCodeToActions(bindings);
  const cap = (code: string): string => layout.get(code) ?? keyLabel(code);
  const actionsOf = (code: string): string[] => codeToActions.get(code) ?? [];

  let rebindingCode: string | null = null;

  const renderKeys = (): void => {
    kb.textContent = '';
    const rows: readonly (readonly string[])[] = [...KEYBOARD_ROWS, ...ARROW_BLOCK];
    for (const row of rows) {
      const line = document.createElement('div');
      line.style.cssText = 'display:flex;gap:4px;';
      for (const code of row) {
        const key = document.createElement('div');
        const bound = actionsOf(code);
        const isRebinding = rebindingCode === code;
        const wide = WIDE_KEYS.has(code) ? '3' : '1';
        key.style.cssText =
          `display:flex;align-items:center;justify-content:center;min-width:${wide === '3' ? '54px' : '34px'};` +
          `height:34px;padding:0 6px;border:1px solid #4a5568;border-radius:4px;` +
          `background:${isRebinding ? '#3b4a5c' : bound.length > 0 ? '#2f4a3c' : '#242a33'};` +
          `color:${isRebinding ? '#fff' : bound.length > 0 ? '#7fd4a8' : '#cbd5e1'};` +
          'font:11px system-ui,sans-serif;cursor:default;user-select:none;';
        key.textContent = isRebinding ? '…' : cap(code);

        if (bound.length > 0) {
          key.title = bound.map((a) => ACTION_LABELS[a as keyof Keybindings]).join(', ');
          key.style.cursor = 'pointer';
          key.addEventListener('mouseenter', () => {
            tooltip.textContent = `${cap(code)} → ${bound.map((a) => ACTION_LABELS[a as keyof Keybindings]).join(' · ')}`;
            tooltip.style.display = 'block';
          });
          key.addEventListener('mouseleave', () => {
            tooltip.style.display = 'none';
          });
          key.addEventListener('mousemove', (e) => {
            tooltip.style.left = `${e.clientX + 12}px`;
            tooltip.style.top = `${e.clientY + 12}px`;
          });
          key.addEventListener('click', () => {
            rebindingCode = code;
            status.textContent = `Rebinding "${cap(code)}" (${ACTION_LABELS[bound[0]! as keyof Keybindings]}) — press a key, Esc cancels.`;
            renderKeys();
            const onKey = (e: KeyboardEvent): void => {
              e.preventDefault();
              e.stopImmediatePropagation();
              window.removeEventListener('keydown', onKey, true);
              if (e.code === 'Escape') {
                rebindingCode = null;
                status.textContent = 'Cancelled.';
                renderKeys();
                return;
              }
              // Rebind the first action currently on this physical key.
              const action = bound[0];
              if (action) {
                const next: Keybindings = { ...bindings, [action]: e.code };
                onChange(next);
                rebindingCode = null;
                status.textContent = `${ACTION_LABELS[action as keyof Keybindings]} → ${cap(e.code)}`;
                renderKeys();
              }
            };
            window.addEventListener('keydown', onKey, true);
          });
        }
        line.appendChild(key);
      }
      kb.appendChild(line);
    }
  };

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = 'Close';
  closeBtn.style.cssText =
    'margin-top:10px;font:12px system-ui,sans-serif;padding:4px 12px;border:1px solid #4a5568;border-radius:4px;background:#2d3748;color:#dfe6ee;cursor:pointer;';
  closeBtn.addEventListener('click', close);

  panel.append(title, deviceHint, kb, status, closeBtn);
  overlay.appendChild(panel);
  document.body.append(overlay, tooltip);

  renderKeys();

  const onEsc = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') close();
  };
  window.addEventListener('keydown', onEsc, true);
  const onBackdrop = (e: MouseEvent): void => {
    if (e.target === overlay) close();
  };
  overlay.addEventListener('mousedown', onBackdrop);

  function close(): void {
    window.removeEventListener('keydown', onEsc, true);
    overlay.removeEventListener('mousedown', onBackdrop);
    overlay.remove();
    tooltip.remove();
  }

  return { close };
}
