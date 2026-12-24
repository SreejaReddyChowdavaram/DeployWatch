import mongoose from 'mongoose';

export const PROJECT_PROVIDERS = ['RENDER', 'VERCEL', 'OTHER'];
export const MONITOR_STATUSES = ['UP', 'DEGRADED', 'DOWN', 'TIMEOUT', 'UNKNOWN'];
export const MONITORING_INTERVALS = [5, 10, 15];
// Registration is open, so one account must not be able to fill the check queue
export const MAX_PROJECTS_PER_USER = 50;

const projectSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Project name is required'],
      trim: true,
      maxlength: [100, 'Project name cannot exceed 100 characters'],
    },
    provider: {
      type: String,
      enum: PROJECT_PROVIDERS,
      required: true,
    },
    deploymentUrl: {
      type: String,
      required: [true, 'Deployment URL is required'],
      trim: true,
      maxlength: [500, 'Deployment URL cannot exceed 500 characters'],
    },
    healthCheckPath: {
      type: String,
      trim: true,
      default: '/',
      maxlength: [200, 'Health check path cannot exceed 200 characters'],
    },
    healthCheckUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: [700, 'Health check URL cannot exceed 700 characters'],
    },
    environment: {
      type: String,
      enum: ['production', 'staging', 'development', 'preview'],
      default: 'production',
    },
    monitoringInterval: {
      type: Number,
      enum: MONITORING_INTERVALS,
      default: 5,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    currentStatus: {
      type: String,
      enum: MONITOR_STATUSES,
      default: 'UNKNOWN',
    },
    lastCheckedAt: {
      type: Date,
      default: null,
    },
    lastStatusChangeAt: {
      type: Date,
      default: null,
    },
    lastResponseTime: {
      type: Number,
      default: null,
      min: 0,
    },
    consecutiveFailures: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Nobody is checking a paused project, so its last known status must not be reported as current.
// Queries that select fields need both `isActive` and `currentStatus`.
projectSchema.virtual('reportedStatus').get(function reportedStatus() {
  return this.isActive ? this.currentStatus : 'PAUSED';
});

projectSchema.index({ userId: 1, deploymentUrl: 1 }, { unique: true });
projectSchema.index({ userId: 1, provider: 1 });
projectSchema.index({ isActive: 1, lastCheckedAt: 1 });

export const Project = mongoose.model('Project', projectSchema);
