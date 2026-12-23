import mongoose from 'mongoose';
import { Notification } from '../models/Notification.js';
import { AppError, sendSuccess } from '../utils/apiResponse.js';

export const listNotifications = async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 100);
    const [items, unreadCount] = await Promise.all([
      Notification.find({ userId: req.user.id })
        .sort({ createdAt: -1 })
        .limit(limit),
      Notification.countDocuments({ userId: req.user.id, isRead: false }),
    ]);

    return sendSuccess(res, { items, unreadCount });
  } catch (error) {
    next(error);
  }
};

export const markNotificationRead = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid notification ID.', 400, 'INVALID_ID');
    }

    const updated = await Notification.findOneAndUpdate(
      { _id: id, userId: req.user.id },
      { $set: { isRead: true, readAt: new Date() } },
      { returnDocument: 'after' }
    );

    if (!updated) {
      throw new AppError('Notification not found.', 404, 'NOT_FOUND');
    }

    return sendSuccess(res, updated);
  } catch (error) {
    next(error);
  }
};

export const markAllNotificationsRead = async (req, res, next) => {
  try {
    await Notification.updateMany(
      { userId: req.user.id, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );
    return sendSuccess(res, { updated: true });
  } catch (error) {
    next(error);
  }
};
