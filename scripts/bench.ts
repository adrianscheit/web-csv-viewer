import { parseCsv } from '../src/csv';
import { Dataset } from '../src/dataset';
import { createSyntheticCsv } from './synthetic';

const sizes = [10_000, 100_000, 1_000_000];

console.log('CSV parser / dataset benchmark (synthetic data, 5 columns)');
console.log('rows\tMB\tparse ms\tstats ms\tMB/s');
for (const rows of sizes) {
  const text = createSyntheticCsv(rows);
  const megabytes = text.length / 1e6;
  const parseStart = performance.now();
  const parsed = parseCsv(text);
  const parseEnd = performance.now();
  const dataset = new Dataset(parsed);
  const statsEnd = performance.now();
  const parseMs = parseEnd - parseStart;
  const ok = dataset.rowCount === rows && dataset.plottable.length === 4;
  console.log(
    [
      rows.toLocaleString(),
      megabytes.toFixed(1),
      parseMs.toFixed(0),
      (statsEnd - parseEnd).toFixed(0),
      (megabytes / (parseMs / 1000)).toFixed(1),
    ].join('\t') + (ok ? '' : '  <-- unexpected result'),
  );
}
