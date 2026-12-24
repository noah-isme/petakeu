import jwt from 'jsonwebtoken';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { hasMinimumRole, isAuthPayload, isPublicRole, isRole, requireAnyRole, requireRole } from './auth';

describe('role hierarchy', () => {
  it('recognizes the four supported roles and rejects unknown claims', () => {
    expect(isRole('public')).toBe(true);
    expect(isRole('admin')).toBe(true);
    expect(isRole('owner')).toBe(false);
    expect(isRole(undefined)).toBe(false);
  });

  it('allows higher roles to satisfy minimum-role checks', () => {
    expect(hasMinimumRole('admin', 'viewer')).toBe(true);
    expect(hasMinimumRole('operator', 'operator')).toBe(true);
    expect(hasMinimumRole('viewer', 'operator')).toBe(false);
    expect(hasMinimumRole('public', 'viewer')).toBe(false);
  });

  it('supports exact allow lists for non-hierarchical actions', () => {
    const next = (error?: unknown) => error;
    const request = { user: { sub: 'operator-1', role: 'operator' } } as never;

    expect(requireAnyRole('operator', 'admin')(request, {} as never, next)).toBeUndefined();
    expect(requireAnyRole('viewer', 'admin')(request, {} as never, next)).toBeInstanceOf(Error);
    expect(requireRole('viewer')(request, {} as never, next)).toBeUndefined();
  });
});

describe('isPublicRole', () => {
  const req = (user?: { sub: string; role?: string }) => ({ user }) as never;

  it('treats the public role as public', () => {
    expect(isPublicRole(req({ sub: 'p', role: 'public' }))).toBe(true);
  });

  it('fails closed for a missing user, missing role or unknown role', () => {
    expect(isPublicRole(req())).toBe(true);
    expect(isPublicRole(req({ sub: 'x' }))).toBe(true);
    expect(isPublicRole(req({ sub: 'x', role: 'owner' }))).toBe(true);
  });

  it('treats viewer and above as non-public', () => {
    expect(isPublicRole(req({ sub: 'v', role: 'viewer' }))).toBe(false);
    expect(isPublicRole(req({ sub: 'o', role: 'operator' }))).toBe(false);
    expect(isPublicRole(req({ sub: 'a', role: 'admin' }))).toBe(false);
  });

  it("rejects a public request with requireRole('viewer')", () => {
    const next = (error?: unknown) => error;
    const request = { user: { sub: 'p', role: 'public' } } as never;
    expect(requireRole('viewer')(request, {} as never, next)).toBeInstanceOf(Error);
  });
});

describe('reserved system: sub prefix', () => {
  it('rejects a payload whose sub starts with "system:"', () => {
    expect(isAuthPayload({ sub: 'system:scheduler', role: 'admin' })).toBe(false);
    expect(isAuthPayload({ sub: 'system:anything', role: 'viewer' })).toBe(false);
    expect(isAuthPayload({ sub: 'system:', role: 'operator' })).toBe(false);
  });

  it('still accepts subs that merely contain or resemble the prefix', () => {
    expect(isAuthPayload({ sub: 'system', role: 'operator' })).toBe(true);
    expect(isAuthPayload({ sub: 'systemic:user', role: 'operator' })).toBe(true);
    expect(isAuthPayload({ sub: 'user:system:1', role: 'operator' })).toBe(true);
  });

  describe('requireAuth with a signed token', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.resetModules();
    });

    async function authenticate(claims: Record<string, unknown>) {
      vi.resetModules();
      vi.stubEnv('AUTH_SECRET', 'unit-test-secret');
      vi.stubEnv('AUTH_DISABLED', 'false');
      const { requireAuth } = await import('./auth');
      const token = jwt.sign(claims, 'unit-test-secret');
      const req = { headers: { authorization: `Bearer ${token}` } } as { headers: Record<string, string>; user?: unknown };
      let error: unknown;
      requireAuth(req as never, {} as never, (err?: unknown) => {
        error = err;
      });
      return { error, user: req.user };
    }

    it('answers 401 for a validly signed token with sub "system:scheduler"', async () => {
      const { error, user } = await authenticate({ sub: 'system:scheduler', role: 'admin' });
      expect(error).toMatchObject({ statusCode: 401 });
      expect(user).toBeUndefined();
    });

    it('still authenticates an ordinary sub', async () => {
      const { error, user } = await authenticate({ sub: 'operator-1', role: 'operator' });
      expect(error).toBeUndefined();
      expect(user).toMatchObject({ sub: 'operator-1' });
    });
  });
});

describe('regionIds JWT claim', () => {
  const REGION = '00000000-0000-4000-8000-000000000035';

  it('accepts a payload without the claim and with an array of region UUIDs', () => {
    expect(isAuthPayload({ sub: 'op', role: 'operator' })).toBe(true);
    expect(isAuthPayload({ sub: 'op', role: 'operator', regionIds: [] })).toBe(true);
    expect(isAuthPayload({ sub: 'op', role: 'operator', regionIds: [REGION] })).toBe(true);
  });

  it('rejects a present claim that is not an array of UUID strings (BPS codes, scalars, null)', () => {
    expect(isAuthPayload({ sub: 'op', role: 'operator', regionIds: ['3578'] })).toBe(false);
    expect(isAuthPayload({ sub: 'op', role: 'operator', regionIds: REGION })).toBe(false);
    expect(isAuthPayload({ sub: 'op', role: 'operator', regionIds: [REGION, 7] })).toBe(false);
    expect(isAuthPayload({ sub: 'op', role: 'operator', regionIds: null })).toBe(false);
  });

  describe('requireAuth with a signed token', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.resetModules();
    });

    async function authenticate(claims: Record<string, unknown>) {
      vi.resetModules();
      vi.stubEnv('AUTH_SECRET', 'unit-test-secret');
      vi.stubEnv('AUTH_DISABLED', 'false');
      const { requireAuth } = await import('./auth');
      const token = jwt.sign(claims, 'unit-test-secret');
      const req = { headers: { authorization: `Bearer ${token}` } } as { headers: Record<string, string>; user?: unknown };
      let error: unknown;
      requireAuth(req as never, {} as never, (err?: unknown) => {
        error = err;
      });
      return { error, user: req.user };
    }

    it('answers 401 for a malformed regionIds claim', async () => {
      const { error, user } = await authenticate({ sub: 'op', role: 'operator', regionIds: ['3578'] });
      expect(error).toMatchObject({ statusCode: 401 });
      expect(user).toBeUndefined();
    });

    it('exposes a valid claim on req.user', async () => {
      const { error, user } = await authenticate({ sub: 'op', role: 'operator', regionIds: [REGION] });
      expect(error).toBeUndefined();
      expect(user).toMatchObject({ sub: 'op', role: 'operator', regionIds: [REGION] });
    });
  });
});

describe('requireAuth fallback logging', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.doUnmock('../utils/logger');
  });

  async function runTwice(env: Record<string, string>) {
    vi.resetModules();
    const logger = { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() };
    vi.doMock('../utils/logger', () => ({ logger }));
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    const { requireAuth } = await import('./auth');
    const users: unknown[] = [];
    for (let i = 0; i < 2; i += 1) {
      const req = { headers: {} } as { headers: Record<string, string>; user?: unknown };
      requireAuth(req as never, {} as never, () => undefined);
      users.push(req.user);
    }
    return { logger, users };
  }

  it('warns once in development when AUTH_SECRET is missing and still injects dev-user', async () => {
    const { logger, users } = await runTwice({ NODE_ENV: 'development', AUTH_SECRET: '', AUTH_DISABLED: '' });
    expect(users[0]).toEqual({ sub: 'dev-user', role: 'admin' });
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('logs at error level once in production with AUTH_DISABLED=true', async () => {
    const { logger } = await runTwice({ NODE_ENV: 'production', AUTH_SECRET: '', AUTH_DISABLED: 'true' });
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
