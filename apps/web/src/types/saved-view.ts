export type SavedViewPage = "map" | "analytics";

/** A named set of URL filters for one page, owned by the current user. */
export interface SavedView {
  id: string;
  page: SavedViewPage;
  name: string;
  params: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface SavedViewInput {
  page: SavedViewPage;
  name: string;
  params: Record<string, string>;
}
