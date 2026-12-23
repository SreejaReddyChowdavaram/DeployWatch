import mongoose from 'mongoose';
import { Deployment, DEPLOYMENT_STATUSES } from '../models/Deployment.js';
import { DeploymentEvent } from '../models/DeploymentEvent.js';
import { AppError, sendSuccess } from '../utils/apiResponse.js';
import { syncUserDeployments } from '../services/deploymentSyncService.js';

export const listDeployments = async (req, res, next) => {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 10, 1), 50);
    const { provider, status, projectId, search } = req.query;

    const filter = { userId: req.user.id };

    if (provider && ['RENDER', 'VERCEL'].includes(provider.toUpperCase())) {
      filter.provider = provider.toUpperCase();
    }

    if (status && DEPLOYMENT_STATUSES.includes(status.toUpperCase())) {
      filter.status = status.toUpperCase();
    }

    if (projectId) {
      if (!mongoose.isValidObjectId(projectId)) {
        throw new AppError('Invalid projectId filter.', 400, 'INVALID_ID');
      }
      filter.projectId = projectId;
    }

    if (search && typeof search === 'string' && search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { commitSha: { $regex: escaped, $options: 'i' } },
        { commitMessage: { $regex: escaped, $options: 'i' } },
        { branch: { $regex: escaped, $options: 'i' } },
        { externalDeploymentId: { $regex: escaped, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      Deployment.find(filter)
        .populate('projectId', 'name environment repositoryUrl')
        .sort({ startedAt: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Deployment.countDocuments(filter),
    ]);

    return sendSuccess(res, {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getDeploymentById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid deployment ID.', 400, 'INVALID_ID');
    }

    const deployment = await Deployment.findOne({ _id: id, userId: req.user.id }).populate(
      'projectId',
      'name environment repositoryUrl projectUrl'
    );

    if (!deployment) {
      throw new AppError('Deployment not found.', 404, 'NOT_FOUND');
    }

    const events = await DeploymentEvent.find({
      deploymentId: deployment._id,
      userId: req.user.id,
    }).sort({ timestamp: 1 });

    return sendSuccess(res, {
      deployment,
      events,
    });
  } catch (error) {
    next(error);
  }
};

export const syncAllDeployments = async (req, res, next) => {
  try {
    const summary = await syncUserDeployments(req.user.id);
    return sendSuccess(res, summary);
  } catch (error) {
    next(error);
  }
};
