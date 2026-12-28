import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { SYNTHETIC_HEADER, syntheticRows } from './synthetic';

// Usage: bun scripts/big-data.ts [rows=1000000] [output=tmp/big.csv]
const rows = Number.parseInt(process.argv[2] ?? '', 10) || 1_000_000;
const output = resolve(process.argv[3] ?? 'tmp/big.csv');
await mkdir(dirname(output), { recursive: true });

const started = performance.now();
const writer = Bun.file(output).writer();
writer.write(`${SYNTHETIC_HEADER}\n`);

const CHUNK_ROWS = 10_000;
let chunk: string[] = [];
let count = 0;
for (const row of syntheticRows(rows)) {
  chunk.push(row);
  count++;
  if (count % CHUNK_ROWS === 0) {
    writer.write(`${chunk.join('\n')}\n`);
    chunk = [];
    await writer.flush();
  }
}
if (chunk.length > 0) writer.write(`${chunk.join('\n')}\n`);
await writer.end();

const bytes = Bun.file(output).size;
console.log(
  `Wrote ${rows.toLocaleString()} rows (${(bytes / 1e6).toFixed(1)} MB) to ${output} in ${(performance.now() - started).toFixed(0)} ms`,
);
