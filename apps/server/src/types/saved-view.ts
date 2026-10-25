export const SAVED_VIEW_PAGES = ['map', 'analytics'] as const;
export type SavedViewPage = (typeof SAVED_VIEW_PAGES)[number];

/** URL query values restored when a view is loaded (whitelisted per page). */
export type SavedViewParams = Record<string, string>;

export interface SavedView {
  id: string;
  page: SavedViewPage;
  name: string;
  params: SavedViewParams;
  createdAt: string;
  updatedAt: string;
}

export interface SavedViewInput {
  page: SavedViewPage;
  name: string;
  params: SavedViewParams;
}
