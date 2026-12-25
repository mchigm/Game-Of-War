import { describe, expect, it } from 'vitest';
import { completeInput, type CompletionContext, type CompletionItem } from './autocomplete.ts';

const commands: CompletionItem[] = [
  { text: 'help', hint: 'list commands' },
  { text: 'heal', hint: 'set hp' },
  { text: 'give', hint: 'give item' },
  { text: 'set', hint: 'set setting' },
];

function ctx(overrides: Partial<CompletionContext> = {}): CompletionContext {
  return {
    commandNames: () => commands,
    completeArg: () => [],
    targets: (prefix) => targetHints(prefix),
    events: (prefix) => (prefix.startsWith('pi') ? [{ text: 'ping' }] : []),
    ...overrides,
  };
}

function itemCompletion(prefix: string): CompletionItem[] {
  return [{ text: 'bandage', hint: 'heals' }, { text: 'rifle' }].filter((i) => i.text.startsWith(prefix));
}

function keys(prefix: string): CompletionItem[] {
  return ['view.invertX', 'view.sensitivity.overall', 'debug.showCollision']
    .filter((k) => k.startsWith(prefix))
    .map((text) => ({ text }));
}

function bools(prefix: string): CompletionItem[] {
  return ['true', 'false'].filter((b) => b.startsWith(prefix)).map((text) => ({ text }));
}

function targetHints(prefix: string): CompletionItem[] {
  return [
    { text: 'all', hint: 'public chat' },
    { text: '0', hint: 'you' },
    { text: '2', hint: 'peer' },
    { text: 'group:', hint: 'reserved' },
  ].filter((i) => i.text.startsWith(prefix));
}

describe('completeInput', () => {
  it('completes # command names', () => {
    expect(completeInput('#he', 3, ctx())).toEqual({
      items: [commands[0], commands[1]],
      start: 1,
      end: 3,
    });
    expect(completeInput('#g', 2, ctx())?.items.map((i) => i.text)).toEqual(['give']);
  });

  it('completes command arguments', () => {
    const c = ctx({
      completeArg: (name, argIndex, prefix) => {
        if (name === 'give' && argIndex === 0) return itemCompletion(prefix);
        return [];
      },
    });
    expect(completeInput('#give b', 7, c)?.items.map((i) => i.text)).toEqual(['bandage']);
    expect(completeInput('#give ba', 8, c)).toEqual({
      items: [{ text: 'bandage', hint: 'heals' }],
      start: 6,
      end: 8,
    });
  });

  it('completes #set keys then boolean values', () => {
    const c = ctx({
      completeArg: (name, argIndex, prefix, args) => {
        if (name === 'set' && argIndex === 0) return keys(prefix);
        if (name === 'set' && argIndex === 1 && args[0] === 'view.invertX') return bools(prefix);
        return [];
      },
    });
    expect(completeInput('#set view.', 9, c)?.items.map((i) => i.text)).toEqual([
      'view.invertX',
      'view.sensitivity.overall',
    ]);
    expect(completeInput('#set view.invertX t', 20, c)?.items.map((i) => i.text)).toEqual(['true']);
  });

  it('completes @ targets from the live roster', () => {
    expect(completeInput('@', 1, ctx())?.items.map((i) => i.text)).toEqual(['all', '0', '2', 'group:']);
    expect(completeInput('@2', 2, ctx())?.items.map((i) => i.text)).toEqual(['2']);
    expect(completeInput('@gr', 3, ctx())?.items.map((i) => i.text)).toEqual(['group:']);
  });

  it('completes ! events after a target', () => {
    expect(completeInput('@all !pi', 8, ctx())?.items.map((i) => i.text)).toEqual(['ping']);
    expect(completeInput('@all !', 6, ctx())).toBeNull(); // empty prefix → no event suggestions yet
  });

  it('returns null for plain chat and unknown tokens', () => {
    expect(completeInput('hello', 5, ctx())).toBeNull();
    expect(completeInput('#zzz', 4, ctx())).toBeNull();
    expect(completeInput('@9', 2, ctx())).toBeNull();
    expect(completeInput('', 0, ctx())).toBeNull();
    expect(completeInput('#give x', 8, ctx())).toBeNull();
  });

  it('replaces only the typed token (mid-line edits)', () => {
    const c = ctx({
      completeArg: (name, argIndex, prefix) => {
        if (name === 'give' && argIndex === 0) return itemCompletion(prefix);
        return [];
      },
    });
    const result = completeInput('#give b|', 7, c);
    expect(result?.start).toBe(6);
    expect(result?.end).toBe(7);
  });
});
