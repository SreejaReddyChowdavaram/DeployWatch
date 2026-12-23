import nodemailer from 'nodemailer';
import { env, isEmailConfigured } from '../config/env.js';
import { Notification } from '../models/Notification.js';
import { User } from '../models/User.js';
import { logger } from '../utils/logger.js';

let transporter = null;

const getTransporter = () => {
  if (!isEmailConfigured()) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpPort === 465,
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass,
      },
    });
  }
  return transporter;
};

const sendEmailWithRetry = async ({ to, subject, text }, maxAttempts = 2) => {
  const mailer = getTransporter();
  if (!mailer) return 'SKIPPED';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await mailer.sendMail({
        from: env.smtpFrom,
        to,
        subject,
        text,
      });
      return 'SENT';
    } catch (err) {
      logger.warn('email_notification_attempt_failed', {
        attempt,
        errorCategory: 'EMAIL_DELIVERY',
        message: err.message,
      });
      if (attempt === maxAttempts) return 'FAILED';
    }
  }
  return 'FAILED';
};

const isTypeEnabledForUser = (prefs, type) => {
  if (!prefs) return true;
  if ((type === 'APPLICATION_DOWN' || type === 'INCIDENT_CREATED') && !prefs.notifyOnDown) {
    return false;
  }
  if (
    (type === 'APPLICATION_RECOVERED' || type === 'INCIDENT_RESOLVED') &&
    !prefs.notifyOnRecovery
  ) {
    return false;
  }
  if (type === 'SLOW_RESPONSE' && !prefs.notifyOnSlowResponse) {
    return false;
  }
  return true;
};

/**
 * Creates an in-app notification with deduplication and optional email delivery.
 */
export const dispatchNotification = async ({
  userId,
  projectId = null,
  incidentId = null,
  type,
  title,
  message,
  dedupeKey = null,
}) => {
  try {
    const user = await User.findById(userId).select('email preferences');
    if (!user) return null;

    const prefs = user.preferences || {};
    if (!isTypeEnabledForUser(prefs, type)) return null;

    if (dedupeKey) {
      const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
      const recentDup = await Notification.findOne({
        userId,
        dedupeKey,
        createdAt: { $gte: fiveMinAgo },
      });
      if (recentDup) return null;
    }

    let emailStatus = 'SKIPPED';
    if (prefs.emailNotifications && isEmailConfigured() && user.email) {
      emailStatus = await sendEmailWithRetry({
        to: user.email,
        subject: `[DeployWatch] ${title}`,
        text: `${title}\n\n${message}`,
      });
    }

    if (prefs.inAppNotifications === false) {
      return null;
    }

    return await Notification.create({
      userId,
      projectId,
      incidentId,
      type,
      title,
      message,
      dedupeKey,
      emailStatus,
    });
  } catch (err) {
    logger.error('notification_dispatch_failed', {
      errorCategory: 'NOTIFICATION_ERROR',
      message: err.message,
    });
    return null;
  }
};
