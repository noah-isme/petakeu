import { useAnalytics } from "../../hooks/useAnalytics";
import { QueryState, queryStateProps } from "../ui/QueryState";
import { Rupiah } from "../ui/Rupiah";

import { formatPercent } from "./analytics-utils";

import type { AnalyticsTrendPoint } from "../../types/analytics";

interface YtdTargetGaugeProps {
  /** Active period, `YYYY-MM`. */
  period: string;
  publicMode?: boolean;
}

export interface YtdTotals {
  actual: number | null;
  target: number | null;
  /** Percentage of target reached; `null` when no target is set. */
  percentage: number | null;
}

/** Sum actual and target for months from January of `period`'s year up to `period`. */
export function computeYtd(monthlyTrend: AnalyticsTrendPoint[], period: string): YtdTotals {
  const year = period.slice(0, 4);
  let actual = 0;
  let target = 0;
  let hasActual = false;
  let hasTarget = false;
  for (const point of monthlyTrend) {
    if (!point.period.startsWith(`${year}-`) || point.period > period) continue;
    if (point.actual !== null) {
      actual += point.actual;
      hasActual = true;
    }
    if (point.target !== null) {
      target += point.target;
      hasTarget = true;
    }
  }
  const resolvedTarget = hasTarget && target > 0 ? target : null;
  return {
    actual: hasActual ? actual : null,
    target: resolvedTarget,
    percentage: resolvedTarget !== null ? ((hasActual ? actual : 0) / resolvedTarget) * 100 : null
  };
}

/** SVG path of the filled arc on the 0-100% semicircle (centre 50,50, radius 40). */
function arcPath(percentage: number): string {
  const clamped = Math.max(0, Math.min(100, percentage));
  const angle = Math.PI * (1 - clamped / 100);
  const x = 50 + 40 * Math.cos(angle);
  const y = 50 - 40 * Math.sin(angle);
  return `M 10 50 A 40 40 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`;
}

const CARD_CLASS = "rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm";

/** Year-to-date realization vs target. Self-contained: owns its query and its states. */
export function YtdTargetGauge({ period, publicMode = false }: YtdTargetGaugeProps) {
  const year = period.slice(0, 4);
  const query = useAnalytics(
    { period, from: `${year}-01`, to: period, provinceIds: [], ranking: "total", amountBasis: "gross" },
    { enabled: !publicMode }
  );
  const ytd = query.data ? computeYtd(query.data.monthlyTrend, period) : null;
  const hasAnyData = ytd !== null && (ytd.actual !== null || ytd.target !== null);

  return (
    <section aria-labelledby="ytd-gauge-heading" className={CARD_CLASS}>
      <h2 id="ytd-gauge-heading" className="text-sm font-extrabold text-slate-900">Capaian target tahun berjalan</h2>
      <p className="mt-1 text-xs text-slate-500">Realisasi YTD / Target YTD, Januari–{period.slice(5, 7)} {year}</p>
      {publicMode ? (
        <p className="mt-4 text-sm font-semibold text-slate-600">Data terbatas</p>
      ) : (
        <div className="mt-3">
          <QueryState
            {...queryStateProps(query, !hasAnyData)}
            compact
            loadingLabel="Memuat capaian YTD…"
            errorTitle="Capaian YTD belum dapat dimuat."
            emptyTitle="Data realisasi YTD belum tersedia."
          >
            {ytd && (
              <div className="flex flex-wrap items-center gap-6">
                <div className="relative flex flex-col items-center">
                  <svg className="h-24 w-44" viewBox="0 0 100 50" aria-hidden="true">
                    <path d="M 10 50 A 40 40 0 0 1 90 50" fill="none" stroke="var(--color-chart-grid)" strokeWidth="12" strokeLinecap="round" />
                    {ytd.percentage !== null && ytd.percentage > 0 && (
                      <path d={arcPath(ytd.percentage)} fill="none" stroke="var(--color-brand-primary)" strokeWidth="12" strokeLinecap="round" />
                    )}
                  </svg>
                  <span className="-mt-7 text-2xl font-extrabold tabular-nums text-slate-900" data-testid="ytd-gauge-value">
                    {formatPercent(ytd.percentage)}
                  </span>
                </div>
                <dl className="space-y-2 text-xs">
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-slate-500">Realisasi YTD</dt>
                    <dd className="text-sm font-extrabold text-slate-900"><Rupiah value={ytd.actual} compact={false} /></dd>
                  </div>
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-slate-500">Target YTD</dt>
                    <dd className="text-sm font-extrabold text-slate-900">
                      {ytd.target === null ? "Target belum ditetapkan" : <Rupiah value={ytd.target} compact={false} />}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </QueryState>
        </div>
      )}
    </section>
  );
}
