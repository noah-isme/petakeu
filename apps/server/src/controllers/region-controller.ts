import { Request, Response } from "express";

import { regionService } from "../services/region-service";
import { asyncHandler } from "../utils/async-handler";
import { requestParam } from "../utils/request-param";

const listRegions = asyncHandler(async (req: Request, res: Response) => {
  const { level, parent } = req.query as { level?: string; parent?: string };
  const VALID_LEVELS = ["province", "regency", "district", "village"] as const;
  const regions = await regionService.listRegions({
    level: (VALID_LEVELS as readonly string[]).includes(level ?? "") ? (level as (typeof VALID_LEVELS)[number]) : undefined,
    parent
  });

  res.json({
    data: regions,
    meta: {
      total: regions.length,
      page: 1,
      pageSize: regions.length,
      totalPages: 1
    }
  });
});

const getRegionSummary = asyncHandler(async (req: Request, res: Response) => {
  const id = requestParam(req, "id");
  const { from, to } = req.query as { from?: string; to?: string };

  const summary = await regionService.getRegionSummary(id, { from, to });
  res.json(summary);
});

export const regionController = {
  listRegions,
  getRegionSummary
};
