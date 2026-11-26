import { describe, expect, it } from 'vitest';
import { agrees, evaluate } from '@/lib/expr';
import { formatLike } from '@/lib/engine/stages';

describe('evaluate', () => {
  it('does the CVS arithmetic', () => {
    expect(evaluate('rate * pay', { rate: 0.2, pay: 39240 })).toBeCloseTo(7848);
    expect(evaluate('(v25 / s25) / (v24 / s24) - 1', { v25: 1808.8, s25: 9000, v24: 1715.5, s24: 9156 })).toBeCloseTo(0.0731, 3);
    expect(evaluate('staff × cut × cost', { staff: 90000, cut: 0.01, cost: 7848 })).toBeCloseTo(7063200);
  });
  it('respects precedence, unary minus and parentheses', () => {
    expect(evaluate('2 + 3 * 4', {})).toBe(14);
    expect(evaluate('-(2 + 3) * 4', {})).toBe(-20);
    expect(evaluate('10 ÷ 4 − 1', {})).toBe(1.5);
  });
  it('refuses anything that is not arithmetic', () => {
    expect(() => evaluate('process.exit()', {})).toThrow();
    expect(() => evaluate('a', {})).toThrow(/Unknown input/);
    expect(() => evaluate('1 / 0', {})).toThrow(/zero/);
    expect(() => evaluate('constructor', {})).toThrow(/Unknown input/);
    expect(() => evaluate('2 3', {})).toThrow();
  });
  it('compares with a tolerance', () => {
    expect(agrees(7848, 7850)).toBe(true);
    expect(agrees(7848, 8000)).toBe(false);
  });
});

describe('formatLike', () => {
  it('formats a re-run result the way Claude formatted it', () => {
    expect(formatLike(7063200, '$7.1M')).toBe('$7.1M');
    expect(formatLike(7848, '$7,848')).toBe('$7,848');
    expect(formatLike(0.0731, '+7.3%')).toBe('+7.3%');
    expect(formatLike(27917.4, '$27,900')).toBe('$27,917');
  });
});
