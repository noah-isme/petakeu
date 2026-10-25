import { getPgPool } from '../db/postgres';
import { AppError } from '../utils/app-error';

import type { SavedView, SavedViewInput, SavedViewPage, SavedViewParams } from '../types/saved-view';

interface SavedViewRow {
  id: string;
  page: SavedViewPage;
  name: string;
  params: unknown;
  created_at: string | Date;
  updated_at: string | Date;
}

const UNIQUE_VIOLATION = '23505';
const SAVED_VIEW_LIST_LIMIT = 200;

function mapParams(value: unknown): SavedViewParams {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
}

function mapSavedView(row: SavedViewRow): SavedView {
  return {
    id: row.id,
    page: row.page,
    name: row.name,
    params: mapParams(row.params),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { code?: unknown }).code === UNIQUE_VIOLATION);
}

/** The caller's own views, optionally for one page, newest first. */
export async function listSavedViews(userSub: string, page?: SavedViewPage): Promise<SavedView[]> {
  const values: unknown[] = [userSub];
  let pageFilter = '';
  if (page) {
    values.push(page);
    pageFilter = ` AND page = $${values.length}`;
  }
  values.push(SAVED_VIEW_LIST_LIMIT);
  const result = await getPgPool().query<SavedViewRow>(
    `
      SELECT id::text AS id, page, name, params, created_at, updated_at
      FROM saved_views
      WHERE user_sub = $1${pageFilter}
      ORDER BY created_at DESC, name ASC
      LIMIT $${values.length}::int
    `,
    values,
  );
  return result.rows.map(mapSavedView);
}

/** Create a view for the caller; a duplicate (page, name) answers 409. */
export async function createSavedView(userSub: string, input: SavedViewInput): Promise<SavedView> {
  try {
    const result = await getPgPool().query<SavedViewRow>(
      `
        INSERT INTO saved_views (user_sub, page, name, params)
        VALUES ($1, $2, $3, $4::jsonb)
        RETURNING id::text AS id, page, name, params, created_at, updated_at
      `,
      [userSub, input.page, input.name, JSON.stringify(input.params)],
    );
    return mapSavedView(result.rows[0]);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError('Nama tampilan sudah digunakan', 409, { code: 'SAVED_VIEW_DUPLICATE' });
    }
    throw error;
  }
}

/** Delete one of the caller's views; another user's (or unknown) id answers 404. */
export async function deleteSavedView(userSub: string, id: string): Promise<void> {
  const result = await getPgPool().query(
    `DELETE FROM saved_views WHERE id = $1::uuid AND user_sub = $2`,
    [id, userSub],
  );
  if ((result.rowCount ?? 0) === 0) {
    throw new AppError('Tampilan tidak ditemukan', 404);
  }
}

export const savedViewService = {
  listSavedViews,
  createSavedView,
  deleteSavedView,
};
