import { Integration } from '../models/Integration.js';
import { Project } from '../models/Project.js';
import { Deployment } from '../models/Deployment.js';
import { DeploymentEvent } from '../models/DeploymentEvent.js';
import { decryptToken } from '../utils/crypto.js';
import { getProviderAdapter } from '../integrations/index.js';

const TERMINAL_STATUSES = new Set(['READY', 'FAILED', 'CANCELED']);
const activeIntegrationSyncs = new Set();

const runWithConcurrency = async (items, limit, worker) => {
  const results = [];
  let index = 0;

  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const currentIndex = index;
      index += 1;
      results[currentIndex] = await worker(items[currentIndex]);
    }
  });

  await Promise.all(runners);
  return results;
};

/**
 * Upserts a normalized provider deployment safely, preventing duplicates
 * and avoiding regression of terminal deployment states.
 */
export const upsertDeploymentRecord = async ({
  userId,
  integrationId,
  project,
  normalized,
}) => {
  const existing = await Deployment.findOne({
    userId,
    provider: project.provider,
    externalDeploymentId: normalized.externalDeploymentId,
  });

  if (!existing) {
    const created = await Deployment.create({
      userId,
      integrationId,
      projectId: project._id,
      provider: project.provider,
      externalDeploymentId: normalized.externalDeploymentId,
      commitSha: normalized.commitSha || '',
      commitMessage: normalized.commitMessage || '',
      branch: normalized.branch || project.branch || 'main',
      environment: normalized.environment || project.environment || 'production',
      status: normalized.status,
      providerStatus: normalized.providerStatus || '',
      deploymentUrl: normalized.deploymentUrl || '',
      startedAt: normalized.startedAt || null,
      completedAt: normalized.completedAt || null,
      duration: normalized.duration ?? null,
      failureReason: normalized.failureReason || null,
    });

    await DeploymentEvent.create({
      userId,
      deploymentId: created._id,
      eventType: 'DEPLOYMENT_CREATED',
      previousStatus: null,
      currentStatus: created.status,
      message: `Deployment discovered (${created.providerStatus || created.status})`,
      timestamp: created.startedAt || created.createdAt || new Date(),
    });

    return { created: 1, updated: 0, events: 1 };
  }

  const prevStatus = existing.status;
  const incomingIsTerminal = TERMINAL_STATUSES.has(normalized.status);
  const existingIsTerminal = TERMINAL_STATUSES.has(prevStatus);

  // Prevent regressing a terminal state to an earlier in-progress state
  const nextStatus =
    existingIsTerminal && !incomingIsTerminal ? prevStatus : normalized.status;

  const statusChanged = nextStatus !== prevStatus;
  let dirty = false;

  if (statusChanged) {
    existing.status = nextStatus;
    dirty = true;
  }
  if (normalized.providerStatus && normalized.providerStatus !== existing.providerStatus) {
    existing.providerStatus = normalized.providerStatus;
    dirty = true;
  }
  if (normalized.completedAt && !existing.completedAt) {
    existing.completedAt = normalized.completedAt;
    dirty = true;
  }
  if (normalized.duration !== null && normalized.duration !== undefined && existing.duration === null) {
    existing.duration = normalized.duration;
    dirty = true;
  }
  if (normalized.failureReason && normalized.failureReason !== existing.failureReason) {
    existing.failureReason = normalized.failureReason;
    dirty = true;
  }
  if (normalized.deploymentUrl && !existing.deploymentUrl) {
    existing.deploymentUrl = normalized.deploymentUrl;
    dirty = true;
  }

  if (dirty) {
    await existing.save();
  }

  let events = 0;
  if (statusChanged) {
    await DeploymentEvent.create({
      userId,
      deploymentId: existing._id,
      eventType: 'STATUS_CHANGED',
      previousStatus: prevStatus,
      currentStatus: nextStatus,
      message: `Status transitioned from ${prevStatus} to ${nextStatus} (${normalized.providerStatus || nextStatus})`,
      timestamp: normalized.completedAt || new Date(),
    });
    events = 1;
  }

  return { created: 0, updated: dirty ? 1 : 0, events };
};

export const syncIntegrationById = async (
  integrationId,
  userId,
  { adapterResolver = getProviderAdapter } = {}
) => {
  const lockKey = integrationId.toString();
  if (activeIntegrationSyncs.has(lockKey)) {
    return {
      integrationId: lockKey,
      skipped: true,
      reason: 'Synchronization already in progress for this integration.',
    };
  }

  activeIntegrationSyncs.add(lockKey);
  try {
    const integration = await Integration.findOne({
      _id: integrationId,
      userId,
    }).select('+encryptedToken +tokenIv +tokenAuthTag');

    if (!integration) {
      throw new Error('Integration not found.');
    }

    if (integration.connectionStatus !== 'CONNECTED') {
      return {
        integrationId: lockKey,
        provider: integration.provider,
        skipped: true,
        reason: `Integration status is ${integration.connectionStatus}.`,
      };
    }

    const token = decryptToken({
      encryptedToken: integration.encryptedToken,
      tokenIv: integration.tokenIv,
      tokenAuthTag: integration.tokenAuthTag,
    });

    const projects = await Project.find({
      userId,
      integrationId: integration._id,
      isTracked: true,
    });

    const adapter = adapterResolver(integration.provider);
    let created = 0;
    let updated = 0;
    let events = 0;
    const projectErrors = [];

    await runWithConcurrency(projects, 3, async (project) => {
      if (!project.externalProjectId) return;
      try {
        const { deployments } = await adapter.listDeployments(token, project.externalProjectId, {
          limit: 20,
          teamId: integration.teamId,
          branch: project.branch,
          environment: project.environment,
          projectUrl: project.projectUrl,
        });

        for (const dep of deployments) {
          const counts = await upsertDeploymentRecord({
            userId,
            integrationId: integration._id,
            project,
            normalized: dep,
          });
          created += counts.created;
          updated += counts.updated;
          events += counts.events;
        }

        project.lastSyncedAt = new Date();
        await project.save();
      } catch (err) {
        projectErrors.push({ projectId: project._id, name: project.name, error: err.message });
      }
    });

    integration.lastSyncedAt = new Date();
    integration.lastError = projectErrors.length
      ? `${projectErrors.length} project(s) failed to sync: ${projectErrors[0].error}`
      : null;
    await integration.save();

    return {
      integrationId: lockKey,
      provider: integration.provider,
      projectsSynced: projects.length - projectErrors.length,
      projectsFailed: projectErrors.length,
      created,
      updated,
      events,
      lastSyncedAt: integration.lastSyncedAt,
      errors: projectErrors,
    };
  } finally {
    activeIntegrationSyncs.delete(lockKey);
  }
};

export const syncUserDeployments = async (userId, options = {}) => {
  const integrations = await Integration.find({
    userId,
    connectionStatus: 'CONNECTED',
  });

  const results = [];
  for (const integration of integrations) {
    try {
      const res = await syncIntegrationById(integration._id, userId, options);
      results.push(res);
    } catch (err) {
      results.push({
        integrationId: integration._id.toString(),
        provider: integration.provider,
        error: err.message,
      });
    }
  }

  return {
    integrationsProcessed: integrations.length,
    results,
    syncedAt: new Date(),
  };
};

export const syncAllConnectedIntegrations = async (options = {}) => {
  const integrations = await Integration.find({ connectionStatus: 'CONNECTED' }).select(
    '_id userId provider'
  );

  const results = [];
  for (const integration of integrations) {
    try {
      const res = await syncIntegrationById(integration._id, integration.userId, options);
      results.push(res);
    } catch (err) {
      results.push({
        integrationId: integration._id.toString(),
        provider: integration.provider,
        error: err.message,
      });
    }
  }
  return results;
};
