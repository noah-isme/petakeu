import { Router } from 'express';

import { asyncHandler } from '../../utils/async-handler';
import { requireAuth, requireRole } from '../../middleware/auth';
import { defisitwatchService } from '../../services/defisitwatch-service';
import { requestParam } from '../../utils/request-param';
import { AppError } from '../../utils/app-error';

export const defisitwatchRouter = Router();

// GET /defisitwatch/watchlist?periode=YYYY-MM
defisitwatchRouter.get('/watchlist', requireAuth, asyncHandler(async (req, res) => {
  const period = String(req.query.periode ?? new Date().toISOString().slice(0, 7));
  const data = await defisitwatchService.getWatchlist(period);
  res.json({ data });
}));

// GET /defisitwatch/daerah/:id/penjelasan
defisitwatchRouter.get('/daerah/:id/penjelasan', requireAuth, requireRole('viewer'), asyncHandler(async (req, res) => {
  const period = String(req.query.periode ?? new Date().toISOString().slice(0, 7));
  const data = await defisitwatchService.getRegionDetail(requestParam(req, 'id'), period);
  res.json({ data });
}));

// GET /defisitwatch/alerts?since=<ISO>&limit=50 — recorded IRF alert events, newest first.
defisitwatchRouter.get('/alerts', requireAuth, requireRole('viewer'), asyncHandler(async (req, res) => {
  const sinceRaw = typeof req.query.since === 'string' && req.query.since.trim() !== '' ? req.query.since : undefined;
  const since = sinceRaw ? new Date(sinceRaw) : undefined;
  if (since && Number.isNaN(since.getTime())) {
    throw new AppError('Parameter since harus berupa tanggal ISO 8601.', 400);
  }
  const limitRaw = typeof req.query.limit === 'string' && req.query.limit.trim() !== '' ? Number(req.query.limit) : 50;
  if (!Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > 200) {
    throw new AppError('Parameter limit harus bilangan bulat 1-200.', 400);
  }
  const data = await defisitwatchService.listRecentAlerts({ since, limit: limitRaw });
  res.json({ data });
}));
