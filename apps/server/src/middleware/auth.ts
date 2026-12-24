import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

import { AppError } from '../utils/app-error';
import { logger } from '../utils/logger';

export const ROLES = ['public', 'viewer', 'operator', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** Numeric levels make role checks explicit and keep the hierarchy in one place. */
export const ROLE_HIERARCHY: Readonly<Record<Role, number>> = Object.freeze({
  public: 0,
  viewer: 1,
  operator: 2,
  admin: 3,
});

export interface AuthPayload {
  sub: string;
  email?: string;
  role?: Role;
  /**
   * Optional region-scope claim (ADR-007): region UUIDs (`regions.id`), never BPS
   * codes. It can only NARROW the DB scope in `user_region_scopes`; it never
   * grants anything on its own (see scope-service).
   */
  regionIds?: string[];
  iat?: number;
  exp?: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

const AUTH_SECRET = process.env.AUTH_SECRET ?? '';
const AUTH_DISABLED = process.env.AUTH_DISABLED === 'true';

let fallbackLogged = false;

/** Log once per process the first time the unauthenticated dev fallback is taken. */
function logFallbackOnce(): void {
  if (fallbackLogged) return;
  fallbackLogged = true;
  if (AUTH_DISABLED && process.env.NODE_ENV === 'production') {
    logger.error('[auth] AUTH_DISABLED=true in production; every request is treated as admin');
  } else if (AUTH_DISABLED) {
    logger.warn('[auth] AUTH_DISABLED=true; all requests run as dev-user/admin');
  } else {
    logger.warn('[auth] AUTH_SECRET is not set; all requests run as dev-user/admin (development fallback)');
  }
}

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

export function hasMinimumRole(actualRole: unknown, requiredRole: string): boolean {
  if (!isRole(actualRole) || !isRole(requiredRole)) {
    return false;
  }

  return ROLE_HIERARCHY[actualRole] >= ROLE_HIERARCHY[requiredRole];
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A present `regionIds` claim must be an array of region UUID strings. */
function isRegionIdsClaim(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string' && UUID_PATTERN.test(item));
}

/**
 * `sub` values starting with this prefix are reserved for server-internal actors
 * (e.g. `system:scheduler`, the owner of scheduled report jobs). No JWT may claim one,
 * otherwise a token could read or act on records owned by the system.
 */
export const RESERVED_SUB_PREFIX = 'system:';

export function isAuthPayload(value: unknown): value is AuthPayload {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const payload = value as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(payload, 'regionIds') && !isRegionIdsClaim(payload.regionIds)) {
    return false;
  }
  return (
    typeof payload.sub === 'string' &&
    payload.sub.length > 0 &&
    !payload.sub.startsWith(RESERVED_SUB_PREFIX) &&
    isRole(payload.role)
  );
}

function assertUserRole(req: Request): Role {
  if (!req.user) {
    throw new AppError('Tidak terautentikasi', 401);
  }

  if (!isRole(req.user.role)) {
    throw new AppError('Peran tidak valid atau tidak ada', 403);
  }

  return req.user.role;
}

/**
 * True when the request must be served without rupiah amounts. Fails closed:
 * a missing user, missing role or unknown role is treated as public.
 */
export function isPublicRole(req: Request): boolean {
  return !hasMinimumRole(req.user?.role, 'viewer');
}

export function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  // Allow disabling auth for local dev via env flag
  if (AUTH_DISABLED || !AUTH_SECRET) {
    logFallbackOnce();
    req.user = { sub: 'dev-user', role: 'admin' };
    return next();
  }

  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next(new AppError('Header Authorization tidak ada atau tidak valid', 401));
  }

  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, AUTH_SECRET);
    if (!isAuthPayload(payload)) {
      return next(new AppError('Klaim autentikasi tidak valid', 401));
    }

    req.user = payload;
    next();
  } catch (err) {
    next(new AppError('Token tidak valid atau kedaluwarsa', 401));
  }
}

function requireAllowList(roles: readonly string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    let actualRole: Role;
    try {
      actualRole = assertUserRole(req);
    } catch (err) {
      return next(err);
    }

    if (!roles.every(isRole) || !roles.includes(actualRole)) {
      return next(new AppError('Peran Anda tidak memiliki izin untuk tindakan ini', 403));
    }

    next();
  };
}

/**
 * Require a minimum role in the public hierarchy. Existing requireRole('admin')
 * callers therefore keep their original meaning, while lower roles can be
 * used for routes that should also be available to higher roles.
 */
export function requireRole(role: string | readonly string[]) {
  if (typeof role !== 'string') {
    return requireAllowList(role);
  }

  return (req: Request, _res: Response, next: NextFunction): void => {
    let actualRole: Role;
    try {
      actualRole = assertUserRole(req);
    } catch (err) {
      return next(err);
    }

    if (!hasMinimumRole(actualRole, role)) {
      return next(new AppError('Peran Anda tidak memiliki izin untuk tindakan ini', 403));
    }

    next();
  };
}

/** Exact allow-list authorization for routes whose roles are not hierarchical. */
export function requireAnyRole(...roles: Role[]) {
  return requireAllowList(roles);
}

/** Array form for route declarations that build their allow-list dynamically. */
export function requireRoles(roles: readonly Role[]) {
  return requireAllowList(roles);
}

export const allowRoles = requireAnyRole;
