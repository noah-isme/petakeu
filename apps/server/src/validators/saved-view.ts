import { z } from 'zod';

import { SAVED_VIEW_PAGES } from '../types/saved-view';

export const SAVED_VIEW_NAME_MAX_LENGTH = 80;

const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const periodParam = z.string().regex(PERIOD_PATTERN, 'Period must use YYYY-MM format');
// `from`/`to` may be empty on /analytics ("no bound").
const optionalBoundParam = z.union([periodParam, z.literal('')]);

/** /map keeps `period` and the selected `region` name in its URL. */
export const mapViewParamsSchema = z
  .object({
    period: periodParam.optional(),
    region: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

/** /analytics filters, mirroring the web `ANALYTICS_PARAM_KEYS` plus `period`. */
export const analyticsViewParamsSchema = z
  .object({
    period: periodParam.optional(),
    from: optionalBoundParam.optional(),
    to: optionalBoundParam.optional(),
    prov: z
      .string()
      .max(100 * 65)
      .regex(/^[0-9A-Za-z_,-]*$/, 'prov must be a comma-separated list of region ids')
      .optional(),
    rank: z.enum(['total', 'monthly_average', 'target_achievement', 'growth', 'surplus', 'deficit']).optional(),
    basis: z.enum(['gross', 'share', 'net']).optional(),
  })
  .strict();

const savedViewName = z
  .string()
  .trim()
  .min(1, 'Nama tampilan wajib diisi')
  .max(SAVED_VIEW_NAME_MAX_LENGTH, 'Nama tampilan maksimal 80 karakter');

export const savedViewCreateSchema = z.discriminatedUnion('page', [
  z.object({ page: z.literal('map'), name: savedViewName, params: mapViewParamsSchema.default({}) }).strict(),
  z.object({ page: z.literal('analytics'), name: savedViewName, params: analyticsViewParamsSchema.default({}) }).strict(),
]);

export const savedViewListQuerySchema = z.object({
  page: z.enum(SAVED_VIEW_PAGES).optional(),
});

export const savedViewIdSchema = z.string().uuid();

export type SavedViewCreateInput = z.infer<typeof savedViewCreateSchema>;
