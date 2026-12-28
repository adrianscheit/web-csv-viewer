import type { Dataset } from './dataset';
import { formatBytes, formatNumber } from './util';

interface PageElements {
  fileInput: HTMLInputElement;
  fetchForm: HTMLFormElement;
  fetchInput: HTMLInputElement;
  status: HTMLElement;
  meta: HTMLElement;
  chart: HTMLElement;
}

const requireElement = <T extends Element>(selector: string): T => {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing page element: ${selector}`);
  return element;
};

export const elements: PageElements = {
  fileInput: requireElement<HTMLInputElement>('#file'),
  fetchForm: requireElement<HTMLFormElement>('#fetch'),
  fetchInput: requireElement<HTMLInputElement>('#fetch input[name="fetch"]'),
  status: requireElement<HTMLElement>('#status'),
  meta: requireElement<HTMLElement>('#meta'),
  chart: requireElement<HTMLElement>('#chart'),
};

export type StatusKind = 'info' | 'error' | 'done';

export const setStatus = (message: string, kind: StatusKind = 'info'): void => {
  elements.status.textContent = message;
  elements.status.dataset.kind = kind;
};

const chip = (color: string, text: string): HTMLLIElement => {
  const item = document.createElement('li');
  const swatch = document.createElement('i');
  swatch.style.background = color;
  item.append(swatch, document.createTextNode(text));
  return item;
};

export const showMeta = (dataset: Dataset, bytes: number, elapsedMs: number): void => {
  const meta = elements.meta;
  meta.textContent = '';
  meta.hidden = false;

  const info = document.createElement('p');
  info.className = 'meta-info';
  info.textContent = [
    `${dataset.rowCount.toLocaleString()} rows`,
    `${dataset.columns.length} columns`,
    formatBytes(bytes),
    `parsed in ${Math.round(elapsedMs)} ms`,
    `domain: ${dataset.domain.title}`,
  ].join(' · ');
  meta.appendChild(info);

  if (dataset.constants.length === 0 && dataset.empty.length === 0) return;
  const list = document.createElement('ul');
  list.className = 'meta-list';
  for (const column of dataset.constants) {
    list.appendChild(
      chip(
        column.color,
        `${column.title} = ${formatNumber(column.stats.min)} (constant, ${column.stats.count.toLocaleString()} values)`,
      ),
    );
  }
  for (const column of dataset.empty) {
    list.appendChild(chip(column.color, `${column.title}: no numeric data`));
  }
  meta.appendChild(list);
};

export const clearMeta = (): void => {
  elements.meta.textContent = '';
  elements.meta.hidden = true;
};
