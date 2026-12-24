import { describe, expect, it } from 'vitest';
import { electHost } from './election.ts';

describe('electHost', () => {
  it('returns self when alone', () => {
    expect(electHost('abc', [])).toBe('abc');
  });

  it('picks the lexicographically smallest id', () => {
    expect(electHost('zzz', ['aaa', 'mmm'])).toBe('aaa');
    expect(electHost('aaa', ['zzz', 'mmm'])).toBe('aaa');
  });

  it('is deterministic and order-independent', () => {
    expect(electHost('mid', ['zzz', 'aaa'])).toBe(electHost('mid', ['aaa', 'zzz']));
  });
});
