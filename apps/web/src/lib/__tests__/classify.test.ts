import { describe, expect, it } from "vitest";

import { buildLegendRanges, classIndexFor, jenksBreaks } from "../classify";

describe("jenksBreaks", () => {
  it("finds the natural gaps in a clustered dataset", () => {
    expect(jenksBreaks([1, 2, 3, 10, 11, 12, 20, 21, 22], 3)).toEqual([3, 12, 22]);
  });

  it("is independent of input order and ignores non-finite values", () => {
    expect(jenksBreaks([22, 1, Number.NaN, 12, 3, 20, 11, 2, 21, 10, Number.POSITIVE_INFINITY], 3)).toEqual([3, 12, 22]);
  });

  it("separates an outlier into its own class", () => {
    const breaks = jenksBreaks([5, 6, 7, 8, 9, 10, 11, 12, 1000], 2);
    expect(breaks).toEqual([12, 1000]);
  });

  it("handles ties without producing duplicate bounds", () => {
    const breaks = jenksBreaks([4, 4, 4, 4, 9, 9, 9, 30, 30, 31], 3);
    expect(breaks).toEqual([4, 9, 31]);
    expect(new Set(breaks).size).toBe(breaks.length);
  });

  it("returns one class per distinct value when k exceeds the distinct count", () => {
    expect(jenksBreaks([7, 7, 3, 3, 3], 5)).toEqual([3, 7]);
    expect(jenksBreaks([42], 5)).toEqual([42]);
  });

  it("returns [] for no values and the max as the last bound otherwise", () => {
    expect(jenksBreaks([], 5)).toEqual([]);
    const values = Array.from({ length: 550 }, (_, index) => ((index * 7919) % 1000) * 1_000_000);
    const breaks = jenksBreaks(values, 5);
    expect(breaks).toHaveLength(5);
    expect(breaks[breaks.length - 1]).toBe(Math.max(...values));
    expect([...breaks].sort((a, b) => a - b)).toEqual(breaks);
  });
});

describe("classIndexFor", () => {
  const breaks = [3, 12, 22];

  it("maps values to the first class whose upper bound covers them", () => {
    expect(classIndexFor(1, breaks)).toBe(0);
    expect(classIndexFor(3, breaks)).toBe(0);
    expect(classIndexFor(3.5, breaks)).toBe(1);
    expect(classIndexFor(22, breaks)).toBe(2);
    expect(classIndexFor(99, breaks)).toBe(2);
    expect(classIndexFor(5, [])).toBe(0);
  });

  it("is monotonic non-decreasing in the value", () => {
    const values = [0, 1, 2, 3, 4, 10, 11, 12, 13, 20, 21, 22, 30];
    const indices = values.map((value) => classIndexFor(value, breaks));
    for (let index = 1; index < indices.length; index++) {
      expect(indices[index]).toBeGreaterThanOrEqual(indices[index - 1]);
    }
  });
});

describe("buildLegendRanges", () => {
  it("produces server-shaped ranges with contiguous bounds", () => {
    expect(buildLegendRanges([3, 12, 22], "jenks", 1)).toEqual({
      method: "jenks",
      bins: [3, 12, 22],
      labels: ["Kelas 1", "Kelas 2", "Kelas 3"],
      ranges: [
        { classIndex: 0, min: 1, max: 3, label: "Kelas 1" },
        { classIndex: 1, min: 3, max: 12, label: "Kelas 2" },
        { classIndex: 2, min: 12, max: 22, label: "Kelas 3" }
      ]
    });
  });

  it("starts class 0 at its own bound when no minimum is given", () => {
    expect(buildLegendRanges([5], "quantile").ranges).toEqual([{ classIndex: 0, min: 5, max: 5, label: "Kelas 1" }]);
  });
});
