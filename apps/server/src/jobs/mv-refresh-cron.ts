import { schedule } from 'node-cron';

import { getPgPool } from '../db/postgres';
import { invalidateChoroplethCache } from '../services/geo-service';
import { invalidateRegionCache } from '../services/region-service';
import { invalidateFiscalCache } from '../services/fiscal-service';
import { invalidateDefisitwatchCache } from '../services/defisitwatch-service';
import { invalidateRankfinCache } from '../services/rankfin-service';
import { recordMvRefresh } from '../services/freshness-service';
import { logger } from '../utils/logger';
import { dbQueryDuration } from '../utils/metrics';

import { enqueueAlertEvaluation } from './alert-evaluation-queue';

/** YYYY-MM of `now` (server-local calendar month). */
export function currentMonthPeriod(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Latest MV period, capped at the current month: future periods are accepted by
 * upload validation, and alerts must not be evaluated for a month that has not happened.
 */
export async function latestAlertPeriod(now: Date = new Date()): Promise<string | null> {
  const { rows } = await getPgPool().query(
    `SELECT to_char(LEAST(MAX(period), date_trunc('month', CURRENT_DATE)::date), 'YYYY-MM') AS period
       FROM mv_payments_with_cut`,
  );
  const period = rows[0]?.period;
  if (typeof period !== 'string' || period === '') return null;
  // Defensive second cap in case the DB clock/timezone is ahead of ours.
  const current = currentMonthPeriod(now);
  return period > current ? current : period;
}

/** Enqueue the alert evaluation for the latest period; never throws (Redis down must not fail the cron). */
export async function enqueueLatestAlertEvaluation(now: Date = new Date()): Promise<void> {
  try {
    const period = await latestAlertPeriod(now);
    if (period) await enqueueAlertEvaluation(period);
  } catch (err) {
    logger.warn({ err }, '[cron] Failed to enqueue alert evaluation');
  }
}

/** One cron tick: refresh the MV, stamp freshness, invalidate caches, then enqueue alerts. */
export async function runMvRefreshTick(): Promise<void> {
  const pool = getPgPool();
  const startTime = Date.now();
  try {
    await pool.query('SELECT refresh_mv_payments_with_cut()');
    dbQueryDuration.observe({ query_type: 'refresh', table: 'mv_payments_with_cut' }, (Date.now() - startTime) / 1000);
    // Stamp only after a refresh that did not throw; never throws itself.
    await recordMvRefresh();

    // Invalidate caches after MV refresh
    await invalidateChoroplethCache();
    await invalidateRegionCache();
    await invalidateFiscalCache();
    await invalidateDefisitwatchCache();
    await invalidateRankfinCache();

    logger.info({ durationMs: Date.now() - startTime }, '[cron] Materialized view refreshed and caches invalidated');
  } catch (err) {
    logger.error({ err, durationMs: Date.now() - startTime }, '[cron] Failed to refresh materialized view');
    return;
  }
  // Only after a refresh that did not throw, and after the watchlist cache was invalidated.
  await enqueueLatestAlertEvaluation();
}

export function startMvRefreshCron(): void {
  // Refresh materialized view every 15 minutes
  schedule('*/15 * * * *', runMvRefreshTick);
  logger.info('[cron] Materialized view refresh scheduled (every 15 min)');
}
