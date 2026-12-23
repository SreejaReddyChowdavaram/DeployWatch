import mongoose from 'mongoose';

export const INCIDENT_LIFECYCLE_STAGES = [
  'DETECTED',
  'INVESTIGATING',
  'IDENTIFIED',
  'MONITORING',
  'RESOLVED',
];

export const INCIDENT_SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM'];

const incidentTimelineEntrySchema = new mongoose.Schema(
  {
    stage: {
      type: String,
      enum: INCIDENT_LIFECYCLE_STAGES,
      required: true,
    },
    message: {
      type: String,
      required: true,
      maxlength: 500,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const incidentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['OPEN', 'RESOLVED'],
      default: 'OPEN',
    },
    lifecycleStatus: {
      type: String,
      enum: INCIDENT_LIFECYCLE_STAGES,
      default: 'DETECTED',
    },
    severity: {
      type: String,
      enum: INCIDENT_SEVERITIES,
      default: 'HIGH',
    },
    startedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    downtimeDurationMs: {
      type: Number,
      default: null,
      min: 0,
    },
    triggerStatus: {
      type: String,
      required: true,
    },
    failureReason: {
      type: String,
      default: null,
      maxlength: 500,
    },
    checkCount: {
      type: Number,
      default: 1,
      min: 1,
    },
    timeline: {
      type: [incidentTimelineEntrySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

incidentSchema.index({ userId: 1, status: 1, startedAt: -1 });
incidentSchema.index({ projectId: 1, status: 1 });
// At most one open incident per project, enforced even across concurrent checks
incidentSchema.index(
  { status: 1, projectId: 1 },
  { unique: true, partialFilterExpression: { status: 'OPEN' } }
);

export const Incident = mongoose.model('Incident', incidentSchema);
