import axios from 'axios';
import { env } from '../config/env.js';
import { Project } from '../models/Project.js';
import { HealthCheck } from '../models/HealthCheck.js';
import { Incident } from '../models/Incident.js';
import { dispatchNotification } from './notificationService.js';
import {
  resolveAndValidateHost,
  validatePublicUrlSyntax,
} from '../utils/ssrfGuard.js';
import { logger } from '../utils/logger.js';

const MAX_REDIRECTS = 3;
// node-cron ticks once a minute, so a project last checked slightly less than one full
// interval ago is due now; otherwise tick jitter turns every 5-minute interval into 6.
const SCHEDULE_TOLERANCE_MS = 30 * 1000;

const isRedirectStatus = (status) =>
  status === 301 || status === 302 || status === 303 || status === 307 || status === 308;

const classifyNetworkError = (error) => {
  const code = error.code || '';
  const msg = (error.message || '').toLowerCase();

  if (code === 'SSRF_BLOCKED_IP' || msg.includes('blocked private') || msg.includes('not permitted')) {
    return {
      status: 'DOWN',
      errorType: 'SSRF_BLOCKED',
      errorMessage: error.message,
    };
  }
  if (code === 'ECONNABORTED' || code === 'ERR_CANCELED' || code === 'ETIMEDOUT' || msg.includes('timeout')) {
    return {
      status: 'TIMEOUT',
      errorType: 'TIMEOUT',
      errorMessage: 'Request timed out before receiving a response.',
    };
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || msg.includes('dns')) {
    return {
      status: 'DOWN',
      errorType: 'DNS_FAILURE',
      errorMessage: 'DNS resolution failed for target host.',
    };
  }
  if (
    code.startsWith('CERT_') ||
    code.startsWith('ERR_TLS_') ||
    code.startsWith('ERR_SSL_') ||
    code === 'EPROTO' ||
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    msg.includes('certificate') ||
    msg.includes('ssl') ||
    msg.includes('tls')
  ) {
    return {
      status: 'DOWN',
      errorType: 'SSL_ERROR',
      errorMessage: 'SSL/TLS certificate verification failed.',
    };
  }
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET' || code === 'EHOSTUNREACH') {
    return {
      status: 'DOWN',
      errorType: 'CONNECTION_ERROR',
      errorMessage: `Connection failed (${code}).`,
    };
  }
  return {
    status: 'DOWN',
    errorType: 'NETWORK_ERROR',
    errorMessage: error.message || 'HTTP request failed.',
  };
};

const rejectOnAbort = (promise, signal) =>
  Promise.race([
    promise,
    new Promise((_resolve, reject) => {
      const onAbort = () =>
        reject(Object.assign(new Error('Health check timeout exceeded.'), { code: 'ETIMEDOUT' }));
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }),
  ]);

/**
 * Executes a single SSRF-safe GET health check with DNS-pinning and redirect validation.
 * `timeoutMs` bounds the whole check (DNS, connection, headers, and every redirect hop).
 * The response time is time-to-headers; the body is discarded unread, so neither a large
 * page nor a server that trickles bytes can fail the check or stall the worker.
 */
export const performHttpHealthCheck = async (
  targetUrl,
  {
    timeoutMs = env.urlCheckTimeoutMs,
    slowThresholdMs = env.slowResponseThresholdMs,
    allowHttpForTesting = false,
    allowLoopbackForTesting = false,
  } = {}
) => {
  let currentUrl = targetUrl;
  const startHr = process.hrtime.bigint();
  const signal = AbortSignal.timeout(timeoutMs);

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const parsed = validatePublicUrlSyntax(currentUrl, {
        allowHttpForTesting,
        allowLoopbackForTesting,
      });

      const resolved = await rejectOnAbort(
        resolveAndValidateHost(parsed.hostname, { allowLoopbackForTesting }),
        signal
      );

      const response = await axios.get(currentUrl, {
        maxRedirects: 0,
        signal,
        proxy: false, // An ambient HTTP(S)_PROXY would bypass the pinned address
        responseType: 'stream',
        decompress: false,
        validateStatus: () => true,
        headers: {
          'User-Agent': 'DeployWatch-Monitor/1.0',
          Accept: '*/*',
        },
        lookup: (_hostname, _opts, cb) => {
          cb(null, resolved.address, resolved.family);
        },
      });
      response.data.destroy();

      if (isRedirectStatus(response.status)) {
        const location = response.headers?.location;
        if (!location) {
          const responseTimeMs = Math.round(Number(process.hrtime.bigint() - startHr) / 1e6);
          return {
            status: 'UP',
            httpStatus: response.status,
            responseTimeMs,
            errorType: null,
            errorMessage: null,
            isSuccessful: true,
          };
        }
        if (hop === MAX_REDIRECTS) {
          const responseTimeMs = Math.round(Number(process.hrtime.bigint() - startHr) / 1e6);
          return {
            status: 'DEGRADED',
            httpStatus: response.status,
            responseTimeMs,
            errorType: 'TOO_MANY_REDIRECTS',
            errorMessage: `Exceeded maximum of ${MAX_REDIRECTS} redirects.`,
            isSuccessful: false,
          };
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      const responseTimeMs = Math.round(Number(process.hrtime.bigint() - startHr) / 1e6);
      const httpStatus = response.status;

      if (httpStatus >= 200 && httpStatus < 400) {
        const isSlow = responseTimeMs > slowThresholdMs;
        return {
          status: isSlow ? 'DEGRADED' : 'UP',
          httpStatus,
          responseTimeMs,
          errorType: isSlow ? 'SLOW_RESPONSE' : null,
          errorMessage: isSlow
            ? `Response time (${responseTimeMs}ms) exceeded ${slowThresholdMs}ms threshold.`
            : null,
          isSuccessful: true,
        };
      }

      if (httpStatus >= 400 && httpStatus < 500) {
        const isAuthGated = httpStatus === 401 || httpStatus === 403;
        return {
          status: 'DEGRADED',
          httpStatus,
          responseTimeMs,
          errorType: 'HTTP_4XX',
          errorMessage: isAuthGated
            ? `HTTP ${httpStatus}: URL is not publicly accessible (access control or deployment protection active).`
            : `HTTP ${httpStatus} client error response.`,
          isSuccessful: false,
        };
      }

      return {
        status: 'DOWN',
        httpStatus,
        responseTimeMs,
        errorType: 'HTTP_5XX',
        errorMessage: `HTTP ${httpStatus} server error response.`,
        isSuccessful: false,
      };
    }
  } catch (error) {
    const responseTimeMs = Math.round(Number(process.hrtime.bigint() - startHr) / 1e6);
    const classified = classifyNetworkError(error);
    return {
      status: classified.status,
      httpStatus: null,
      responseTimeMs,
      errorType: classified.errorType,
      errorMessage: classified.errorMessage,
      isSuccessful: false,
    };
  }
};

/**
 * Checks a single monitored project, stores a HealthCheck record,
 * updates Project status (requiring >= 2 consecutive failures for DOWN),
 * and manages Incident open/resolve lifecycle.
 */
export const checkProjectHealth = async (project, options = {}) => {
  const checkedAt = new Date();
  const result = await performHttpHealthCheck(project.healthCheckUrl, options);

  const previousStatus = project.currentStatus || 'UNKNOWN';
  let nextStatus = result.status;
  let nextFailures = project.consecutiveFailures || 0;

  if (result.isSuccessful) {
    nextFailures = 0;
    nextStatus = result.status; // UP or DEGRADED (if slow)
  } else {
    nextFailures += 1;
    if (result.status === 'DEGRADED') {
      nextStatus = 'DEGRADED';
    } else if (nextFailures < 2) {
      // Avoid marking DOWN on a single temporary failure
      nextStatus = 'DEGRADED';
    } else {
      nextStatus = result.status; // DOWN or TIMEOUT
    }
  }

  if (nextStatus !== previousStatus) {
    project.lastStatusChangeAt = checkedAt;
  }

  project.currentStatus = nextStatus;
  project.lastCheckedAt = checkedAt;
  project.lastResponseTime = result.responseTimeMs;
  project.consecutiveFailures = nextFailures;
  // Saved before the history record so a project deleted mid-check leaves no orphaned check
  await project.save();

  const healthCheck = await HealthCheck.create({
    userId: project.userId,
    projectId: project._id,
    checkedAt,
    status: result.status,
    httpStatus: result.httpStatus,
    responseTimeMs: result.responseTimeMs,
    errorType: result.errorType,
    errorMessage: result.errorMessage,
    isSuccessful: result.isSuccessful,
  });

  // Slow-response notification
  if (result.isSuccessful && result.status === 'DEGRADED' && result.errorType === 'SLOW_RESPONSE') {
    await dispatchNotification({
      userId: project.userId,
      projectId: project._id,
      type: 'SLOW_RESPONSE',
      title: `Slow response on ${project.name}`,
      message: `${project.name} responded in ${result.responseTimeMs}ms.`,
      dedupeKey: `slow:${project._id}`,
    });
  }

  // Incident lifecycle
  if (nextStatus === 'DOWN' || nextStatus === 'TIMEOUT') {
    const recordRepeatFailure = () =>
      Incident.findOneAndUpdate(
        { projectId: project._id, userId: project.userId, status: 'OPEN' },
        { $inc: { checkCount: 1 } }
      );

    if (!(await recordRepeatFailure())) {
      let incident;
      try {
        incident = await Incident.create({
          userId: project.userId,
          projectId: project._id,
          status: 'OPEN',
          lifecycleStatus: 'DETECTED',
          severity: nextStatus === 'DOWN' ? 'CRITICAL' : 'HIGH',
          startedAt: checkedAt,
          triggerStatus: nextStatus,
          failureReason: result.errorMessage || `Project transitioned to ${nextStatus}`,
          checkCount: 1,
          timeline: [
            {
              stage: 'DETECTED',
              message: result.errorMessage || `Outage detected (${nextStatus}) after consecutive failed checks.`,
              timestamp: checkedAt,
            },
          ],
        });
      } catch (err) {
        // The unique index on open incidents means a concurrent check opened it first
        if (err.code !== 11000) throw err;
        await recordRepeatFailure();
        return { project, healthCheck };
      }

      await dispatchNotification({
        userId: project.userId,
        projectId: project._id,
        incidentId: incident._id,
        type: 'APPLICATION_DOWN',
        title: `${project.name} is ${nextStatus}`,
        message: result.errorMessage || `${project.name} failed consecutive health checks.`,
        dedupeKey: `down:${project._id}:${incident._id}`,
      });
    }
  } else if (result.isSuccessful) {
    // A slow (DEGRADED) but successful response still ends the outage
    const openIncidents = await Incident.find({
      projectId: project._id,
      userId: project.userId,
      status: 'OPEN',
    });

    for (const { _id, startedAt } of openIncidents) {
      const incident = await Incident.findOneAndUpdate(
        { _id, status: 'OPEN' },
        {
          $set: {
            status: 'RESOLVED',
            lifecycleStatus: 'RESOLVED',
            resolvedAt: checkedAt,
            downtimeDurationMs: Math.max(0, checkedAt.getTime() - startedAt.getTime()),
          },
          $push: {
            timeline: {
              stage: 'RESOLVED',
              message: `Application recovered and passed health check (${nextStatus}).`,
              timestamp: checkedAt,
            },
          },
        },
        { returnDocument: 'after' }
      );
      if (!incident) continue; // Already resolved by a concurrent check or by the user

      await dispatchNotification({
        userId: project.userId,
        projectId: project._id,
        incidentId: incident._id,
        type: 'APPLICATION_RECOVERED',
        title: `${project.name} recovered`,
        message: `${project.name} is back UP after ${Math.round(
          (incident.downtimeDurationMs || 0) / 1000
        )}s of downtime.`,
        dedupeKey: `recovered:${project._id}:${incident._id}`,
      });
    }
  }

  return { project, healthCheck };
};

export const isProjectDueForCheck = (project, nowMs = Date.now()) => {
  if (!project.isActive) return false;
  if (!project.lastCheckedAt) return true;
  const intervalMs = (project.monitoringInterval || 5) * 60 * 1000;
  return (
    nowMs - new Date(project.lastCheckedAt).getTime() >= intervalMs - SCHEDULE_TOLERANCE_MS
  );
};

/**
 * Atomically takes ownership of one due check by advancing lastCheckedAt. Returns null when
 * another worker or a manual check got there first, or the project was paused or deleted.
 */
const claimDueCheck = (project) =>
  Project.findOneAndUpdate(
    { _id: project._id, isActive: true, lastCheckedAt: project.lastCheckedAt },
    { $set: { lastCheckedAt: new Date() } },
    { returnDocument: 'after' }
  );

export const runDueProjectChecks = async (options = {}) => {
  const activeProjects = await Project.find({ isActive: true });
  const nowMs = Date.now();
  const dueProjects = activeProjects.filter((p) => isProjectDueForCheck(p, nowMs));

  const concurrency = options.concurrency || 5;
  let index = 0;
  let checked = 0;
  let failed = 0;

  const workers = Array.from(
    { length: Math.min(concurrency, dueProjects.length) },
    async () => {
      while (index < dueProjects.length && !options.shouldStop?.()) {
        const current = dueProjects[index];
        index += 1;
        try {
          const claimed = await claimDueCheck(current);
          if (!claimed) continue;
          await checkProjectHealth(claimed, options);
          checked += 1;
        } catch (error) {
          logger.error('project_check_failed', {
            projectId: String(current._id),
            errorCategory: 'PROJECT_CHECK_ERROR',
            message: error.message,
          });
          failed += 1;
        }
      }
    }
  );

  await Promise.all(workers);

  return {
    totalActive: activeProjects.length,
    dueCount: dueProjects.length,
    checked,
    failed,
  };
};
