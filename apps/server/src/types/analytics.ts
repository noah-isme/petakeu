export type AmountBasis = 'gross' | 'share' | 'net';

export type RankingCriterion =
  | 'total'
  | 'average_monthly'
  | 'target_achievement'
  | 'growth'
  | 'surplus'
  | 'deficit';

export interface AnalyticsOverviewParams {
  period: string;
  from: string;
  to: string;
  provinceIds: string[];
  amountBasis?: AmountBasis;
  rankingCriterion?: RankingCriterion;
}

export interface TargetListParams {
  regionId?: string;
  period?: string;
  from?: string;
  to?: string;
  provinceIds: string[];
}

export interface RevenueTargetInput {
  regionId: string;
  period: string;
  target: number;
}

export interface RevenueTarget {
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

export interface AnalyticsRegionMetric {
  regionId: string;
  regionName: string;
  provinceId?: string;
  provinceName?: string;
  actual: number;
  target: number;
  variance: number;
  variancePercentage: number;
  achievementPercentage: number;
  rank?: number;
  averageMonthly?: number;
  growthPercentage?: number;
  surplus?: number;
  deficit?: number;
  rankingValue?: number;
  rangeActual?: number;
  rangeTarget?: number;
  rangeAchievementPercentage?: number;
}

export interface AnalyticsOutlierRegion {
  regionId: string;
  regionName: string;
  provinceId?: string;
  provinceName?: string;
  actual: number;
  previousActual: number;
  growthPercentage: number;
  direction: 'up' | 'down' | 'flat';
}

export interface AnalyticsProvinceComparison {
  provinceId?: string;
  provinceName: string;
  actual: number;
  /** Gross, regional share (potongan Pemda) and net amounts for `period`, independent of `amountBasis`. */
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

export interface AnalyticsMonthlyTrendPoint {
  period: string;
  actual: number;
  target: number;
  variance: number;
  variancePercentage: number;
}

export type ReportingMatrixStatus = 'reported' | 'missing' | 'delayed' | 'pending';

export interface ReportingMatrixCell {
  period: string;
  status: ReportingMatrixStatus;
  actual: number | null;
  target?: number | null;
  grossAmount?: number | null;
  shareAmount?: number | null;
  netAmount?: number | null;
  hasValidationWarnings?: boolean;
  /** True when a reporting-matrix note exists for this region/month. Additive field. */
  hasNote?: boolean;
}

export interface ReportingMatrixRegion {
  regionId: string;
  regionName: string;
  provinceId?: string;
  provinceName?: string;
  months: ReportingMatrixCell[];
}

export interface ReportingMatrixSummary {
  expected: number;
  reported: number;
  missing: number;
  delayed: number;
  pending: number;
  coveragePercentage: number;
}

export interface ReportingMatrix {
  periods: string[];
  regions: ReportingMatrixRegion[];
  summary: ReportingMatrixSummary;
}

export interface ValidationFinding {
  code?: string;
  severity?: 'error' | 'warning' | 'info' | string;
  message: string;
  column?: string;
  row?: number;
}

export interface ReportingImportMetadata {
  uploadId?: string;
  filename?: string;
  importedBy?: string;
  importedAt?: string;
}

export interface ReportingMatrixDetail {
  regionId: string;
  regionName: string;
  bpsCode?: string;
  provinceId?: string;
  provinceName?: string;
  period: string;
  status: ReportingMatrixStatus;
  grossAmount: number | null;
  shareAmount: number | null;
  netAmount: number | null;
  targetAmount: number | null;
  importMetadata?: ReportingImportMetadata | null;
  validationFindings: ValidationFinding[];
  note: ReportingMatrixNote | null;
}

export interface ReportingMatrixNote {
  note: string;
  updatedBy: string;
  updatedAt: string;
}

/** Request context recorded in the audit log for note writes. */
export interface ReportingNoteAuditContext {
  endpoint: string;
  method: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface AnalyticsRankingParams {
  period?: string;
  from: string;
  to: string;
  provinceIds: string[];
  amountBasis: AmountBasis;
  rankingCriterion: RankingCriterion;
  limit: number;
}

export interface AnalyticsRanking {
  regionId: string;
  regionName: string;
  provinceId?: string;
  provinceName?: string;
  actual: number;
  target: number;
  variance: number;
  achievementPercentage: number;
  averageMonthly: number;
  growthPercentage: number;
  surplus: number;
  deficit: number;
  rankingValue: number;
  reportedMonths: number;
  expectedMonths: number;
  rank: number;
}

export interface AnalyticsRankingsResponse {
  filters: AnalyticsRankingParams;
  rankings: AnalyticsRanking[];
}

export interface AnalyticsTargetVsActual {
  period: string;
  totalActual: number;
  totalTarget: number;
  variance: number;
  variancePercentage: number;
  achievementPercentage: number;
  regions: AnalyticsRegionMetric[];
}

export interface AnalyticsYoYRegion {
  regionId: string;
  regionName: string;
  provinceId?: string;
  provinceName?: string;
  actual: number;
  previousActual: number;
  growthPercentage: number;
}

export interface AnalyticsYoYComparison {
  period: string;
  comparisonPeriod: string;
  currentTotal: number;
  previousTotal: number;
  growthPercentage: number;
  regions: AnalyticsYoYRegion[];
}

export interface AnalyticsOverviewKpis {
  nationalTotal: number;
  momGrowth: number;
  reportingCoverage: number;
  /** Regencies/cities in scope for the period (denominator of `reportingCoverage`). */
  reportingExpected: number;
  /** Regencies/cities with at least one payment reported for the period. */
  reportingSubmitted: number;
  outlierRegions: AnalyticsOutlierRegion[];
}

export interface AnalyticsOverview {
  filters: AnalyticsOverviewParams;
  kpis: AnalyticsOverviewKpis;
  monthlyTrend: AnalyticsMonthlyTrendPoint[];
  topRegions: AnalyticsRegionMetric[];
  bottomRegions: AnalyticsRegionMetric[];
  targetVsActual: AnalyticsTargetVsActual;
  crossProvinceComparison: AnalyticsProvinceComparison[];
  yoyComparison: AnalyticsYoYComparison;
  reportingMatrix: ReportingMatrix;
}
