import { Router } from 'express';
import { z } from 'zod';
import { register, login, getMe, updateMe, logout } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { authLimiter } from '../middleware/rateLimit.middleware.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

const updateMeSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  preferences: z
    .object({
      inAppNotifications: z.boolean().optional(),
      emailNotifications: z.boolean().optional(),
      notifyOnDown: z.boolean().optional(),
      notifyOnRecovery: z.boolean().optional(),
      notifyOnSlowResponse: z.boolean().optional(),
      compactMode: z.boolean().optional(),
    })
    .optional(),
});

router.post('/register', authLimiter, validate(registerSchema), register);
router.post('/login', authLimiter, validate(loginSchema), login);
router.get('/me', requireAuth, getMe);
router.patch('/me', requireAuth, validate(updateMeSchema), updateMe);
router.post('/logout', requireAuth, logout);

export default router;
