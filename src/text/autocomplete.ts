/**
 * Pure autocomplete for the Text window: `#` commands + arguments, `@` targets,
 * `!` events, and `#set/#get` setting keys/values.
 *
 * The completion context is supplied by the caller (command registry, settings
 * registry, live peer roster), so this module stays pure and node-testable.
 */

export interface CompletionItem {
  /** Replacement text (command/target/key/value/event name). */
  text: string;
  /** One-line hint shown right of the item. */
  hint?: string;
}

export interface CompletionContext {
  /** Command names available to `#…`. */
  commandNames(): CompletionItem[];
  /** Argument completions for a command at arg index `argIndex` (0-based); `args` = tokens typed so far. */
  completeArg(name: string, argIndex: number, prefix: string, args: string[]): CompletionItem[];
  /** `@` targets: e.g. `all`, player slots, reserved `group:`. */
  targets(prefix: string): CompletionItem[];
  /** `!` event names after a target (empty while the catalogue is future work). */
  events(prefix: string): CompletionItem[];
}

export interface Completion {
  items: CompletionItem[];
  /** Replace the input range [start, end) with the selected item text. */
  start: number;
  end: number;
}

const matches = (items: CompletionItem[], prefix: string): CompletionItem[] =>
  items.filter((i) => i.text.startsWith(prefix));

/** Complete the current token under the caret; null when there is nothing to complete. */
export function completeInput(
  raw: string,
  caret: number,
  ctx: CompletionContext,
): Completion | null {
  const trimmed = raw.trimStart();
  if (trimmed.length === 0) return null;
  const lead = raw.length - trimmed.length;
  const clamped = Math.max(lead, Math.min(raw.length, caret));

  if (trimmed.startsWith('#')) {
    const tokens = splitKeeping(trimmed.slice(1));
    const info = tokenUnder(tokens, clamped, lead + 1); // positions past the '#'
    if (info.index === 0) {
      const prefix = raw.slice(info.start, clamped);
      const items = matches(ctx.commandNames(), prefix);
      if (items.length === 0) return null;
      return { items, start: info.start, end: clamped };
    }
    const name = (tokens[0] ?? '').toLowerCase();
    const argIndex = info.index - 1;
    const prefix = raw.slice(info.start, clamped);
    const items = matches(ctx.completeArg(name, argIndex, prefix, tokens.slice(1)), prefix);
    if (items.length === 0) return null;
    return { items, start: info.start, end: clamped };
  }

  if (trimmed.startsWith('@')) {
    const body = trimmed.slice(1);
    const tokens = splitKeeping(body);
    const info = tokenUnder(tokens, clamped, lead + 1);
    if (info.index === 0) {
      const prefix = raw.slice(info.start, clamped);
      const items = matches(ctx.targets(prefix), prefix);
      if (items.length === 0) return null;
      return { items, start: info.start, end: clamped };
    }
    // After the target token: `!event…` completion inside the payload.
    const firstToken = tokens[0] ?? '';
    const afterTarget = raw.indexOf(firstToken, lead + 1) + firstToken.length;
    const payload = raw.slice(afterTarget).trimStart();
    if (payload.startsWith('!')) {
      const bangPos = afterTarget + (raw.slice(afterTarget).indexOf('!'));
      if (clamped >= bangPos) {
        const prefix = raw.slice(bangPos + 1, clamped);
        const items = matches(ctx.events(prefix), prefix);
        if (items.length === 0) return null;
        return { items, start: bangPos + 1, end: clamped };
      }
    }
    return null;
  }

  return null; // plain chat — no suggestions
}

interface TokenRange {
  start: number;
  index: number;
}

/** Position (start of token) + token index under the caret, absolute within `raw`. */
function tokenUnder(tokens: string[], caret: number, firstTokenStart: number): TokenRange {
  let pos = firstTokenStart;
  let lastStart = firstTokenStart;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!;
    lastStart = pos;
    const end = pos + token.length;
    if (caret >= pos && caret <= end) {
      return { start: pos, index };
    }
    pos = end + 1; // one whitespace
  }
  // Caret exactly at the end of the last token still edits that token.
  if (tokens.length > 0 && caret === pos - 1) {
    return { start: lastStart, index: tokens.length - 1 };
  }
  // Caret past everything (trailing whitespace) → complete a fresh token.
  return { start: Math.max(firstTokenStart, caret), index: tokens.length };
}

function splitKeeping(text: string): string[] {
  return text.split(/\s+/).filter((t) => t.length > 0);
}
