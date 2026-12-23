import app from './app.js';
import { env, validateEnv } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { logger } from './utils/logger.js';
import { startUrlMonitoringJob, stopUrlMonitoringJob } from './jobs/urlMonitoringJob.js';

let server;

const startServer = async () => {
  try {
    validateEnv();
    await connectDatabase();
    server = app.listen(env.port, '0.0.0.0', () => {
      logger.info('api_server_listening', {
        port: env.port,
        host: '0.0.0.0',
        environment: env.nodeEnv,
        embeddedWorker: env.runEmbeddedWorker,
      });

      if (env.runEmbeddedWorker) {
        startUrlMonitoringJob();
      }
    });
  } catch (error) {
    logger.error('api_startup_aborted', {
      errorCategory: 'STARTUP_ERROR',
      message: error.message,
    });
    process.exit(1);
  }
};

const shutdown = async (signal) => {
  logger.info('api_shutdown_initiated', { signal });
  try {
    await stopUrlMonitoringJob();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDatabase();
    process.exit(0);
  } catch (error) {
    logger.error('api_shutdown_error', {
      errorCategory: 'SHUTDOWN_ERROR',
      message: error.message,
    });
    process.exit(1);
  }
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();
