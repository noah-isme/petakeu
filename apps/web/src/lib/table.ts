import { useCallback, useState } from "react";

export type SortDirection = "asc" | "desc";

export interface SortState<K extends string> {
  key: K | null;
  dir: SortDirection;
}

export type SortValue = string | number | null | undefined;

const collator = new Intl.Collator("id-ID", { sensitivity: "base", numeric: true });

function isMissing(value: SortValue): value is null | undefined {
  return value === null || value === undefined || (typeof value === "number" && !Number.isFinite(value));
}

function compareValues(left: SortValue, right: SortValue): number {
  if (typeof left === "number" && typeof right === "number") return left - right;
  return collator.compare(String(left), String(right));
}

/**
 * Stable sort by `accessor(row, key)`. Missing values (null, undefined, NaN)
 * always sort last regardless of direction; ties keep their input order.
 * A null key returns a copy in input order.
 */
export function sortRows<T, K extends string>(
  rows: readonly T[],
  key: K | null,
  dir: SortDirection,
  accessor: (row: T, key: K) => SortValue
): T[] {
  if (key === null) return [...rows];
  const sign = dir === "asc" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, value: accessor(row, key) }))
    .sort((left, right) => {
      const leftMissing = isMissing(left.value);
      const rightMissing = isMissing(right.value);
      if (leftMissing || rightMissing) {
        if (leftMissing && rightMissing) return left.index - right.index;
        return leftMissing ? 1 : -1;
      }
      return sign * compareValues(left.value, right.value) || left.index - right.index;
    })
    .map((entry) => entry.row);
}

export interface Page<T> {
  rows: T[];
  /** 1-based page actually shown (clamped into range). */
  page: number;
  pageCount: number;
  total: number;
  /** 1-based index of the first row shown; 0 when there are no rows. */
  start: number;
  /** 1-based index of the last row shown; 0 when there are no rows. */
  end: number;
}

/** Slice `rows` into 1-based page `page` of `size`; out-of-range pages are clamped. */
export function paginate<T>(rows: readonly T[], page: number, size: number): Page<T> {
  const pageSize = Math.max(1, Math.floor(size));
  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const requested = Number.isFinite(page) ? Math.floor(page) : 1;
  const current = Math.min(pageCount, Math.max(1, requested));
  const offset = (current - 1) * pageSize;
  const slice = rows.slice(offset, offset + pageSize);
  return {
    rows: slice,
    page: current,
    pageCount,
    total,
    start: slice.length > 0 ? offset + 1 : 0,
    end: offset + slice.length
  };
}

/** Next sort state when a header is clicked: same key flips, a new key starts at `initialDir`. */
export function nextSortState<K extends string>(current: SortState<K>, key: K, initialDir: SortDirection = "asc"): SortState<K> {
  if (current.key === key) return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  return { key, dir: initialDir };
}

export function useSortState<K extends string>(initialKey: K | null = null, initialDir: SortDirection = "asc") {
  const [sort, setSort] = useState<SortState<K>>({ key: initialKey, dir: initialDir });
  const toggleSort = useCallback(
    (key: K, firstDir: SortDirection = "asc") => setSort((current) => nextSortState(current, key, firstDir)),
    []
  );
  return { sort, toggleSort, setSort };
}
