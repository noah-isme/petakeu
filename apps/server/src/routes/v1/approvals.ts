import { Router } from 'express';

import { approvalController } from '../../controllers/approval-controller';
import { requireAnyRole, requireAuth, requireRole } from '../../middleware/auth';

export const approvalRouter = Router();

// The parent v1 router deliberately owns registration of this router.
approvalRouter.use(requireAuth);

const canSubmitOrReview = requireAnyRole('operator', 'admin');
const canRead = requireAnyRole('viewer', 'operator', 'admin');

// One canonical path per action: upload-scoped transitions plus period locks.
approvalRouter.post('/uploads/:uploadId/submit', canSubmitOrReview, approvalController.submit);
approvalRouter.post('/uploads/:workflowId/review', canSubmitOrReview, approvalController.review);
approvalRouter.post('/uploads/:workflowId/approve', requireRole('admin'), approvalController.approve);
approvalRouter.post('/uploads/:workflowId/publish', requireRole('admin'), approvalController.publish);

approvalRouter.post('/periods/:period/lock', requireRole('admin'), approvalController.lockPeriod);
approvalRouter.post('/periods/:period/unlock', requireRole('admin'), approvalController.unlockPeriod);

// The approval queue is for operators and admins only; viewers have no business there.
approvalRouter.get('/', canSubmitOrReview, approvalController.list);
approvalRouter.get('/periods/locks', canRead, approvalController.listLocks);
approvalRouter.get('/uploads/:workflowId', canRead, approvalController.get);
