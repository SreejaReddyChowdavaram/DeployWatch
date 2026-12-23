import axios from 'axios';
import { env } from '../config/env.js';
import { BaseProviderAdapter } from './base.adapter.js';
import { withRetry } from '../utils/httpRetry.js';

const RENDER_BASE_URL = 'https://api.render.com/v1';

const RENDER_STATUS_MAP = {
  created: 'QUEUED',
  queued: 'QUEUED',
  build_in_progress: 'BUILDING',
  pre_deploy_in_progress: 'BUILDING',
  update_in_progress: 'DEPLOYING',
  live: 'READY',
  build_failed: 'FAILED',
  update_failed: 'FAILED',
  pre_deploy_failed: 'FAILED',
  canceled: 'CANCELED',
  deactivated: 'CANCELED',
};

const computeDurationMs = (startedAt, finishedAt) => {
  if (!startedAt || !finishedAt) return null;
  const start = new Date(startedAt).getTime();
  const end = new Date(finishedAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return end - start;
};

const sanitizeProviderError = (error, fallbackMessage) => {
  const status = error.response?.status;
  if (status === 401 || status === 403) {
    return 'Render API key is invalid or lacks required read permissions.';
  }
  if (status === 429) {
    return 'Render API rate limit exceeded. Please try again shortly.';
  }
  if (status >= 500) {
    return 'Render API is currently unavailable.';
  }
  return error.response?.data?.message || fallbackMessage;
};

export class RenderProviderAdapter extends BaseProviderAdapter {
  constructor(httpClient = null) {
    super('RENDER');
    this.http =
      httpClient ||
      axios.create({
        baseURL: RENDER_BASE_URL,
        timeout: env.providerRequestTimeoutMs,
      });
  }

  headers(token) {
    return {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
  }

  normalizeStatus(providerStatus) {
    if (!providerStatus || typeof providerStatus !== 'string') return 'UNKNOWN';
    return RENDER_STATUS_MAP[providerStatus.toLowerCase()] || 'UNKNOWN';
  }

  normalizeProject(item) {
    const svc = item?.service || item;
    return {
      provider: 'RENDER',
      externalProjectId: svc.id,
      name: svc.name,
      serviceType: svc.type || '',
      repositoryUrl: svc.repo || '',
      branch: svc.branch || 'main',
      environment: 'production',
      projectUrl: svc.serviceDetails?.url || '',
    };
  }

  normalizeDeployment(item, context = {}) {
    const dep = item?.deploy || item;
    const providerStatus = dep.status || 'unknown';
    const status = this.normalizeStatus(providerStatus);
    const startedAt = dep.startedAt || dep.createdAt || null;
    const completedAt = dep.finishedAt || null;

    return {
      provider: 'RENDER',
      externalDeploymentId: dep.id,
      status,
      providerStatus,
      commitSha: dep.commit?.id || '',
      commitMessage: dep.commit?.message || '',
      branch: context.branch || 'main',
      environment: context.environment || 'production',
      deploymentUrl: context.projectUrl || '',
      startedAt: startedAt ? new Date(startedAt) : null,
      completedAt: completedAt ? new Date(completedAt) : null,
      duration: computeDurationMs(startedAt, completedAt),
      failureReason:
        status === 'FAILED' ? `Render deploy failed (${providerStatus})` : null,
    };
  }

  async validateCredentials(token) {
    try {
      const response = await withRetry(() =>
        this.http.get('/services', {
          headers: this.headers(token),
          params: { limit: 1 },
        })
      );
      const list = Array.isArray(response.data) ? response.data : [];
      const first = list[0]?.service || list[0];
      return {
        valid: true,
        externalAccountId: first?.ownerId || null,
        accountLabel: 'Render Account',
      };
    } catch (error) {
      return {
        valid: false,
        error: sanitizeProviderError(error, 'Failed to verify Render API key.'),
      };
    }
  }

  async listProjects(token, options = {}) {
    const limit = Math.min(options.limit || 20, 100);
    const fetchAll = Boolean(options.fetchAll);
    let cursor = options.cursor || null;
    const projects = [];
    let pages = 0;

    try {
      do {
        const params = { limit };
        if (cursor) params.cursor = cursor;

        const response = await withRetry(() =>
          this.http.get('/services', {
            headers: this.headers(token),
            params,
          })
        );

        const rows = Array.isArray(response.data) ? response.data : [];
        for (const row of rows) {
          if (row?.service?.id || row?.id) {
            projects.push(this.normalizeProject(row));
          }
        }

        const lastCursor = rows.length === limit ? rows[rows.length - 1]?.cursor || null : null;
        cursor = lastCursor;
        pages += 1;
      } while (fetchAll && cursor && pages < 10);

      return { projects, nextCursor: cursor };
    } catch (error) {
      throw new Error(sanitizeProviderError(error, 'Failed to list Render services.'));
    }
  }

  async listDeployments(token, serviceId, options = {}) {
    const limit = Math.min(options.limit || 20, 100);
    const params = { limit };
    if (options.cursor) params.cursor = options.cursor;

    try {
      const response = await withRetry(() =>
        this.http.get(`/services/${encodeURIComponent(serviceId)}/deploys`, {
          headers: this.headers(token),
          params,
        })
      );

      const rows = Array.isArray(response.data) ? response.data : [];
      const deployments = rows
        .filter((row) => row?.deploy?.id || row?.id)
        .map((row) => this.normalizeDeployment(row, options));

      const nextCursor =
        rows.length === limit ? rows[rows.length - 1]?.cursor || null : null;

      return { deployments, nextCursor };
    } catch (error) {
      throw new Error(sanitizeProviderError(error, 'Failed to fetch Render deployments.'));
    }
  }

  async getDeploymentDetails(token, deploymentId, options = {}) {
    if (!options.serviceId) {
      throw new Error('serviceId is required to retrieve Render deploy details.');
    }
    try {
      const response = await withRetry(() =>
        this.http.get(
          `/services/${encodeURIComponent(options.serviceId)}/deploys/${encodeURIComponent(deploymentId)}`,
          { headers: this.headers(token) }
        )
      );
      return this.normalizeDeployment(response.data, options);
    } catch (error) {
      throw new Error(sanitizeProviderError(error, 'Failed to fetch Render deploy details.'));
    }
  }
}
