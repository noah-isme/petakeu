import { describe, expect, it } from "vitest";

import {
  formatCurrency,
  formatCurrencyCompact,
  formatDate,
  formatDateLong,
  formatDateTime,
  formatNumber,
  formatTime
} from "../format";

// Intl emits NBSP / narrow NBSP; normalise before comparing.
const norm = (value: string) => value.replace(/[\s\u00a0\u202f]+/g, " ");

describe("formatCurrency / formatNumber", () => {
  it("formats rupiah without decimals", () => {
    expect(norm(formatCurrency(16_840_000))).toBe("Rp 16.840.000");
    expect(norm(formatCurrency(0))).toBe("Rp 0");
  });

  it("formats plain numbers with id-ID separators", () => {
    expect(formatNumber(1_234_567)).toBe("1.234.567");
    expect(formatNumber(12.6)).toBe("13");
  });

  it("accepts a digits option for fraction digits (default stays 0)", () => {
    expect(formatNumber(12.34, { digits: 1 })).toBe("12,3");
    expect(formatNumber(99.95, { digits: 1 })).toBe("100");
    expect(formatNumber(1_234.5678, { digits: 2 })).toBe("1.234,57");
    expect(formatNumber(12.5, { digits: 0 })).toBe("13");
    expect(formatNumber(-12.34, { digits: 1 })).toBe("-12,3");
  });
});

describe("date formatters", () => {
  const iso = "2026-10-25T12:30:00.000Z";

  it("formats valid values", () => {
    expect(norm(formatDate(iso))).toBe("25 Okt 2026");
    expect(norm(formatDateLong(iso))).toBe("25 Oktober 2026");
    expect(norm(formatDateTime(iso))).toMatch(/^25 Okt 2026,? \d{2}[.:]\d{2}$/);
    expect(norm(formatTime(iso))).toMatch(/^\d{2}[.:]\d{2}$/);
  });

  it("accepts Date instances", () => {
    expect(norm(formatDateLong(new Date(iso)))).toBe("25 Oktober 2026");
  });

  it("renders an em dash for invalid or missing values", () => {
    for (const fn of [formatDate, formatDateLong, formatDateTime, formatTime]) {
      expect(fn("not-a-date")).toBe("—");
      expect(fn(null)).toBe("—");
      expect(fn(undefined)).toBe("—");
      expect(fn("")).toBe("—");
    }
  });
});

describe("formatCurrencyCompact", () => {
  it("formats each unit with id-ID separators", () => {
    expect(formatCurrencyCompact(950)).toBe("Rp 950");
    expect(formatCurrencyCompact(12_500)).toBe("Rp 12,5 rb");
    expect(formatCurrencyCompact(3_400_000)).toBe("Rp 3,4 jt");
    expect(formatCurrencyCompact(16_840_000_000)).toBe("Rp 16,8 M");
    expect(formatCurrencyCompact(1_200_000_000_000)).toBe("Rp 1,2 T");
  });

  it("handles unit boundaries", () => {
    expect(formatCurrencyCompact(999)).toBe("Rp 999");
    expect(formatCurrencyCompact(1000)).toBe("Rp 1 rb");
    expect(formatCurrencyCompact(999_999_999)).toBe("Rp 1 M");
    expect(formatCurrencyCompact(1e12)).toBe("Rp 1 T");
    expect(formatCurrencyCompact(999.6)).toBe("Rp 1 rb");
    expect(formatCurrencyCompact(1_500_000_000_000_000)).toBe("Rp 1.500 T");
  });

  it("keeps the sign for negative values and formats zero", () => {
    expect(formatCurrencyCompact(-3_400_000)).toBe("-Rp 3,4 jt");
    expect(formatCurrencyCompact(-950)).toBe("-Rp 950");
    expect(formatCurrencyCompact(0)).toBe("Rp 0");
  });

  it("rounds and strips a trailing ,0", () => {
    expect(formatCurrencyCompact(1_950_000_000)).toBe("Rp 2 M");
    expect(formatCurrencyCompact(2_000_000)).toBe("Rp 2 jt");
    expect(formatCurrencyCompact(1_234_567, { digits: 2 })).toBe("Rp 1,23 jt");
  });

  it("renders an em dash for missing values", () => {
    expect(formatCurrencyCompact(Number.NaN)).toBe("—");
    expect(formatCurrencyCompact(null)).toBe("—");
    expect(formatCurrencyCompact(undefined)).toBe("—");
    expect(formatCurrencyCompact(Number.POSITIVE_INFINITY)).toBe("—");
  });
});
