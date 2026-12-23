import { Router } from 'express';
import {
  getMonitoringSummary,
  getMonitoringHistory,
  exportMonitoringReport,
} from '../controllers/monitoring.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

router.use(requireAuth);

router.get('/summary', getMonitoringSummary);
router.get('/history', getMonitoringHistory);
router.get('/export', exportMonitoringReport);

export default router;
