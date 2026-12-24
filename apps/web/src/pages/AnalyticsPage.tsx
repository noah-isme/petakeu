import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { RefreshCcw, X } from "lucide-react";

import { useAnalytics } from "../hooks/useAnalytics";
import { useRegions } from "../hooks/useRegions";
import { reportingDetailQueryKey } from "../hooks/useReportingNote";
import { useAdminAccess } from "../lib/auth";
import { hasMinimumRouteRole } from "../config/routes";
import { apiClient } from "../api/client";
import { appConfig } from "../config/app";
import { analyticsParamDefaults, mergeAnalyticsParams, parseAnalyticsParams, type AnalyticsParamValues } from "../lib/analytics-params";
import { Card, CardContent } from "../components/ui/card";
import { QueryState, queryStateProps } from "../components/ui/QueryState";
import { Rupiah } from "../components/ui/Rupiah";
import { useFocusTrap } from "../hooks/useFocusTrap";
import { Button } from "../components/ui/button";
import { AnalyticsSection } from "../components/analytics/AnalyticsSection";
import { KpiCards } from "../components/analytics/KpiCards";
import { MonthlyTrendChart } from "../components/analytics/MonthlyTrendChart";
import { RegionComparison } from "../components/analytics/RegionComparison";
import { YtdTargetGauge } from "../components/analytics/YtdTargetGauge";
import { TargetVarianceChart } from "../components/analytics/TargetVarianceChart";
import { ReportingMatrixTable, type SelectedReportingCell } from "../components/analytics/ReportingMatrixTable";
import { ReportingNotePanel } from "../components/analytics/ReportingNotePanel";
import { SavedViewsMenu } from "../components/dashboard/SavedViewsMenu";
import { SortableHeader } from "../components/ui/SortableHeader";
import { sortRows, useSortState } from "../lib/table";
import { REPORTING_STATUS_LABELS } from "../lib/labels";
import { hasAnalyticsData, formatAmount, formatPeriod, formatPercent, formatUpdatedAt, normalizeAnalyticsPeriod } from "../components/analytics/analytics-utils";

import type {
  AnalyticsAmountBasis,
  AnalyticsOverview,
  AnalyticsProvinceMetric,
  AnalyticsRankingCriterion
} from "../types/analytics";

interface AnalyticsPageProps {
  period?: string;
}

type ProvinceSortKey = "name" | "actual" | "achievement" | "yoy" | "coverage";

function provinceSortValue(province: AnalyticsProvinceMetric, key: ProvinceSortKey) {
  if (key === "name") return province.provinceName;
  if (key === "actual") return province.actual;
  if (key === "achievement") return province.achievementPercentage;
  if (key === "yoy") return province.yoyPercentage;
  return province.reportingCoverage;
}

function ProvinceComparison({ data, publicMode }: { data: AnalyticsProvinceMetric[]; publicMode: boolean }) {
  const { sort, toggleSort } = useSortState<ProvinceSortKey>();
  const rows = useMemo(() => sortRows(data, sort.key, sort.dir, provinceSortValue), [data, sort.key, sort.dir]);
  const headerClass = "px-4 py-3 font-extrabold";
  return (
    <AnalyticsSection
      title="Perbandingan antarprovinsi"
      description="Bandingkan capaian, target, dan cakupan kabupaten/kota antarprovinsi pada periode terpilih."
      eyebrow="Lintas provinsi"
    >
      <QueryState isLoading={false} isError={false} isEmpty={data.length === 0} emptyTitle="Data provinsi belum tersedia.">
        <div className="overflow-x-auto rounded-2xl border border-slate-200" tabIndex={0} aria-label="Tabel perbandingan analitik">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <SortableHeader label="Provinsi" sortKey="name" sort={sort} onSort={toggleSort} className={headerClass} />
                {!publicMode && <SortableHeader label="Aktual" sortKey="actual" sort={sort} onSort={toggleSort} firstDir="desc" className={headerClass} />}
                {publicMode && <th scope="col" className={`${headerClass} text-right`}>Aktual</th>}
                <SortableHeader label="Pencapaian" sortKey="achievement" sort={sort} onSort={toggleSort} firstDir="desc" className={headerClass} />
                <SortableHeader label="YoY" sortKey="yoy" sort={sort} onSort={toggleSort} firstDir="desc" className={headerClass} />
                <SortableHeader label="Kepatuhan" sortKey="coverage" sort={sort} onSort={toggleSort} firstDir="desc" className={headerClass} />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((province) => (
                <tr key={province.provinceId ?? province.provinceName} className="text-slate-700">
                  <td className="px-4 py-3 font-bold text-slate-900">{province.provinceName}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums"><Rupiah value={province.actual} compact={false} publicMode={publicMode} /></td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatPercent(province.achievementPercentage)}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatPercent(province.yoyPercentage, true)}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatPercent(province.reportingCoverage)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </QueryState>
    </AnalyticsSection>
  );
}

function YearOverYear({ data, publicMode }: { data: AnalyticsOverview["yoyComparison"]; publicMode: boolean }) {
  return (
    <AnalyticsSection
      title="Perbandingan historis YoY"
      description="Periode berjalan dibandingkan dengan bulan yang sama pada tahun sebelumnya."
      eyebrow="Historis"
    >
      <QueryState isLoading={false} isError={false} isEmpty={data.length === 0} emptyTitle="Perbandingan historis belum tersedia.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.map((point) => (
            <Card key={`${point.period}-${point.currentActual ?? "na"}`} className="border-slate-200 bg-slate-50/60 shadow-none">
              <CardContent className="p-4">
                <p className="text-xs font-bold text-slate-700">{formatPeriod(point.period)}</p>
                <p className="mt-3 text-xl font-extrabold text-slate-900">{formatPercent(point.growthPercentage, true)}</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {publicMode ? "Nominal disembunyikan" : `${formatAmount(point.currentActual)} vs ${formatAmount(point.previousActual)}`}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </QueryState>
    </AnalyticsSection>
  );
}

function ReportingDetailDrawer({ selection, publicMode, onClose }: { selection: SelectedReportingCell | null; publicMode: boolean; onClose: () => void }) {
  const { role } = useAdminAccess();
  // Always fetched (even when the cell carries an inline detail) so the note is current.
  const detailQuery = useQuery({
    queryKey: reportingDetailQueryKey(selection?.regionId, selection?.period),
    queryFn: () => apiClient.getReportingMatrixDetail(selection?.regionId as string, selection?.period as string),
    enabled: Boolean(selection?.regionId),
    staleTime: 5 * 60 * 1000
  });
  const asideRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(asideRef, { active: Boolean(selection), initialFocusRef: closeBtnRef, onEscape: onClose });
  if (!selection) return null;
  const detail = selection.cell.detail ?? detailQuery.data;
  const note = detailQuery.data?.note ?? null;
  const canEditNote = !publicMode && hasMinimumRouteRole(role, "operator");
  return (
    <aside ref={asideRef} className="fixed inset-y-0 right-0 z-[60] w-full max-w-md overflow-y-auto border-l border-slate-200 bg-white p-6 shadow-2xl" aria-labelledby="reporting-detail-title" aria-modal="true" role="dialog">
      <div className="flex items-start justify-between gap-4">
        <div><p id="reporting-detail-title" className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-700">Detail pelaporan</p><h2 className="mt-1 text-lg font-extrabold text-slate-900">{selection.regionName}</h2><p className="mt-1 text-xs text-slate-500">{formatPeriod(selection.period)} · {REPORTING_STATUS_LABELS[selection.cell.status] ?? "—"}</p></div>
        <Button ref={closeBtnRef} type="button" variant="outline" size="icon" aria-label="Tutup detail pelaporan" onClick={onClose}><X className="h-4 w-4" aria-hidden="true" /></Button>
      </div>
      {!detail && (
        <div className="mt-8">
          <QueryState
            {...queryStateProps(detailQuery, false)}
            compact
            loadingLabel="Memuat rincian…"
            errorTitle="Rincian transaksi belum tersedia."
          >
            {null}
          </QueryState>
        </div>
      )}
      {detail && (
        <div className="mt-6 space-y-4">
          <dl className="grid grid-cols-2 gap-3">
            {[["Bruto", detail.grossAmount], ["Bagian provinsi", detail.shareAmount], ["Netto", detail.netAmount], ["Target", detail.targetAmount]].map(([label, value]) => <div key={String(label)} className="rounded-xl border border-slate-200 bg-slate-50 p-3"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</dt><dd className="mt-1 text-sm font-extrabold tabular-nums text-slate-900"><Rupiah value={value as number | null} publicMode={publicMode} /></dd></div>)}
          </dl>
          <div className="rounded-xl border border-slate-200 p-4 text-xs text-slate-600"><p><strong>File:</strong> {detail.importFilename ?? "—"}</p><p className="mt-1"><strong>Operator:</strong> {detail.importedBy ?? "—"}</p><p className="mt-1"><strong>Waktu:</strong> {detail.importedAt ? formatUpdatedAt(detail.importedAt) : "—"}</p></div>
          {detail.validationFindings.length > 0 && <div><h3 className="text-xs font-extrabold text-slate-900">Temuan validasi</h3><ul className="mt-2 space-y-2">{detail.validationFindings.map((finding, index) => <li key={finding.findingId ?? index} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{finding.message}</li>)}</ul></div>}
          {selection.regionId && detailQuery.data && (
            <ReportingNotePanel
              key={`${selection.regionId}:${selection.period}:${note?.updatedAt ?? "none"}`}
              regionId={selection.regionId}
              period={selection.period}
              note={note}
              canEdit={canEditNote}
            />
          )}
        </div>
      )}
    </aside>
  );
}

function AnalyticsFilters({
  from,
  to,
  provinceIds,
  ranking,
  amountBasis,
  provinces,
  onFromChange,
  onToChange,
  onProvinceChange,
  onRankingChange,
  onAmountBasisChange
}: {
  from: string;
  to: string;
  provinceIds: string[];
  ranking: AnalyticsRankingCriterion;
  amountBasis: AnalyticsAmountBasis;
  provinces: Array<{ id: string; name: string }>;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onProvinceChange: (values: string[]) => void;
  onRankingChange: (value: AnalyticsRankingCriterion) => void;
  onAmountBasisChange: (value: AnalyticsAmountBasis) => void;
}) {
  return (
    <section aria-labelledby="analytics-filter-heading" className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <h2 id="analytics-filter-heading" className="text-sm font-extrabold text-slate-900">Filter analitik</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="text-xs font-bold text-slate-700">Dari<input type="month" value={from} onChange={(event) => onFromChange(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium outline-none focus:border-emerald-500" /></label>
        <label className="text-xs font-bold text-slate-700">Sampai<input type="month" value={to} onChange={(event) => onToChange(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium outline-none focus:border-emerald-500" /></label>
        <label className="text-xs font-bold text-slate-700">Peringkat<select value={ranking} onChange={(event) => onRankingChange(event.target.value as AnalyticsRankingCriterion)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium outline-none focus:border-emerald-500"><option value="total">Total</option><option value="monthly_average">Rata-rata bulanan</option><option value="target_achievement">Pencapaian target</option><option value="growth">Pertumbuhan</option><option value="surplus">Surplus</option><option value="deficit">Defisit</option></select></label>
        <label className="text-xs font-bold text-slate-700">Basis nominal<select value={amountBasis} onChange={(event) => onAmountBasisChange(event.target.value as AnalyticsAmountBasis)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium outline-none focus:border-emerald-500"><option value="gross">Bruto</option><option value="share">Bagian provinsi 15%</option><option value="net">Netto 85%</option></select></label>
        <label className="text-xs font-bold text-slate-700">Provinsi<select multiple value={provinceIds} onChange={(event) => onProvinceChange([...event.target.selectedOptions].map((option) => option.value))} className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 py-1 text-xs font-medium outline-none focus:border-emerald-500" aria-label="Pilih satu atau beberapa provinsi">{provinces.map((province) => <option key={province.id} value={province.id}>{province.name}</option>)}</select></label>
      </div>
    </section>
  );
}

export function AnalyticsPage({ period }: AnalyticsPageProps) {
  const analyticsPeriod = normalizeAnalyticsPeriod(period);
  // Filters live in the URL (`from`, `to`, `prov`, `rank`, `basis`) so reloads and shared links keep them.
  const [searchParams, setSearchParams] = useSearchParams();
  const { from, to, provinceIds, ranking, amountBasis } = useMemo(
    () => parseAnalyticsParams(searchParams, period),
    [searchParams, period]
  );
  // `searchParams` lags one render behind a navigation, so a second change made before
  // the re-render would build on stale params; chain on the not-yet-rendered value instead.
  const pendingParamsRef = useRef<URLSearchParams | null>(null);
  useEffect(() => {
    pendingParamsRef.current = null;
  }, [searchParams]);
  const updateFilters = useCallback(
    (patch: Partial<AnalyticsParamValues>) => {
      const current = pendingParamsRef.current ?? searchParams;
      const next = mergeAnalyticsParams(
        current,
        { ...parseAnalyticsParams(current, period), ...patch },
        analyticsParamDefaults(period)
      );
      pendingParamsRef.current = next;
      setSearchParams(next, { replace: true });
    },
    [period, searchParams, setSearchParams]
  );
  const setFrom = useCallback((value: string) => updateFilters({ from: value }), [updateFilters]);
  const setTo = useCallback((value: string) => updateFilters({ to: value }), [updateFilters]);
  const setProvinceIds = useCallback((value: string[]) => updateFilters({ provinceIds: value }), [updateFilters]);
  const setRanking = useCallback((value: AnalyticsRankingCriterion) => updateFilters({ ranking: value }), [updateFilters]);
  const setAmountBasis = useCallback((value: AnalyticsAmountBasis) => updateFilters({ amountBasis: value }), [updateFilters]);
  const [selectedCell, setSelectedCell] = useState<SelectedReportingCell | null>(null);
  const provincesQuery = useRegions({ level: "province" });
  const query = useAnalytics({ period: analyticsPeriod, from: from || undefined, to: to || undefined, provinceIds, ranking, amountBasis });
  const publicMode = appConfig.publicMode || query.data?.public === true;
  const filters = <AnalyticsFilters from={from} to={to} provinceIds={provinceIds} ranking={ranking} amountBasis={amountBasis} provinces={provincesQuery.data ?? []} onFromChange={setFrom} onToChange={setTo} onProvinceChange={setProvinceIds} onRankingChange={setRanking} onAmountBasisChange={setAmountBasis} />;

  const data = query.data;
  const isEmpty = !data || !hasAnalyticsData(data);
  const state = queryStateProps(query, isEmpty);
  if (state.isLoading || state.isError || state.isEmpty || !data) {
    return (
      <div className="mx-auto max-w-[1500px] space-y-5 overflow-y-auto px-4 pb-10 pt-5 sm:px-6 lg:px-8">
        {filters}
        <QueryState
          {...state}
          loadingLabel="Memuat analitik…"
          errorTitle="Data analitik belum dapat dimuat"
          emptyTitle={publicMode ? "Ringkasan publik belum tersedia" : "Belum ada data analitik"}
          emptyDescription={
            publicMode
              ? "Periode ini belum memiliki data agregat yang dapat ditampilkan untuk akses publik."
              : "Belum ada hasil laporan untuk periode yang dipilih. Dasbor tidak menggunakan nilai pengganti."
          }
        >
          {null}
        </QueryState>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-5 overflow-y-auto px-4 pb-10 pt-5 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-emerald-700">Analitik eksekutif</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">Kinerja penerimaan daerah</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">Tren, target, perbandingan wilayah, dan kepatuhan pelaporan dalam satu tampilan.</p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span>{formatPeriod(data.period ?? analyticsPeriod)}</span>
          <span aria-hidden="true">•</span>
          <span>{formatUpdatedAt(data.lastUpdated)}</span>
          <SavedViewsMenu page="analytics" isPublic={publicMode} />
          <Button type="button" variant="outline" size="icon" aria-label="Muat ulang analitik" onClick={() => void query.refetch()}>
            <RefreshCcw className={query.isFetching ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden="true" />
          </Button>
        </div>
      </header>

      <KpiCards kpis={data.kpis} period={data.period ?? analyticsPeriod ?? null} publicMode={publicMode} />

      {filters}

      {query.isError && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800" role="status">Data yang tampil adalah hasil terakhir; pembaruan terbaru gagal dimuat.</p>}

      {(data.period ?? analyticsPeriod ?? to) && <YtdTargetGauge period={(data.period ?? analyticsPeriod ?? to) as string} publicMode={publicMode} />}

      <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <MonthlyTrendChart data={data.monthlyTrend} publicMode={publicMode} />
        <TargetVarianceChart data={data.targetVsActual} publicMode={publicMode} />
      </div>

      <RegionComparison topRegions={data.topRegions} bottomRegions={data.bottomRegions} publicMode={publicMode} />
      <ProvinceComparison data={data.provinceComparison} publicMode={publicMode} />
      <YearOverYear data={data.yoyComparison} publicMode={publicMode} />
      <ReportingMatrixTable data={data.reportingMatrix} onSelect={setSelectedCell} />
      <ReportingDetailDrawer selection={selectedCell} publicMode={publicMode} onClose={() => setSelectedCell(null)} />
    </div>
  );
}
