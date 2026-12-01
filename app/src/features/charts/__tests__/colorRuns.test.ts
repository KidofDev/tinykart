import { describe, expect, test } from '@jest/globals';

import { colorRuns } from '../colorRuns';

const scale = ['#000001', '#000002', '#000003', '#000004'] as const;
const line = (ys: number[]) => ys.map((y, x) => ({ x, y }));

describe('colorRuns (speed-coloured chart line)', () => {
  test('one colour per bucket of y over [y0, y1], slow → fast', () => {
    const runs = colorRuns(line([0, 1, 5, 6, 10]), 0, 10, scale);
    expect(runs.map((r) => r.color)).toEqual(['#000001', '#000003', '#000004']);
  });

  test('runs share their joints so the line stays continuous', () => {
    const runs = colorRuns(line([0, 1, 5, 6, 10]), 0, 10, scale);
    expect(runs[0]!.points.at(-1)).toEqual(runs[1]!.points[0]);
    expect(runs[1]!.points.at(-1)).toEqual(runs[2]!.points[0]);
    const x = runs.flatMap((r) => r.points.map((p) => p.x));
    expect(Math.min(...x)).toBe(0);
    expect(Math.max(...x)).toBe(4);
  });

  test('values outside the range clamp to the end colours; a flat line is one run', () => {
    expect(colorRuns(line([-5, -5, 99, 99]), 0, 10, scale).map((r) => r.color)).toEqual([
      '#000001',
      '#000004',
    ]);
    expect(colorRuns(line([3, 3, 3]), 3, 3, scale)).toHaveLength(1);
  });

  test('a single point draws nothing', () => {
    expect(colorRuns(line([4]), 0, 10, scale)).toEqual([]);
  });
});
