import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../src/csv';
import { Dataset } from '../src/dataset';
import { fixtures } from './fixtures';

const datasetOf = (name: string): Dataset => new Dataset(parseCsv(fixtures[name]));

describe('fixtures', () => {
  test('committed files are up to date with the generator', () => {
    for (const [name, content] of Object.entries(fixtures)) {
      const committed = readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
      expect(committed).toBe(content);
    }
  });

  test('edge.csv has constant, empty and varying columns', () => {
    const dataset = datasetOf('edge.csv');
    expect(dataset.domain.title).toBe('t');
    expect(dataset.rowCount).toBe(6);
    expect(dataset.constants.map((column) => column.title)).toEqual(['const']);
    expect(dataset.empty.map((column) => column.title)).toEqual(['empty']);
    expect(dataset.plottable.map((column) => column.title)).toEqual(['wave']);
    expect(dataset.plottable[0].stats.count).toBe(5);
  });

  test('nonmonotonic.csv keeps the original row order', () => {
    const dataset = datasetOf('nonmonotonic.csv');
    expect(Array.from(dataset.domain.values)).toEqual([0, 2, 1]);
    expect(Array.from(dataset.plottable[0].values)).toEqual([1, 3, 2]);
  });

  test('flat-domain.csv has a single domain value', () => {
    const dataset = datasetOf('flat-domain.csv');
    expect(dataset.domain.amplitude).toBe(0);
    expect(dataset.domain.isConstant).toBe(true);
    expect(dataset.plottable.map((column) => column.title)).toEqual(['value']);
  });

  test('constant-only.csv has no plottable columns', () => {
    const dataset = datasetOf('constant-only.csv');
    expect(dataset.plottable).toHaveLength(0);
    expect(dataset.constants.map((column) => column.title)).toEqual(['onlyConst', 'otherConst']);
  });

  test('crlf-bom.csv parses BOM, CRLF, quotes and whitespace', () => {
    const dataset = datasetOf('crlf-bom.csv');
    expect(dataset.columns.map((column) => column.title)).toEqual(['sensor id', 'value']);
    expect(dataset.rowCount).toBe(3);
    expect(Array.from(dataset.domain.values)).toEqual([1, 2, 3]);
    expect(Array.from(dataset.plottable[0].values)).toEqual([2.5, -3.5, 4]);
  });

  test('invalid-one-column.csv has only one column', () => {
    expect(datasetOf('invalid-one-column.csv').columns).toHaveLength(1);
  });

  test('many-columns.csv has 12 plottable series over 400 rows', () => {
    const dataset = datasetOf('many-columns.csv');
    expect(dataset.rowCount).toBe(400);
    expect(dataset.plottable).toHaveLength(12);
    expect(dataset.columns.map((column) => column.title)).toEqual([
      't',
      ...Array.from({ length: 12 }, (_, index) => `series ${index + 1}`),
    ]);
  });
});
