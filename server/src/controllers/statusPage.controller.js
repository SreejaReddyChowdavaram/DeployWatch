import mongoose from 'mongoose';
import { StatusPage } from '../models/StatusPage.js';
import { Project } from '../models/Project.js';
import { HealthCheck } from '../models/HealthCheck.js';
import { Incident } from '../models/Incident.js';
import { AppError, sendSuccess } from '../utils/apiResponse.js';

export const listStatusPages = async (req, res, next) => {
  try {
    const pages = await StatusPage.find({ userId: req.user.id })
      .populate('projectIds', 'name provider currentStatus')
      .sort({ createdAt: -1 });
    return sendSuccess(res, pages);
  } catch (error) {
    next(error);
  }
};

export const createStatusPage = async (req, res, next) => {
  try {
    const { slug, title, description, projectIds = [], isEnabled = true } = req.body;

    const existingSlug = await StatusPage.findOne({ slug: slug.toLowerCase() });
    if (existingSlug) {
      throw new AppError('This status page slug is already taken.', 409, 'SLUG_EXISTS');
    }

    const ownedProjects = await Project.find({
      _id: { $in: projectIds },
      userId: req.user.id,
    }).select('_id');

    const page = await StatusPage.create({
      userId: req.user.id,
      slug: slug.toLowerCase(),
      title,
      description: description || '',
      projectIds: ownedProjects.map((p) => p._id),
      isEnabled,
    });

    return sendSuccess(res, page, 201);
  } catch (error) {
    next(error);
  }
};

export const updateStatusPage = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid status page ID.', 400, 'INVALID_ID');
    }

    const page = await StatusPage.findOne({ _id: id, userId: req.user.id });
    if (!page) {
      throw new AppError('Status page not found.', 404, 'NOT_FOUND');
    }

    if (req.body.slug !== undefined && req.body.slug.toLowerCase() !== page.slug) {
      const slugConflict = await StatusPage.findOne({
        slug: req.body.slug.toLowerCase(),
        _id: { $ne: page._id },
      });
      if (slugConflict) {
        throw new AppError('This status page slug is already taken.', 409, 'SLUG_EXISTS');
      }
      page.slug = req.body.slug.toLowerCase();
    }

    if (req.body.title !== undefined) page.title = req.body.title;
    if (req.body.description !== undefined) page.description = req.body.description;
    if (req.body.isEnabled !== undefined) page.isEnabled = req.body.isEnabled;

    if (req.body.projectIds !== undefined) {
      const ownedProjects = await Project.find({
        _id: { $in: req.body.projectIds },
        userId: req.user.id,
      }).select('_id');
      page.projectIds = ownedProjects.map((p) => p._id);
    }

    await page.save();
    return sendSuccess(res, page);
  } catch (error) {
    next(error);
  }
};

export const deleteStatusPage = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid status page ID.', 400, 'INVALID_ID');
    }

    const deleted = await StatusPage.findOneAndDelete({ _id: id, userId: req.user.id });
    if (!deleted) {
      throw new AppError('Status page not found.', 404, 'NOT_FOUND');
    }

    return sendSuccess(res, { deletedId: id });
  } catch (error) {
    next(error);
  }
};

/**
 * Public read-only endpoint (/api/public/status/:slug).
 * Strictly strips userId, user email, internal error messages, and private fields.
 */
export const getPublicStatusPage = async (req, res, next) => {
  try {
    const slug = (req.params.slug || '').toLowerCase().trim();
    const page = await StatusPage.findOne({ slug, isEnabled: true });

    if (!page) {
      throw new AppError('Public status page not found or disabled.', 404, 'NOT_FOUND');
    }

    const projects = await Project.find({
      _id: { $in: page.projectIds },
      userId: page.userId,
    }).select('name provider environment isActive currentStatus lastResponseTime lastCheckedAt');

    const projectIds = projects.map((p) => p._id);
    const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [uptimeAgg, activeIncidents, recentResolved] = await Promise.all([
      HealthCheck.aggregate([
        { $match: { projectId: { $in: projectIds }, checkedAt: { $gte: since30d } } },
        {
          $group: {
            _id: '$projectId',
            total: { $sum: 1 },
            successful: { $sum: { $cond: ['$isSuccessful', 1, 0] } },
          },
        },
      ]),
      Incident.find({ projectId: { $in: projectIds }, status: 'OPEN' })
        .populate('projectId', 'name')
        .select('projectId lifecycleStatus severity startedAt')
        .sort({ startedAt: -1 }),
      Incident.find({ projectId: { $in: projectIds }, status: 'RESOLVED' })
        .populate('projectId', 'name')
        .select('projectId lifecycleStatus severity startedAt resolvedAt downtimeDurationMs')
        .sort({ resolvedAt: -1 })
        .limit(10),
    ]);

    const uptimeMap = new Map(
      uptimeAgg.map((u) => [
        u._id.toString(),
        u.total > 0 ? Number(((u.successful / u.total) * 100).toFixed(2)) : null,
      ])
    );

    const sanitizedProjects = projects.map((p) => ({
      name: p.name,
      provider: p.provider,
      environment: p.environment,
      currentStatus: p.reportedStatus,
      lastResponseTime: p.lastResponseTime,
      lastCheckedAt: p.lastCheckedAt,
      uptimePercentage: uptimeMap.get(p._id.toString()) ?? null,
    }));

    return sendSuccess(res, {
      slug: page.slug,
      title: page.title,
      description: page.description,
      lastUpdatedAt: new Date().toISOString(),
      projects: sanitizedProjects,
      activeIncidents: activeIncidents.map((inc) => ({
        projectName: inc.projectId?.name || 'Application',
        lifecycleStatus: inc.lifecycleStatus,
        severity: inc.severity,
        startedAt: inc.startedAt,
      })),
      recentResolvedIncidents: recentResolved.map((inc) => ({
        projectName: inc.projectId?.name || 'Application',
        lifecycleStatus: inc.lifecycleStatus,
        severity: inc.severity,
        startedAt: inc.startedAt,
        resolvedAt: inc.resolvedAt,
        downtimeDurationMs: inc.downtimeDurationMs,
      })),
    });
  } catch (error) {
    next(error);
  }
};
