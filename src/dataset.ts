import type { CsvData } from './csv';

export interface ColumnStats {
  min: number;
  max: number;
  sum: number;
  count: number;
}

export const COLORS = [
  '#d94f45',
  '#3b7dd8',
  '#1f9d7a',
  '#d99316',
  '#8b5fd0',
  '#dd679f',
  '#2a9db0',
  '#8fa32a',
  '#c66b3d',
  '#5a7ea8',
  '#b05cc4',
  '#4f9e4f',
];

const computeStats = (values: Float64Array): ColumnStats => {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (!Number.isFinite(value)) continue;
    if (value < min) min = value;
    if (value > max) max = value;
    sum += value;
    count++;
  }
  return count === 0
    ? { min: Number.NaN, max: Number.NaN, sum: 0, count: 0 }
    : { min, max, sum, count };
};

export class Column {
  readonly stats: ColumnStats;

  constructor(
    readonly title: string,
    readonly index: number,
    readonly values: Float64Array,
    readonly color: string,
  ) {
    this.stats = computeStats(values);
  }

  get amplitude(): number {
    return this.stats.max - this.stats.min;
  }

  get avg(): number {
    return this.stats.count > 0 ? this.stats.sum / this.stats.count : Number.NaN;
  }

  get hasData(): boolean {
    return this.stats.count > 0;
  }

  get isConstant(): boolean {
    return this.hasData && this.amplitude === 0;
  }
}

export class Dataset {
  readonly columns: Column[];
  readonly domain: Column;
  readonly plottable: Column[];
  readonly constants: Column[];
  readonly empty: Column[];
  readonly rowCount: number;

  constructor(data: CsvData) {
    this.rowCount = data.rowCount;
    this.columns = data.titles.map(
      (title, index) => new Column(title, index, data.columns[index], COLORS[index % COLORS.length]),
    );
    if (this.columns.length === 0) throw new Error('The file has no columns.');
    this.domain = this.columns[0];
    const series = this.columns.slice(1);
    this.constants = series.filter((column) => column.isConstant);
    this.empty = series.filter((column) => !column.hasData);
    this.plottable = series.filter((column) => column.hasData && !column.isConstant);
  }
}
