import { Router } from 'express';
import {
  listDeployments,
  getDeploymentById,
  syncAllDeployments,
} from '../controllers/deployment.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

router.use(requireAuth);

router.get('/', listDeployments);
router.post('/sync', syncAllDeployments);
router.get('/:id', getDeploymentById);

export default router;
