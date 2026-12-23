import mongoose from 'mongoose';
import { Incident } from '../models/Incident.js';
import { AppError, sendSuccess } from '../utils/apiResponse.js';
import { dispatchNotification } from '../services/notificationService.js';

export const listIncidents = async (req, res, next) => {
  try {
    const filter = { userId: req.user.id };
    const { status, lifecycleStatus, severity, projectId } = req.query;

    if (status && ['OPEN', 'RESOLVED'].includes(String(status).toUpperCase())) {
      filter.status = String(status).toUpperCase();
    }
    if (lifecycleStatus) {
      filter.lifecycleStatus = String(lifecycleStatus).toUpperCase();
    }
    if (severity && ['CRITICAL', 'HIGH', 'MEDIUM'].includes(String(severity).toUpperCase())) {
      filter.severity = String(severity).toUpperCase();
    }
    if (projectId && mongoose.isValidObjectId(projectId)) {
      filter.projectId = projectId;
    }

    const incidents = await Incident.find(filter)
      .populate('projectId', 'name provider deploymentUrl environment')
      .sort({ startedAt: -1 })
      .limit(100);

    return sendSuccess(res, incidents);
  } catch (error) {
    next(error);
  }
};

export const getIncidentById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid incident ID.', 400, 'INVALID_ID');
    }

    const incident = await Incident.findOne({ _id: id, userId: req.user.id }).populate(
      'projectId',
      'name provider deploymentUrl environment'
    );
    if (!incident) {
      throw new AppError('Incident not found.', 404, 'NOT_FOUND');
    }

    return sendSuccess(res, incident);
  } catch (error) {
    next(error);
  }
};

export const updateIncidentStage = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid incident ID.', 400, 'INVALID_ID');
    }

    const incident = await Incident.findOne({ _id: id, userId: req.user.id }).populate(
      'projectId',
      'name'
    );
    if (!incident) {
      throw new AppError('Incident not found.', 404, 'NOT_FOUND');
    }

    if (incident.status === 'RESOLVED') {
      throw new AppError('A resolved incident can no longer change stage.', 409, 'INCIDENT_RESOLVED');
    }

    const { lifecycleStatus, message } = req.body;
    const now = new Date();

    incident.lifecycleStatus = lifecycleStatus;
    incident.timeline.push({
      stage: lifecycleStatus,
      message: message || `Incident moved to ${lifecycleStatus}.`,
      timestamp: now,
    });

    if (lifecycleStatus === 'RESOLVED') {
      incident.status = 'RESOLVED';
      incident.resolvedAt = now;
      incident.downtimeDurationMs = Math.max(
        0,
        now.getTime() - new Date(incident.startedAt).getTime()
      );

      await dispatchNotification({
        userId: req.user.id,
        projectId: incident.projectId?._id,
        incidentId: incident._id,
        type: 'INCIDENT_RESOLVED',
        title: `Incident resolved for ${incident.projectId?.name || 'project'}`,
        message: message || 'Incident marked as resolved.',
        dedupeKey: `inc_resolved:${incident._id}`,
      });
    }

    await incident.save();
    return sendSuccess(res, incident);
  } catch (error) {
    next(error);
  }
};
