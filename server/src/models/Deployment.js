import mongoose from 'mongoose';

export const DEPLOYMENT_STATUSES = [
  'QUEUED',
  'BUILDING',
  'DEPLOYING',
  'READY',
  'FAILED',
  'CANCELED',
  'UNKNOWN',
];

const deploymentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    integrationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Integration',
      default: null,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
    },
    provider: {
      type: String,
      enum: ['RENDER', 'VERCEL'],
      required: true,
    },
    externalDeploymentId: {
      type: String,
      required: true,
      trim: true,
    },
    commitSha: {
      type: String,
      trim: true,
      default: '',
    },
    commitMessage: {
      type: String,
      trim: true,
      default: '',
    },
    branch: {
      type: String,
      trim: true,
      default: 'main',
    },
    environment: {
      type: String,
      trim: true,
      default: 'production',
    },
    status: {
      type: String,
      enum: DEPLOYMENT_STATUSES,
      default: 'UNKNOWN',
    },
    providerStatus: {
      type: String,
      trim: true,
      default: '',
    },
    deploymentUrl: {
      type: String,
      trim: true,
      default: '',
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    duration: {
      type: Number,
      default: null,
      min: 0,
    },
    failureReason: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

deploymentSchema.index({ userId: 1, provider: 1, externalDeploymentId: 1 }, { unique: true });
deploymentSchema.index({ userId: 1, startedAt: -1 });
deploymentSchema.index({ projectId: 1, startedAt: -1 });
deploymentSchema.index({ userId: 1, status: 1, startedAt: -1 });

export const Deployment = mongoose.model('Deployment', deploymentSchema);
