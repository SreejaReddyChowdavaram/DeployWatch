import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import { Project } from '../models/Project.js';
import { HealthCheck } from '../models/HealthCheck.js';
import { Incident } from '../models/Incident.js';
import { AppError, sendSuccess } from '../utils/apiResponse.js';

// An incident that is still open has no stored duration yet, so count it up to now
const INCIDENT_DOWNTIME_MS = {
  $ifNull: ['$downtimeDurationMs', { $subtract: ['$$NOW', '$startedAt'] }],
};

const computeMedianResponseTime = async (userObjectId, since) => {
  const filter = {
    userId: userObjectId,
    checkedAt: { $gte: since },
    responseTimeMs: { $ne: null },
  };
  const total = await HealthCheck.countDocuments(filter);
  if (total === 0) return null;

  const middle = await HealthCheck.find(filter)
    .select('responseTimeMs')
    .sort({ responseTimeMs: 1 })
    .skip(Math.floor((total - 1) / 2))
    .limit(total % 2 === 0 ? 2 : 1)
    .lean();
  return Math.round(middle.reduce((sum, c) => sum + c.responseTimeMs, 0) / middle.length);
};

const computeWindowStats = async (userObjectId, hoursOrDays, unit = 'days') => {
  const ms = unit === 'hours' ? hoursOrDays * 3600 * 1000 : hoursOrDays * 24 * 3600 * 1000;
  const since = new Date(Date.now() - ms);

  const [agg] = await HealthCheck.aggregate([
    { $match: { userId: userObjectId, checkedAt: { $gte: since } } },
    {
      $group: {
        _id: null,
        totalChecks: { $sum: 1 },
        successfulChecks: { $sum: { $cond: ['$isSuccessful', 1, 0] } },
      },
    },
  ]);

  if (!agg || agg.totalChecks === 0) return null;
  return Number(((agg.successfulChecks / agg.totalChecks) * 100).toFixed(2));
};

const buildProjectComparisons = async (userObjectId, since) => {
  const [projects, checkAgg, incidentAgg] = await Promise.all([
    Project.find({ userId: userObjectId }).select(
      'name provider deploymentUrl environment isActive currentStatus lastResponseTime lastCheckedAt'
    ),
    HealthCheck.aggregate([
      { $match: { userId: userObjectId, checkedAt: { $gte: since } } },
      {
        $group: {
          _id: '$projectId',
          totalChecks: { $sum: 1 },
          successfulChecks: { $sum: { $cond: ['$isSuccessful', 1, 0] } },
          failedChecks: { $sum: { $cond: ['$isSuccessful', 0, 1] } },
          avgResponseTimeMs: { $avg: '$responseTimeMs' },
          maxResponseTimeMs: { $max: '$responseTimeMs' },
        },
      },
    ]),
    Incident.aggregate([
      { $match: { userId: userObjectId, startedAt: { $gte: since } } },
      {
        $group: {
          _id: '$projectId',
          incidentCount: { $sum: 1 },
          totalDowntimeMs: { $sum: INCIDENT_DOWNTIME_MS },
        },
      },
    ]),
  ]);

  const checkMap = new Map(checkAgg.map((c) => [c._id.toString(), c]));
  const incMap = new Map(incidentAgg.map((i) => [i._id.toString(), i]));

  return projects.map((p) => {
    const pid = p._id.toString();
    const c = checkMap.get(pid);
    const inc = incMap.get(pid);
    const totalChecks = c?.totalChecks || 0;
    const successfulChecks = c?.successfulChecks || 0;
    const failedChecks = c?.failedChecks || 0;

    return {
      projectId: pid,
      name: p.name,
      provider: p.provider,
      environment: p.environment,
      currentStatus: p.reportedStatus,
      totalChecks,
      successfulChecks,
      failedChecks,
      availabilityPercentage:
        totalChecks > 0 ? Number(((successfulChecks / totalChecks) * 100).toFixed(2)) : null,
      avgResponseTimeMs: c?.avgResponseTimeMs ? Math.round(c.avgResponseTimeMs) : null,
      maxResponseTimeMs: c?.maxResponseTimeMs ? Math.round(c.maxResponseTimeMs) : null,
      incidentCount: inc?.incidentCount || 0,
      totalDowntimeMs: inc?.totalDowntimeMs || 0,
    };
  });
};

export const getMonitoringSummary = async (req, res, next) => {
  try {
    const userObjectId = new mongoose.Types.ObjectId(req.user.id);
    const days = Math.min(Math.max(Number.parseInt(req.query.days, 10) || 30, 1), 90);
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [
      projects,
      checkAgg,
      medianResponseTimeMs,
      downtimeAgg,
      activeIncidents,
      recentIncidents,
      avail24h,
      avail7d,
      avail30d,
      projectComparisons,
    ] = await Promise.all([
      Project.find({ userId: userObjectId }).select('isActive currentStatus provider lastResponseTime'),
      HealthCheck.aggregate([
        { $match: { userId: userObjectId, checkedAt: { $gte: since } } },
        {
          $group: {
            _id: null,
            totalChecks: { $sum: 1 },
            successfulChecks: { $sum: { $cond: ['$isSuccessful', 1, 0] } },
            failedChecks: { $sum: { $cond: ['$isSuccessful', 0, 1] } },
            avgResponseTimeMs: { $avg: '$responseTimeMs' },
            maxResponseTimeMs: { $max: '$responseTimeMs' },
          },
        },
      ]),
      computeMedianResponseTime(userObjectId, since),
      Incident.aggregate([
        { $match: { userId: userObjectId, startedAt: { $gte: since } } },
        {
          $group: {
            _id: null,
            totalDowntimeMs: { $sum: INCIDENT_DOWNTIME_MS },
            incidentCount: { $sum: 1 },
          },
        },
      ]),
      Incident.find({ userId: userObjectId, status: 'OPEN' })
        .populate('projectId', 'name provider deploymentUrl')
        .sort({ startedAt: -1 })
        .limit(10),
      Incident.find({ userId: userObjectId })
        .populate('projectId', 'name provider deploymentUrl')
        .sort({ startedAt: -1 })
        .limit(10),
      computeWindowStats(userObjectId, 24, 'hours'),
      computeWindowStats(userObjectId, 7, 'days'),
      computeWindowStats(userObjectId, 30, 'days'),
      buildProjectComparisons(userObjectId, since),
    ]);

    const statusCounts = { UP: 0, DEGRADED: 0, DOWN: 0, TIMEOUT: 0, UNKNOWN: 0, PAUSED: 0 };
    const providerCounts = { RENDER: 0, VERCEL: 0, OTHER: 0 };

    for (const p of projects) {
      statusCounts[p.reportedStatus] = (statusCounts[p.reportedStatus] || 0) + 1;
      providerCounts[p.provider] = (providerCounts[p.provider] || 0) + 1;
    }

    const checks = checkAgg[0] || {
      totalChecks: 0,
      successfulChecks: 0,
      failedChecks: 0,
      avgResponseTimeMs: null,
      maxResponseTimeMs: null,
    };

    const availabilityPercentage =
      checks.totalChecks > 0
        ? Number(((checks.successfulChecks / checks.totalChecks) * 100).toFixed(2))
        : null;

    return sendSuccess(res, {
      rangeDays: days,
      totalMonitoredProjects: projects.length,
      upCount: statusCounts.UP,
      degradedCount: statusCounts.DEGRADED,
      downCount: statusCounts.DOWN + statusCounts.TIMEOUT,
      unknownCount: statusCounts.UNKNOWN,
      avgResponseTimeMs: checks.avgResponseTimeMs ? Math.round(checks.avgResponseTimeMs) : null,
      medianResponseTimeMs,
      maxResponseTimeMs: checks.maxResponseTimeMs ? Math.round(checks.maxResponseTimeMs) : null,
      totalChecks: checks.totalChecks,
      successfulChecks: checks.successfulChecks,
      failedChecks: checks.failedChecks,
      availabilityPercentage,
      windows: {
        availability24h: avail24h,
        availability7d: avail7d,
        availability30d: avail30d,
      },
      totalDowntimeMs: downtimeAgg[0]?.totalDowntimeMs || 0,
      totalIncidents: downtimeAgg[0]?.incidentCount || 0,
      statusDistribution: Object.entries(statusCounts)
        .filter(([, count]) => count > 0)
        .map(([status, count]) => ({ status, count })),
      providerDistribution: Object.entries(providerCounts)
        .filter(([, count]) => count > 0)
        .map(([provider, count]) => ({ provider, count })),
      projectComparisons,
      activeIncidents,
      recentIncidents,
    });
  } catch (error) {
    next(error);
  }
};

export const getMonitoringHistory = async (req, res, next) => {
  try {
    const userObjectId = new mongoose.Types.ObjectId(req.user.id);
    const days = Math.min(Math.max(Number.parseInt(req.query.days, 10) || 14, 1), 90);
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 15, 1), 50);

    const scope = { userId: userObjectId };
    if (req.query.projectId && mongoose.isValidObjectId(req.query.projectId)) {
      scope.projectId = new mongoose.Types.ObjectId(req.query.projectId);
    }
    const filter = { ...scope };
    if (
      req.query.status &&
      ['UP', 'DEGRADED', 'DOWN', 'TIMEOUT', 'UNKNOWN'].includes(String(req.query.status).toUpperCase())
    ) {
      filter.status = String(req.query.status).toUpperCase();
    }

    const [dailyTrends, recentChecks, totalChecks, incidents] = await Promise.all([
      HealthCheck.aggregate([
        { $match: { ...scope, checkedAt: { $gte: since } } },
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d', date: '$checkedAt' },
            },
            total: { $sum: 1 },
            successful: { $sum: { $cond: ['$isSuccessful', 1, 0] } },
            failed: { $sum: { $cond: ['$isSuccessful', 0, 1] } },
            avgResponseTimeMs: { $avg: '$responseTimeMs' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      HealthCheck.find(filter)
        .populate('projectId', 'name provider deploymentUrl environment')
        .sort({ checkedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      HealthCheck.countDocuments(filter),
      Incident.find({ ...scope, startedAt: { $gte: since } })
        .populate('projectId', 'name provider')
        .sort({ startedAt: -1 })
        .limit(20),
    ]);

    return sendSuccess(res, {
      rangeDays: days,
      trends: dailyTrends.map((t) => ({
        date: t._id,
        total: t.total,
        successful: t.successful,
        failed: t.failed,
        availabilityPercentage:
          t.total > 0 ? Number(((t.successful / t.total) * 100).toFixed(1)) : 0,
        avgResponseTimeMs: t.avgResponseTimeMs ? Math.round(t.avgResponseTimeMs) : 0,
      })),
      items: recentChecks,
      pagination: {
        page,
        limit,
        total: totalChecks,
        totalPages: Math.ceil(totalChecks / limit) || 1,
      },
      incidents,
    });
  } catch (error) {
    next(error);
  }
};

const escapeCsv = (val) => {
  let str = val === null || val === undefined ? '' : String(val);
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`; // Neutralise spreadsheet formulas
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const exportMonitoringReport = async (req, res, next) => {
  try {
    const format = String(req.query.format || 'csv').toLowerCase();
    if (!['csv', 'pdf'].includes(format)) {
      throw new AppError('Export format must be csv or pdf.', 400, 'INVALID_FORMAT');
    }

    const userObjectId = new mongoose.Types.ObjectId(req.user.id);
    const days = Math.min(Math.max(Number.parseInt(req.query.days, 10) || 30, 1), 90);
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const rows = await buildProjectComparisons(userObjectId, since);

    if (format === 'csv') {
      const headers = [
        'Project Name',
        'Provider',
        'Environment',
        'Monitoring Period (Days)',
        'Availability (%)',
        'Average Response Time (ms)',
        'Failed Checks',
        'Incident Count',
        'Total Downtime (s)',
      ];
      const csvLines = [
        headers.join(','),
        ...rows.map((r) =>
          [
            escapeCsv(r.name),
            escapeCsv(r.provider),
            escapeCsv(r.environment),
            days,
            r.availabilityPercentage ?? 'N/A',
            r.avgResponseTimeMs ?? 'N/A',
            r.failedChecks,
            r.incidentCount,
            Math.round((r.totalDowntimeMs || 0) / 1000),
          ].join(',')
        ),
      ];

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="deploywatch-report-${days}d.csv"`
      );
      return res.status(200).send(csvLines.join('\n'));
    }

    // PDF Report
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="deploywatch-report-${days}d.pdf"`
    );

    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    doc.pipe(res);

    doc.fontSize(18).text('DeployWatch — Monitoring Report', { align: 'left' });
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .fillColor('#555555')
      .text(`Period: Last ${days} days | Generated: ${new Date().toISOString()}`);
    doc.moveDown(1);

    if (rows.length === 0) {
      doc.fontSize(11).fillColor('#222222').text('No monitored projects found for this account.');
    } else {
      for (const r of rows) {
        doc
          .fontSize(12)
          .fillColor('#111111')
          .text(`${r.name} (${r.provider} • ${r.environment})`);
        doc
          .fontSize(10)
          .fillColor('#333333')
          .text(
            `Status: ${r.currentStatus} | Availability: ${
              r.availabilityPercentage !== null ? `${r.availabilityPercentage}%` : 'N/A'
            } | Avg Latency: ${
              r.avgResponseTimeMs !== null ? `${r.avgResponseTimeMs} ms` : 'N/A'
            } | Failed Checks: ${r.failedChecks} | Incidents: ${
              r.incidentCount
            } | Total Downtime: ${Math.round((r.totalDowntimeMs || 0) / 1000)}s`
          );
        doc.moveDown(0.7);
      }
    }

    doc.end();
    return undefined;
  } catch (error) {
    next(error);
  }
};
