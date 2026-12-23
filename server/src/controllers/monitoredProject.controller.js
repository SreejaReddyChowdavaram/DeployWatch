import mongoose from 'mongoose';
import { MAX_PROJECTS_PER_USER, Project } from '../models/Project.js';
import { HealthCheck } from '../models/HealthCheck.js';
import { Incident } from '../models/Incident.js';
import { Notification } from '../models/Notification.js';
import { StatusPage } from '../models/StatusPage.js';
import { AppError, sendSuccess } from '../utils/apiResponse.js';
import { buildHealthCheckUrl, resolveAndValidateHost } from '../utils/ssrfGuard.js';
import { checkProjectHealth } from '../services/urlMonitoringService.js';
import { dispatchNotification } from '../services/notificationService.js';

export const createMonitoredProject = async (req, res, next) => {
  try {
    const {
      name,
      provider,
      deploymentUrl,
      healthCheckPath,
      environment,
      monitoringInterval,
    } = req.body;

    if ((await Project.countDocuments({ userId: req.user.id })) >= MAX_PROJECTS_PER_USER) {
      throw new AppError(
        `You can monitor up to ${MAX_PROJECTS_PER_USER} projects. Delete one to add another.`,
        409,
        'PROJECT_LIMIT_REACHED'
      );
    }

    let normalizedUrls;
    try {
      normalizedUrls = buildHealthCheckUrl(deploymentUrl, healthCheckPath || '/');
      const parsed = new URL(normalizedUrls.healthCheckUrl);
      await resolveAndValidateHost(parsed.hostname);
    } catch (err) {
      throw new AppError(err.message, 400, 'INVALID_MONITOR_URL');
    }

    const duplicate = await Project.findOne({
      userId: req.user.id,
      deploymentUrl: normalizedUrls.deploymentUrl,
    });
    if (duplicate) {
      throw new AppError(
        'You are already monitoring this deployment URL.',
        409,
        'DUPLICATE_PROJECT_URL'
      );
    }

    const project = await Project.create({
      userId: req.user.id,
      name,
      provider,
      deploymentUrl: normalizedUrls.deploymentUrl,
      healthCheckPath: normalizedUrls.healthCheckPath,
      healthCheckUrl: normalizedUrls.healthCheckUrl,
      environment: environment || 'production',
      monitoringInterval: monitoringInterval || 5,
      isActive: true,
    });

    // Trigger initial health check immediately
    const { project: updatedProject, healthCheck } = await checkProjectHealth(project);

    return sendSuccess(
      res,
      {
        project: updatedProject,
        initialCheck: healthCheck,
      },
      201
    );
  } catch (error) {
    next(error);
  }
};

export const listMonitoredProjects = async (req, res, next) => {
  try {
    const { provider, status, search } = req.query;
    const filter = { userId: req.user.id };

    if (provider && ['RENDER', 'VERCEL', 'OTHER'].includes(String(provider).toUpperCase())) {
      filter.provider = String(provider).toUpperCase();
    }

    if (status && ['UP', 'DEGRADED', 'DOWN', 'TIMEOUT', 'UNKNOWN'].includes(String(status).toUpperCase())) {
      filter.currentStatus = String(status).toUpperCase();
    }

    if (search && typeof search === 'string' && search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { deploymentUrl: { $regex: escaped, $options: 'i' } },
      ];
    }

    const projects = await Project.find(filter).sort({ createdAt: -1 });
    return sendSuccess(res, projects);
  } catch (error) {
    next(error);
  }
};

export const getMonitoredProjectById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid project ID.', 400, 'INVALID_ID');
    }

    const project = await Project.findOne({ _id: id, userId: req.user.id });
    if (!project) {
      throw new AppError('Monitored project not found.', 404, 'NOT_FOUND');
    }

    const [totalChecks, successfulChecks, incidents] = await Promise.all([
      HealthCheck.countDocuments({ projectId: project._id, userId: req.user.id }),
      HealthCheck.countDocuments({
        projectId: project._id,
        userId: req.user.id,
        isSuccessful: true,
      }),
      Incident.find({ projectId: project._id, userId: req.user.id })
        .sort({ startedAt: -1 })
        .limit(10),
    ]);

    const uptimePercentage =
      totalChecks > 0 ? Number(((successfulChecks / totalChecks) * 100).toFixed(2)) : null;

    return sendSuccess(res, {
      project,
      metrics: {
        totalChecks,
        successfulChecks,
        failedChecks: totalChecks - successfulChecks,
        uptimePercentage,
      },
      incidents,
    });
  } catch (error) {
    next(error);
  }
};

export const updateMonitoredProject = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid project ID.', 400, 'INVALID_ID');
    }

    const project = await Project.findOne({ _id: id, userId: req.user.id });
    if (!project) {
      throw new AppError('Monitored project not found.', 404, 'NOT_FOUND');
    }

    const nextDeploymentUrl = req.body.deploymentUrl ?? project.deploymentUrl;
    const nextHealthCheckPath = req.body.healthCheckPath ?? project.healthCheckPath;

    if (req.body.deploymentUrl !== undefined || req.body.healthCheckPath !== undefined) {
      let normalizedUrls;
      try {
        normalizedUrls = buildHealthCheckUrl(nextDeploymentUrl, nextHealthCheckPath);
        const parsed = new URL(normalizedUrls.healthCheckUrl);
        await resolveAndValidateHost(parsed.hostname);
      } catch (err) {
        throw new AppError(err.message, 400, 'INVALID_MONITOR_URL');
      }

      if (normalizedUrls.deploymentUrl !== project.deploymentUrl) {
        const duplicate = await Project.findOne({
          userId: req.user.id,
          deploymentUrl: normalizedUrls.deploymentUrl,
          _id: { $ne: project._id },
        });
        if (duplicate) {
          throw new AppError(
            'You are already monitoring this deployment URL.',
            409,
            'DUPLICATE_PROJECT_URL'
          );
        }
      }

      if (normalizedUrls.healthCheckUrl !== project.healthCheckUrl) {
        // The old target's status says nothing about the new one; recheck on the next cycle
        project.currentStatus = 'UNKNOWN';
        project.consecutiveFailures = 0;
        project.lastCheckedAt = null;
        project.lastResponseTime = null;
      }

      project.deploymentUrl = normalizedUrls.deploymentUrl;
      project.healthCheckPath = normalizedUrls.healthCheckPath;
      project.healthCheckUrl = normalizedUrls.healthCheckUrl;
    }

    if (req.body.name !== undefined) project.name = req.body.name;
    if (req.body.provider !== undefined) project.provider = req.body.provider;
    if (req.body.environment !== undefined) project.environment = req.body.environment;
    if (req.body.monitoringInterval !== undefined) {
      project.monitoringInterval = req.body.monitoringInterval;
    }
    const wasActive = project.isActive;
    if (req.body.isActive !== undefined) project.isActive = req.body.isActive;

    await project.save();

    if (wasActive && project.isActive === false) {
      await dispatchNotification({
        userId: req.user.id,
        projectId: project._id,
        type: 'MONITORING_PAUSED',
        title: `Monitoring paused for ${project.name}`,
        message: `Scheduled health checks for ${project.name} have been paused.`,
        dedupeKey: `paused:${project._id}`,
      });
    }

    return sendSuccess(res, project);
  } catch (error) {
    next(error);
  }
};

export const deleteMonitoredProject = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid project ID.', 400, 'INVALID_ID');
    }

    const deleted = await Project.findOneAndDelete({ _id: id, userId: req.user.id });
    if (!deleted) {
      throw new AppError('Monitored project not found.', 404, 'NOT_FOUND');
    }

    await Promise.all([
      HealthCheck.deleteMany({ projectId: id, userId: req.user.id }),
      Incident.deleteMany({ projectId: id, userId: req.user.id }),
      Notification.deleteMany({ projectId: id, userId: req.user.id }),
      StatusPage.updateMany({ userId: req.user.id }, { $pull: { projectIds: id } }),
    ]);

    return sendSuccess(res, { deletedId: id });
  } catch (error) {
    next(error);
  }
};

export const triggerManualCheck = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid project ID.', 400, 'INVALID_ID');
    }

    const project = await Project.findOne({ _id: id, userId: req.user.id });
    if (!project) {
      throw new AppError('Monitored project not found.', 404, 'NOT_FOUND');
    }

    const { project: updatedProject, healthCheck } = await checkProjectHealth(project);
    return sendSuccess(res, { project: updatedProject, healthCheck });
  } catch (error) {
    next(error);
  }
};

export const getMonitoredProjectHistory = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid project ID.', 400, 'INVALID_ID');
    }

    const project = await Project.findOne({ _id: id, userId: req.user.id }).select('_id name');
    if (!project) {
      throw new AppError('Monitored project not found.', 404, 'NOT_FOUND');
    }

    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);

    const [items, total] = await Promise.all([
      HealthCheck.find({ projectId: project._id, userId: req.user.id })
        .sort({ checkedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      HealthCheck.countDocuments({ projectId: project._id, userId: req.user.id }),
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
