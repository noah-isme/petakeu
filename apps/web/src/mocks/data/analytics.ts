/**
 * MSW analytics fixtures derived from the scenario payments (`./scenarios`).
 *
 * Shapes mirror the server's wire contract (`apps/server/src/types/analytics.ts`,
 * `analytics-service.ts`), so `useAnalytics`' normaliser sees the same payload
 * it gets from the real API. Every amount is computed from the same payment
 * records the choropleth mock uses, so map and analytics totals agree.
 */
import { allRegions, type PaymentRecord, type ScenarioDataset } from "./scenarios";

export type MockAmountBasis = "gross" | "share" | "net";
export type MockRankingCriterion = "total" | "average_monthly" | "target_achievement" | "growth" | "surplus" | "deficit";

export interface MockOverviewParams {
  period: string;
  from: string;
  to: string;
  provinceIds: string[];
  amountBasis: MockAmountBasis;
  rankingCriterion: MockRankingCriterion;
}

export interface MockRankingParams extends Omit<MockOverviewParams, "period"> {
  period?: string;
  limit: number;
}

export interface MockRevenueTarget {
  id: string;
  regionId: string;
  regionName: string;
  regionLevel: number;
  provinceId?: string;
  provinceName?: string;
  period: string;
  target: number;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

const TOP_REGION_LIMIT = 10;
const MAX_RANKING_LIMIT = 100;
/** Mock payments carry only a gross amount; the regional share is the statutory 15%. */
const SHARE_RATE = 0.15;

// ---------------------------------------------------------------------------
// Period helpers (same arithmetic as the server's validators/analytics.ts)
// ---------------------------------------------------------------------------

export function addPeriodMonths(period: string, offset: number): string {
  const [yearText, monthText] = period.split("-");
  const absoluteMonth = Number(yearText) * 12 + Number(monthText) - 1 + offset;
  const year = Math.floor(absoluteMonth / 12);
  const month = (((absoluteMonth % 12) + 12) % 12) + 1;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

function monthDistance(from: string, to: string): number {
  const [fromYear, fromMonth] = from.split("-").map(Number);
  const [toYear, toMonth] = to.split("-").map(Number);
  return (toYear - fromYear) * 12 + toMonth - fromMonth + 1;
}

function inRange(period: string, from: string, to: string): boolean {
  return period >= from && period <= to;
}

function percentageChange(current: number, previous: number): number {
  if (previous === 0) return 0;
  return Number((((current - previous) / previous) * 100).toFixed(2));
}

function percentageOf(value: number, denominator: number): number {
  if (denominator === 0) return 0;
  return Number(((value / denominator) * 100).toFixed(2));
}

function amountFor(record: PaymentRecord, basis: MockAmountBasis): number {
  switch (basis) {
    case "share":
      return record.amount * SHARE_RATE;
    case "net":
      return record.amount - record.amount * SHARE_RATE;
    case "gross":
    default:
      return record.amount;
  }
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

// ---------------------------------------------------------------------------
// Query parsing
// ---------------------------------------------------------------------------

const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function periodParam(searchParams: URLSearchParams, name: string): string | undefined {
  const value = searchParams.get(name);
  return value && PERIOD_PATTERN.test(value) ? value : undefined;
}

function provinceIdsParam(searchParams: URLSearchParams): string[] {
  const values = searchParams.getAll("provinceIds").flatMap((value) => value.split(","));
  return values.map((value) => value.trim()).filter(Boolean);
}

function basisParam(searchParams: URLSearchParams): MockAmountBasis {
  const value = searchParams.get("amountBasis");
  return value === "share" || value === "net" ? value : "gross";
}

function criterionParam(searchParams: URLSearchParams): MockRankingCriterion {
  const value = searchParams.get("ranking") ?? searchParams.get("rankingCriterion");
  if (value === "monthly_average") return "average_monthly";
  const allowed: MockRankingCriterion[] = ["total", "average_monthly", "target_achievement", "growth", "surplus", "deficit"];
  return allowed.includes(value as MockRankingCriterion) ? (value as MockRankingCriterion) : "total";
}

/** Mirrors `normalizeAnalyticsOverviewQuery`; the scenario's default period stands in for "now". */
export function parseOverviewParams(searchParams: URLSearchParams, dataset: ScenarioDataset): MockOverviewParams {
  const period = periodParam(searchParams, "period") ?? periodParam(searchParams, "to") ?? dataset.defaultPeriod;
  const to = periodParam(searchParams, "to") ?? period;
  const from = periodParam(searchParams, "from") ?? addPeriodMonths(to, -11);
  return {
    period,
    from: from <= to ? from : to,
    to,
    provinceIds: provinceIdsParam(searchParams),
    amountBasis: basisParam(searchParams),
    rankingCriterion: criterionParam(searchParams)
  };
}

export function parseRankingParams(searchParams: URLSearchParams, dataset: ScenarioDataset): MockRankingParams {
  const overview = parseOverviewParams(searchParams, dataset);
  const limit = Number(searchParams.get("limit"));
  return {
    ...overview,
    period: periodParam(searchParams, "period"),
    limit: Number.isInteger(limit) && limit >= 1 ? Math.min(limit, MAX_RANKING_LIMIT) : MAX_RANKING_LIMIT
  };
}

// ---------------------------------------------------------------------------
// Regions
// ---------------------------------------------------------------------------

interface RegencyInfo {
  regionId: string;
  regionName: string;
  provinceId?: string;
  provinceName?: string;
}

function regencies(provinceIds: string[]): RegencyInfo[] {
  return allRegions
    .filter((region) => region.level === "regency")
    .filter((region) => provinceIds.length === 0 || (region.parentId !== undefined && provinceIds.includes(region.parentId)))
    .map((region) => {
      const province = allRegions.find((item) => item.id === region.parentId);
      return {
        regionId: region.id,
        regionName: region.name,
        provinceId: province?.id,
        provinceName: province?.name
      };
    })
    .sort((left, right) => left.regionName.localeCompare(right.regionName));
}

// ---------------------------------------------------------------------------
// Targets (in-memory store, seeded from the scenario's default period)
// ---------------------------------------------------------------------------

const targetsStore = new Map<string, MockRevenueTarget>();
let targetSequence = 0;
let seeded = false;

function targetKey(regionId: string, period: string): string {
  return `${regionId}:${period}`;
}

/**
 * Seeds a few targets: every regency for the two latest scenario periods, at a
 * fixed per-region factor of that month's actual (so some regions over- and
 * some under-achieve).
 */
function ensureSeeded(dataset: ScenarioDataset): void {
  if (seeded) return;
  seeded = true;
  const factors = [0.95, 1.05, 1.1, 0.9, 1.0, 1.2];
  const seedPeriods = [addPeriodMonths(dataset.defaultPeriod, -1), dataset.defaultPeriod];
  const createdAt = "2025-01-15T08:00:00.000Z";
  regencies([]).forEach((regency, index) => {
    for (const period of seedPeriods) {
      const actual = dataset.payments.find((record) => record.regionId === regency.regionId && record.period === period)?.amount;
      if (actual === undefined) continue;
      targetSequence += 1;
      targetsStore.set(targetKey(regency.regionId, period), {
        id: `target-${targetSequence}`,
        regionId: regency.regionId,
        regionName: regency.regionName,
        regionLevel: 2,
        provinceId: regency.provinceId,
        provinceName: regency.provinceName,
        period,
        target: Math.round((actual * factors[index % factors.length]) / 1_000_000) * 1_000_000,
        createdBy: "seed",
        updatedBy: "seed",
        createdAt,
        updatedAt: createdAt
      });
    }
  });
}

function targetFor(regionId: string, period: string): number {
  return targetsStore.get(targetKey(regionId, period))?.target ?? 0;
}

function targetsInRange(regionId: string, from: string, to: string): number {
  let total = 0;
  for (const target of targetsStore.values()) {
    if (target.regionId === regionId && inRange(target.period, from, to)) total += target.target;
  }
  return total;
}

export function listTargets(
  dataset: ScenarioDataset,
  filters: { regionId?: string; period?: string; from?: string; to?: string; provinceIds: string[] }
): MockRevenueTarget[] {
  ensureSeeded(dataset);
  return [...targetsStore.values()]
    .filter((target) => !filters.regionId || target.regionId === filters.regionId)
    .filter((target) => !filters.period || target.period === filters.period)
    .filter((target) => !filters.from || target.period >= filters.from)
    .filter((target) => !filters.to || target.period <= filters.to)
    .filter((target) => filters.provinceIds.length === 0 || (target.provinceId !== undefined && filters.provinceIds.includes(target.provinceId)))
    .sort((left, right) => right.period.localeCompare(left.period) || left.regionName.localeCompare(right.regionName));
}

export type UpsertTargetResult =
  | { ok: true; target: MockRevenueTarget }
  | { ok: false; status: 400 | 404; message: string };

/** Mirrors `registerTarget`: upsert on (regionId, period). */
export function upsertTarget(dataset: ScenarioDataset, input: unknown, userId: string): UpsertTargetResult {
  ensureSeeded(dataset);
  const body = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const regionId = typeof body.regionId === "string" ? body.regionId : "";
  const period = typeof body.period === "string" ? body.period : "";
  const target = typeof body.target === "number" ? body.target : Number(body.target);
  if (!regionId || !PERIOD_PATTERN.test(period) || !Number.isFinite(target) || target < 0) {
    return { ok: false, status: 400, message: "Data target tidak valid." };
  }
  const region = allRegions.find((item) => item.id === regionId);
  if (!region) {
    return { ok: false, status: 404, message: "Wilayah tidak ditemukan." };
  }
  const province = allRegions.find((item) => item.id === region.parentId);
  const key = targetKey(regionId, period);
  const existing = targetsStore.get(key);
  const now = new Date().toISOString();
  if (!existing) targetSequence += 1;
  const saved: MockRevenueTarget = {
    id: existing?.id ?? `target-${targetSequence}`,
    regionId,
    regionName: region.name,
    regionLevel: region.level === "province" ? 1 : 2,
    provinceId: region.level === "province" ? undefined : province?.id,
    provinceName: region.level === "province" ? undefined : province?.name,
    period,
    target,
    createdBy: existing?.createdBy ?? userId,
    updatedBy: userId,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  };
  targetsStore.set(key, saved);
  return { ok: true, target: saved };
}

/** Test helper: drop all targets so the next call re-seeds. */
export function resetTargetsStore(): void {
  targetsStore.clear();
  targetSequence = 0;
  seeded = false;
}

// ---------------------------------------------------------------------------
// Reporting-matrix cell notes (in-memory, mirrors `reporting_matrix_notes`)
// ---------------------------------------------------------------------------

export interface MockReportingNote {
  note: string;
  updatedBy: string;
  updatedAt: string;
}

const notesStore = new Map<string, MockReportingNote>();

export function getReportingNote(regionId: string, period: string): MockReportingNote | null {
  return notesStore.get(targetKey(regionId, period)) ?? null;
}

export function upsertReportingNote(regionId: string, period: string, note: string, userId: string): MockReportingNote {
  const saved = { note, updatedBy: userId, updatedAt: new Date().toISOString() };
  notesStore.set(targetKey(regionId, period), saved);
  return saved;
}

/** Returns false when there was no note to delete. */
export function deleteReportingNote(regionId: string, period: string): boolean {
  return notesStore.delete(targetKey(regionId, period));
}

/** Test helper. */
export function resetNotesStore(): void {
  notesStore.clear();
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

interface RegionalRow extends RegencyInfo {
  currentActual: number;
  currentGross: number;
  currentShare: number;
  currentNet: number;
  previousMonthActual: number;
  previousYearActual: number;
  currentTarget: number;
  currentReported: number;
  rangeActual: number;
  rangeTarget: number;
  rangeReported: number;
  previousRangeActual: number;
}

function buildRegionalRows(dataset: ScenarioDataset, params: MockOverviewParams): RegionalRow[] {
  const rangeMonths = monthDistance(params.from, params.to);
  const previousFrom = addPeriodMonths(params.from, -rangeMonths);
  const previousTo = addPeriodMonths(params.to, -rangeMonths);
  const previousMonth = addPeriodMonths(params.period, -1);
  const previousYear = addPeriodMonths(params.period, -12);

  return regencies(params.provinceIds).map((regency) => {
    const records = dataset.payments.filter((record) => record.regionId === regency.regionId);
    const at = (period: string) => records.filter((record) => record.period === period);
    const between = (from: string, to: string) => records.filter((record) => inRange(record.period, from, to));
    const current = at(params.period);
    const range = between(params.from, params.to);
    return {
      ...regency,
      currentActual: sum(current.map((record) => amountFor(record, params.amountBasis))),
      currentGross: sum(current.map((record) => amountFor(record, "gross"))),
      currentShare: sum(current.map((record) => amountFor(record, "share"))),
      currentNet: sum(current.map((record) => amountFor(record, "net"))),
      previousMonthActual: sum(at(previousMonth).map((record) => amountFor(record, params.amountBasis))),
      previousYearActual: sum(at(previousYear).map((record) => amountFor(record, params.amountBasis))),
      currentTarget: targetFor(regency.regionId, params.period),
      currentReported: current.length,
      rangeActual: sum(range.map((record) => amountFor(record, params.amountBasis))),
      rangeTarget: targetsInRange(regency.regionId, params.from, params.to),
      rangeReported: range.length,
      previousRangeActual: sum(between(previousFrom, previousTo).map((record) => amountFor(record, params.amountBasis)))
    };
  });
}

function metricFromRow(row: RegionalRow) {
  const variance = row.currentActual - row.currentTarget;
  const rangeVariance = row.rangeActual - row.rangeTarget;
  return {
    regionId: row.regionId,
    regionName: row.regionName,
    provinceId: row.provinceId,
    provinceName: row.provinceName,
    actual: row.currentActual,
    target: row.currentTarget,
    variance,
    variancePercentage: percentageOf(variance, row.currentTarget),
    achievementPercentage: percentageOf(row.currentActual, row.currentTarget),
    averageMonthly: row.rangeReported > 0 ? Number((row.rangeActual / row.rangeReported).toFixed(2)) : 0,
    growthPercentage: percentageChange(row.rangeActual, row.previousRangeActual),
    surplus: Math.max(rangeVariance, 0),
    deficit: Math.min(rangeVariance, 0),
    rankingValue: row.rangeActual,
    rangeActual: row.rangeActual,
    rangeTarget: row.rangeTarget,
    rangeAchievementPercentage: percentageOf(row.rangeActual, row.rangeTarget)
  };
}

type RegionMetric = ReturnType<typeof metricFromRow> & { rank?: number };

function withRankingCriterion(metrics: RegionMetric[], criterion: MockRankingCriterion): RegionMetric[] {
  return metrics.map((metric) => {
    switch (criterion) {
      case "average_monthly":
        return { ...metric, rankingValue: metric.averageMonthly };
      case "target_achievement":
        return { ...metric, rankingValue: metric.rangeAchievementPercentage };
      case "growth":
        return { ...metric, rankingValue: metric.growthPercentage };
      case "surplus":
        return { ...metric, rankingValue: metric.surplus };
      case "deficit":
        return { ...metric, rankingValue: metric.deficit };
      case "total":
      default:
        return { ...metric, rankingValue: metric.rangeActual };
    }
  });
}

function sortRegionMetrics(metrics: RegionMetric[], descending: boolean): RegionMetric[] {
  return [...metrics]
    .sort((left, right) => {
      const difference = descending ? right.rankingValue - left.rankingValue : left.rankingValue - right.rankingValue;
      return difference || left.regionName.localeCompare(right.regionName);
    })
    .slice(0, TOP_REGION_LIMIT)
    .map((metric, index) => ({ ...metric, rank: index + 1 }));
}

function reportingStatus(period: string, hasReport: boolean, now: Date): "reported" | "missing" | "delayed" | "pending" {
  if (hasReport) return "reported";
  const activePeriod = now.toISOString().slice(0, 7);
  if (period > activePeriod) return "pending";
  if (period === activePeriod) return now.getUTCDate() > 15 ? "delayed" : "pending";
  return "missing";
}

function buildReportingMatrix(dataset: ScenarioDataset, params: MockOverviewParams, now: Date) {
  const periods: string[] = [];
  for (let period = params.from; period <= params.to; period = addPeriodMonths(period, 1)) {
    periods.push(period);
  }
  const summary = { expected: 0, reported: 0, missing: 0, delayed: 0, pending: 0, coveragePercentage: 0 };
  const regions = regencies(params.provinceIds).map((regency) => ({
    ...regency,
    months: periods.map((period) => {
      const record = dataset.payments.find((item) => item.regionId === regency.regionId && item.period === period);
      const status = reportingStatus(period, record !== undefined, now);
      summary[status] += 1;
      const target = targetsStore.get(targetKey(regency.regionId, period))?.target ?? null;
      return {
        period,
        status,
        actual: record ? amountFor(record, params.amountBasis) : null,
        target,
        grossAmount: record ? amountFor(record, "gross") : null,
        shareAmount: record ? amountFor(record, "share") : null,
        netAmount: record ? amountFor(record, "net") : null,
        hasValidationWarnings: false,
        hasNote: notesStore.has(targetKey(regency.regionId, period))
      };
    })
  }));
  summary.expected = periods.length * regions.length;
  summary.coveragePercentage = percentageOf(summary.reported, summary.expected);
  return { periods, regions, summary };
}

function buildMonthlyTrend(dataset: ScenarioDataset, params: MockOverviewParams) {
  const regionIds = new Set(regencies(params.provinceIds).map((regency) => regency.regionId));
  const points = [];
  for (let period = params.from; period <= params.to; period = addPeriodMonths(period, 1)) {
    const actual = sum(
      dataset.payments
        .filter((record) => record.period === period && regionIds.has(record.regionId))
        .map((record) => amountFor(record, params.amountBasis))
    );
    let target = 0;
    for (const item of targetsStore.values()) {
      if (item.period === period && regionIds.has(item.regionId)) target += item.target;
    }
    const variance = actual - target;
    points.push({ period, actual, target, variance, variancePercentage: percentageOf(variance, target) });
  }
  return points;
}

function buildProvinceComparison(rows: RegionalRow[]) {
  const byProvince = new Map<
    string,
    {
      provinceId?: string;
      provinceName: string;
      actual: number;
      grossAmount: number;
      shareAmount: number;
      netAmount: number;
      target: number;
      variance: number;
      achievementPercentage: number;
      expectedRegencies: number;
      reportedRegencies: number;
      coveragePercentage: number;
    }
  >();
  for (const row of rows) {
    const key = row.provinceId ?? "__unknown__";
    const current = byProvince.get(key) ?? {
      provinceId: row.provinceId,
      provinceName: row.provinceName ?? "Provinsi tidak diketahui",
      actual: 0,
      grossAmount: 0,
      shareAmount: 0,
      netAmount: 0,
      target: 0,
      variance: 0,
      achievementPercentage: 0,
      expectedRegencies: 0,
      reportedRegencies: 0,
      coveragePercentage: 0
    };
    current.actual += row.currentActual;
    current.grossAmount += row.currentGross;
    current.shareAmount += row.currentShare;
    current.netAmount += row.currentNet;
    current.target += row.currentTarget;
    current.expectedRegencies += 1;
    if (row.currentReported > 0) current.reportedRegencies += 1;
    current.variance = current.actual - current.target;
    current.achievementPercentage = percentageOf(current.actual, current.target);
    current.coveragePercentage = percentageOf(current.reportedRegencies, current.expectedRegencies);
    byProvince.set(key, current);
  }
  return [...byProvince.values()].sort((left, right) => left.provinceName.localeCompare(right.provinceName));
}

function buildOutliers(rows: RegionalRow[]) {
  return rows
    .filter((row) => row.currentActual !== 0 || row.previousMonthActual !== 0)
    .map((row) => ({
      regionId: row.regionId,
      regionName: row.regionName,
      provinceId: row.provinceId,
      provinceName: row.provinceName,
      actual: row.currentActual,
      previousActual: row.previousMonthActual,
      growthPercentage: percentageChange(row.currentActual, row.previousMonthActual),
      direction:
        row.currentActual > row.previousMonthActual ? "up" : row.currentActual < row.previousMonthActual ? "down" : "flat"
    }))
    .sort((left, right) => Math.abs(right.growthPercentage) - Math.abs(left.growthPercentage) || left.regionName.localeCompare(right.regionName))
    .slice(0, TOP_REGION_LIMIT);
}

/** Mirrors `buildOverview` in `analytics-service.ts` (wire shape `AnalyticsOverview`). */
export function buildAnalyticsOverview(dataset: ScenarioDataset, params: MockOverviewParams, now: Date = new Date()) {
  ensureSeeded(dataset);
  const rows = buildRegionalRows(dataset, params);
  const regionMetrics = withRankingCriterion(rows.map(metricFromRow), params.rankingCriterion);
  const totalActual = sum(regionMetrics.map((row) => row.actual));
  const totalTarget = sum(regionMetrics.map((row) => row.target));
  const previousMonthTotal = sum(rows.map((row) => row.previousMonthActual));
  const previousYearTotal = sum(rows.map((row) => row.previousYearActual));
  const reportedRegencies = rows.filter((row) => row.currentReported > 0).length;
  const variance = totalActual - totalTarget;

  return {
    filters: params,
    kpis: {
      nationalTotal: totalActual,
      momGrowth: percentageChange(totalActual, previousMonthTotal),
      reportingCoverage: percentageOf(reportedRegencies, rows.length),
      reportingExpected: rows.length,
      reportingSubmitted: reportedRegencies,
      outlierRegions: buildOutliers(rows)
    },
    monthlyTrend: buildMonthlyTrend(dataset, params),
    topRegions: sortRegionMetrics(regionMetrics, true),
    bottomRegions: sortRegionMetrics(regionMetrics, false),
    targetVsActual: {
      period: params.period,
      totalActual,
      totalTarget,
      variance,
      variancePercentage: percentageOf(variance, totalTarget),
      achievementPercentage: percentageOf(totalActual, totalTarget),
      regions: [...regionMetrics]
        .sort((left, right) => right.actual - left.actual || left.regionName.localeCompare(right.regionName))
        .map((metric, index) => ({ ...metric, rank: index + 1 }))
    },
    crossProvinceComparison: buildProvinceComparison(rows),
    yoyComparison: {
      period: params.period,
      comparisonPeriod: addPeriodMonths(params.period, -12),
      currentTotal: totalActual,
      previousTotal: previousYearTotal,
      growthPercentage: percentageChange(totalActual, previousYearTotal),
      regions: rows
        .map((row) => ({
          regionId: row.regionId,
          regionName: row.regionName,
          provinceId: row.provinceId,
          provinceName: row.provinceName,
          actual: row.currentActual,
          previousActual: row.previousYearActual,
          growthPercentage: percentageChange(row.currentActual, row.previousYearActual)
        }))
        .sort((left, right) => right.actual - left.actual || left.regionName.localeCompare(right.regionName))
    },
    reportingMatrix: buildReportingMatrix(dataset, params, now)
  };
}

// ---------------------------------------------------------------------------
// Rankings
// ---------------------------------------------------------------------------

/** Mirrors `getRankings` (wire shape `AnalyticsRankingsResponse`). */
export function buildAnalyticsRankings(dataset: ScenarioDataset, params: MockRankingParams) {
  ensureSeeded(dataset);
  const rangeMonths = monthDistance(params.from, params.to);
  const previousFrom = addPeriodMonths(params.from, -rangeMonths);
  const previousTo = addPeriodMonths(params.to, -rangeMonths);

  const rows = regencies(params.provinceIds).map((regency) => {
    const records = dataset.payments.filter((record) => record.regionId === regency.regionId);
    const range = records.filter((record) => inRange(record.period, params.from, params.to));
    const actual = sum(range.map((record) => amountFor(record, params.amountBasis)));
    const target = targetsInRange(regency.regionId, params.from, params.to);
    const previousActual = sum(
      records.filter((record) => inRange(record.period, previousFrom, previousTo)).map((record) => amountFor(record, params.amountBasis))
    );
    const variance = actual - target;
    const averageMonthly = range.length > 0 ? Number((actual / range.length).toFixed(2)) : 0;
    const achievementPercentage = percentageOf(actual, target);
    const growthPercentage = percentageChange(actual, previousActual);
    const surplus = Math.max(variance, 0);
    const deficit = Math.min(variance, 0);
    const rankingValue = {
      total: actual,
      average_monthly: averageMonthly,
      target_achievement: achievementPercentage,
      growth: growthPercentage,
      surplus,
      deficit
    }[params.rankingCriterion];
    return {
      ...regency,
      actual,
      target,
      variance,
      achievementPercentage,
      averageMonthly,
      growthPercentage,
      surplus,
      deficit,
      rankingValue,
      reportedMonths: range.length,
      expectedMonths: rangeMonths,
      rank: 0
    };
  });

  const filtered = rows.filter((row) => {
    if (params.rankingCriterion === "surplus") return row.surplus > 0;
    if (params.rankingCriterion === "deficit") return row.deficit < 0;
    return true;
  });
  const ascending = params.rankingCriterion === "deficit";
  const rankings = filtered
    .sort((left, right) => {
      const difference = ascending ? left.rankingValue - right.rankingValue : right.rankingValue - left.rankingValue;
      return difference || left.regionName.localeCompare(right.regionName);
    })
    .slice(0, params.limit)
    .map((row, index) => ({ ...row, rank: index + 1 }));

  return { filters: params, rankings };
}
