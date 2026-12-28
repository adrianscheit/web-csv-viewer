import { clamp } from './util';

export interface ValueRange {
  min: number;
  max: number;
}

export const MIN_ZOOM_FRACTION = 1e-5;

/** Initial view for a domain; a degenerate domain gets a ±0.5 window around its value. */
export const createView = (domainMin: number, domainMax: number): ValueRange => {
  if (
    Number.isFinite(domainMin) &&
    Number.isFinite(domainMax) &&
    domainMax > domainMin
  ) {
    return { min: domainMin, max: domainMax };
  }
  return { min: domainMin - 0.5, max: domainMin + 0.5 };
};

/**
 * Zooms a view around a domain-value anchor. `factor < 1` zooms in, `factor > 1`
 * zooms out. The result never leaves `domain` and never shrinks below
 * `domainRange * MIN_ZOOM_FRACTION`. Returns `view` itself when nothing changes.
 */
export const zoomView = (
  view: ValueRange,
  domain: ValueRange,
  anchor: number,
  factor: number,
): ValueRange => {
  const domainRange = domain.max - domain.min;
  const range = view.max - view.min;
  if (!(domainRange > 0) || !(range > 0) || !(factor > 0)) return view;
  const nextRange = clamp(range * factor, domainRange * MIN_ZOOM_FRACTION, domainRange);
  if (Math.abs(nextRange - range) <= range * 1e-9) return view;
  if (nextRange >= domainRange) return { min: domain.min, max: domain.max };
  const ratio = (anchor - view.min) / range;
  let min = anchor - ratio * nextRange;
  let max = min + nextRange;
  if (min < domain.min) {
    min = domain.min;
    max = min + nextRange;
  }
  if (max > domain.max) {
    max = domain.max;
    min = max - nextRange;
  }
  return { min, max };
};

/**
 * Pans a view by a horizontal pointer delta (pixels). Dragging right moves the
 * content right, i.e. the view window moves left. Clamped to `domain`.
 * Returns `view` itself when nothing changes.
 */
export const panView = (
  view: ValueRange,
  domain: ValueRange,
  deltaPixels: number,
  width: number,
): ValueRange => {
  const range = view.max - view.min;
  if (!(range > 0) || !(domain.max > domain.min)) return view;
  const shift = (-deltaPixels / Math.max(1, width)) * range;
  const min = clamp(view.min + shift, domain.min, domain.max - range);
  const max = min + range;
  if (min === view.min && max === view.max) return view;
  return { min, max };
};

/**
 * Fills `nearest` (bucket → row index) and `best` (bucket → distance to bucket
 * center) for the current horizontal view. Buckets without data stay `-1`.
 * Rows with non-finite domain values or outside the view are ignored; the row
 * exactly at `viewMax` lands in the last bucket.
 */
export const buildNearestRowLookup = (
  domainValues: Float64Array,
  rowCount: number,
  viewMin: number,
  viewMax: number,
  width: number,
  buckets: number,
  nearest: Int32Array,
  best: Float64Array,
): void => {
  nearest.fill(-1, 0, buckets);
  best.fill(Number.POSITIVE_INFINITY, 0, buckets);
  const span = viewMax - viewMin;
  if (!(span > 0) || width <= 0 || buckets <= 0) return;
  const scaleX = width / span;
  for (let row = 0; row < rowCount; row++) {
    const value = domainValues[row];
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
};

/**
 * Collapses a dense series into per-pixel-column min/max `project`ed values.
 * Buckets without data keep `+Infinity` / `-Infinity`. Rendering and hover use
 * the same bucket mapping (rows at `x === width` go into the last bucket).
 */
export const buildEnvelope = (
  domainValues: Float64Array,
  values: Float64Array,
  rowCount: number,
  viewMin: number,
  scaleX: number,
  width: number,
  buckets: number,
  project: (value: number) => number,
  minY: Float64Array,
  maxY: Float64Array,
): void => {
  minY.fill(Number.POSITIVE_INFINITY, 0, buckets);
  maxY.fill(Number.NEGATIVE_INFINITY, 0, buckets);
  if (width <= 0 || buckets <= 0) return;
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
};
