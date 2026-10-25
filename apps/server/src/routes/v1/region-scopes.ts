import { Router } from 'express';

import { requireAuth, requireRole } from '../../middleware/auth';
import { scopeController } from '../../controllers/scope-controller';

export const regionScopeRouter = Router();

// Region-scope administration is admin-only.
regionScopeRouter.get('/', requireAuth, requireRole('admin'), scopeController.listRegionScopes);
regionScopeRouter.get('/:userSub', requireAuth, requireRole('admin'), scopeController.getRegionScopes);
regionScopeRouter.put('/:userSub', requireAuth, requireRole('admin'), scopeController.replaceRegionScopes);
