import { describe, expect, test } from 'bun:test';
import { SYNTHETIC_HEADER, createSyntheticCsv } from '../scripts/synthetic';
import { parseCsv } from './csv';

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

  test('handles lone CR line endings', () => {
    const data = parseCsv('x,y\r1,2\r3,4');
    expect(data.titles).toEqual(['x', 'y']);
    expect(data.rowCount).toBe(2);
    expect(Array.from(data.columns[0])).toEqual([1, 3]);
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

  test('unescapes doubled quotes inside quoted titles', () => {
    const data = parseCsv('"a""b",c\n1,2\n');
    expect(data.titles).toEqual(['a"b', 'c']);
    expect(data.columns[0][0]).toBe(1);
  });

  test('falls back to generated titles for empty header cells', () => {
    const data = parseCsv('a,,c\n1,2,3\n');
    expect(data.titles).toEqual(['a', 'column 2', 'c']);
  });

  test('pads short rows with NaN and ignores extra fields', () => {
    const data = parseCsv('a,b,c\n1,2\n3,4,5,6\n');
    expect(data.rowCount).toBe(2);
    expect(Number.isNaN(data.columns[2][0])).toBe(true);
    expect(data.columns[0][1]).toBe(3);
    expect(data.columns[2][1]).toBe(5);
  });

  test('treats trailing commas as empty fields and non-numeric text as NaN', () => {
    const data = parseCsv('a,b,c\n1,,\n2,text,3\n');
    expect(data.rowCount).toBe(2);
    expect(Number.isNaN(data.columns[1][0])).toBe(true);
    expect(Number.isNaN(data.columns[2][0])).toBe(true);
    expect(Number.isNaN(data.columns[1][1])).toBe(true);
    expect(data.columns[2][1]).toBe(3);
  });

  test('skips blank lines and handles a missing trailing newline', () => {
    const data = parseCsv('a,b\n1,2\n\n3,4');
    expect(data.rowCount).toBe(2);
    expect(Array.from(data.columns[1])).toEqual([2, 4]);
  });

  test('allows a header-only file with zero rows', () => {
    const data = parseCsv('a,b\n');
    expect(data.titles).toEqual(['a', 'b']);
    expect(data.rowCount).toBe(0);
    expect(data.columns[0].length).toBe(0);
  });

  test('parses synthetic multi-column data', () => {
    const rows = 5000;
    const data = parseCsv(createSyntheticCsv(rows));
    expect(data.titles).toEqual(SYNTHETIC_HEADER.split(','));
    expect(data.rowCount).toBe(rows);
    expect(data.columns[0][0]).toBe(0);
    expect(data.columns[0][rows - 1]).toBeCloseTo((rows - 1) / 10, 10);
    expect(data.columns[4][123]).toBe(23);
  });

  test('rejects an empty file', () => {
    expect(() => parseCsv('')).toThrow();
    expect(() => parseCsv('\n\r\n')).toThrow();
  });

  test('matches a naive reference parser on randomized tables', () => {
    const random = (() => {
      let state = 42;
      return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 4294967296;
      };
    })();
    const endings = ['\n', '\r\n', '\r'];
    for (let iteration = 0; iteration < 60; iteration++) {
      const eol = endings[Math.floor(random() * endings.length)];
      const columnCount = 1 + Math.floor(random() * 6);
      const rowCount = Math.floor(random() * 20);
      const cell = (header: boolean): string => {
        const roll = random();
        if (roll < 0.1) return '';
        if (roll < 0.25) return ` ${(random() * 20 - 10).toFixed(2)} `;
        if (roll < 0.35) return `"${(random() * 5).toFixed(1)}"`;
        if (roll < 0.45) return 'text';
        if (header) return `c${Math.floor(random() * 100)}`;
        return (random() * 100 - 50).toFixed(3);
      };
      const lines = [Array.from({ length: columnCount }, () => cell(true)).join(',')];
      for (let row = 0; row < rowCount; row++) {
        const width = Math.floor(random() * (columnCount + 1));
        lines.push(Array.from({ length: width }, () => cell(false)).join(','));
      }
      let text = lines.join(eol) + (random() < 0.5 ? eol : '');
      if (random() < 0.3) text = `\uFEFF${text}`;

      const actual = parseCsv(text);
      const expected = referenceParse(text);
      expect(actual.titles).toEqual(expected.titles);
      expect(actual.rowCount).toBe(expected.rowCount);
      for (let column = 0; column < expected.titles.length; column++) {
        expect(actual.columns[column].length).toBe(expected.rowCount);
        for (let row = 0; row < expected.rowCount; row++) {
          const wanted = expected.columns[column][row];
          const got = actual.columns[column][row];
          if (Number.isNaN(wanted)) expect(Number.isNaN(got)).toBe(true);
          else expect(got).toBe(wanted);
        }
      }
    }
  });
});

interface ReferenceData {
  titles: string[];
  columns: number[][];
  rowCount: number;
}

/** Intentionally simple reference implementation of the documented CSV rules. */
const referenceParse = (text: string): ReferenceData => {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = source.split(/\r\n|\n|\r/).filter((line) => line.length > 0);
  const titles = lines[0].split(',').map((raw, index) => {
    let title = raw.trim();
    if (title.length >= 2 && title.startsWith('"') && title.endsWith('"')) {
      title = title.slice(1, -1).replace(/""/g, '"').trim();
    }
    return title || `column ${index + 1}`;
  });
  const columns = titles.map(() => [] as number[]);
  for (const line of lines.slice(1)) {
    const fields = line.split(',');
    titles.forEach((_, index) => {
      const raw = (fields[index] ?? '').trim();
      let value = Number.NaN;
      if (raw.length > 0) {
        if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
          const inner = raw.slice(1, -1).replace(/""/g, '"').trim();
          value = inner === '' ? Number.NaN : Number(inner);
        } else {
          value = Number(raw);
        }
      }
      columns[index].push(value);
    });
  }
  return { titles, columns, rowCount: lines.length - 1 };
};
