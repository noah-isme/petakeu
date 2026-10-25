import { Router } from 'express';

import { requireAuth, requireRole } from '../../middleware/auth';
import { savedViewController } from '../../controllers/saved-view-controller';

export const savedViewRouter = Router();

// Views are per user (`req.user.sub`); every route is own-data only.
savedViewRouter.get('/', requireAuth, requireRole('viewer'), savedViewController.list);
savedViewRouter.post('/', requireAuth, requireRole('viewer'), savedViewController.create);
savedViewRouter.delete('/:id', requireAuth, requireRole('viewer'), savedViewController.remove);
