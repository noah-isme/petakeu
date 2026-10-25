import { Request, Response } from 'express';

import { scopeActorFromUser, scopeService } from '../services/scope-service';
import { asyncHandler } from '../utils/async-handler';
import { AppError } from '../utils/app-error';
import { requestParam } from '../utils/request-param';
import { regionScopeReplaceSchema, userSubSchema } from '../validators/scope';

import type { MeResponse } from '../types/scope';

function userSubParam(req: Request): string {
  const parsed = userSubSchema.safeParse(requestParam(req, 'userSub'));
  if (!parsed.success) {
    throw new AppError('ID pengguna tidak valid', 400, parsed.error.flatten());
  }
  return parsed.data;
}

/** GET /api/me: identity plus the effective region scope (any authenticated role). */
const getMe = asyncHandler(async (req: Request, res: Response) => {
  const actor = scopeActorFromUser(req.user);
  const scope = await scopeService.getUserScope(actor);
  const regions = await scopeService.scopeTopRegions(scope);
  const data: MeResponse = {
    sub: actor.id,
    role: actor.role,
    scope: { unrestricted: scope.unrestricted, regionIds: scope.regionIds, regions },
  };
  res.json({ data });
});

const listRegionScopes = asyncHandler(async (_req: Request, res: Response) => {
  res.json({ data: await scopeService.listRegionScopes() });
});

const getRegionScopes = asyncHandler(async (req: Request, res: Response) => {
  res.json({ data: await scopeService.getRegionScopes(userSubParam(req)) });
});

const replaceRegionScopes = asyncHandler(async (req: Request, res: Response) => {
  const userSub = userSubParam(req);
  const parsed = regionScopeReplaceSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError('Permintaan cakupan wilayah tidak valid', 400, parsed.error.flatten());
  }
  const admin = scopeActorFromUser(req.user);
  const rawIp = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim();
  const data = await scopeService.replaceRegionScopes(userSub, parsed.data.regionIds, admin.id, {
    endpoint: req.originalUrl || req.url,
    method: req.method,
    ipAddress: rawIp || req.socket?.remoteAddress || req.ip || undefined,
    userAgent: req.headers['user-agent'] || undefined,
  });
  res.json({ data });
});

export const scopeController = {
  getMe,
  listRegionScopes,
  getRegionScopes,
  replaceRegionScopes,
};
