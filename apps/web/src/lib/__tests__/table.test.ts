import { describe, expect, it } from "vitest";

import { nextSortState, paginate, sortRows } from "../table";

interface Row {
  id: string;
  name: string;
  amount: number | null;
}

const rows: Row[] = [
  { id: "a", name: "Bandung", amount: 10 },
  { id: "b", name: "aceh", amount: null },
  { id: "c", name: "Cirebon", amount: 5 },
  { id: "d", name: "Depok", amount: 10 },
  { id: "e", name: "Bekasi", amount: 5 }
];

const accessor = (row: Row, key: "name" | "amount") => row[key];

describe("sortRows", () => {
  it("sorts numbers ascending and descending with missing values last", () => {
    expect(sortRows(rows, "amount", "asc", accessor).map((row) => row.id)).toEqual(["c", "e", "a", "d", "b"]);
    expect(sortRows(rows, "amount", "desc", accessor).map((row) => row.id)).toEqual(["a", "d", "c", "e", "b"]);
  });

  it("is stable: ties keep input order in both directions", () => {
    const asc = sortRows(rows, "amount", "asc", accessor).map((row) => row.id);
    const desc = sortRows(rows, "amount", "desc", accessor).map((row) => row.id);
    expect(asc.indexOf("c")).toBeLessThan(asc.indexOf("e"));
    expect(asc.indexOf("a")).toBeLessThan(asc.indexOf("d"));
    expect(desc.indexOf("a")).toBeLessThan(desc.indexOf("d"));
    expect(desc.indexOf("c")).toBeLessThan(desc.indexOf("e"));
  });

  it("sorts strings case-insensitively", () => {
    expect(sortRows(rows, "name", "asc", accessor).map((row) => row.name)).toEqual(["aceh", "Bandung", "Bekasi", "Cirebon", "Depok"]);
    expect(sortRows(rows, "name", "desc", accessor).map((row) => row.name)).toEqual(["Depok", "Cirebon", "Bekasi", "Bandung", "aceh"]);
  });

  it("returns a copy in input order for a null key and never mutates the input", () => {
    const input = [...rows];
    const result = sortRows(input, null, "asc", accessor);
    expect(result).toEqual(rows);
    expect(result).not.toBe(input);
    sortRows(input, "amount", "desc", accessor);
    expect(input).toEqual(rows);
  });
});

describe("paginate", () => {
  const items = Array.from({ length: 514 }, (_, index) => index + 1);

  it("returns the requested page with 1-based bounds", () => {
    const first = paginate(items, 1, 50);
    expect(first.rows).toHaveLength(50);
    expect(first).toMatchObject({ page: 1, pageCount: 11, total: 514, start: 1, end: 50 });
    const second = paginate(items, 2, 50);
    expect(second.rows[0]).toBe(51);
    expect(second).toMatchObject({ start: 51, end: 100 });
  });

  it("returns a short last page", () => {
    const last = paginate(items, 11, 50);
    expect(last.rows).toHaveLength(14);
    expect(last).toMatchObject({ page: 11, start: 501, end: 514 });
  });

  it("clamps out-of-range pages", () => {
    expect(paginate(items, 99, 50).page).toBe(11);
    expect(paginate(items, 0, 50).page).toBe(1);
    expect(paginate(items, -3, 50).page).toBe(1);
    expect(paginate(items, Number.NaN, 50).page).toBe(1);
  });

  it("handles an empty list", () => {
    expect(paginate([], 3, 50)).toEqual({ rows: [], page: 1, pageCount: 1, total: 0, start: 0, end: 0 });
  });
});

describe("nextSortState", () => {
  it("flips direction on the same key and starts a new key at the initial direction", () => {
    expect(nextSortState({ key: "name", dir: "asc" }, "name")).toEqual({ key: "name", dir: "desc" });
    expect(nextSortState({ key: "name", dir: "desc" }, "name")).toEqual({ key: "name", dir: "asc" });
    expect(nextSortState({ key: "name", dir: "asc" }, "amount", "desc")).toEqual({ key: "amount", dir: "desc" });
    expect(nextSortState<"name">({ key: null, dir: "asc" }, "name")).toEqual({ key: "name", dir: "asc" });
  });
});
