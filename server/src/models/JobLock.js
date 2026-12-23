import mongoose from 'mongoose';

const jobLockSchema = new mongoose.Schema(
  {
    lockKey: {
      type: String,
      required: true,
      unique: true,
    },
    ownerId: {
      type: String,
      required: true,
    },
    acquiredAt: {
      type: Date,
      required: true,
    },
    lockedUntil: {
      type: Date,
      required: true,
    },
  },
  { timestamps: false }
);

jobLockSchema.index({ lockedUntil: 1 }, { expireAfterSeconds: 0 });

export const JobLock = mongoose.model('JobLock', jobLockSchema);

/**
 * Atomically acquires a distributed lease lock in MongoDB.
 * Expired leases can be reclaimed safely by another worker instance.
 */
export const acquireDistributedLock = async (lockKey, ownerId, ttlMs = 55000) => {
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + ttlMs);

  try {
    const lock = await JobLock.findOneAndUpdate(
      {
        lockKey,
        $or: [{ lockedUntil: { $lte: now } }, { ownerId }],
      },
      {
        $set: {
          ownerId,
          acquiredAt: now,
          lockedUntil,
        },
      },
      {
        upsert: true,
        returnDocument: 'after',
      }
    );
    return Boolean(lock && lock.ownerId === ownerId);
  } catch (err) {
    // E11000 means another worker won the race to insert an unexpired lock
    if (err.code === 11000) return false;
    throw err;
  }
};

export const releaseDistributedLock = async (lockKey, ownerId) => {
  await JobLock.deleteOne({ lockKey, ownerId });
};
