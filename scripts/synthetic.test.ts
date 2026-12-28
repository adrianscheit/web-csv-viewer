import { describe, expect, test } from 'bun:test';
import { parseCsv } from '../src/csv';
import { SYNTHETIC_HEADER, createSyntheticCsv, syntheticRows } from './synthetic';

describe('synthetic data', () => {
  test('is deterministic', () => {
    const first = Array.from(syntheticRows(50));
    const second = Array.from(syntheticRows(50));
    expect(first).toEqual(second);
    expect(first).toHaveLength(50);
  });

  test('matches the header and column layout', () => {
    const parsed = parseCsv(createSyntheticCsv(100));
    expect(parsed.titles).toEqual(SYNTHETIC_HEADER.split(','));
    expect(parsed.rowCount).toBe(100);
    expect(parsed.columns[0][0]).toBe(0);
    expect(parsed.columns[0][99]).toBeCloseTo(9.9, 10);
    expect(parsed.columns[4][42]).toBe(42);
    expect(parsed.columns[1][0]).toBeCloseTo(0, 12);
    expect(parsed.columns[2][0]).toBe(1);
  });
});
