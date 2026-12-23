import { Router } from 'express';
import { z } from 'zod';
import {
  listStatusPages,
  createStatusPage,
  updateStatusPage,
  deleteStatusPage,
} from '../controllers/statusPage.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';

const router = Router();

const createSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(60)
    .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens'),
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional(),
  projectIds: z.array(z.string().regex(/^[0-9a-f]{24}$/i, 'Invalid project ID')).max(100).optional(),
  isEnabled: z.boolean().optional(),
});

const updateSchema = createSchema.partial();

router.use(requireAuth);

router.get('/', listStatusPages);
router.post('/', validate(createSchema), createStatusPage);
router.patch('/:id', validate(updateSchema), updateStatusPage);
router.delete('/:id', deleteStatusPage);

export default router;
