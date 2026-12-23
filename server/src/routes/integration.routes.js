import { Router } from 'express';
import { z } from 'zod';
import {
  listIntegrations,
  createIntegration,
  deleteIntegration,
  discoverIntegrationProjects,
  importIntegrationProjects,
  syncIntegration,
} from '../controllers/integration.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';

const router = Router();

const createIntegrationSchema = z.object({
  provider: z.enum(['RENDER', 'VERCEL']),
  accountName: z.string().trim().min(2, 'Account name is required').max(80).optional(),
  token: z.string().trim().min(8, 'Provider API token is required').max(512),
  teamId: z.string().trim().max(120).optional().nullable(),
});

const importProjectsSchema = z.object({
  projects: z
    .array(
      z.object({
        externalProjectId: z.string().trim().min(1),
        name: z.string().trim().min(1).max(100),
        serviceType: z.string().trim().max(80).optional(),
        repositoryUrl: z.string().trim().max(300).optional(),
        branch: z.string().trim().max(80).optional(),
        environment: z.enum(['production', 'staging', 'preview', 'development']).optional(),
        projectUrl: z.string().trim().max(300).optional(),
      })
    )
    .min(1, 'Select at least one project to import.'),
});

router.use(requireAuth);

router.get('/', listIntegrations);
router.post('/', validate(createIntegrationSchema), createIntegration);
router.delete('/:id', deleteIntegration);
router.get('/:id/projects/discover', discoverIntegrationProjects);
router.post('/:id/projects/import', validate(importProjectsSchema), importIntegrationProjects);
router.post('/:id/sync', syncIntegration);

export default router;
