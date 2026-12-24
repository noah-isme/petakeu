import { formatCurrency, formatCurrencyCompact } from "../../lib/format";

export interface RupiahProps {
  value: number | null | undefined;
  /** Short form ("Rp 16,8 M") with the full amount in `title`. Defaults to `true`. */
  compact?: boolean;
  /** Public viewers never see amounts: renders "Data terbatas". */
  publicMode?: boolean;
  className?: string;
}

/** The one way to render a rupiah amount: tabular digits, full value on hover, "—" when missing. */
export function Rupiah({ value, compact = true, publicMode = false, className }: RupiahProps) {
  const classes = className ? `tabular-nums ${className}` : "tabular-nums";

  if (publicMode) {
    return <span className={classes}>Data terbatas</span>;
  }
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className={classes}>—</span>;
  }

  const full = formatCurrency(value);
  return (
    <span className={classes} title={full}>
      {compact ? formatCurrencyCompact(value) : full}
    </span>
  );
}
