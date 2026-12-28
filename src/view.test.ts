import { describe, expect, test } from 'bun:test';
import {
  MIN_ZOOM_FRACTION,
  buildEnvelope,
  buildNearestRowLookup,
  createView,
  panView,
  zoomView,
  type ValueRange,
} from './view';

const domain: ValueRange = { min: 0, max: 100 };

describe('createView', () => {
  test('uses the domain range', () => {
    expect(createView(0, 100)).toEqual({ min: 0, max: 100 });
    expect(createView(-5, 5)).toEqual({ min: -5, max: 5 });
  });

  test('expands degenerate or invalid domains around the minimum', () => {
    expect(createView(5, 5)).toEqual({ min: 4.5, max: 5.5 });
    expect(createView(5, 3)).toEqual({ min: 4.5, max: 5.5 });
    const invalid = createView(Number.NaN, 1);
    expect(Number.isNaN(invalid.min)).toBe(true);
    expect(Number.isNaN(invalid.max)).toBe(true);
  });
});

describe('zoomView', () => {
  test('zooms around the anchor while keeping its relative position', () => {
    const view: ValueRange = { min: 0, max: 100 };
    const next = zoomView(view, domain, 25, 0.5);
    expect(next).toEqual({ min: 12.5, max: 62.5 });
    expect((25 - next.min) / (next.max - next.min)).toBeCloseTo(0.25, 12);
  });

  test('zooms out but never beyond the domain', () => {
    expect(zoomView({ min: 10, max: 20 }, domain, 15, 100)).toEqual({ min: 0, max: 100 });
    expect(zoomView({ min: 0, max: 20 }, domain, 15, 5)).toEqual({ min: 0, max: 100 });
  });

  test('clamps to the domain boundaries', () => {
    expect(zoomView({ min: 0, max: 100 }, domain, 0, 0.5)).toEqual({ min: 0, max: 50 });
    expect(zoomView({ min: 0, max: 100 }, domain, 100, 0.5)).toEqual({ min: 50, max: 100 });
  });

  test('respects the minimum zoom window', () => {
    let view: ValueRange = { min: 0, max: 100 };
    for (let i = 0; i < 200; i++) view = zoomView(view, domain, 50, 0.5);
    expect(view.max - view.min).toBeCloseTo(100 * MIN_ZOOM_FRACTION, 12);
    expect(zoomView(view, domain, 50, 0.5)).toBe(view);
  });

  test('returns the same view when nothing changes', () => {
    const view: ValueRange = { min: 0, max: 100 };
    expect(zoomView(view, domain, 50, 1)).toBe(view);
    expect(zoomView(view, { min: 5, max: 5 }, 50, 0.5)).toBe(view);
    expect(zoomView(view, domain, 50, 0)).toBe(view);
  });
});

describe('panView', () => {
  test('moves the view opposite to the drag direction', () => {
    const view: ValueRange = { min: 10, max: 20 };
    const draggedRight = panView(view, domain, 10, 100);
    expect(draggedRight.min).toBeCloseTo(9, 12);
    expect(draggedRight.max).toBeCloseTo(19, 12);
    const draggedLeft = panView(view, domain, -10, 100);
    expect(draggedLeft.min).toBeCloseTo(11, 12);
    expect(draggedLeft.max).toBeCloseTo(21, 12);
  });

  test('clamps to the domain', () => {
    expect(panView({ min: 0, max: 10 }, domain, 50, 100)).toEqual({ min: 0, max: 10 });
    expect(panView({ min: 90, max: 100 }, domain, -50, 100)).toEqual({ min: 90, max: 100 });
    expect(panView({ min: 40, max: 60 }, domain, -10, 100)).toEqual({ min: 42, max: 62 });
  });

  test('cannot pan when the whole domain is visible', () => {
    expect(panView({ min: 0, max: 100 }, domain, 30, 100)).toEqual({ min: 0, max: 100 });
    expect(panView({ min: 0, max: 100 }, domain, -30, 100)).toEqual({ min: 0, max: 100 });
  });

  test('returns the same view when nothing changes or the domain is degenerate', () => {
    const view: ValueRange = { min: 10, max: 20 };
    expect(panView(view, domain, 0, 100)).toBe(view);
    expect(panView(view, { min: 5, max: 5 }, 10, 100)).toBe(view);
  });
});

const lookup = (
  domainValues: number[],
  rowCount: number,
  viewMin: number,
  viewMax: number,
  width: number,
  buckets: number,
): { nearest: Int32Array; best: Float64Array } => {
  const nearest = new Int32Array(buckets);
  const best = new Float64Array(buckets);
  buildNearestRowLookup(
    Float64Array.from(domainValues),
    rowCount,
    viewMin,
    viewMax,
    width,
    buckets,
    nearest,
    best,
  );
  return { nearest, best };
};

describe('buildNearestRowLookup', () => {
  test('maps pixel buckets to the row inside that bucket', () => {
    const { nearest } = lookup([0, 1, 2, 3], 4, 0, 3, 300, 300);
    expect(nearest[0]).toBe(0);
    expect(nearest[99]).toBe(-1);
    expect(nearest[100]).toBe(1);
    expect(nearest[150]).toBe(-1);
    expect(nearest[200]).toBe(2);
    expect(nearest[299]).toBe(3);
  });

  test('includes the row at the domain maximum in the last bucket', () => {
    const { nearest } = lookup([0, 2], 2, 0, 2, 100, 100);
    expect(nearest[0]).toBe(0);
    expect(nearest[99]).toBe(1);
  });

  test('ignores non-finite values, rows outside the view and leaves gaps empty', () => {
    const { nearest } = lookup([Number.NaN, 0, 1, 2, Number.NaN, 3], 6, 1, 2, 100, 100);
    expect(nearest[0]).toBe(2);
    expect(nearest[99]).toBe(3);
    expect(Array.from(nearest.slice(1, 99)).every((row) => row === -1)).toBe(true);
  });

  test('handles non-monotonic domains', () => {
    const { nearest } = lookup([0, 2, 1], 3, 0, 2, 200, 200);
    expect(nearest[0]).toBe(0);
    expect(nearest[100]).toBe(2);
    expect(nearest[199]).toBe(1);
  });

  test('resets previous state when reused', () => {
    const nearest = new Int32Array(10);
    const best = new Float64Array(10);
    buildNearestRowLookup(Float64Array.from([0, 1]), 2, 0, 1, 10, 10, nearest, best);
    expect(nearest[9]).toBe(1);
    buildNearestRowLookup(Float64Array.from([0.5]), 1, 0, 1, 10, 10, nearest, best);
    expect(nearest[9]).toBe(-1);
    expect(nearest[5]).toBe(0);
  });
});

const envelope = (
  domainValues: number[],
  values: number[],
  rowCount: number,
  viewMin: number,
  viewMax: number,
  width: number,
  buckets: number,
  project: (value: number) => number = (value) => value,
): { minY: Float64Array; maxY: Float64Array } => {
  const minY = new Float64Array(buckets);
  const maxY = new Float64Array(buckets);
  buildEnvelope(
    Float64Array.from(domainValues),
    Float64Array.from(values),
    rowCount,
    viewMin,
    width / (viewMax - viewMin),
    width,
    buckets,
    project,
    minY,
    maxY,
  );
  return { minY, maxY };
};

describe('buildEnvelope', () => {
  test('computes min and max per pixel bucket', () => {
    const { minY, maxY } = envelope([0, 1, 2, 3], [0, 10, -5, 5], 4, 0, 3, 3, 3);
    expect([minY[0], maxY[0]]).toEqual([0, 0]);
    expect([minY[1], maxY[1]]).toEqual([10, 10]);
    expect([minY[2], maxY[2]]).toEqual([-5, 5]);
  });

  test('leaves buckets without data as ±Infinity', () => {
    const { minY, maxY } = envelope([0, 2], [1, 2], 2, 0, 4, 4, 4);
    expect(minY[1]).toBe(Number.POSITIVE_INFINITY);
    expect(maxY[1]).toBe(Number.NEGATIVE_INFINITY);
    expect(minY[2]).toBe(2);
    expect(minY[3]).toBe(Number.POSITIVE_INFINITY);
  });

  test('skips non-finite rows and rows outside the view', () => {
    const { minY, maxY } = envelope(
      [Number.NaN, -1, 1, 5, 2],
      [Number.NaN, 100, 3, 4, 7],
      5,
      0,
      3,
      3,
      3,
    );
    expect(minY[0]).toBe(Number.POSITIVE_INFINITY);
    expect([minY[1], maxY[1]]).toEqual([3, 3]);
    expect([minY[2], maxY[2]]).toEqual([7, 7]);
  });

  test('puts the row at the view maximum into the last bucket', () => {
    const { minY, maxY } = envelope([0, 3], [-2, 9], 2, 0, 3, 30, 30);
    expect(minY[0]).toBe(-2);
    expect(minY[29]).toBe(9);
    expect(maxY[29]).toBe(9);
  });

  test('uses the projection function', () => {
    const { minY, maxY } = envelope([0, 1], [0, 10], 2, 0, 1, 2, 2, (value) => 100 - value);
    expect(minY[0]).toBe(100);
    expect(maxY[0]).toBe(100);
    expect([minY[1], maxY[1]]).toEqual([90, 90]);
  });
});

