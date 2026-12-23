import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const parseIntEnv = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
};

const parseBoolEnv = (value, fallback) => {
  if (value === undefined || value === '') return fallback;
  return value === 'true' || value === '1';
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseIntEnv(process.env.PORT, 5000),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  mongodbUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  tokenEncryptionKey: process.env.TOKEN_ENCRYPTION_KEY || '',
  logLevel: process.env.LOG_LEVEL || 'info',
  monitoringCronExpression: process.env.MONITORING_INTERVAL || '* * * * *',
  runEmbeddedWorker: parseBoolEnv(
    process.env.RUN_EMBEDDED_WORKER,
    (process.env.NODE_ENV || 'development') !== 'production'
  ),
  urlCheckTimeoutMs: parseIntEnv(process.env.URL_CHECK_TIMEOUT_MS, 8000),
  slowResponseThresholdMs: parseIntEnv(process.env.SLOW_RESPONSE_THRESHOLD_MS, 3000),
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: parseIntEnv(process.env.SMTP_PORT, 587),
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpFrom: process.env.SMTP_FROM || 'DeployWatch <noreply@deploywatch.local>',
};

export const isEmailConfigured = () =>
  Boolean(env.smtpHost && env.smtpUser && env.smtpPass);

/**
 * Validates required environment variables at startup and fails fast
 * with clear diagnostic messages (without printing secret values).
 */
export const validateEnv = () => {
  const missing = [];
  if (!env.mongodbUri) missing.push('MONGODB_URI');
  if (!env.jwtSecret) missing.push('JWT_SECRET');

  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }

  if (env.nodeEnv === 'production' && env.jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production.');
  }
};
