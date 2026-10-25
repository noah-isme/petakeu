import type { Request } from 'express';

/**
 * Express 5 types permit repeated/wildcard route parameters to be arrays.
 * Named parameters in these routes are scalar, but normalizing here keeps
 * controller/service boundaries string-only and avoids accidental coercion.
 */
export function requestParam(req: Request, name: string): string {
  const value = req.params[name];
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}
