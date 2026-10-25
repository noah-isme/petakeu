export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(value);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(value);
}

const COMPACT_UNITS: ReadonlyArray<{ threshold: number; suffix: string }> = [
  { threshold: 1e12, suffix: "T" },
  { threshold: 1e9, suffix: "M" },
  { threshold: 1e6, suffix: "jt" },
  { threshold: 1e3, suffix: "rb" }
];

function formatCompactDecimal(value: number, digits: number): string {
  return new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  })
    .format(value)
    .replace(/,0+$/, "");
}

/**
 * Short rupiah for cards: "Rp 950", "Rp 12,5 rb", "Rp 3,4 jt", "Rp 16,8 M", "Rp 1,2 T".
 * Tables keep the full `formatCurrency`. Missing or non-finite values render "—".
 */
export function formatCurrencyCompact(
  value: number | null | undefined,
  { digits = 1 }: { digits?: number } = {}
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  const factor = 10 ** digits;

  // Smallest unit first so a value that rounds up (999.999.999 -> 1.000 jt) is promoted (-> 1 M).
  let unitIndex = COMPACT_UNITS.findIndex((unit) => abs >= unit.threshold);
  if (unitIndex === -1) {
    if (Math.round(abs) < 1e3) return `${sign}Rp ${formatCompactDecimal(Math.round(abs), 0)}`;
    unitIndex = COMPACT_UNITS.length - 1;
  }
  let scaled = Math.round((abs / COMPACT_UNITS[unitIndex].threshold) * factor) / factor;
  if (scaled >= 1e3 && unitIndex > 0) {
    unitIndex -= 1;
    scaled = Math.round((abs / COMPACT_UNITS[unitIndex].threshold) * factor) / factor;
  }
  return `${sign}Rp ${formatCompactDecimal(scaled, digits)} ${COMPACT_UNITS[unitIndex].suffix}`;
}
