import { Request, Response } from 'express';
import { z } from 'zod';

import { reportTemplateService } from '../services/report-template-service';
import { asyncHandler } from '../utils/async-handler';
import { AppError } from '../utils/app-error';
import { requestParam } from '../utils/request-param';
import { reportTemplateIdSchema, reportTemplateInputSchema } from '../validators/report-template';

// Authorization (operator reads, admin writes) is entirely the route middleware's job.

function validationError(error: z.ZodError): AppError {
  return new AppError('Permintaan templat laporan tidak valid', 400, error.flatten());
}

function userSub(req: Request): string {
  if (!req.user?.sub) {
    throw new AppError('Tidak terautentikasi', 401);
  }
  return req.user.sub;
}

function templateId(req: Request): string {
  const parsed = reportTemplateIdSchema.safeParse(requestParam(req, 'id'));
  // A malformed id cannot name a template: answer like an unknown one.
  if (!parsed.success) throw new AppError('Templat tidak ditemukan', 404);
  return parsed.data;
}

const list = asyncHandler(async (_req: Request, res: Response) => {
  const data = await reportTemplateService.listReportTemplates();
  res.json({ data });
});

const get = asyncHandler(async (req: Request, res: Response) => {
  const data = await reportTemplateService.getReportTemplate(templateId(req));
  res.json({ data });
});

const create = asyncHandler(async (req: Request, res: Response) => {
  const sub = userSub(req);
  const parsed = reportTemplateInputSchema.safeParse(req.body);
  if (!parsed.success) throw validationError(parsed.error);

  const data = await reportTemplateService.createReportTemplate(sub, parsed.data);
  res.status(201).json({ data });
});

const update = asyncHandler(async (req: Request, res: Response) => {
  const sub = userSub(req);
  const id = templateId(req);
  const parsed = reportTemplateInputSchema.safeParse(req.body);
  if (!parsed.success) throw validationError(parsed.error);

  const data = await reportTemplateService.updateReportTemplate(sub, id, parsed.data);
  res.json({ data });
});

const remove = asyncHandler(async (req: Request, res: Response) => {
  await reportTemplateService.deleteReportTemplate(templateId(req));
  res.status(204).send();
});

export const reportTemplateController = { list, get, create, update, remove };
