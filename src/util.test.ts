import { describe, expect, test } from 'bun:test';
import { clamp, formatBytes, formatNumber, niceTicks } from './util';

describe('clamp', () => {
  test('keeps values inside the range', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
    expect(clamp(3, 5, 5)).toBe(5);
  });
});

describe('formatNumber', () => {
  test('prints integers verbatim', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(-0)).toBe('0');
    expect(formatNumber(42)).toBe('42');
    expect(formatNumber(-7)).toBe('-7');
    expect(formatNumber(1_700_000_000)).toBe('1700000000');
  });

  test('rounds long decimals to six significant digits', () => {
    expect(formatNumber(0.009999833334166664)).toBe('0.00999983');
    expect(formatNumber(-0.552384113)).toBe('-0.552384');
    expect(formatNumber(1.23456789)).toBe('1.23457');
    expect(formatNumber(0.1 + 0.2)).toBe('0.3');
  });

  test('uses exponential notation for tiny and huge fractions', () => {
    expect(formatNumber(1.23e-7)).toBe('1.23e-7');
    expect(formatNumber(-5e-9)).toBe('-5e-9');
    expect(formatNumber(1.5e13 + 0.5)).toBe('1.5e+13');
  });

  test('formats non-finite values', () => {
    expect(formatNumber(Number.NaN)).toBe('NaN');
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('+∞');
    expect(formatNumber(Number.NEGATIVE_INFINITY)).toBe('−∞');
  });
});

describe('formatBytes', () => {
  test('scales through binary units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-5)).toBe('0 B');
    expect(formatBytes(Number.NaN)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.00 kB');
    expect(formatBytes(1536)).toBe('1.50 kB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.00 MB');
    expect(formatBytes(150 * 1024 * 1024)).toBe('150 MB');
    expect(formatBytes(2.5 * 1024 ** 3)).toBe('2.50 GB');
  });
});

describe('niceTicks', () => {
  test('produces 1-2-5 steps inside the range', () => {
    expect(niceTicks(0, 10, 5)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(niceTicks(0, 1, 10)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);
    expect(niceTicks(0, 100, 4)).toEqual([0, 50, 100]);
  });

  test('handles degenerate and invalid ranges', () => {
    expect(niceTicks(5, 5, 5)).toEqual([5]);
    expect(niceTicks(1, 0, 5)).toEqual([1]);
    expect(Number.isNaN(niceTicks(Number.NaN, 1, 5)[0])).toBe(true);
  });

  test('stays inside the range and is strictly increasing', () => {
    const cases: Array<[number, number, number]> = [
      [-3.7, 12.1, 5],
      [0.001, 0.009, 4],
      [1e6, 1_005_000, 6],
      [-100, -10, 3],
      [0.3, 0.9, 3],
    ];
    for (const [min, max, target] of cases) {
      const ticks = niceTicks(min, max, target);
      expect(ticks.length).toBeGreaterThanOrEqual(1);
      const tolerance = 1e-9 * Math.max(1, Math.abs(min), Math.abs(max));
      let previous = Number.NEGATIVE_INFINITY;
      for (const tick of ticks) {
        expect(tick).toBeGreaterThanOrEqual(min - tolerance);
        expect(tick).toBeLessThanOrEqual(max + tolerance);
        expect(tick).toBeGreaterThan(previous);
        previous = tick;
      }
    }
  });
});
