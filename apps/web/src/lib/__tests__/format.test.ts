import { describe, expect, it } from "vitest";

import { formatCurrencyCompact } from "../format";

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
