import { describe, expect, test } from 'bun:test';
import { parseCsv } from './csv';
import { Dataset } from './dataset';

describe('parseCsv', () => {
  test('parses a simple numeric table', () => {
    const data = parseCsv('t,a,b\n0,1,2\n1,3,4\n');
    expect(data.titles).toEqual(['t', 'a', 'b']);
    expect(data.rowCount).toBe(2);
    expect(Array.from(data.columns[0])).toEqual([0, 1]);
    expect(Array.from(data.columns[1])).toEqual([1, 3]);
    expect(Array.from(data.columns[2])).toEqual([2, 4]);
  });

  test('handles CRLF line endings and a UTF-8 BOM', () => {
    const data = parseCsv('\uFEFFx,y\r\n1,2\r\n3,4\r\n');
    expect(data.titles).toEqual(['x', 'y']);
    expect(data.rowCount).toBe(2);
    expect(Array.from(data.columns[1])).toEqual([2, 4]);
  });

  test('trims fields, supports quotes and empty values', () => {
    const data = parseCsv(' x , "y" \n 1.5 , "2.5"\n , 4\n');
    expect(data.titles).toEqual(['x', 'y']);
    expect(data.rowCount).toBe(2);
    expect(data.columns[0][0]).toBe(1.5);
    expect(data.columns[1][0]).toBe(2.5);
    expect(Number.isNaN(data.columns[0][1])).toBe(true);
    expect(data.columns[1][1]).toBe(4);
  });

  test('pads short rows with NaN and ignores extra fields', () => {
    const data = parseCsv('a,b,c\n1,2\n3,4,5,6\n');
    expect(data.rowCount).toBe(2);
    expect(Number.isNaN(data.columns[2][0])).toBe(true);
    expect(data.columns[0][1]).toBe(3);
    expect(data.columns[2][1]).toBe(5);
  });

  test('skips blank lines and handles a missing trailing newline', () => {
    const data = parseCsv('a,b\n1,2\n\n3,4');
    expect(data.rowCount).toBe(2);
    expect(Array.from(data.columns[1])).toEqual([2, 4]);
  });

  test('rejects an empty file', () => {
    expect(() => parseCsv('')).toThrow();
    expect(() => parseCsv('\n\r\n')).toThrow();
  });
});

describe('Dataset', () => {
  test('classifies columns and computes statistics', () => {
    const dataset = new Dataset(parseCsv('t,const,wave,empty\n0,5,0,x\n1,5,2,x\n2,5,-4,x\n'));
    expect(dataset.domain.title).toBe('t');
    expect(dataset.constants.map((column) => column.title)).toEqual(['const']);
    expect(dataset.empty.map((column) => column.title)).toEqual(['empty']);
    expect(dataset.plottable.map((column) => column.title)).toEqual(['wave']);
    const wave = dataset.plottable[0];
    expect(wave.stats.min).toBe(-4);
    expect(wave.stats.max).toBe(2);
    expect(wave.stats.count).toBe(3);
    expect(wave.avg).toBeCloseTo(-2 / 3, 10);
  });
});
