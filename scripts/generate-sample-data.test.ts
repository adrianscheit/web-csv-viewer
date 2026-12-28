import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../src/csv';
import { generateSampleCsv } from './generate-sample-data';

describe('generateSampleCsv', () => {
  test('produces the header and requested row count', () => {
    const text = generateSampleCsv(5);
    const lines = text.trimEnd().split('\n');
    expect(lines[0]).toBe('t,sin,cos');
    expect(lines).toHaveLength(6);
    const parsed = parseCsv(text);
    expect(parsed.titles).toEqual(['t', 'sin', 'cos']);
    expect(parsed.rowCount).toBe(5);
    expect(parsed.columns[0][4]).toBe(0.04);
  });

  test('pages/sample.csv is up to date with the generator', () => {
    const committed = readFileSync(new URL('../pages/sample.csv', import.meta.url), 'utf8');
    expect(committed).toBe(generateSampleCsv());
  });
});
