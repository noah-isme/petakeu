import { Request, Response } from 'express';

import { freshnessService } from '../services/freshness-service';
import { asyncHandler } from '../utils/async-handler';

// Contains timestamps and an upload id only (no rupiah), so every role may read it.
const getFreshness = asyncHandler(async (_req: Request, res: Response) => {
  const data = await freshnessService.getFreshness();
  res.json({ data });
});

export const metaController = {
  getFreshness,
};
