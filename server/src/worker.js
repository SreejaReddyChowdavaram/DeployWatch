import { validateEnv } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { logger } from './utils/logger.js';
import {
  executeMonitoringCycle,
  startUrlMonitoringJob,
  stopUrlMonitoringJob,
} from './jobs/urlMonitoringJob.js';

const startWorker = async () => {
  try {
    validateEnv();
    await connectDatabase();
    logger.info('worker_started', { pid: process.pid });

    // Run an initial cycle on startup, then continue on the 1-minute cron schedule
    await executeMonitoringCycle();
    startUrlMonitoringJob();
  } catch (error) {
    logger.error('worker_startup_aborted', {
      errorCategory: 'STARTUP_ERROR',
      message: error.message,
    });
    process.exit(1);
  }
};

const shutdown = async (signal) => {
  logger.info('worker_shutdown_initiated', { signal });
  try {
    await stopUrlMonitoringJob();
    await disconnectDatabase();
    process.exit(0);
  } catch (error) {
    logger.error('worker_shutdown_error', {
      errorCategory: 'SHUTDOWN_ERROR',
      message: error.message,
    });
    process.exit(1);
  }
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startWorker();
