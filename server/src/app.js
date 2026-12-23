import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { isDatabaseConnected } from './config/db.js';
import { apiLimiter } from './middleware/rateLimit.middleware.js';
import { requestLogger } from './middleware/requestLogger.middleware.js';
import { logger } from './utils/logger.js';
import authRoutes from './routes/auth.routes.js';
import monitoredProjectRoutes from './routes/monitoredProject.routes.js';
import monitoringRoutes from './routes/monitoring.routes.js';
import incidentRoutes from './routes/incident.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import statusPageRoutes from './routes/statusPage.routes.js';
import publicStatusRoutes from './routes/publicStatus.routes.js';

const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(
  cors({
    origin: env.clientOrigin.split(',').map((o) => o.trim()),
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(requestLogger);

// Liveness probe: reports whether the Node.js process is alive
app.get('/api/health/live', (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      service: 'deploywatch-server',
      status: 'alive',
      uptimeSeconds: Math.floor(process.uptime()),
    },
  });
});

// Readiness / DB probe: reports 200 only when MongoDB Atlas is connected
const readinessHandler = (_req, res) => {
  const dbStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const connected = isDatabaseConnected();
  const statusCode = connected ? 200 : 503;

  res.status(statusCode).json({
    success: connected,
    data: {
      service: 'deploywatch-server',
      status: connected ? 'ok' : 'degraded',
      environment: env.nodeEnv,
      database: dbStates[mongoose.connection.readyState] || 'unknown',
      uptimeSeconds: Math.floor(process.uptime()),
    },
  });
};

app.get('/api/health/ready', readinessHandler);
app.get('/api/health', readinessHandler);

// Registered after the probes: hosting health checks must never be rate limited
app.use('/api', apiLimiter);

app.use('/api/auth', authRoutes);
app.use('/api/monitored-projects', monitoredProjectRoutes);
app.use('/api/monitoring', monitoringRoutes);
app.use('/api/incidents', incidentRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/status-pages', statusPageRoutes);
app.use('/api/public/status', publicStatusRoutes);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'Requested endpoint does not exist.',
    },
  });
});

app.use((err, req, res, _next) => {
  if (err.code === 11000) {
    return res.status(409).json({
      success: false,
      error: {
        code: 'DUPLICATE_RECORD',
        message: 'A record with these unique details already exists.',
      },
    });
  }

  const statusCode = err.statusCode || 500;
  if (statusCode >= 500) {
    logger.error('unhandled_api_error', {
      requestId: req.id,
      errorCategory: err.code || 'INTERNAL_ERROR',
      message: err.message,
    });
  }

  return res.status(statusCode).json({
    success: false,
    error: {
      code: err.code || 'INTERNAL_ERROR',
      message:
        env.nodeEnv === 'production' && statusCode >= 500
          ? 'An unexpected error occurred.'
          : err.message,
      ...(err.details ? { details: err.details } : {}),
    },
  });
});

export default app;
