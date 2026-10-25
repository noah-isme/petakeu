/** `GET /meta/freshness` payload. Timestamps are ISO 8601; null when unknown. */
export interface DataFreshness {
  dataAsOf: string | null;
  mvRefreshedAt: string | null;
  lastUploadId: string | null;
}
