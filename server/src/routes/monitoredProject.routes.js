import { Router } from 'express';
import { z } from 'zod';
import {
  createMonitoredProject,
  listMonitoredProjects,
  getMonitoredProjectById,
  updateMonitoredProject,
  deleteMonitoredProject,
  triggerManualCheck,
  getMonitoredProjectHistory,
} from '../controllers/monitoredProject.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { manualCheckLimiter } from '../middleware/rateLimit.middleware.js';

const router = Router();

const createSchema = z.object({
  name: z.string().trim().min(2, 'Project name is required').max(100),
  provider: z.enum(['RENDER', 'VERCEL', 'OTHER']),
  deploymentUrl: z.string().trim().url('A valid HTTPS deployment URL is required').max(500),
  healthCheckPath: z.string().trim().max(200).optional(),
  environment: z.enum(['production', 'staging', 'development', 'preview']).optional(),
  monitoringInterval: z
    .number()
    .int()
    .refine((v) => [5, 10, 15].includes(v), {
      message: 'Monitoring interval must be 5, 10, or 15 minutes.',
    })
    .optional(),
});

const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  provider: z.enum(['RENDER', 'VERCEL', 'OTHER']).optional(),
  deploymentUrl: z.string().trim().url().max(500).optional(),
  healthCheckPath: z.string().trim().max(200).optional(),
  environment: z.enum(['production', 'staging', 'development', 'preview']).optional(),
  monitoringInterval: z
    .number()
    .int()
    .refine((v) => [5, 10, 15].includes(v), {
      message: 'Monitoring interval must be 5, 10, or 15 minutes.',
    })
    .optional(),
  isActive: z.boolean().optional(),
});

router.use(requireAuth);

router.post('/', validate(createSchema), createMonitoredProject);
router.get('/', listMonitoredProjects);
router.get('/:id', getMonitoredProjectById);
router.patch('/:id', validate(updateSchema), updateMonitoredProject);
router.delete('/:id', deleteMonitoredProject);
router.post('/:id/check', manualCheckLimiter, triggerManualCheck);
router.get('/:id/history', getMonitoredProjectHistory);

export default router;
