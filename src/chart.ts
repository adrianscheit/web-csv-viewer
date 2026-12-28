import type { Column, Dataset } from './dataset';
import { clamp, formatNumber, niceTicks } from './util';

interface Panel {
  title: string;
  columns: Column[];
}

interface Theme {
  background: string;
  foreground: string;
  muted: string;
  line: string;
}

interface PointerPosition {
  x: number;
  y: number;
}

interface DragState {
  pointerId: number;
  startX: number;
  startViewMin: number;
  startViewMax: number;
}

const FONT_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const PANEL_HEIGHT_MAX = 148;
const PANEL_HEIGHT_MIN = 56;
const PANEL_BUDGET_HEIGHT = 6000;
const HEADER_HEIGHT = 20;
const BOTTOM_PADDING = 6;
const AXIS_HEIGHT = 26;
const MAX_BACKING_HEIGHT = 16000;
const MIN_ZOOM_FRACTION = 1e-5;

const readTheme = (): Theme => {
  const styles = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string): string =>
    styles.getPropertyValue(name).trim() || fallback;
  return {
    background: read('--bg', '#ffffff'),
    foreground: read('--fg', '#18181b'),
    muted: read('--muted', '#71717a'),
    line: read('--line', '#e4e4e7'),
  };
};

const fitText = (context: CanvasRenderingContext2D, text: string, maxWidth: number): string => {
  if (maxWidth <= 0) return '';
  if (context.measureText(text).width <= maxWidth) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (context.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return `${text.slice(0, low)}…`;
};

const buildPanels = (dataset: Dataset): Panel[] => {
  const panels: Panel[] = [];
  if (dataset.plottable.length > 1) {
    panels.push({ title: `Summary · ${dataset.plottable.length} columns (normalized)`, columns: dataset.plottable });
  }
  for (const column of dataset.plottable) {
    panels.push({ title: column.title, columns: [column] });
  }
  return panels;
};

/**
 * Renders every column as a stacked panel inside a single canvas that shares
 * one x-axis. The static plot lives in an offscreen bitmap cache; pointer
 * hover only blits that bitmap and draws the crosshair, markers and tooltip.
 */
export class ChartView {
  readonly element: HTMLDivElement;

  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly cache: HTMLCanvasElement;
  private readonly cacheContext: CanvasRenderingContext2D;
  private readonly tooltip: HTMLDivElement;
  private readonly tooltipHead: HTMLDivElement;
  private readonly tooltipBody: HTMLDivElement;

  private dataset: Dataset | null = null;
  private panels: Panel[] = [];
  private legendColumns: Column[] = [];
  private theme: Theme = readTheme();

  private width = 0;
  private height = 0;
  private dpr = 1;
  private panelHeight = PANEL_HEIGHT_MAX;
  private bucketCount = 0;

  private viewMin = 0;
  private viewMax = 1;
  private domainMin = 0;
  private domainMax = 1;

  private nearestRow = new Int32Array(0);
  private bestDistance = new Float64Array(0);
  private bucketMinY = new Float64Array(0);
  private bucketMaxY = new Float64Array(0);

  private pointer: PointerPosition | null = null;
  private hoverRow = -1;
  private drag: DragState | null = null;
  private renderRequest = 0;
  private overlayRequest = 0;

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'chart';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'chart-canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'CSV data chart');
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D is not available in this browser.');
    this.context = context;

    this.cache = document.createElement('canvas');
    const cacheContext = this.cache.getContext('2d');
    if (!cacheContext) throw new Error('Canvas 2D is not available in this browser.');
    this.cacheContext = cacheContext;

    this.tooltip = document.createElement('div');
    this.tooltip.className = 'tooltip';
    this.tooltip.hidden = true;
    this.tooltipHead = document.createElement('div');
    this.tooltipHead.className = 'tooltip-head';
    this.tooltipBody = document.createElement('div');
    this.tooltipBody.className = 'tooltip-body';
    this.tooltip.append(this.tooltipHead, this.tooltipBody);

    this.element.append(this.canvas, this.tooltip);

    this.bindEvents();

    new ResizeObserver(() => {
      if (this.element.clientWidth !== this.width) this.scheduleRender();
    }).observe(this.element);

    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      this.theme = readTheme();
      this.scheduleRender();
    });
  }

  setDataset(dataset: Dataset): void {
    this.dataset = dataset;
    this.panels = buildPanels(dataset);
    this.legendColumns = dataset.plottable;
    this.domainMin = dataset.domain.stats.min;
    this.domainMax = dataset.domain.stats.max;
    this.resetView();
    this.hoverRow = -1;
    this.pointer = null;
    this.drag = null;
    this.hideTooltip();
    this.render();
  }

  clear(): void {
    this.dataset = null;
    this.panels = [];
    this.legendColumns = [];
    this.pointer = null;
    this.hoverRow = -1;
    this.drag = null;
    this.hideTooltip();
    this.context.setTransform(1, 0, 0, 1, 0, 0);
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private panelHeightFor(panelCount: number): number {
    if (panelCount <= 0) return PANEL_HEIGHT_MAX;
    return clamp(
      Math.floor(PANEL_BUDGET_HEIGHT / panelCount),
      PANEL_HEIGHT_MIN,
      PANEL_HEIGHT_MAX,
    );
  }

  private resetView(): void {
    if (this.domainMax > this.domainMin) {
      this.viewMin = this.domainMin;
      this.viewMax = this.domainMax;
    } else {
      this.viewMin = this.domainMin - 0.5;
      this.viewMax = this.domainMin + 0.5;
    }
  }

  private canZoom(): boolean {
    return (
      this.dataset !== null &&
      Number.isFinite(this.domainMin) &&
      this.domainMax > this.domainMin
    );
  }

  private mapX(value: number): number {
    return ((value - this.viewMin) / (this.viewMax - this.viewMin)) * this.width;
  }

  private ensureScratch(size: number): void {
    if (this.nearestRow.length < size) {
      this.nearestRow = new Int32Array(size);
      this.bestDistance = new Float64Array(size);
      this.bucketMinY = new Float64Array(size);
      this.bucketMaxY = new Float64Array(size);
    }
  }

  private scheduleRender(): void {
    if (this.renderRequest) return;
    this.renderRequest = requestAnimationFrame(() => {
      this.renderRequest = 0;
      this.render();
    });
  }

  private scheduleOverlay(): void {
    if (this.overlayRequest) return;
    this.overlayRequest = requestAnimationFrame(() => {
      this.overlayRequest = 0;
      this.drawOverlay();
    });
  }

  private render(): void {
    if (this.renderRequest) {
      cancelAnimationFrame(this.renderRequest);
      this.renderRequest = 0;
    }
    const dataset = this.dataset;
    if (!dataset) return;
    const width = Math.round(this.element.clientWidth);
    if (width <= 0) return;
    const panelCount = this.panels.length;
    const panelHeight = this.panelHeightFor(panelCount);
    const height = panelCount * panelHeight + AXIS_HEIGHT;
    let dpr = window.devicePixelRatio || 1;
    if (height * dpr > MAX_BACKING_HEIGHT) dpr = MAX_BACKING_HEIGHT / height;

    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.panelHeight = panelHeight;
    this.bucketCount = Math.max(1, width);
    this.theme = readTheme();
    this.ensureScratch(this.bucketCount);

    const backingWidth = Math.max(1, Math.round(width * dpr));
    const backingHeight = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== backingWidth) this.canvas.width = backingWidth;
    if (this.canvas.height !== backingHeight) this.canvas.height = backingHeight;
    if (this.cache.width !== backingWidth) this.cache.width = backingWidth;
    if (this.cache.height !== backingHeight) this.cache.height = backingHeight;
    this.canvas.style.height = `${height}px`;

    const context = this.cacheContext;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.fillStyle = this.theme.background;
    context.fillRect(0, 0, width, height);

    this.buildLookup(dataset);
    const ticks = niceTicks(this.viewMin, this.viewMax, Math.max(2, Math.round(width / 90)));
    const panelsBottom = panelCount * panelHeight;
    this.drawGrid(context, ticks, panelsBottom);
    for (let index = 0; index < panelCount; index++) {
      this.drawPanel(context, this.panels[index], index * panelHeight, panelHeight);
    }
    this.drawAxis(context, ticks, panelsBottom, height);

    this.blit();
    if (this.pointer) {
      this.updateHover(this.pointer.x, this.pointer.y);
    } else {
      this.hoverRow = -1;
    }
  }

  private blit(): void {
    const context = this.context;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.drawImage(this.cache, 0, 0);
    context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private buildLookup(dataset: Dataset): void {
    const buckets = this.bucketCount;
    const nearest = this.nearestRow;
    const best = this.bestDistance;
    nearest.fill(-1, 0, buckets);
    best.fill(Number.POSITIVE_INFINITY, 0, buckets);
    const values = dataset.domain.values;
    const rowCount = dataset.rowCount;
    const scaleX = this.width / (this.viewMax - this.viewMin);
    const viewMin = this.viewMin;
    const width = this.width;
    for (let row = 0; row < rowCount; row++) {
      const value = values[row];
      if (!Number.isFinite(value)) continue;
      const x = (value - viewMin) * scaleX;
      if (x < 0 || x > width) continue;
      const bucket = x >= width ? buckets - 1 : x | 0;
      const distance = Math.abs(x - (bucket + 0.5));
      if (distance < best[bucket]) {
        best[bucket] = distance;
        nearest[bucket] = row;
      }
    }
  }

  private drawGrid(
    context: CanvasRenderingContext2D,
    ticks: number[],
    panelsBottom: number,
  ): void {
    const scaleX = this.width / (this.viewMax - this.viewMin);
    context.strokeStyle = this.theme.line;
    context.lineWidth = 1;
    context.beginPath();
    for (const tick of ticks) {
      const x = Math.round((tick - this.viewMin) * scaleX) + 0.5;
      if (x < 0 || x > this.width) continue;
      context.moveTo(x, 0);
      context.lineTo(x, panelsBottom);
    }
    context.stroke();
  }


  private drawPanel(
    context: CanvasRenderingContext2D,
    panel: Panel,
    top: number,
    panelHeight: number,
  ): void {
    const plotTop = top + HEADER_HEIGHT;
    const plotBottom = top + panelHeight - BOTTOM_PADDING;
    const plotHeight = Math.max(1, plotBottom - plotTop);
    const theme = this.theme;
    const single = panel.columns.length === 1 ? panel.columns[0] : null;

    if (single && single.stats.min < 0 && single.stats.max > 0) {
      const zeroY =
        Math.round(
          plotBottom - ((0 - single.stats.min) / (single.stats.max - single.stats.min)) * plotHeight,
        ) + 0.5;
      context.strokeStyle = theme.line;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(0, zeroY);
      context.lineTo(this.width, zeroY);
      context.stroke();
    }

    for (const column of panel.columns) {
      this.drawColumn(context, column, plotTop, plotHeight, single !== null);
    }

    const statsText = single
      ? `min ${formatNumber(single.stats.min)} · max ${formatNumber(single.stats.max)} · avg ${formatNumber(single.avg)}`
      : `${panel.columns.length} columns, normalized`;
    context.textBaseline = 'middle';
    context.font = `11px ${FONT_STACK}`;
    const statsWidth = context.measureText(statsText).width;
    context.fillStyle = theme.muted;
    context.textAlign = 'right';
    context.fillText(statsText, this.width - 8, top + HEADER_HEIGHT / 2);

    context.font = `600 12px ${FONT_STACK}`;
    context.fillStyle = theme.foreground;
    context.textAlign = 'left';
    context.fillText(
      fitText(context, panel.title, this.width - 32 - statsWidth),
      8,
      top + HEADER_HEIGHT / 2,
    );

    context.strokeStyle = theme.line;
    context.lineWidth = 1;
    context.beginPath();
    const separator = Math.round(top + panelHeight) + 0.5;
    context.moveTo(0, separator);
    context.lineTo(this.width, separator);
    context.stroke();
  }

  private drawColumn(
    context: CanvasRenderingContext2D,
    column: Column,
    plotTop: number,
    plotHeight: number,
    emphasized: boolean,
  ): void {
    const dataset = this.dataset;
    if (!dataset) return;
    const domainValues = dataset.domain.values;
    const values = column.values;
    const rowCount = dataset.rowCount;
    const { min, max } = column.stats;
    const amplitude = max - min || 1;
    const scaleX = this.width / (this.viewMax - this.viewMin);
    const viewMin = this.viewMin;
    const width = this.width;
    const bottom = plotTop + plotHeight;
    const project = (value: number): number => bottom - ((value - min) / amplitude) * plotHeight;

    context.strokeStyle = column.color;
    context.lineWidth = emphasized ? 1.5 : 1.2;
    context.lineJoin = 'round';
    context.lineCap = 'butt';
    context.beginPath();

    if (rowCount > width * 2) {
      // Dense data: draw the per-pixel min/max envelope instead of every segment.
      const buckets = this.bucketCount;
      const minY = this.bucketMinY;
      const maxY = this.bucketMaxY;
      minY.fill(Number.POSITIVE_INFINITY, 0, buckets);
      maxY.fill(Number.NEGATIVE_INFINITY, 0, buckets);
      for (let row = 0; row < rowCount; row++) {
        const domainValue = domainValues[row];
        const value = values[row];
        if (!Number.isFinite(domainValue) || !Number.isFinite(value)) continue;
        const x = (domainValue - viewMin) * scaleX;
        if (x < 0 || x > width) continue;
        const bucket = x >= width ? buckets - 1 : x | 0;
        const y = project(value);
        if (y < minY[bucket]) minY[bucket] = y;
        if (y > maxY[bucket]) maxY[bucket] = y;
      }
      for (let bucket = 0; bucket < buckets; bucket++) {
        const topY = minY[bucket];
        if (topY === Number.POSITIVE_INFINITY) continue;
        let bottomY = maxY[bucket];
        let from = topY;
        if (bottomY - from < 1) {
          const middle = (from + bottomY) / 2;
          from = middle - 0.5;
          bottomY = middle + 0.5;
        }
        const x = bucket + 0.5;
        context.moveTo(x, from);
        context.lineTo(x, bottomY);
      }
    } else {
      let penDown = false;
      for (let row = 0; row < rowCount; row++) {
        const domainValue = domainValues[row];
        const value = values[row];
        if (!Number.isFinite(domainValue) || !Number.isFinite(value)) {
          penDown = false;
          continue;
        }
        const rawX = (domainValue - viewMin) * scaleX;
        const x = rawX < -4 ? -4 : rawX > width + 4 ? width + 4 : rawX;
        const y = project(value);
        if (penDown) {
          context.lineTo(x, y);
        } else {
          context.moveTo(x, y);
          penDown = true;
        }
      }
    }
    context.stroke();
  }


  private drawAxis(
    context: CanvasRenderingContext2D,
    ticks: number[],
    panelsBottom: number,
    height: number,
  ): void {
    const theme = this.theme;
    const scaleX = this.width / (this.viewMax - this.viewMin);
    const baseline = Math.round(panelsBottom) + 0.5;
    context.strokeStyle = theme.line;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(0, baseline);
    context.lineTo(this.width, baseline);
    context.stroke();

    context.font = `11px ${FONT_STACK}`;
    context.fillStyle = theme.muted;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const labelY = panelsBottom + (height - panelsBottom) / 2 + 1;
    for (const tick of ticks) {
      const x = (tick - this.viewMin) * scaleX;
      if (x < 0 || x > this.width) continue;
      const label = formatNumber(tick);
      const half = context.measureText(label).width / 2;
      context.fillText(label, clamp(x, half + 2, Math.max(half + 2, this.width - half - 2)), labelY);
    }
  }

  private canvasPoint(event: MouseEvent | PointerEvent): PointerPosition {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    this.canvas.addEventListener('pointermove', (event) => {
      if (this.drag && event.pointerId === this.drag.pointerId) {
        this.updateDrag(event.clientX);
        return;
      }
      const point = this.canvasPoint(event);
      this.updateHover(point.x, point.y);
    });
    this.canvas.addEventListener('pointerup', (event) => this.endDrag(event));
    this.canvas.addEventListener('pointercancel', (event) => this.endDrag(event));
    this.canvas.addEventListener('pointerleave', () => {
      if (this.drag) return;
      this.pointer = null;
      this.hoverRow = -1;
      this.hideTooltip();
      this.scheduleOverlay();
    });
    this.canvas.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
    this.canvas.addEventListener('dblclick', () => {
      if (!this.canZoom()) return;
      this.resetView();
      this.scheduleRender();
    });
  }

  private onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || !this.canZoom()) return;
    const point = this.canvasPoint(event);
    this.drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startViewMin: this.viewMin,
      startViewMax: this.viewMax,
    };
    this.pointer = point;
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.classList.add('dragging');
    this.hoverRow = -1;
    this.hideTooltip();
    this.scheduleOverlay();
  }

  private endDrag(event: PointerEvent): void {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    this.drag = null;
    if (this.canvas.hasPointerCapture(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId);
    }
    this.canvas.classList.remove('dragging');
    const point = this.canvasPoint(event);
    this.updateHover(point.x, point.y);
  }

  private updateDrag(clientX: number): void {
    const drag = this.drag;
    if (!drag) return;
    const range = drag.startViewMax - drag.startViewMin;
    const shift = (-(clientX - drag.startX) / Math.max(1, this.width)) * range;
    const min = clamp(drag.startViewMin + shift, this.domainMin, this.domainMax - range);
    const max = min + range;
    if (min === this.viewMin && max === this.viewMax) return;
    this.viewMin = min;
    this.viewMax = max;
    this.scheduleRender();
  }

  private onWheel(event: WheelEvent): void {
    if (!this.canZoom()) return;
    event.preventDefault();
    const domainRange = this.domainMax - this.domainMin;
    const range = this.viewMax - this.viewMin;
    const delta =
      event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 100 : event.deltaY;
    const minRange = domainRange * MIN_ZOOM_FRACTION;
    const nextRange = clamp(range * Math.exp(delta * 0.0015), minRange, domainRange);
    if (nextRange === range) return;
    const point = this.canvasPoint(event);
    if (nextRange >= domainRange) {
      this.viewMin = this.domainMin;
      this.viewMax = this.domainMax;
    } else {
      const anchor = this.viewMin + (clamp(point.x, 0, this.width) / Math.max(1, this.width)) * range;
      const ratio = (anchor - this.viewMin) / range;
      let min = anchor - ratio * nextRange;
      let max = min + nextRange;
      if (min < this.domainMin) {
        min = this.domainMin;
        max = min + nextRange;
      }
      if (max > this.domainMax) {
        max = this.domainMax;
        min = max - nextRange;
      }
      this.viewMin = min;
      this.viewMax = max;
    }
    this.pointer = point;
    this.scheduleRender();
  }


  private findNearestRow(pixelX: number): number {
    const buckets = this.bucketCount;
    if (buckets === 0) return -1;
    const start = clamp(Math.floor(pixelX), 0, buckets - 1);
    const nearest = this.nearestRow;
    if (nearest[start] >= 0) return nearest[start];
    for (let offset = 1; offset < buckets; offset++) {
      const left = start - offset;
      if (left >= 0 && nearest[left] >= 0) return nearest[left];
      const right = start + offset;
      if (right < buckets && nearest[right] >= 0) return nearest[right];
    }
    return -1;
  }

  private updateHover(x: number, y: number): void {
    this.pointer = { x, y };
    if (this.drag || !this.dataset) {
      this.hoverRow = -1;
      this.hideTooltip();
      this.scheduleOverlay();
      return;
    }
    const row = this.findNearestRow(x);
    if (row !== this.hoverRow) {
      this.hoverRow = row;
      if (row < 0) this.hideTooltip();
      else this.updateTooltip(row);
    }
    if (row >= 0) this.positionTooltip(x, y);
    this.scheduleOverlay();
  }

  private updateTooltip(row: number): void {
    const dataset = this.dataset;
    if (!dataset) return;
    const domainValue = dataset.domain.values[row];
    this.tooltipHead.textContent = `${dataset.domain.title} = ${formatNumber(domainValue)}`;
    this.tooltipBody.textContent = '';
    for (const column of this.legendColumns) {
      const line = document.createElement('div');
      line.className = 'tooltip-row';
      const swatch = document.createElement('i');
      swatch.style.background = column.color;
      const name = document.createElement('span');
      name.textContent = column.title;
      const value = document.createElement('b');
      const cell = column.values[row];
      value.textContent = Number.isFinite(cell) ? formatNumber(cell) : '–';
      line.append(swatch, name, value);
      this.tooltipBody.appendChild(line);
    }
    this.tooltip.hidden = false;
  }

  private positionTooltip(x: number, y: number): void {
    const tooltipWidth = this.tooltip.offsetWidth;
    const tooltipHeight = this.tooltip.offsetHeight;
    let left = x + 14;
    if (left + tooltipWidth > this.width) left = x - tooltipWidth - 14;
    left = clamp(left, 0, Math.max(0, this.width - tooltipWidth));
    let top = y - tooltipHeight - 12;
    if (top < 0) top = y + 18;
    top = clamp(top, 0, Math.max(0, this.height - tooltipHeight));
    this.tooltip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  private hideTooltip(): void {
    this.tooltip.hidden = true;
  }

  private drawOverlay(): void {
    if (!this.dataset || this.width === 0) return;
    const context = this.context;
    this.blit();
    const row = this.hoverRow;
    if (row < 0 || this.drag) return;
    const domainValue = this.dataset.domain.values[row];
    if (!Number.isFinite(domainValue)) return;
    const x = this.mapX(domainValue);
    const panelsBottom = this.panels.length * this.panelHeight;
    const theme = this.theme;
    context.save();
    context.strokeStyle = theme.muted;
    context.lineWidth = 1;
    context.setLineDash([4, 4]);
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, panelsBottom);
    context.stroke();
    context.setLineDash([]);
    for (let index = 0; index < this.panels.length; index++) {
      const panel = this.panels[index];
      const top = index * this.panelHeight;
      const plotTop = top + HEADER_HEIGHT;
      const plotBottom = top + this.panelHeight - BOTTOM_PADDING;
      const plotHeight = Math.max(1, plotBottom - plotTop);
      for (const column of panel.columns) {
        const value = column.values[row];
        if (!Number.isFinite(value)) continue;
        const { min, max } = column.stats;
        const amplitude = max - min || 1;
        const y = plotBottom - ((value - min) / amplitude) * plotHeight;
        context.beginPath();
        context.arc(x, y, 3, 0, Math.PI * 2);
        context.fillStyle = column.color;
        context.fill();
        context.lineWidth = 2;
        context.strokeStyle = theme.background;
        context.stroke();
      }
    }
    context.restore();
  }
}

