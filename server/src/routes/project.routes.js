import { Router } from 'express';
import { z } from 'zod';
import {
  listProjects,
  getProjectById,
  createProject,
  deleteProject,
} from '../controllers/project.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';

const router = Router();

const createProjectSchema = z.object({
  provider: z.enum(['RENDER', 'VERCEL']),
  name: z.string().trim().min(2, 'Project name is required').max(100),
  repositoryUrl: z.string().trim().max(300).optional().or(z.literal('')),
  branch: z.string().trim().min(1).max(80).optional(),
  environment: z.enum(['production', 'staging', 'preview', 'development']).optional(),
  projectUrl: z.string().trim().max(300).optional().or(z.literal('')),
  externalProjectId: z.string().trim().max(120).optional().nullable(),
});

router.use(requireAuth);

router.get('/', listProjects);
router.get('/:id', getProjectById);
router.post('/', validate(createProjectSchema), createProject);
router.delete('/:id', deleteProject);

export default router;
