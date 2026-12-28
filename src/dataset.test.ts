import { describe, expect, test } from 'bun:test';
import { parseCsv } from './csv';
import { COLORS, Column, Dataset } from './dataset';

const datasetOf = (csv: string): Dataset => new Dataset(parseCsv(csv));

describe('Column', () => {
  test('computes min, max, sum, count and average', () => {
    const column = new Column('v', 1, Float64Array.from([2, -4, 6]), '#000');
    expect(column.stats).toEqual({ min: -4, max: 6, sum: 4, count: 3 });
    expect(column.amplitude).toBe(10);
    expect(column.avg).toBeCloseTo(4 / 3, 12);
    expect(column.hasData).toBe(true);
    expect(column.isConstant).toBe(false);
  });

  test('ignores NaN and infinite values', () => {
    const values = Float64Array.from([
      Number.NaN,
      1,
      Number.POSITIVE_INFINITY,
      3,
      Number.NEGATIVE_INFINITY,
    ]);
    const column = new Column('v', 1, values, '#000');
    expect(column.stats).toEqual({ min: 1, max: 3, sum: 4, count: 2 });
  });

  test('recognises constant and empty columns', () => {
    const constant = new Column('c', 1, Float64Array.from([5, 5, 5]), '#000');
    expect(constant.isConstant).toBe(true);
    expect(constant.avg).toBe(5);
    const empty = new Column('e', 2, Float64Array.from([Number.NaN, Number.NaN]), '#000');
    expect(empty.hasData).toBe(false);
    expect(empty.isConstant).toBe(false);
    expect(Number.isNaN(empty.avg)).toBe(true);
  });
});

describe('Dataset', () => {
  test('separates domain, plottable, constant and empty columns', () => {
    const dataset = datasetOf(
      't,const,wave,empty,flat\n0,5,0,x,1\n1,5,2,x,1\n2,5,-4,x,1\n3,5,6,x,1\n',
    );
    expect(dataset.domain.title).toBe('t');
    expect(dataset.rowCount).toBe(4);
    expect(dataset.columns.map((column) => column.title)).toEqual([
      't',
      'const',
      'wave',
      'empty',
      'flat',
    ]);
    expect(dataset.constants.map((column) => column.title)).toEqual(['const', 'flat']);
    expect(dataset.empty.map((column) => column.title)).toEqual(['empty']);
    expect(dataset.plottable.map((column) => column.title)).toEqual(['wave']);
  });

  test('assigns palette colors by column index and cycles the palette', () => {
    const count = COLORS.length + 2;
    const titles = Array.from({ length: count }, (_, index) => `c${index}`).join(',');
    const row = Array.from({ length: count }, () => '0').join(',');
    const dataset = datasetOf(`${titles}\n${row}\n${row}\n`);
    expect(dataset.columns.length).toBe(count);
    expect(dataset.columns[0].color).toBe(COLORS[0]);
    expect(dataset.columns[COLORS.length - 1].color).toBe(COLORS[COLORS.length - 1]);
    expect(dataset.columns[COLORS.length].color).toBe(COLORS[0]);
    expect(dataset.columns[COLORS.length + 1].color).toBe(COLORS[1]);
  });

  test('throws for a header with no columns', () => {
    expect(() => datasetOf('')).toThrow();
  });
});
