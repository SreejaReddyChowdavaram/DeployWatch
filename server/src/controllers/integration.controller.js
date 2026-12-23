import mongoose from 'mongoose';
import { Integration } from '../models/Integration.js';
import { Project } from '../models/Project.js';
import { AppError, sendSuccess } from '../utils/apiResponse.js';
import { decryptToken, encryptToken } from '../utils/crypto.js';
import { getProviderAdapter } from '../integrations/index.js';
import { syncIntegrationById } from '../services/deploymentSyncService.js';

export const listIntegrations = async (req, res, next) => {
  try {
    const integrations = await Integration.find({ userId: req.user.id }).sort({ createdAt: -1 });
    return sendSuccess(res, integrations.map((item) => item.toSafeJSON()));
  } catch (error) {
    next(error);
  }
};

export const createIntegration = async (req, res, next) => {
  try {
    const { provider, accountName, token, teamId } = req.body;

    const existing = await Integration.findOne({ userId: req.user.id, provider });
    if (existing) {
      throw new AppError(
        `A ${provider} integration already exists for your account. Disconnect it before reconnecting.`,
        409,
        'INTEGRATION_EXISTS'
      );
    }

    const adapter = getProviderAdapter(provider);
    const verification = await adapter.validateCredentials(token, {
      teamId: teamId || null,
    });

    if (!verification.valid) {
      throw new AppError(
        verification.error || `Failed to verify ${provider} credentials.`,
        401,
        'PROVIDER_AUTH_FAILED'
      );
    }

    const encrypted = encryptToken(token);

    const integration = await Integration.create({
      userId: req.user.id,
      provider,
      accountName: accountName || verification.accountLabel || `${provider} Account`,
      teamId: provider === 'VERCEL' && teamId ? teamId : null,
      externalAccountId: verification.externalAccountId || null,
      ...encrypted,
      connectionStatus: 'CONNECTED',
      lastError: null,
    });

    return sendSuccess(res, integration.toSafeJSON(), 201);
  } catch (error) {
    next(error);
  }
};

export const deleteIntegration = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid integration ID.', 400, 'INVALID_ID');
    }

    const deleted = await Integration.findOneAndDelete({ _id: id, userId: req.user.id });
    if (!deleted) {
      throw new AppError('Integration not found.', 404, 'NOT_FOUND');
    }

    return sendSuccess(res, { deletedId: id });
  } catch (error) {
    next(error);
  }
};

export const discoverIntegrationProjects = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid integration ID.', 400, 'INVALID_ID');
    }

    const integration = await Integration.findOne({
      _id: id,
      userId: req.user.id,
    }).select('+encryptedToken +tokenIv +tokenAuthTag');

    if (!integration) {
      throw new AppError('Integration not found.', 404, 'NOT_FOUND');
    }

    const token = decryptToken({
      encryptedToken: integration.encryptedToken,
      tokenIv: integration.tokenIv,
      tokenAuthTag: integration.tokenAuthTag,
    });

    const adapter = getProviderAdapter(integration.provider);
    const { projects } = await adapter.listProjects(token, {
      teamId: integration.teamId,
      fetchAll: true,
      limit: 50,
    });

    const existingProjects = await Project.find({
      userId: req.user.id,
      provider: integration.provider,
    }).select('externalProjectId');

    const importedIds = new Set(
      existingProjects.map((p) => p.externalProjectId).filter(Boolean)
    );

    const enriched = projects.map((proj) => ({
      ...proj,
      alreadyImported: importedIds.has(proj.externalProjectId),
    }));

    return sendSuccess(res, {
      integrationId: integration._id,
      provider: integration.provider,
      totalDiscovered: enriched.length,
      projects: enriched,
    });
  } catch (error) {
    next(error);
  }
};

export const importIntegrationProjects = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid integration ID.', 400, 'INVALID_ID');
    }

    const integration = await Integration.findOne({ _id: id, userId: req.user.id });
    if (!integration) {
      throw new AppError('Integration not found.', 404, 'NOT_FOUND');
    }

    const { projects: selectedProjects } = req.body;
    const imported = [];
    const skipped = [];

    for (const item of selectedProjects) {
      const existing = await Project.findOne({
        userId: req.user.id,
        provider: integration.provider,
        externalProjectId: item.externalProjectId,
      });

      if (existing) {
        skipped.push(item.externalProjectId);
        continue;
      }

      const created = await Project.create({
        userId: req.user.id,
        integrationId: integration._id,
        provider: integration.provider,
        externalProjectId: item.externalProjectId,
        name: item.name,
        serviceType: item.serviceType || '',
        repositoryUrl: item.repositoryUrl || '',
        branch: item.branch || 'main',
        environment: item.environment || 'production',
        projectUrl: item.projectUrl || '',
        isTracked: true,
      });

      imported.push(created);
    }

    return sendSuccess(
      res,
      {
        importedCount: imported.length,
        skippedCount: skipped.length,
        imported,
      },
      201
    );
  } catch (error) {
    next(error);
  }
};

export const syncIntegration = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid integration ID.', 400, 'INVALID_ID');
    }

    const integration = await Integration.findOne({ _id: id, userId: req.user.id });
    if (!integration) {
      throw new AppError('Integration not found.', 404, 'NOT_FOUND');
    }

    const result = await syncIntegrationById(id, req.user.id);
    return sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
};
