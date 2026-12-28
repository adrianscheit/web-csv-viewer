import './style.css';
import { ChartView } from './chart';
import { parseCsv } from './csv';
import { Dataset } from './dataset';
import { clearMeta, elements, setStatus, showMeta } from './dom';
import { formatBytes, nextFrame } from './util';

const chart = new ChartView();
elements.chart.appendChild(chart.element);

let requestId = 0;

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const validate = (dataset: Dataset): void => {
  if (dataset.columns.length < 2) {
    throw new Error('The file needs at least two columns: the domain column and data columns.');
  }
  if (dataset.rowCount < 2) {
    throw new Error('The file needs at least two data rows.');
  }
  if (!dataset.domain.hasData) {
    throw new Error(`The domain column "${dataset.domain.title}" contains no numeric data.`);
  }
};

const loadText = async (text: string, bytes: number, id: number): Promise<void> => {
  setStatus('Parsing CSV…');
  await nextFrame();
  if (id !== requestId) return;

  const started = performance.now();
  let dataset: Dataset;
  try {
    dataset = new Dataset(parseCsv(text));
    validate(dataset);
  } catch (error) {
    chart.clear();
    clearMeta();
    elements.chart.hidden = true;
    setStatus(errorMessage(error), 'error');
    return;
  }
  const elapsed = performance.now() - started;
  showMeta(dataset, bytes, elapsed);

  if (dataset.plottable.length === 0) {
    chart.clear();
    elements.chart.hidden = true;
    setStatus(
      `Loaded ${dataset.rowCount.toLocaleString()} rows, but every data column is constant — values are listed above.`,
      'done',
    );
    return;
  }

  elements.chart.hidden = false;
  setStatus('Rendering chart…');
  await nextFrame();
  if (id !== requestId) return;

  chart.setDataset(dataset);
  setStatus(
    `Loaded ${dataset.rowCount.toLocaleString()} rows × ${dataset.columns.length} columns. ` +
      'Hover to inspect values · scroll to zoom · drag to pan · double-click to reset.',
    'done',
  );
};

const loadFile = async (file: File): Promise<void> => {
  const id = ++requestId;
  setStatus(`Reading ${file.name} (${formatBytes(file.size)})…`);
  try {
    const text = await file.text();
    if (id !== requestId) return;
    await loadText(text, file.size, id);
  } catch (error) {
    if (id !== requestId) return;
    setStatus(`Could not read "${file.name}": ${errorMessage(error)}`, 'error');
  }
};

const loadUrl = async (url: string): Promise<void> => {
  const id = ++requestId;
  setStatus(`Fetching ${url}…`);
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
    const text = await response.text();
    if (id !== requestId) return;
    const headerLength = Number(response.headers.get('content-length'));
    const bytes = Number.isFinite(headerLength) && headerLength > 0 ? headerLength : text.length;
    await loadText(text, bytes, id);
  } catch (error) {
    if (id !== requestId) return;
    setStatus(`Fetch failed: ${errorMessage(error)}`, 'error');
  }
};

elements.fileInput.addEventListener('change', () => {
  const file = elements.fileInput.files?.[0];
  if (!file) return;
  void loadFile(file).finally(() => {
    elements.fileInput.value = '';
  });
});

elements.fetchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const url = elements.fetchInput.value.trim();
  if (url) void loadUrl(url);
});

const hasFiles = (event: DragEvent): boolean =>
  Array.from(event.dataTransfer?.types ?? []).includes('Files');

document.addEventListener('dragover', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  document.body.classList.add('dropping');
});

document.addEventListener('dragleave', (event) => {
  if (event.relatedTarget === null) document.body.classList.remove('dropping');
});

document.addEventListener('drop', (event) => {
  document.body.classList.remove('dropping');
  if (!hasFiles(event)) return;
  event.preventDefault();
  const file = event.dataTransfer?.files?.[0];
  if (file) void loadFile(file);
});

const fetchUrl = new URLSearchParams(window.location.search).get('fetch');
if (fetchUrl) {
  elements.fetchInput.value = fetchUrl;
  void loadUrl(fetchUrl);
}
