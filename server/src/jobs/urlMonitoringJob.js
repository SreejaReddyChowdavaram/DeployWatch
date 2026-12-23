import crypto from 'node:crypto';
import cron from 'node-cron';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import {
  acquireDistributedLock,
  releaseDistributedLock,
} from '../models/JobLock.js';
import { runDueProjectChecks } from '../services/urlMonitoringService.js';

const LOCK_KEY = 'url-monitoring-cycle';
const LOCK_TTL_MS = 55 * 1000;

let scheduledTask = null;
let activeCycle = null;
let isStopping = false;
const workerOwnerId = `${process.pid}-${crypto.randomUUID().slice(0, 8)}`;

const runCycle = async () => {
  const startedAt = Date.now();
  let lockAcquired = false;

  try {
    lockAcquired = await acquireDistributedLock(LOCK_KEY, workerOwnerId, LOCK_TTL_MS);
    if (!lockAcquired) {
      logger.debug('monitoring_cycle_skipped_lock_held', { ownerId: workerOwnerId });
      return { skipped: true, reason: 'distributed_lock_held' };
    }

    const summary = await runDueProjectChecks({
      timeoutMs: env.urlCheckTimeoutMs,
      slowThresholdMs: env.slowResponseThresholdMs,
      shouldStop: () => isStopping,
    });

    const durationMs = Date.now() - startedAt;
    logger.info('monitoring_cycle_completed', {
      ownerId: workerOwnerId,
      totalActive: summary.totalActive,
      dueCount: summary.dueCount,
      checked: summary.checked,
      failed: summary.failed,
      durationMs,
    });

    return { skipped: false, ...summary, durationMs };
  } catch (error) {
    logger.error('monitoring_cycle_failed', {
      ownerId: workerOwnerId,
      errorCategory: 'WORKER_CYCLE_ERROR',
      message: error.message,
    });
    return { skipped: false, error: error.message };
  } finally {
    if (lockAcquired) {
      await releaseDistributedLock(LOCK_KEY, workerOwnerId).catch(() => {});
    }
  }
};

export const executeMonitoringCycle = async () => {
  if (activeCycle) {
    return { skipped: true, reason: 'local_cycle_in_progress' };
  }

  activeCycle = runCycle().finally(() => {
    activeCycle = null;
  });
  return activeCycle;
};

export const startUrlMonitoringJob = () => {
  if (scheduledTask) return scheduledTask;
  isStopping = false;

  const expr = cron.validate(env.monitoringCronExpression)
    ? env.monitoringCronExpression
    : '* * * * *';

  scheduledTask = cron.schedule(expr, executeMonitoringCycle);
  logger.info('monitoring_scheduler_started', {
    ownerId: workerOwnerId,
    cron: expr,
  });

  return scheduledTask;
};

/**
 * Stops scheduling, lets checks already in flight finish and be saved, and starts no new ones.
 * Must complete before the database is disconnected.
 */
export const stopUrlMonitoringJob = async () => {
  isStopping = true;
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
    logger.info('monitoring_scheduler_stopped', { ownerId: workerOwnerId });
  }
  await activeCycle;
};
