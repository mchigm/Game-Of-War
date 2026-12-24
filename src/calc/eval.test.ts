import { describe, expect, it } from 'vitest';
import { evaluate, evaluateInput, evaluateWithContext, formatValue, preprocess } from './eval.ts';

const n = (v: unknown): number => (typeof v === 'number' ? v : NaN);

describe('calculator evaluator', () => {
  it('arithmetic with precedence and scientific notation', () => {
    expect(evaluate('2 + 3 * 4')).toBe(14);
    expect(evaluate('(2 + 3) * 4')).toBe(20);
    expect(evaluate('2 ^ 3 ^ 2')).toBe(512); // right-associative
    expect(evaluate('1.5e-7 * 1e9')).toBeCloseTo(150, 6);
    expect(evaluate('10 % 3')).toBe(1);
    expect(evaluate('5!')).toBe(120);
  });

  it('complex numbers', () => {
    const v = evaluate('(2 + 3i) * (1 - i)') as { re: number; im: number };
    expect(v.re).toBeCloseTo(5, 9);
    expect(v.im).toBeCloseTo(1, 9);
    const s = evaluate('sqrt(-4)') as { re: number; im: number };
    expect(s.re).toBeCloseTo(0, 9);
    expect(s.im).toBeCloseTo(2, 9);
    expect(n(evaluate('abs(3 + 4i)'))).toBeCloseTo(5, 9);
    expect(n(evaluate('re(3 + 4i)'))).toBeCloseTo(3, 9);
  });

  it('lists and statistics', () => {
    expect(n(evaluate('mean({1, 2, 3, 4})'))).toBeCloseTo(2.5, 9);
    expect(n(evaluate('median({1, 2, 3, 4, 5})'))).toBe(3);
    expect(n(evaluate('sum({1, 2, 3})'))).toBe(6);
    expect(n(evaluate('length({1, 2, 3})'))).toBe(3);
    expect(n(evaluate('stddev({2, 4, 4, 4, 5, 5, 7, 9})'))).toBeCloseTo(2, 9);
  });

  it('logic and comparisons', () => {
    expect(evaluate('1 and 1')).toBe(1);
    expect(evaluate('1 and 0')).toBe(0);
    expect(evaluate('not 0')).toBe(1);
    expect(evaluate('1 xor 1')).toBe(0);
    expect(evaluate('2 < 3')).toBe(1);
    expect(evaluate('2 == 3')).toBe(0);
  });

  it('wolfram and LaTeX input', () => {
    expect(n(evaluateInput('Sqrt[16]'))).toBe(4);
    expect(n(evaluateInput('Sin[0]'))).toBe(0);
    expect(n(evaluateInput('\\frac{1}{2} + \\frac{1}{2}'))).toBe(1);
    expect(n(evaluateInput('\\sqrt{9}'))).toBe(3);
    expect(n(evaluateInput('\\pi'))).toBeCloseTo(Math.PI, 9);
    expect(n(evaluateInput('2 \\cdot 3'))).toBe(6);
    expect(preprocess('\\frac{1}{2}')).toBe('(1)/(2)');
  });

  it('formats values (scientific outside a human band)', () => {
    expect(formatValue(1234.5)).toBe('1234.5');
    expect(formatValue(1e-9)).toContain('e-9');
    expect(formatValue(1e9)).toContain('1e+9');
    expect(formatValue({ re: 2, im: -3 })).toBe('2 - 3i');
    expect(formatValue([1, 2])).toBe('{1, 2}');
  });

  it('throws friendly errors', () => {
    expect(() => evaluate('1 +')).toThrow();
    expect(() => evaluate('1 / 0')).toThrow('division by zero');
    expect(() => evaluate('bogus(1)')).toThrow('unknown');
  });

  it('supports Ans, variables a–Z, and user functions', () => {
    const ctx: { ans?: unknown; vars?: Map<string, unknown> } = {};
    const vars = new Map<string, unknown>();
    ctx.vars = vars as Map<string, unknown>;

    // Assignment stores the value; the variable is usable afterwards.
    expect(n(evaluateWithContext('x = 21', ctx as never).value)).toBe(21);
    expect(n(evaluateWithContext('x * 2', ctx as never).value)).toBe(42);
    // Case-sensitive names.
    expect(n(evaluateWithContext('X = 5', ctx as never).value)).toBe(5);
    expect(n(evaluateWithContext('X + x', ctx as never).value)).toBe(26);

    // Ans: previous result.
    ctx.ans = evaluateWithContext('6 * 7', ctx as never).value;
    expect(n(evaluateWithContext('Ans + 1', ctx as never).value)).toBe(43);

    // Function definition (lambda-style) and call.
    evaluateWithContext('f(z) = z^2 + 1', ctx as never);
    expect(n(evaluateWithContext('f(3)', ctx as never).value)).toBe(10);
  });

  it('computes population (stddev) and sample (sstd) standard deviation', () => {
    // Classic example {2,4,4,4,5,5,7,9}: mean 5, population σ = 2, sample s ≈ 2.138.
    expect(n(evaluate('stddev({2, 4, 4, 4, 5, 5, 7, 9})'))).toBeCloseTo(2, 9);
    expect(n(evaluate('sstd({2, 4, 4, 4, 5, 5, 7, 9})'))).toBeCloseTo(2.1380899, 5);
  });
});
