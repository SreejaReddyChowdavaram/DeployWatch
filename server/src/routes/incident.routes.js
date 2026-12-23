import { Router } from 'express';
import { z } from 'zod';
import {
  listIncidents,
  getIncidentById,
  updateIncidentStage,
} from '../controllers/incident.controller.js';
import { INCIDENT_LIFECYCLE_STAGES } from '../models/Incident.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';

const router = Router();

const updateStageSchema = z.object({
  lifecycleStatus: z.enum(INCIDENT_LIFECYCLE_STAGES),
  message: z.string().trim().max(500).optional(),
});

router.use(requireAuth);

router.get('/', listIncidents);
router.get('/:id', getIncidentById);
router.patch('/:id/stage', validate(updateStageSchema), updateIncidentStage);

export default router;
