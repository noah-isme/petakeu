import { z } from 'zod';

import { MAX_SCOPE_REGIONS } from '../services/scope-service';

/** JWT `sub` values are opaque strings; bound them so they stay sane in URLs and audit rows. */
export const userSubSchema = z.string().trim().min(1).max(200);

export const regionScopeReplaceSchema = z
  .object({
    regionIds: z
      .array(z.string().uuid('Value must be a valid UUID'))
      .max(MAX_SCOPE_REGIONS, `Maksimal ${MAX_SCOPE_REGIONS} wilayah per pengguna`),
  })
  .strict();

export type RegionScopeReplaceInput = z.infer<typeof regionScopeReplaceSchema>;
