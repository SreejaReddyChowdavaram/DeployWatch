import mongoose from 'mongoose';
import { Project } from '../models/Project.js';
import { Deployment } from '../models/Deployment.js';
import { Integration } from '../models/Integration.js';
import { sendSuccess } from '../utils/apiResponse.js';

export const getDashboardStats = async (req, res, next) => {
  try {
    const userObjectId = new mongoose.Types.ObjectId(req.user.id);
    const days = Math.min(Math.max(Number.parseInt(req.query.days, 10) || 30, 1), 90);
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [totalProjects, deploymentSummary, providerAgg, statusAgg, latestIntegration] =
      await Promise.all([
        Project.countDocuments({ userId: userObjectId }),
        Deployment.aggregate([
          { $match: { userId: userObjectId, createdAt: { $gte: since } } },
          {
            $group: {
              _id: null,
              totalDeployments: { $sum: 1 },
              successfulDeployments: {
                $sum: { $cond: [{ $eq: ['$status', 'READY'] }, 1, 0] },
              },
              failedDeployments: {
                $sum: { $cond: [{ $eq: ['$status', 'FAILED'] }, 1, 0] },
              },
              runningDeployments: {
                $sum: {
                  $cond: [{ $in: ['$status', ['QUEUED', 'BUILDING', 'DEPLOYING']] }, 1, 0],
                },
              },
              avgDurationMs: { $avg: '$duration' },
            },
          },
        ]),
        Deployment.aggregate([
          { $match: { userId: userObjectId, createdAt: { $gte: since } } },
          {
            $group: {
              _id: '$provider',
              total: { $sum: 1 },
              ready: { $sum: { $cond: [{ $eq: ['$status', 'READY'] }, 1, 0] } },
              failed: { $sum: { $cond: [{ $eq: ['$status', 'FAILED'] }, 1, 0] } },
              avgDurationMs: { $avg: '$duration' },
            },
          },
        ]),
        Deployment.aggregate([
          { $match: { userId: userObjectId, createdAt: { $gte: since } } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        Integration.findOne({
          userId: userObjectId,
          connectionStatus: 'CONNECTED',
          lastSyncedAt: { $ne: null },
        })
          .sort({ lastSyncedAt: -1 })
          .select('lastSyncedAt'),
      ]);

    const summary = deploymentSummary[0] || {
      totalDeployments: 0,
      successfulDeployments: 0,
      failedDeployments: 0,
      runningDeployments: 0,
      avgDurationMs: null,
    };

    const completedCount = summary.successfulDeployments + summary.failedDeployments;
    const successRate =
      completedCount > 0
        ? Number(((summary.successfulDeployments / completedCount) * 100).toFixed(1))
        : null;

    return sendSuccess(res, {
      rangeDays: days,
      totalProjects,
      totalDeployments: summary.totalDeployments,
      successfulDeployments: summary.successfulDeployments,
      failedDeployments: summary.failedDeployments,
      runningDeployments: summary.runningDeployments,
      successRate,
      avgDurationMs: summary.avgDurationMs ? Math.round(summary.avgDurationMs) : null,
      lastSyncedAt: latestIntegration?.lastSyncedAt || null,
      providerDistribution: providerAgg.map((p) => ({
        provider: p._id,
        total: p.total,
        ready: p.ready,
        failed: p.failed,
        avgDurationMs: p.avgDurationMs ? Math.round(p.avgDurationMs) : null,
      })),
      statusBreakdown: statusAgg.map((s) => ({
        status: s._id,
        count: s.count,
      })),
    });
  } catch (error) {
    next(error);
  }
};

export const getDashboardActivity = async (req, res, next) => {
  try {
    const userObjectId = new mongoose.Types.ObjectId(req.user.id);
    const days = Math.min(Math.max(Number.parseInt(req.query.days, 10) || 14, 1), 90);
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [dailyTrends, recentDeployments] = await Promise.all([
      Deployment.aggregate([
        { $match: { userId: userObjectId, createdAt: { $gte: since } } },
        {
          $group: {
            _id: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: { $ifNull: ['$startedAt', '$createdAt'] },
              },
            },
            total: { $sum: 1 },
            ready: { $sum: { $cond: [{ $eq: ['$status', 'READY'] }, 1, 0] } },
            failed: { $sum: { $cond: [{ $eq: ['$status', 'FAILED'] }, 1, 0] } },
            avgDurationMs: { $avg: '$duration' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Deployment.find({ userId: userObjectId })
        .populate('projectId', 'name environment')
        .sort({ startedAt: -1, createdAt: -1 })
        .limit(8),
    ]);

    return sendSuccess(res, {
      rangeDays: days,
      trends: dailyTrends.map((t) => ({
        date: t._id,
        total: t.total,
        ready: t.ready,
        failed: t.failed,
        avgDurationMs: t.avgDurationMs ? Math.round(t.avgDurationMs) : 0,
      })),
      recentDeployments,
    });
  } catch (error) {
    next(error);
  }
};
