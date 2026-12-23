import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [80, 'Name cannot exceed 80 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    // Tokens carry this number; signing out raises it, which invalidates all of them
    tokenVersion: {
      type: Number,
      default: 0,
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    preferences: {
      inAppNotifications: { type: Boolean, default: true },
      emailNotifications: { type: Boolean, default: false },
      notifyOnDown: { type: Boolean, default: true },
      notifyOnRecovery: { type: Boolean, default: true },
      notifyOnSlowResponse: { type: Boolean, default: true },
      compactMode: { type: Boolean, default: false },
    },
  },
  {
    timestamps: true,
  }
);

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    role: this.role,
    preferences: this.preferences || {
      inAppNotifications: true,
      emailNotifications: false,
      notifyOnDown: true,
      notifyOnRecovery: true,
      notifyOnSlowResponse: true,
      compactMode: false,
    },
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const User = mongoose.model('User', userSchema);
