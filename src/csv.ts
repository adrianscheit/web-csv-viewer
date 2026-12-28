export interface CsvData {
  titles: string[];
  /** Column-major values; missing or non-numeric fields are NaN. */
  columns: Float64Array[];
  rowCount: number;
}

const isLineBreak = (code: number): boolean => code === 10 || code === 13;

const cleanTitle = (raw: string, index: number): string => {
  let title = raw.trim();
  if (title.length >= 2 && title.startsWith('"') && title.endsWith('"')) {
    title = title.slice(1, -1).replace(/""/g, '"').trim();
  }
  return title || `column ${index + 1}`;
};

const parseField = (text: string, start: number, end: number): number => {
  let from = start;
  let to = end;
  while (from < to && text.charCodeAt(from) <= 32) from++;
  while (to > from && text.charCodeAt(to - 1) <= 32) to--;
  if (from === to) return Number.NaN;
  if (
    text.charCodeAt(from) === 34 &&
    to - from >= 2 &&
    text.charCodeAt(to - 1) === 34
  ) {
    const inner = text.slice(from + 1, to - 1).replace(/""/g, '"').trim();
    return inner === '' ? Number.NaN : Number(inner);
  }
  return Number(text.slice(from, to));
};

/**
 * Parses comma separated numeric data into column-major typed arrays.
 * First non-empty line is the header. Fields are trimmed, dot is the decimal
 * separator, empty/quoted-empty fields become NaN. Rows with fewer fields are
 * padded with NaN, extra fields beyond the header are ignored.
 */
export const parseCsv = (text: string): CsvData => {
  const length = text.length;
  const start = length > 0 && text.charCodeAt(0) === 0xfeff ? 1 : 0;

  // First pass: count non-empty lines and find the end of the header line.
  let lineCount = 0;
  let headerStart = -1;
  let headerEnd = -1;
  let cursor = start;
  while (cursor < length) {
    while (cursor < length && isLineBreak(text.charCodeAt(cursor))) cursor++;
    if (cursor >= length) break;
    if (headerStart < 0) headerStart = cursor;
    while (cursor < length && !isLineBreak(text.charCodeAt(cursor))) cursor++;
    if (headerEnd < 0) headerEnd = cursor;
    lineCount++;
  }
  if (lineCount === 0) throw new Error('The file is empty.');

  const titles: string[] = [];
  let fieldStart = headerStart;
  for (let i = fieldStart; i <= headerEnd; i++) {
    if (i === headerEnd || text.charCodeAt(i) === 44) {
      titles.push(cleanTitle(text.slice(fieldStart, i), titles.length));
      fieldStart = i + 1;
    }
  }
  const columnCount = titles.length;
  const rowCount = lineCount - 1;
  const columns = titles.map(() => new Float64Array(Math.max(0, rowCount)).fill(Number.NaN));

  // Second pass: fill values row by row.
  let row = 0;
  cursor = headerEnd;
  while (cursor < length && row < rowCount) {
    while (cursor < length && isLineBreak(text.charCodeAt(cursor))) cursor++;
    if (cursor >= length) break;
    const lineStart = cursor;
    while (cursor < length && !isLineBreak(text.charCodeAt(cursor))) cursor++;
    const lineEnd = cursor;
    let column = 0;
    let from = lineStart;
    while (column < columnCount) {
      let to = from;
      while (to < lineEnd && text.charCodeAt(to) !== 44) to++;
      columns[column][row] = parseField(text, from, to);
      column++;
      if (to >= lineEnd) break;
      from = to + 1;
    }
    row++;
  }

  return { titles, columns, rowCount: row };
};
