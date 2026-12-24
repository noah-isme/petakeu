import {
  parseScheduledReportConfig,
  ScheduledReportConfig,
} from '../types/scheduled-report';

export interface EnvConfig {
  port: number;
  nodeEnv: string;
  databaseUrl?: string;
  redisUrl?: string;
  authSecret?: string;
  authDisabled: boolean;
  storageEndpoint: string;
  storageAccessKey: string;
  storageSecretKey: string;
  storageRegion: string;
  storageBucket: string;
  storageReportsBucket: string;
  choroplethCacheTtl: number;
  regionSummaryCacheTtl: number;
  scheduledReports: ScheduledReportConfig;
}

export function loadEnv(): EnvConfig {
  return {
    port: Number(process.env.PORT ?? 4000),
    nodeEnv: process.env.NODE_ENV ?? 'development',
    databaseUrl: process.env.DATABASE_URL,
    redisUrl: process.env.REDIS_URL,
    authSecret: process.env.AUTH_SECRET,
    authDisabled: process.env.AUTH_DISABLED === 'true',
    storageEndpoint: process.env.STORAGE_ENDPOINT ?? 'http://localhost:9000',
    storageAccessKey: process.env.STORAGE_ACCESS_KEY ?? 'admin',
    storageSecretKey: process.env.STORAGE_SECRET_KEY ?? 'password123',
    storageRegion: process.env.STORAGE_REGION ?? 'us-east-1',
    storageBucket: process.env.STORAGE_BUCKET ?? 'uploads',
    storageReportsBucket: process.env.STORAGE_REPORTS_BUCKET ?? 'reports',
    choroplethCacheTtl: Number(process.env.CHOROPLETH_CACHE_TTL ?? 300),
    regionSummaryCacheTtl: Number(process.env.REGION_SUMMARY_CACHE_TTL ?? 180),
    scheduledReports: parseScheduledReportConfig(),
  };
}

/**
 * Fail fast when production would run without a usable auth secret. Outside
 * production the dev fallback in `requireAuth` stays (and warns once).
 */
export function assertAuthConfig(env: EnvConfig): void {
  if (
    env.nodeEnv === 'production' &&
    !env.authDisabled &&
    (!env.authSecret || env.authSecret.length < 32)
  ) {
    throw new Error(
      'AUTH_SECRET must be set to at least 32 characters when NODE_ENV=production (or set AUTH_DISABLED=true explicitly to run without authentication)'
    );
  }
}

export interface AlertConfig {
  /** `ALERTS_ENABLED` (default true): kill switch for IRF alert evaluation. */
  enabled: boolean;
  /** `ALERTS_MIN_COVERAGE` (default 0.8): minimum share of regencies that must have reported. */
  minCoverage: number;
}

/** Read at call time so tests (and a restart-free env change) take effect immediately. */
export function loadAlertConfig(env: NodeJS.ProcessEnv = process.env): AlertConfig {
  const enabledRaw = env.ALERTS_ENABLED?.trim().toLowerCase();
  const enabled = !(enabledRaw === 'false' || enabledRaw === '0' || enabledRaw === 'no' || enabledRaw === 'off');
  const coverageRaw = env.ALERTS_MIN_COVERAGE?.trim();
  const coverage = coverageRaw === undefined || coverageRaw === '' ? Number.NaN : Number(coverageRaw);
  const minCoverage = Number.isFinite(coverage) && coverage >= 0 && coverage <= 1 ? coverage : 0.8;
  return { enabled, minCoverage };
}
