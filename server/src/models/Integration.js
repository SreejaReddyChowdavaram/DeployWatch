import mongoose from 'mongoose';

const integrationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    provider: {
      type: String,
      enum: ['RENDER', 'VERCEL'],
      required: true,
    },
    accountName: {
      type: String,
      required: [true, 'Account name is required'],
      trim: true,
      maxlength: [80, 'Account name cannot exceed 80 characters'],
    },
    teamId: {
      type: String,
      trim: true,
      default: null,
    },
    externalAccountId: {
      type: String,
      trim: true,
      default: null,
    },
    encryptedToken: {
      type: String,
      required: true,
      select: false,
    },
    tokenIv: {
      type: String,
      required: true,
      select: false,
    },
    tokenAuthTag: {
      type: String,
      required: true,
      select: false,
    },
    tokenLast4: {
      type: String,
      required: true,
      maxlength: 4,
    },
    connectionStatus: {
      type: String,
      enum: ['PENDING', 'CONNECTED', 'DISCONNECTED', 'ERROR'],
      default: 'PENDING',
    },
    lastError: {
      type: String,
      default: null,
    },
    lastSyncedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

integrationSchema.index({ userId: 1, provider: 1 }, { unique: true });

integrationSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id,
    userId: this.userId,
    provider: this.provider,
    accountName: this.accountName,
    teamId: this.teamId,
    externalAccountId: this.externalAccountId,
    tokenLast4: this.tokenLast4,
    connectionStatus: this.connectionStatus,
    lastError: this.lastError,
    lastSyncedAt: this.lastSyncedAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const Integration = mongoose.model('Integration', integrationSchema);
