import { Request, Response } from 'express';
import { z } from 'zod';

import { savedViewService } from '../services/saved-view-service';
import { asyncHandler } from '../utils/async-handler';
import { AppError } from '../utils/app-error';
import { requestParam } from '../utils/request-param';
import { savedViewCreateSchema, savedViewIdSchema, savedViewListQuerySchema } from '../validators/saved-view';

function validationError(error: z.ZodError): AppError {
  return new AppError('Permintaan tampilan tersimpan tidak valid', 400, error.flatten());
}

function userSub(req: Request): string {
  if (!req.user?.sub) {
    throw new AppError('Tidak terautentikasi', 401);
  }
  return req.user.sub;
}

const list = asyncHandler(async (req: Request, res: Response) => {
  const sub = userSub(req);
  const page = Array.isArray(req.query.page) ? req.query.page[0] : req.query.page;
  const parsed = savedViewListQuerySchema.safeParse({ page });
  if (!parsed.success) throw validationError(parsed.error);

  const data = await savedViewService.listSavedViews(sub, parsed.data.page);
  res.json({ data });
});

const create = asyncHandler(async (req: Request, res: Response) => {
  const sub = userSub(req);
  const parsed = savedViewCreateSchema.safeParse(req.body);
  if (!parsed.success) throw validationError(parsed.error);

  const params = Object.fromEntries(
    Object.entries(parsed.data.params).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
  const data = await savedViewService.createSavedView(sub, { page: parsed.data.page, name: parsed.data.name, params });
  res.status(201).json({ data });
});

const remove = asyncHandler(async (req: Request, res: Response) => {
  const sub = userSub(req);
  const parsed = savedViewIdSchema.safeParse(requestParam(req, 'id'));
  // A malformed id cannot belong to the caller: answer like an unknown view.
  if (!parsed.success) throw new AppError('Tampilan tidak ditemukan', 404);

  await savedViewService.deleteSavedView(sub, parsed.data);
  res.status(204).send();
});

export const savedViewController = { list, create, remove };
