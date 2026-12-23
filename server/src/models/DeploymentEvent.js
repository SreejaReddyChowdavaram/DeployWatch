import mongoose from 'mongoose';

const deploymentEventSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    deploymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Deployment',
      required: true,
      index: true,
    },
    eventType: {
      type: String,
      required: true,
      trim: true,
    },
    previousStatus: {
      type: String,
      default: null,
    },
    currentStatus: {
      type: String,
      required: true,
    },
    message: {
      type: String,
      default: '',
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: false,
  }
);

deploymentEventSchema.index({ deploymentId: 1, timestamp: 1 });
deploymentEventSchema.index({ userId: 1, timestamp: -1 });

export const DeploymentEvent = mongoose.model('DeploymentEvent', deploymentEventSchema);
