import { describe, expect, it } from 'vitest';
import {
  parseText,
  previewMode,
  resolveTarget,
  splitArgs,
  tokenAt,
} from './parse.ts';

describe('parseText', () => {
  it('treats plain text as chat', () => {
    expect(parseText('hello world')).toEqual({ kind: 'chat', body: 'hello world' });
    expect(parseText('  hi  ')).toEqual({ kind: 'chat', body: 'hi' });
    expect(parseText('a #hash mid-text is chat')).toEqual({ kind: 'chat', body: 'a #hash mid-text is chat' });
  });

  it('parses # commands with args', () => {
    expect(parseText('#help')).toEqual({ kind: 'command', name: 'help', args: [], raw: 'help' });
    expect(parseText('#set view.invertX true')).toEqual({
      kind: 'command',
      name: 'set',
      args: ['view.invertX', 'true'],
      raw: 'set view.invertX true',
    });
    expect(parseText('  #ECHO hi')).toEqual({ kind: 'command', name: 'echo', args: ['hi'], raw: 'ECHO hi' });
  });

  it('rejects bare/invalid command lines', () => {
    expect(parseText('#')).toEqual({ kind: 'error', message: 'usage: #command … (try #help)' });
    expect(parseText('   #   ')).toEqual({ kind: 'error', message: 'usage: #command … (try #help)' });
  });

  it('parses @ targets', () => {
    expect(parseText('@all hello')).toEqual({ kind: 'target', target: 'all', payload: 'hello' });
    expect(parseText('@2 hi there')).toEqual({ kind: 'target', target: '2', payload: 'hi there' });
    expect(parseText('@Public shout')).toEqual({ kind: 'target', target: 'public', payload: 'shout' });
    expect(parseText('@2 !ping')).toEqual({ kind: 'target', target: '2', payload: '!ping' });
  });

  it('rejects malformed targets', () => {
    expect(parseText('@')).toEqual({ kind: 'error', message: expect.stringContaining('usage') });
    expect(parseText('@2')).toEqual({ kind: 'error', message: expect.stringContaining('missing message') });
    expect(parseText('@2   ')).toEqual({ kind: 'error', message: expect.stringContaining('missing message') });
  });

  it('rejects empty input', () => {
    expect(parseText('')).toEqual({ kind: 'error', message: 'empty input' });
    expect(parseText('   ')).toEqual({ kind: 'error', message: 'empty input' });
  });
});

describe('resolveTarget', () => {
  it('maps all/public to a broadcast', () => {
    expect(resolveTarget('all')).toEqual({ to: 'all' });
    expect(resolveTarget('public')).toEqual({ to: 'all' });
  });

  it('maps player slots, rejects out-of-range and unknown targets', () => {
    expect(resolveTarget('0')).toEqual({ to: 0 });
    expect(resolveTarget('9')).toEqual({ to: 9 });
    expect(resolveTarget('10')).toEqual({ error: expect.stringContaining('out of range') });
    expect(resolveTarget('me')).toEqual({ error: expect.stringContaining('unknown target') });
    expect(resolveTarget('group:alpha')).toEqual({ error: expect.stringContaining('future feature') });
  });
});

describe('previewMode', () => {
  it('shows the chat destination, CLI and target modes', () => {
    expect(previewMode('hello', 'Public')).toEqual({ kind: 'chat', dest: 'Public' });
    expect(previewMode('#heal', 'Public')).toEqual({ kind: 'command', command: 'heal' });
    expect(previewMode('#set', 'Public')).toEqual({ kind: 'command', command: 'set' });
    expect(previewMode('@all hi', 'Public')).toEqual({ kind: 'target', target: 'all' });
    expect(previewMode('@2 !ping', 'Public')).toEqual({ kind: 'event', target: '2' });
    expect(previewMode('@', 'Public')).toEqual({ kind: 'target' });
  });
});

describe('splitArgs + tokenAt', () => {
  it('splits on runs of whitespace', () => {
    expect(splitArgs('a  b\t c')).toEqual(['a', 'b', 'c']);
    expect(splitArgs('   ')).toEqual([]);
  });

  it('locates the token under the caret', () => {
    expect(tokenAt('abc', 1)).toEqual({ token: 'abc', start: 0, end: 3, index: 0 });
    expect(tokenAt('abc def', 5)).toEqual({ token: 'def', start: 4, end: 7, index: 1 });
    expect(tokenAt('abc def', 7)).toEqual({ token: 'def', start: 4, end: 7, index: 1 });
    expect(tokenAt('abc ', 4)).toEqual({ token: '', start: 4, end: 4, index: 1 });
  });
});
