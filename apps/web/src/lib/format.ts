export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(value);
}

/** "16.840.000" with up to `digits` fraction digits (default 0). */
export function formatNumber(value: number, { digits = 0 }: { digits?: number } = {}): string {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: digits }).format(value);
}

type DateInput = string | Date | null | undefined;

function toValidDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const dateTimeFormatter = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" });
const dateFormatter = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" });
const dateLongFormatter = new Intl.DateTimeFormat("id-ID", { dateStyle: "long" });
const timeFormatter = new Intl.DateTimeFormat("id-ID", { timeStyle: "short" });

/** "12 Agu 2026, 08.00"; nilai kosong atau tidak valid menjadi "—". */
export function formatDateTime(value: DateInput): string {
  const date = toValidDate(value);
  return date ? dateTimeFormatter.format(date) : "—";
}

/** "12 Agu 2026"; nilai kosong atau tidak valid menjadi "—". */
export function formatDate(value: DateInput): string {
  const date = toValidDate(value);
  return date ? dateFormatter.format(date) : "—";
}

/** "25 Oktober 2026" (surat); nilai kosong atau tidak valid menjadi "—". */
export function formatDateLong(value: DateInput): string {
  const date = toValidDate(value);
  return date ? dateLongFormatter.format(date) : "—";
}

/** "08.00"; nilai kosong atau tidak valid menjadi "—". */
export function formatTime(value: DateInput): string {
  const date = toValidDate(value);
  return date ? timeFormatter.format(date) : "—";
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
