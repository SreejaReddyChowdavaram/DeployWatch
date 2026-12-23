import mongoose from 'mongoose';
import { MONITOR_STATUSES } from './Project.js';

const healthCheckSchema = new mongoose.Schema(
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
    checkedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    status: {
      type: String,
      enum: MONITOR_STATUSES,
      required: true,
    },
    httpStatus: {
      type: Number,
      default: null,
    },
    responseTimeMs: {
      type: Number,
      default: null,
      min: 0,
    },
    errorType: {
      type: String,
      default: null,
      trim: true,
    },
    errorMessage: {
      type: String,
      default: null,
      trim: true,
      maxlength: 500,
    },
    isSuccessful: {
      type: Boolean,
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

healthCheckSchema.index({ projectId: 1, checkedAt: -1 });
healthCheckSchema.index({ userId: 1, checkedAt: -1 });

export const HealthCheck = mongoose.model('HealthCheck', healthCheckSchema);
