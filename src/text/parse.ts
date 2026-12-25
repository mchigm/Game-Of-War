/**
 * Pure parsing for the Text window input.
 *
 * Modes (first non-space character decides):
 *  - `#…`  → command / CLI (never leaves as chat)
 *  - `@…`  → target mode: `@<target> <message>` or `@<target> !<event> …`
 *  - else  → chat, sent to the default destination (Text settings)
 *
 * No DOM, no timers — safe for the sim worker and node tests.
 */

export type ChatMessage = {
  kind: 'chat';
  /** Message body (trimmed). */
  body: string;
};

export type CommandLine = {
  kind: 'command';
  /** Command name (first token after `#`, lowercased). */
  name: string;
  /** Remaining argument tokens, split on spaces (empty when none). */
  args: string[];
  raw: string;
};

export type TargetLine = {
  kind: 'target';
  /** Raw target token (e.g. `all`, `public`, `2`, `group:alpha`). */
  target: string;
  /** Everything after the target token (may start with `!` for events). */
  payload: string;
};

export type ParseError = {
  kind: 'error';
  message: string;
};

export type ParsedText = ChatMessage | CommandLine | TargetLine | ParseError;

/** Resolution of a `@<target>` token. */
export type TargetResolution = { to: 'all' | number } | { error: string };

/** Resolve a target token: all/public → broadcast, digits → player slot, group → reserved. */
export function resolveTarget(target: string): TargetResolution {
  if (target === 'all' || target === 'public') return { to: 'all' };
  if (/^\d+$/.test(target)) {
    const n = Number(target);
    if (n >= 0 && n <= 9) return { to: n };
    return { error: `player ${target} out of range (0–9)` };
  }
  if (target.startsWith('group')) return { error: 'groups are a future feature' };
  return { error: `unknown target "${target}" — use all / public / 0–9 (group: reserved)` };
}

/** Split on runs of whitespace; drops empty tokens. */
export function splitArgs(text: string): string[] {
  return text.split(/\s+/).filter((t) => t.length > 0);
}

/** Find the token (and its [start, end] range) under the caret. */
export function tokenAt(text: string, caret: number): { token: string; start: number; end: number; index: number } {
  const clamped = Math.max(0, Math.min(text.length, caret));
  let start = clamped;
  while (start > 0 && text[start - 1] !== ' ' && text[start - 1] !== '\t') start--;
  let end = clamped;
  while (end < text.length && text[end] !== ' ' && text[end] !== '\t') end++;
  // index = token position counting leading tokens that end before `start`
  let index = 0;
  let i = 0;
  while (i < start) {
    if (text[i] !== ' ' && text[i] !== '\t') {
      index++;
      while (i < start && text[i] !== ' ' && text[i] !== '\t') i++;
    } else {
      i++;
    }
  }
  return { token: text.slice(start, end), start, end, index };
}

/**
 * Parse one submitted line. Errors are returned as values (never thrown) so
 * the UI can show them inline and keep the input for the user to fix.
 */
export function parseText(raw: string): ParsedText {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { kind: 'error', message: 'empty input' };

  if (trimmed[0] === '#') {
    const rest = trimmed.slice(1).trim();
    if (rest.length === 0) return { kind: 'error', message: 'usage: #command … (try #help)' };
    const tokens = splitArgs(rest);
    return {
      kind: 'command',
      name: (tokens[0] ?? '').toLowerCase(),
      args: tokens.slice(1),
      raw: rest,
    };
  }

  if (trimmed[0] === '@') {
    const rest = trimmed.slice(1);
    const tokens = splitArgs(rest);
    if (tokens.length === 0) {
      return { kind: 'error', message: 'usage: @<target> <message> — targets: all, 0–9 (group: reserved)' };
    }
    const target = tokens[0]!.toLowerCase();
    const payloadStart = rest.indexOf(tokens[0]!);
    const payload = rest.slice(payloadStart + tokens[0]!.length).trim();
    if (payload.length === 0) {
      return { kind: 'error', message: `@${target}: missing message (usage: @${target} <message>)` };
    }
    return { kind: 'target', target, payload };
  }

  return { kind: 'chat', body: trimmed };
}

/** Preview for the input's mode chip + placeholder (cheap, for live UI). */
export type ModePreview =
  | { kind: 'chat'; dest: string }
  | { kind: 'command'; command?: string }
  | { kind: 'target'; target?: string }
  | { kind: 'event'; target?: string };

export function previewMode(raw: string, defaultDest: string): ModePreview {
  const trimmed = raw.trimStart();
  if (trimmed.startsWith('#')) {
    const name = splitArgs(trimmed.slice(1))[0];
    return { kind: 'command', command: name?.toLowerCase() };
  }
  if (trimmed.startsWith('@')) {
    const rest = trimmed.slice(1);
    const tokens = splitArgs(rest);
    const target = tokens[0]?.toLowerCase();
    if (target) {
      const after = rest.slice(rest.indexOf(tokens[0]!) + tokens[0]!.length).trimStart();
      if (after.startsWith('!')) {
        return { kind: 'event', target: target === 'all' || target === 'public' ? 'all' : target };
      }
      return { kind: 'target', target: target === 'all' || target === 'public' ? 'all' : target };
    }
    return { kind: 'target' };
  }
  return { kind: 'chat', dest: defaultDest };
}
