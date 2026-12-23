import axios from 'axios';
import { env } from '../config/env.js';
import { BaseProviderAdapter } from './base.adapter.js';
import { withRetry } from '../utils/httpRetry.js';

const VERCEL_BASE_URL = 'https://api.vercel.com';

const VERCEL_STATUS_MAP = {
  QUEUED: 'QUEUED',
  INITIALIZING: 'QUEUED',
  BUILDING: 'BUILDING',
  DEPLOYING: 'DEPLOYING',
  READY: 'READY',
  ERROR: 'FAILED',
  FAILED: 'FAILED',
  CANCELED: 'CANCELED',
  BLOCKED: 'CANCELED',
};

const toValidDate = (val) => {
  if (!val) return null;
  const date = new Date(val);
  return Number.isNaN(date.getTime()) ? null : date;
};

const computeDurationMs = (startedAt, completedAt) => {
  if (!startedAt || !completedAt) return null;
  const start = startedAt.getTime();
  const end = completedAt.getTime();
  return end >= start ? end - start : null;
};

const sanitizeProviderError = (error, fallbackMessage) => {
  const status = error.response?.status;
  if (status === 401 || status === 403) {
    return 'Vercel access token is invalid or lacks permission for this scope.';
  }
  if (status === 404) {
    return 'Requested Vercel resource or team was not found.';
  }
  if (status === 429) {
    return 'Vercel API rate limit exceeded. Please try again shortly.';
  }
  if (status >= 500) {
    return 'Vercel API is currently unavailable.';
  }
  return error.response?.data?.error?.message || fallbackMessage;
};

export class VercelProviderAdapter extends BaseProviderAdapter {
  constructor(httpClient = null) {
    super('VERCEL');
    this.http =
      httpClient ||
      axios.create({
        baseURL: VERCEL_BASE_URL,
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
    return VERCEL_STATUS_MAP[providerStatus.toUpperCase()] || 'UNKNOWN';
  }

  normalizeProject(project) {
    const link = project.link || {};
    let repositoryUrl = '';
    if (link.type === 'github' && link.org && link.repo) {
      repositoryUrl = `https://github.com/${link.org}/${link.repo}`;
    } else if (link.type === 'gitlab' && link.projectNamespace && link.projectName) {
      repositoryUrl = `https://gitlab.com/${link.projectNamespace}/${link.projectName}`;
    }

    const domain =
      project.targets?.production?.alias?.[0] ||
      project.alias?.[0]?.domain ||
      '';

    return {
      provider: 'VERCEL',
      externalProjectId: project.id,
      name: project.name,
      serviceType: project.framework || 'vercel',
      repositoryUrl,
      branch: link.productionBranch || 'main',
      environment: 'production',
      projectUrl: domain ? (domain.startsWith('http') ? domain : `https://${domain}`) : '',
    };
  }

  normalizeDeployment(dep, context = {}) {
    const providerStatus = dep.readyState || dep.state || 'UNKNOWN';
    const status = this.normalizeStatus(providerStatus);
    const meta = dep.meta || {};
    const startedAt = toValidDate(dep.buildingAt || dep.createdAt || dep.created);
    const completedAt = toValidDate(dep.ready);
    const duration = computeDurationMs(startedAt, completedAt);

    return {
      provider: 'VERCEL',
      externalDeploymentId: dep.uid || dep.id,
      status,
      providerStatus,
      commitSha:
        meta.githubCommitSha ||
        meta.gitlabCommitSha ||
        meta.bitbucketCommitSha ||
        '',
      commitMessage:
        meta.githubCommitMessage ||
        meta.gitlabCommitMessage ||
        meta.bitbucketCommitMessage ||
        '',
      branch:
        meta.githubCommitRef ||
        meta.gitlabCommitRef ||
        meta.bitbucketCommitRef ||
        context.branch ||
        'main',
      environment: dep.target === 'production' ? 'production' : 'preview',
      deploymentUrl: dep.url
        ? dep.url.startsWith('http')
          ? dep.url
          : `https://${dep.url}`
        : '',
      startedAt,
      completedAt,
      duration,
      failureReason:
        dep.errorMessage ||
        (status === 'FAILED' ? `Vercel deployment failed (${providerStatus})` : null),
    };
  }

  async validateCredentials(token, options = {}) {
    try {
      const userRes = await withRetry(() =>
        this.http.get('/v2/user', {
          headers: this.headers(token),
        })
      );
      const user = userRes.data?.user || userRes.data || {};

      if (options.teamId) {
        await withRetry(() =>
          this.http.get('/v9/projects', {
            headers: this.headers(token),
            params: { limit: 1, teamId: options.teamId },
          })
        );
      }

      return {
        valid: true,
        externalAccountId: user.id || user.uid || null,
        accountLabel: user.username || user.email || 'Vercel Account',
      };
    } catch (error) {
      return {
        valid: false,
        error: sanitizeProviderError(error, 'Failed to verify Vercel access token.'),
      };
    }
  }

  async listProjects(token, options = {}) {
    const limit = Math.min(options.limit || 20, 100);
    const fetchAll = Boolean(options.fetchAll);
    let until = options.cursor || null;
    const projects = [];
    let pages = 0;

    try {
      do {
        const params = { limit };
        if (until) params.until = until;
        if (options.teamId) params.teamId = options.teamId;

        const response = await withRetry(() =>
          this.http.get('/v9/projects', {
            headers: this.headers(token),
            params,
          })
        );

        const rows = Array.isArray(response.data?.projects) ? response.data.projects : [];
        for (const row of rows) {
          if (row?.id) {
            projects.push(this.normalizeProject(row));
          }
        }

        until = response.data?.pagination?.next || null;
        pages += 1;
      } while (fetchAll && until && pages < 10);

      return { projects, nextCursor: until };
    } catch (error) {
      throw new Error(sanitizeProviderError(error, 'Failed to list Vercel projects.'));
    }
  }

  async listDeployments(token, projectId, options = {}) {
    const limit = Math.min(options.limit || 20, 100);
    const params = { limit };
    if (projectId) params.projectId = projectId;
    if (options.cursor) params.until = options.cursor;
    if (options.teamId) params.teamId = options.teamId;

    try {
      const response = await withRetry(() =>
        this.http.get('/v6/deployments', {
          headers: this.headers(token),
          params,
        })
      );

      const rows = Array.isArray(response.data?.deployments)
        ? response.data.deployments
        : [];
      const deployments = rows
        .filter((row) => row?.uid || row?.id)
        .map((row) => this.normalizeDeployment(row, options));

      return {
        deployments,
        nextCursor: response.data?.pagination?.next || null,
      };
    } catch (error) {
      throw new Error(sanitizeProviderError(error, 'Failed to fetch Vercel deployments.'));
    }
  }

  async getDeploymentDetails(token, deploymentId, options = {}) {
    const params = {};
    if (options.teamId) params.teamId = options.teamId;

    try {
      const response = await withRetry(() =>
        this.http.get(`/v13/deployments/${encodeURIComponent(deploymentId)}`, {
          headers: this.headers(token),
          params,
        })
      );
      return this.normalizeDeployment(response.data, options);
    } catch (error) {
      throw new Error(sanitizeProviderError(error, 'Failed to fetch Vercel deployment details.'));
    }
  }
}
