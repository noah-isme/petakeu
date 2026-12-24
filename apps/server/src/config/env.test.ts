import { afterEach, describe, expect, it, vi } from 'vitest';

import { assertAuthConfig, loadEnv } from './env';

const MESSAGE = /AUTH_SECRET must be set to at least 32 characters when NODE_ENV=production/;

function envWith(vars: Record<string, string>) {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('AUTH_SECRET', '');
  vi.stubEnv('AUTH_DISABLED', '');
  for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
  return loadEnv();
}

describe('assertAuthConfig', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('throws in production with a missing secret', () => {
    expect(() => assertAuthConfig(envWith({ NODE_ENV: 'production' }))).toThrow(MESSAGE);
  });

  it('throws in production with a 31-character secret', () => {
    expect(() =>
      assertAuthConfig(envWith({ NODE_ENV: 'production', AUTH_SECRET: 'a'.repeat(31) }))
    ).toThrow(MESSAGE);
  });

  it('does not throw in production with a 32-character secret', () => {
    expect(() =>
      assertAuthConfig(envWith({ NODE_ENV: 'production', AUTH_SECRET: 'a'.repeat(32) }))
    ).not.toThrow();
  });

  it('does not throw in production with AUTH_DISABLED=true', () => {
    expect(() =>
      assertAuthConfig(envWith({ NODE_ENV: 'production', AUTH_DISABLED: 'true' }))
    ).not.toThrow();
  });

  it('does not throw in development with a missing secret', () => {
    expect(() => assertAuthConfig(envWith({ NODE_ENV: 'development' }))).not.toThrow();
  });

  it('no longer implies authDisabled from a missing secret', () => {
    expect(envWith({}).authDisabled).toBe(false);
    expect(envWith({ AUTH_DISABLED: 'true' }).authDisabled).toBe(true);
  });
});
