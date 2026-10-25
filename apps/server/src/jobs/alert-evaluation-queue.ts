import { Queue, Worker, type Job } from 'bullmq';

import { evaluateIrfAndSendAlerts } from '../services/alert-service';
import { logger } from '../utils/logger';

export const ALERT_EVALUATION_QUEUE_NAME = 'alert-evaluation';

const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export interface AlertEvaluationJobData {
  /** YYYY-MM */
  period: string;
}

function redisConnection() {
  return { url: process.env.REDIS_URL ?? 'redis://localhost:6379' };
}

/**
 * One job id per period so the cron and confirm triggers collapse into one run
 * while a job is waiting. BullMQ rejects custom ids containing ':'
 * ("Custom Id cannot contain :"), hence the dash separator.
 */
export function alertEvaluationJobId(period: string): string {
  return `alert-eval-${period}`;
}

/**
 * Follow-up id used while the base job is `active`: BullMQ's add() is a no-op for an
 * existing id, and a running evaluation may have read data from before the confirm
 * that triggered this enqueue, so that trigger would otherwise be lost.
 */
export function alertEvaluationRerunJobId(period: string): string {
  return `${alertEvaluationJobId(period)}-rerun`;
}

let queue: Queue<AlertEvaluationJobData> | undefined;
function getAlertEvaluationQueue(): Queue<AlertEvaluationJobData> {
  if (!queue) {
    queue = new Queue<AlertEvaluationJobData>(ALERT_EVALUATION_QUEUE_NAME, { connection: redisConnection() });
  }
  return queue;
}

/** True when the period's base job is running right now. A failed lookup counts as "not active". */
async function isBaseJobActive(jobQueue: Queue<AlertEvaluationJobData>, period: string): Promise<boolean> {
  try {
    const existing = await jobQueue.getJob(alertEvaluationJobId(period));
    return existing !== undefined && existing !== null && (await existing.getState()) === 'active';
  } catch (err) {
    logger.warn({ err, period }, '[alert-evaluation] Could not inspect the existing job; enqueuing the base id');
    return false;
  }
}

/**
 * Enqueue an evaluation for `period` (YYYY-MM). Throws if Redis is unavailable; callers must catch.
 *
 * Normally the base id collapses repeated triggers while a job is waiting. If the base job is
 * already `active` the add would be dropped, so a single follow-up (`...-rerun`) is queued instead;
 * it collapses the same way while it waits and runs after the active job (concurrency 1).
 */
export async function enqueueAlertEvaluation(period: string): Promise<void> {
  if (!PERIOD_PATTERN.test(period)) {
    throw new Error(`Invalid alert evaluation period: ${period}`);
  }
  const jobQueue = getAlertEvaluationQueue();
  const jobId = (await isBaseJobActive(jobQueue, period))
    ? alertEvaluationRerunJobId(period)
    : alertEvaluationJobId(period);
  await jobQueue.add('evaluate', { period }, { jobId, removeOnComplete: true, removeOnFail: true });
}

/** Worker body: never throws, logs the run summary. */
export async function processAlertEvaluation(job: Job<AlertEvaluationJobData>): Promise<void> {
  const { period } = job.data;
  try {
    const summary = await evaluateIrfAndSendAlerts(period);
    logger.info({ jobId: job.id, period, ...summary }, '[alert-evaluation] Run finished');
  } catch (err) {
    logger.error({ err, jobId: job.id, period }, '[alert-evaluation] Run failed');
  }
}

let worker: Worker<AlertEvaluationJobData> | undefined;
export function startAlertEvaluationWorker(): Worker<AlertEvaluationJobData> {
  if (!worker) {
    worker = new Worker<AlertEvaluationJobData>(ALERT_EVALUATION_QUEUE_NAME, processAlertEvaluation, {
      connection: redisConnection(),
      // One run at a time keeps the per-period insert/send sequence simple.
      concurrency: 1,
    });
    worker.on('failed', (job, err) => {
      logger.error({ jobId: job?.id, err }, '[alert-evaluation] Job failed');
    });
    logger.info('[alert-evaluation] Worker started');
  }
  return worker;
}
