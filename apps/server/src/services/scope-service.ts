import { getPgPool } from '../db/postgres';
import { isRole } from '../middleware/auth';
import { AppError } from '../utils/app-error';

import { logAudit } from './audit-service';
import { isSafeEmailAddress } from './approval-notification-service';

import type { PoolClient } from 'pg';
import type { AuthPayload } from '../middleware/auth';
import type { ApprovalScopeFilter, ScopeActor } from '../types/approval';
import type { RegionScopeDetail, RegionScopeListItem, ScopeRegion, UserScope } from '../types/scope';

/**
 * Region-scoped operator accounts (plan Step 5.3).
 *
 * `user_region_scopes` (migration 014) is the single source of truth. Admins
 * and users with zero rows are unrestricted (decided, backward compatible).
 * When rows exist, the effective scope is expand(rows) ∩ expand(claim) where
 * the optional JWT `regionIds` claim can only narrow, never grant.
 */

type Queryable = Pick<PoolClient, 'query'>;

const SCOPE_CACHE_TTL_MS = 30_000;
export const REGION_SCOPE_CODE = 'REGION_SCOPE';
export const MAX_SCOPE_REGIONS = 200;

const scopeCache = new Map<string, { expiresAt: number; scope: UserScope }>();

const UNRESTRICTED: UserScope = Object.freeze({ unrestricted: true, regionIds: [] }) as UserScope;

function db(client?: Queryable): Queryable {
  return client ?? getPgPool();
}

function cacheKey(actor: ScopeActor): string {
  const claim = actor.regionIds === undefined ? '-' : [...actor.regionIds].sort().join(',');
  return `${actor.id}|${actor.role}|${claim}`;
}

/** Drop every cached scope of `userSub` (all roles/claims). Called after a PUT. */
export function invalidateUserScope(userSub: string): void {
  const prefix = `${userSub}|`;
  for (const key of scopeCache.keys()) {
    if (key.startsWith(prefix)) scopeCache.delete(key);
  }
}

/** Test helper: forget every cached scope. */
export function clearScopeCache(): void {
  scopeCache.clear();
}

/** Build the scope actor from the decoded JWT; 401 when the identity is unusable. */
export function scopeActorFromUser(user: AuthPayload | undefined): ScopeActor {
  if (!user?.sub || !isRole(user.role)) {
    throw new AppError('Tidak terautentikasi', 401);
  }
  const actor: ScopeActor = { id: user.sub, role: user.role };
  if (isSafeEmailAddress(user.email)) {
    actor.email = user.email;
  }
  if (user.regionIds !== undefined) {
    actor.regionIds = [...user.regionIds];
  }
  return actor;
}

async function loadScopeRows(userSub: string, client?: Queryable): Promise<string[]> {
  const result = await db(client).query<{ region_id: string }>(
    'SELECT region_id::text AS region_id FROM user_region_scopes WHERE user_sub = $1',
    [userSub],
  );
  return result.rows.map((row) => String(row.region_id));
}

/** Region ids plus all their descendants via `regions.parent_id`. */
export async function expandScope(regionIds: readonly string[], client?: Queryable): Promise<string[]> {
  const unique = [...new Set(regionIds)];
  if (unique.length === 0) return [];
  const result = await db(client).query<{ id: string }>(
    `WITH RECURSIVE scope_tree AS (
       SELECT r.id FROM regions r WHERE r.id = ANY($1::uuid[])
       UNION
       SELECT child.id FROM regions child JOIN scope_tree t ON child.parent_id = t.id
     )
     SELECT id::text AS id FROM scope_tree`,
    [unique],
  );
  return result.rows.map((row) => String(row.id));
}

/**
 * Effective scope of the caller. admin -> unrestricted; zero DB rows ->
 * unrestricted (the claim alone grants nothing); rows -> expand(rows), further
 * intersected with expand(claim) when a claim is present. Both sides are
 * expanded to descendant sets FIRST so a province row and a regency claim
 * intersect to that regency. Cached in-process per actor for 30 s.
 */
export async function getUserScope(actor: ScopeActor, client?: Queryable): Promise<UserScope> {
  if (actor.role === 'admin') return UNRESTRICTED;
  const key = cacheKey(actor);
  const cached = scopeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.scope;

  const rows = await loadScopeRows(actor.id, client);
  let scope: UserScope;
  if (rows.length === 0) {
    scope = UNRESTRICTED;
  } else {
    const fromRows = await expandScope(rows, client);
    let effective = fromRows;
    if (actor.regionIds !== undefined) {
      const fromClaim = new Set(await expandScope(actor.regionIds, client));
      effective = fromRows.filter((id) => fromClaim.has(id));
    }
    scope = { unrestricted: false, regionIds: [...new Set(effective)].sort() };
  }
  scopeCache.set(key, { expiresAt: Date.now() + SCOPE_CACHE_TTL_MS, scope });
  return scope;
}

/**
 * DB-rows-only scope for code paths without a request (the upload worker):
 * no claim, role treated as operator. A missing uploader cannot have rows and
 * is therefore unrestricted, exactly like an operator with zero rows.
 */
export async function getUserScopeById(userSub: string | null | undefined, client?: Queryable): Promise<UserScope> {
  if (!userSub) return UNRESTRICTED;
  return getUserScope({ id: userSub, role: 'operator' }, client);
}

async function regionNames(regionIds: readonly string[], client?: Queryable): Promise<string[]> {
  if (regionIds.length === 0) return [];
  const result = await db(client).query<{ id: string; name: string }>(
    'SELECT id::text AS id, name FROM regions WHERE id::text = ANY($1::text[])',
    [[...regionIds]],
  );
  const byId = new Map(result.rows.map((row) => [String(row.id), String(row.name)]));
  return regionIds.map((id) => byId.get(id) ?? id);
}

export function regionScopeError(names: readonly string[], regionIds: readonly string[]): AppError {
  const label = names.length > 0 ? names.join(', ') : 'wilayah tidak dikenali';
  return new AppError(`Anda tidak memiliki akses untuk wilayah: ${label}`, 403, {
    code: REGION_SCOPE_CODE,
    regionIds: [...regionIds],
  });
}

/** True when every id is inside an already-resolved scope (unrestricted = always). */
export function isWithinScope(scope: UserScope, regionIds: readonly string[]): boolean {
  if (scope.unrestricted) return true;
  const allowed = new Set(scope.regionIds);
  return regionIds.every((id) => allowed.has(id));
}

/**
 * No-op when unrestricted. When scoped: an empty list throws (a vacuous pass
 * is NOT allowed) and any id outside the scope throws 403 `REGION_SCOPE`
 * naming the offending regions.
 */
export async function assertRegionsInScope(
  actor: ScopeActor,
  regionIds: readonly string[],
  client?: Queryable,
): Promise<void> {
  const scope = await getUserScope(actor, client);
  if (scope.unrestricted) return;
  const unique = [...new Set(regionIds)];
  if (unique.length === 0) {
    throw regionScopeError([], []);
  }
  const allowed = new Set(scope.regionIds);
  const outside = unique.filter((id) => !allowed.has(id));
  if (outside.length > 0) {
    throw regionScopeError(await regionNames(outside, client), outside);
  }
}

/**
 * SQL predicate for the upload visibility rule: an upload is visible to a
 * scoped user iff they created it OR it has at least one staged row, no staged
 * row with an unresolved (NULL) region and no staged row outside the scope.
 * Returns an empty clause when unrestricted. Placeholders start at
 * `firstParamIndex`.
 */
export function scopeFilterSql(
  actorId: string,
  scope: UserScope,
  uploadAlias: string,
  firstParamIndex: number,
): { clause: string; params: unknown[] } {
  if (scope.unrestricted) return { clause: '', params: [] };
  const a = uploadAlias;
  const actorParam = `$${firstParamIndex}`;
  const regionsParam = `$${firstParamIndex + 1}`;
  return {
    clause: `(${a}.created_by = ${actorParam} OR (
      EXISTS (SELECT 1 FROM staged_upload_rows scope_s WHERE scope_s.upload_id = ${a}.id)
      AND NOT EXISTS (
        SELECT 1 FROM staged_upload_rows scope_s
         WHERE scope_s.upload_id = ${a}.id
           AND (scope_s.region_id IS NULL OR NOT (scope_s.region_id = ANY(${regionsParam}::uuid[])))
      )
    ))`,
    params: [actorId, scope.regionIds],
  };
}

/**
 * Resolves the caller's scope once and returns the `(alias, index)` filter
 * builder that list queries (`listWorkflows`) accept; `undefined` when the
 * caller is unrestricted.
 */
export async function buildScopeFilter(actor: ScopeActor, client?: Queryable): Promise<ApprovalScopeFilter | undefined> {
  const scope = await getUserScope(actor, client);
  if (scope.unrestricted) return undefined;
  return (uploadAlias, firstParamIndex) => scopeFilterSql(actor.id, scope, uploadAlias, firstParamIndex);
}

/** Visibility predicate for one upload (see `scopeFilterSql`). */
export async function isUploadVisible(client: Queryable, uploadId: string, actor: ScopeActor): Promise<boolean> {
  const scope = await getUserScope(actor, client);
  if (scope.unrestricted) return true;
  const filter = scopeFilterSql(actor.id, scope, 'u', 2);
  const result = await client.query<{ visible: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM uploads u WHERE u.id::text = $1 AND ${filter.clause}) AS visible`,
    [uploadId, ...filter.params],
  );
  return Boolean(result.rows[0]?.visible);
}

/**
 * For approval submit/review: the upload's staged regions must all be in
 * scope. Scoped users are denied (403) when the upload has no staged rows
 * (legacy `parsed` uploads) or any unresolved staged row.
 */
export async function assertUploadRegionsInScope(client: Queryable, uploadId: string, actor: ScopeActor): Promise<void> {
  const scope = await getUserScope(actor, client);
  if (scope.unrestricted) return;
  const result = await client.query<{ region_id: string | null; row_count: number }>(
    `SELECT region_id::text AS region_id, COUNT(*)::int AS row_count
       FROM staged_upload_rows
      WHERE upload_id::text = $1
      GROUP BY region_id`,
    [uploadId],
  );
  const regionIds = result.rows.map((row) => row.region_id);
  if (regionIds.length === 0 || regionIds.some((id) => id === null)) {
    throw regionScopeError([], []);
  }
  await assertRegionsInScope(actor, regionIds as string[], client);
}

// ---------------------------------------------------------------------------
// /api/me and admin endpoints
// ---------------------------------------------------------------------------

function rowToRegion(row: Record<string, unknown>): ScopeRegion {
  return { regionId: String(row.region_id), name: String(row.name), level: Number(row.level) };
}

/** The topmost regions of an effective scope (ids whose parent is not in the set). */
export async function scopeTopRegions(scope: UserScope, client?: Queryable): Promise<ScopeRegion[]> {
  if (scope.unrestricted || scope.regionIds.length === 0) return [];
  const result = await db(client).query(
    `SELECT r.id::text AS region_id, r.name, r.level
       FROM regions r
      WHERE r.id::text = ANY($1::text[])
        AND (r.parent_id IS NULL OR NOT (r.parent_id::text = ANY($1::text[])))
      ORDER BY r.level, r.name`,
    [scope.regionIds],
  );
  return result.rows.map(rowToRegion);
}

async function assignedRegions(userSub: string, client?: Queryable): Promise<ScopeRegion[]> {
  const result = await db(client).query(
    `SELECT r.id::text AS region_id, r.name, r.level
       FROM user_region_scopes s
       JOIN regions r ON r.id = s.region_id
      WHERE s.user_sub = $1
      ORDER BY r.level, r.name`,
    [userSub],
  );
  return result.rows.map(rowToRegion);
}

/**
 * Known users: union of subs with scope rows, upload creators, and audit rows
 * on the upload endpoints (operator-activity heuristic; a never-active user
 * appears only once provisioned or after acting).
 */
export async function listRegionScopes(): Promise<RegionScopeListItem[]> {
  const pool = getPgPool();
  const usersResult = await pool.query(
    `WITH subs AS (
       SELECT user_sub AS sub FROM user_region_scopes
       UNION
       SELECT created_by FROM uploads WHERE created_by IS NOT NULL
       UNION
       SELECT user_id FROM audit_logs
        WHERE user_id IS NOT NULL
          AND (endpoint LIKE '/api/uploads%' OR endpoint LIKE '/api/v1/uploads%')
     )
     SELECT subs.sub,
            GREATEST(
              (SELECT MAX(u.created_at) FROM uploads u WHERE u.created_by = subs.sub),
              (SELECT MAX(l.timestamp) FROM audit_logs l WHERE l.user_id = subs.sub)
            ) AS last_seen_at
       FROM subs
      ORDER BY subs.sub`,
  );
  const regionsResult = await pool.query(
    `SELECT s.user_sub, r.id::text AS region_id, r.name, r.level
       FROM user_region_scopes s
       JOIN regions r ON r.id = s.region_id
      ORDER BY s.user_sub, r.level, r.name`,
  );
  const regionsBySub = new Map<string, ScopeRegion[]>();
  for (const row of regionsResult.rows as Record<string, unknown>[]) {
    const sub = String(row.user_sub);
    const list = regionsBySub.get(sub) ?? [];
    list.push(rowToRegion(row));
    regionsBySub.set(sub, list);
  }
  return (usersResult.rows as Record<string, unknown>[]).map((row) => {
    const regions = regionsBySub.get(String(row.sub)) ?? [];
    return {
      userSub: String(row.sub),
      scoped: regions.length > 0,
      lastSeenAt: row.last_seen_at ? new Date(String(row.last_seen_at)).toISOString() : null,
      regions,
    };
  });
}

export async function getRegionScopes(userSub: string): Promise<RegionScopeDetail> {
  return { userSub, regions: await assignedRegions(userSub) };
}

export interface ReplaceScopeAuditContext {
  endpoint: string;
  method: string;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Replace the user's scope set in one transaction (empty = unscoped again),
 * invalidate the cache and audit `{ before, after }`.
 */
export async function replaceRegionScopes(
  userSub: string,
  regionIds: readonly string[],
  actorSub: string,
  audit: ReplaceScopeAuditContext,
): Promise<RegionScopeDetail> {
  const unique = [...new Set(regionIds)];
  if (unique.length > MAX_SCOPE_REGIONS) {
    throw new AppError(`Maksimal ${MAX_SCOPE_REGIONS} wilayah per pengguna`, 400);
  }
  const client = await getPgPool().connect();
  let before: string[] = [];
  try {
    await client.query('BEGIN');
    const existing = await client.query<{ region_id: string }>(
      'SELECT region_id::text AS region_id FROM user_region_scopes WHERE user_sub = $1 ORDER BY region_id FOR UPDATE',
      [userSub],
    );
    before = existing.rows.map((row) => String(row.region_id));
    if (unique.length > 0) {
      const known = await client.query<{ id: string }>(
        'SELECT id::text AS id FROM regions WHERE id = ANY($1::uuid[])',
        [unique],
      );
      const knownIds = new Set(known.rows.map((row) => String(row.id)));
      const missing = unique.filter((id) => !knownIds.has(id));
      if (missing.length > 0) {
        throw new AppError('Wilayah tidak ditemukan', 400, { regionIds: missing });
      }
    }
    await client.query('DELETE FROM user_region_scopes WHERE user_sub = $1', [userSub]);
    if (unique.length > 0) {
      await client.query(
        `INSERT INTO user_region_scopes(user_sub, region_id, created_by)
         SELECT $1, region_id, $3 FROM unnest($2::uuid[]) AS region_id`,
        [userSub, unique, actorSub],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Keep the original error.
    }
    throw error;
  } finally {
    client.release();
  }

  invalidateUserScope(userSub);
  await logAudit({
    event: 'region_scope',
    action: 'replace',
    endpoint: audit.endpoint,
    method: audit.method,
    user_id: actorSub,
    resource: 'user_region_scopes',
    resource_id: userSub,
    status_code: 200,
    ip_address: audit.ipAddress,
    user_agent: audit.userAgent,
    details: { before, after: [...unique].sort() },
  });
  return getRegionScopes(userSub);
}

export const scopeService = {
  getUserScope,
  getUserScopeById,
  expandScope,
  assertRegionsInScope,
  assertUploadRegionsInScope,
  isUploadVisible,
  scopeFilterSql,
  buildScopeFilter,
  scopeTopRegions,
  listRegionScopes,
  getRegionScopes,
  replaceRegionScopes,
  invalidateUserScope,
};
