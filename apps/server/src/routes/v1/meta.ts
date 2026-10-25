import { Router } from 'express';

import { metaController } from '../../controllers/meta-controller';
import { requireAuth } from '../../middleware/auth';

export const metaRouter = Router();

/**
 * @swagger
 * /meta/freshness:
 *   get:
 *     summary: Data freshness
 *     description: >
 *       When the displayed data last changed (newer of the last confirmed upload and the last
 *       payment write) and when the materialized view was last refreshed successfully.
 *       Available to every authenticated role, including public.
 *     tags: [Meta]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       '200':
 *         description: Freshness timestamps
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: object
 *                   properties:
 *                     dataAsOf: { type: string, format: date-time, nullable: true }
 *                     mvRefreshedAt: { type: string, format: date-time, nullable: true }
 *                     lastUploadId: { type: string, nullable: true }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '500':
 *         $ref: '#/components/responses/InternalServerError'
 */
metaRouter.get('/freshness', requireAuth, metaController.getFreshness);
