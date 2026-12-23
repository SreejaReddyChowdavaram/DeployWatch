import { Router } from 'express';
import { getDashboardStats, getDashboardActivity } from '../controllers/dashboard.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

router.use(requireAuth);

router.get('/stats', getDashboardStats);
router.get('/activity', getDashboardActivity);

export default router;
