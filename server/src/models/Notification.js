import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = [
  'APPLICATION_DOWN',
  'APPLICATION_RECOVERED',
  'SLOW_RESPONSE',
  'INCIDENT_CREATED',
  'INCIDENT_RESOLVED',
  'MONITORING_PAUSED',
];

const notificationSchema = new mongoose.Schema(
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
      default: null,
    },
    incidentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      default: null,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    title: {
      type: String,
      required: true,
      maxlength: 160,
    },
    message: {
      type: String,
      required: true,
      maxlength: 500,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date,
      default: null,
    },
    dedupeKey: {
      type: String,
      default: null,
      index: true,
    },
    emailStatus: {
      type: String,
      enum: ['SKIPPED', 'SENT', 'FAILED'],
      default: 'SKIPPED',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, dedupeKey: 1, createdAt: -1 });

export const Notification = mongoose.model('Notification', notificationSchema);
