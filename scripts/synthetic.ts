/**
 * Deterministic synthetic data shared by the benchmark, the big-file generator
 * and tests. Columns: t, sin, cos, noise, counter.
 */
export const SYNTHETIC_HEADER = 't,sin,cos,noise,counter';

const mulberry32 = (seed: number): (() => number) => {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

/** Yields synthetic CSV rows without the header line. */
export function* syntheticRows(rows: number): Generator<string> {
  const random = mulberry32(0x9e3779b9);
  for (let i = 0; i < rows; i++) {
    const t = i / 10;
    const noise = Math.sin(t / 0.7) * 0.5 + random() * 0.02 - 0.01;
    yield `${t},${Math.sin(t / 30)},${Math.cos(t / 20)},${noise},${i % 100}`;
  }
}

export const createSyntheticCsv = (rows: number): string => {
  const lines = [SYNTHETIC_HEADER];
  for (const row of syntheticRows(rows)) lines.push(row);
  return `${lines.join('\n')}\n`;
};
