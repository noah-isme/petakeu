/**
 * Client-side choropleth classification (plan Step C.1).
 *
 * The server classifies by quantile (`geo-service.ts` `buildQuantileBins`);
 * Jenks natural breaks is computed here from the feature values already in
 * the choropleth payload, so switching method never hits the network.
 */

export type ClassificationMethod = "quantile" | "jenks";

/** Same shape as the server's `metadata.legend.ranges[]`, plus the class index. */
export interface ClassRange {
  classIndex: number;
  min: number;
  max: number;
  label: string;
}

export interface ClassLegend {
  method: ClassificationMethod;
  /** Upper bound of each class (last = max). */
  bins: number[];
  labels: string[];
  ranges: ClassRange[];
}

function sortedFinite(values: number[]): number[] {
  return values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
}

/**
 * Fisher–Jenks natural breaks (dynamic programming over the sorted values).
 * Returns up to `k` class upper bounds in ascending order; the last bound is
 * the maximum. When there are fewer distinct values than `k`, each distinct
 * value becomes its own class (so fewer than `k` bounds are returned).
 */
export function jenksBreaks(values: number[], k: number): number[] {
  const data = sortedFinite(values);
  const classes = Math.max(1, Math.floor(k));
  if (data.length === 0) return [];

  const distinct = [...new Set(data)];
  if (distinct.length <= classes) return distinct;

  const n = data.length;
  // 1-indexed matrices: lower[l][j] = first element index of class j in the
  // optimal partition of data[0..l-1] into j classes; variance = its cost.
  const lower: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(classes + 1).fill(0));
  const variance: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(classes + 1).fill(0));
  for (let j = 1; j <= classes; j++) {
    lower[1][j] = 1;
    variance[1][j] = 0;
    for (let i = 2; i <= n; i++) variance[i][j] = Number.POSITIVE_INFINITY;
  }

  for (let l = 2; l <= n; l++) {
    let sum = 0;
    let sumSquares = 0;
    let count = 0;
    let cost = 0;
    for (let m = 1; m <= l; m++) {
      const start = l - m + 1;
      const value = data[start - 1];
      sum += value;
      sumSquares += value * value;
      count += 1;
      cost = sumSquares - (sum * sum) / count;
      const previous = start - 1;
      if (previous !== 0) {
        for (let j = 2; j <= classes; j++) {
          const candidate = cost + variance[previous][j - 1];
          if (variance[l][j] >= candidate) {
            lower[l][j] = start;
            variance[l][j] = candidate;
          }
        }
      }
    }
    lower[l][1] = 1;
    variance[l][1] = cost;
  }

  const breaks = new Array<number>(classes).fill(0);
  breaks[classes - 1] = data[n - 1];
  let end = n;
  for (let j = classes; j >= 2; j--) {
    const start = lower[end][j];
    breaks[j - 2] = data[Math.max(0, start - 2)];
    end = start - 1;
  }

  const unique = [...new Set(breaks)].sort((a, b) => a - b);
  if (unique[unique.length - 1] !== data[n - 1]) unique.push(data[n - 1]);
  return unique;
}

/** Index of the first class whose upper bound is ≥ `value` (server `resolveQuantileIndex` semantics). */
export function classIndexFor(value: number, breaks: number[]): number {
  if (breaks.length === 0) return 0;
  for (let index = 0; index < breaks.length; index++) {
    if (value <= breaks[index]) return index;
  }
  return breaks.length - 1;
}

/**
 * Legend for `breaks`: class 0 starts at `minValue` (defaults to its own upper
 * bound), every other class starts at the previous upper bound — the same
 * min/max convention as the server's quantile ranges.
 */
export function buildLegendRanges(breaks: number[], method: ClassificationMethod, minValue?: number): ClassLegend {
  const ranges = breaks.map(
    (max, classIndex): ClassRange => ({
      classIndex,
      min: classIndex === 0 ? Math.min(minValue ?? max, max) : breaks[classIndex - 1],
      max,
      label: `Kelas ${classIndex + 1}`
    })
  );
  return { method, bins: [...breaks], labels: ranges.map((range) => range.label), ranges };
}
