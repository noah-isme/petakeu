import { buildUrl } from "../config/api";
import { getAccessToken } from "../lib/auth";

import type {
  ApprovalListParams,
  ApprovalListResponse,
  ApprovalWorkflow,
  FiscalPeriodLock
} from "../types/approval";
import type { AuditLogFilters, AuditLogQuery, AuditLogResponse } from "../types/audit";
import type { FiscalRankingItem, LeagueItem, RecentAlert, RegionRiskDetail, SurplusDeficitItem, WatchlistItem } from "../types/fiscal";
import type { ChoroplethResponse } from "../types/geo";
import type { DataFreshness, SystemHealth, SystemHealthCheck } from "../types/meta";
import type { SavedView, SavedViewInput, SavedViewPage } from "../types/saved-view";
import type { MeResponse, RegionScopeDetail, RegionScopeUser } from "../types/scope";
import type { Region } from "../types/region";
import type { ReportTemplate, ReportTemplateInput } from "../types/report-template";
import type { ReportJob, ReportJobListParams, ReportRequest } from "../types/report";
import type { ReportingMatrixDetail, ReportingMatrixNote, RevenueTarget, RevenueTargetInput, RevenueTargetListParams } from "../types/analytics";
import type {
  StagedUploadRow,
  UploadConfirmationInput,
  UploadConfirmationResult,
  UploadCreated,
  UploadRecord,
  UploadRowPatch,
  UploadRowsPage,
  UploadStatus,
  UploadValidationFinding,
  ValidationSeverity,
  RegionAlias,
  RegionAliasUpdate
} from "../types/upload";

const DEFAULT_API_TIMEOUT_MS = 30_000;

export interface RequestOptions extends Omit<RequestInit, "signal"> {
  timeout?: number;
  signal?: AbortSignal | null;
}

export class ApiTimeoutError extends Error {
  readonly status: number = 408;
  readonly timeoutMs: number;

  constructor(timeoutMs: number, message?: string) {
    super(message ?? `Permintaan melebihi batas waktu ${timeoutMs / 1000} detik.`);
    this.name = "ApiTimeoutError";
    this.timeoutMs = timeoutMs;
    Object.setPrototypeOf(this, ApiTimeoutError.prototype);
  }
}

/**
 * Error returned by an API request that received a non-2xx response.
 *
 * Keeping the HTTP status and the server supplied details on the error lets
 * workflow callers distinguish a recoverable conflict (409) from a terminal
 * upload failure without parsing a stringified response body.
 */
export class ApiHttpError extends Error {
  readonly status: number;
  readonly details: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
    this.details = details;
    Object.setPrototypeOf(this, ApiHttpError.prototype);
  }
}

type ErrorPayload = Record<string, unknown>;

function errorMessage(payload: unknown, fallback: string): string {
  if (typeof payload === "string" && payload.trim() !== "") return payload;
  const source = asObject(payload);
  const nested = asObject(source.error);
  const candidates = [source.message, source.error, source.detail, nested.message];
  const message = candidates.find((candidate) => typeof candidate === "string" && candidate.trim() !== "");
  return typeof message === "string" ? message : fallback;
}

/** Convert a JSON or text response body into the typed API error used by the UI. */
function createApiHttpError(status: number, payload: unknown): ApiHttpError {
  return new ApiHttpError(status, errorMessage(payload, `Permintaan gagal (status ${status})`), asObject(payload).details ?? payload);
}

async function responseError(response: Response): Promise<ApiHttpError> {
  const text = await response.text();
  let payload: unknown = text;
  if (text.trim() !== "") {
    try {
      payload = JSON.parse(text) as ErrorPayload;
    } catch {
      // Keep the original text as the details for plain-text proxy errors.
    }
  }
  return createApiHttpError(response.status, payload);
}

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestOptions
): Promise<Response> {
  const { timeout = DEFAULT_API_TIMEOUT_MS, signal: callerSignal, ...restInit } = init ?? {};
  const headers = new Headers(restInit.headers);
  const token = getAccessToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  let isTimedOut = false;

  const onCallerAbort = () => {
    controller.abort(callerSignal?.reason);
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort(callerSignal.reason);
    } else {
      callerSignal.addEventListener("abort", onCallerAbort, { once: true });
    }
  }

  if (timeout > 0 && Number.isFinite(timeout)) {
    timeoutId = setTimeout(() => {
      isTimedOut = true;
      controller.abort(new Error(`Batas waktu ${timeout} ms terlampaui`));
    }, timeout);
  }

  try {
    return await fetch(input, {
      ...restInit,
      headers,
      signal: controller.signal
    });
  } catch (err: unknown) {
    if (isTimedOut) {
      throw new ApiTimeoutError(timeout, `Permintaan waktu habis setelah ${timeout / 1000} detik.`);
    }
    throw err;
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
    if (callerSignal) {
      callerSignal.removeEventListener("abort", onCallerAbort);
    }
  }
}

async function fetchJson<T>(input: RequestInfo | URL, init?: RequestOptions): Promise<T> {
  const response = await fetchWithTimeout(input, init);
  if (!response.ok) {
    throw await responseError(response);
  }
  return response.json() as Promise<T>;
}

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as JsonObject) : {};
}

function firstValue(source: JsonObject, keys: string[]): unknown {
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null) return source[key];
  }
  return undefined;
}

function asString(value: unknown): string | null {
  if (typeof value === "string" && value.trim() !== "") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(/\s/g, "").replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function normalizeUploadStatus(value: unknown): UploadStatus {
  const status = String(value ?? "").trim().toLowerCase();
  if (["awaiting_confirmation", "awaiting-confirmation", "review", "under_review", "staged"].includes(status)) {
    return "awaiting_confirmation";
  }
  if (["persisted", "published", "committed"].includes(status)) return "persisted";
  if (["confirmed", "approved"].includes(status)) return "confirmed";
  if (["cancelled", "canceled"].includes(status)) return "cancelled";
  if (status === "parsing") return "parsing";
  if (status === "committing") return "committing";
  if (["processing", "running"].includes(status)) return "processing";
  if (["parsed", "ready", "completed"].includes(status)) return "parsed";
  if (["failed", "error"].includes(status)) return "failed";
  return "queued";
}

function normalizeUploadCreated(payload: unknown): UploadCreated {
  const source = asObject(payload);
  const data = asObject(source.data);
  const value = Object.keys(data).length > 0 ? data : source;
  return {
    uploadId: asString(firstValue(value, ["uploadId", "upload_id", "id"])) ?? "",
    status: normalizeUploadStatus(firstValue(value, ["status", "state"])),
    hash: asString(firstValue(value, ["hash", "sha256", "sha_key"])) ?? ""
  };
}

function normalizeSeverity(value: unknown): ValidationSeverity {
  const severity = String(value ?? "error").trim().toLowerCase();
  if (severity === "warning" || severity === "warn") return "warning";
  if (severity === "info" || severity === "notice") return "info";
  return "error";
}

function normalizeFinding(value: unknown, index: number): UploadValidationFinding {
  const source = asObject(value);
  return {
    findingId: asString(firstValue(source, ["findingId", "finding_id", "id", "code"])) ?? `finding-${index + 1}`,
    code: asString(firstValue(source, ["code", "rule", "validationCode"])) ?? undefined,
    severity: normalizeSeverity(firstValue(source, ["severity", "level", "type"])),
    column: asString(firstValue(source, ["column", "field", "columnName"])),
    message: asString(firstValue(source, ["message", "detail", "reason"])) ?? "Validasi perlu ditinjau.",
    acknowledged: firstValue(source, ["acknowledged", "isAcknowledged"]) === true
  };
}

function normalizeStagedRow(value: unknown, index: number): StagedUploadRow {
  const source = asObject(value);
  const findingsValue = firstValue(source, ["findings", "validationFindings", "validation_findings", "errors", "warnings"]);
  const findings = Array.isArray(findingsValue) ? findingsValue.map(normalizeFinding) : [];
  return {
    rowId: asString(firstValue(source, ["rowId", "row_id", "id"])) ?? `row-${index + 1}`,
    rowNumber: asNumber(firstValue(source, ["rowNumber", "row_number", "row", "line"])) ?? index + 1,
    revision: asNumber(firstValue(source, ["revision", "version"])) ?? 0,
    regionId: asString(firstValue(source, ["regionId", "region_id"])),
    regionCode: asString(firstValue(source, ["regionCode", "region_code", "bpsCode", "bps_code", "kodeBps", "kode_daerah"])),
    regionName: asString(firstValue(source, ["regionName", "region_name", "name", "namaWilayah", "nama_daerah"])),
    province: asString(firstValue(source, ["province", "provinceName", "province_name", "provinsi"])),
    period: asString(firstValue(source, ["period", "reportPeriod", "report_period", "periode"])),
    grossAmount: asNumber(firstValue(source, ["grossAmount", "gross_amount", "gross", "amount", "nominal", "setoran"])),
    shareAmount: asNumber(firstValue(source, ["shareAmount", "share_amount", "share", "cut15Amount", "cut15_amount"])),
    netAmount: asNumber(firstValue(source, ["netAmount", "net_amount", "net", "neto"])),
    targetAmount: asNumber(firstValue(source, ["targetAmount", "target_amount", "target"])),
    source: asString(firstValue(source, ["source", "sourceName", "sumber"])),
    findings,
    rawValues: asObject(firstValue(source, ["rawValues", "raw_values", "raw"])),
    warningAcknowledged: firstValue(source, ["warningAcknowledged", "warning_acknowledged", "acknowledged"]) === true
  };
}

function normalizeUploadRows(payload: unknown): UploadRowsPage {
  const envelope = asObject(payload);
  const rawData = firstValue(envelope, ["data", "rows", "items"]);
  const nestedObject = asObject(rawData);
  const nestedData = nestedObject.data ?? nestedObject.rows ?? nestedObject.items;
  const dataSource: unknown[] = Array.isArray(rawData) ? rawData : Array.isArray(nestedData) ? nestedData : [];
  const rows = dataSource.map(normalizeStagedRow);
  // Staged rows have existed in two compatible envelopes during the rollout:
  // `{data, meta}` and `{data, page, pageSize, total, totalPages}`. Accept
  // both so the review UI can be deployed before/after the backend migration.
  const explicitMeta = asObject(firstValue(envelope, ["meta", "pagination"]));
  const meta = Object.keys(explicitMeta).length > 0 ? explicitMeta : envelope;
  return {
    data: rows,
    meta: {
      page: asNumber(firstValue(meta, ["page", "currentPage"])) ?? 1,
      pageSize: asNumber(firstValue(meta, ["pageSize", "page_size", "limit"])) ?? (rows.length || 25),
      total: asNumber(firstValue(meta, ["total", "totalRows", "count"])) ?? rows.length,
      totalPages: asNumber(firstValue(meta, ["totalPages", "total_pages", "pages"])) ?? 1
    }
  };
}

function normalizeReportingNote(value: unknown): ReportingMatrixNote | null {
  const source = asObject(value);
  const note = asString(firstValue(source, ["note", "text"]));
  if (!note) return null;
  return {
    note,
    updatedBy: asString(firstValue(source, ["updatedBy", "updated_by"])),
    updatedAt: asString(firstValue(source, ["updatedAt", "updated_at"]))
  };
}

function normalizeReportingDetail(payload: unknown): ReportingMatrixDetail {
  const envelope = asObject(payload);
  const candidate = asObject(firstValue(envelope, ["data", "detail"]));
  const source = Object.keys(candidate).length > 0 ? candidate : envelope;
  const findings = firstValue(source, ["validationFindings", "validation_findings", "findings"]);
  return {
    grossAmount: asNumber(firstValue(source, ["grossAmount", "gross_amount", "gross", "amount"])),
    shareAmount: asNumber(firstValue(source, ["shareAmount", "share_amount", "share", "cut15Amount"])),
    netAmount: asNumber(firstValue(source, ["netAmount", "net_amount", "net"])),
    targetAmount: asNumber(firstValue(source, ["targetAmount", "target_amount", "target"])),
    importFilename: asString(firstValue(source, ["importFilename", "import_filename", "filename"])),
    importedBy: asString(firstValue(source, ["importedBy", "imported_by", "operator", "user"])),
    importedAt: asString(firstValue(source, ["importedAt", "imported_at", "createdAt"])),
    validationFindings: Array.isArray(findings)
      ? findings.map((finding, index) => {
          const item = asObject(finding);
          return {
            findingId: asString(firstValue(item, ["findingId", "finding_id", "id"])) ?? `finding-${index + 1}`,
            severity: normalizeSeverity(firstValue(item, ["severity", "level"])),
            message: asString(firstValue(item, ["message", "detail", "reason"])) ?? "Validasi perlu ditinjau."
          };
        })
      : [],
    note: normalizeReportingNote(firstValue(source, ["note"]))
  };
}

const HEALTH_STATUSES = ["healthy", "degraded", "unhealthy"] as const;
type ComponentHealthStatus = (typeof HEALTH_STATUSES)[number];

function asHealthStatus(value: unknown): ComponentHealthStatus | null {
  return typeof value === "string" && (HEALTH_STATUSES as readonly string[]).includes(value)
    ? (value as ComponentHealthStatus)
    : null;
}

function UNKNOWN_SYSTEM_HEALTH(): SystemHealth {
  return { status: "unknown", checks: {}, timestamp: null, uptime: null };
}

function normalizeSystemHealth(value: unknown): SystemHealth {
  const source = asObject(value);
  const status = asHealthStatus(source.status);
  if (!status) return UNKNOWN_SYSTEM_HEALTH();
  const checks: Record<string, SystemHealthCheck> = {};
  for (const [name, raw] of Object.entries(asObject(source.checks))) {
    const check = asObject(raw);
    const checkStatus = asHealthStatus(check.status);
    if (!checkStatus) continue;
    const latencyMs = asNumber(check.latencyMs);
    const error = asString(check.error);
    checks[name] = {
      status: checkStatus,
      ...(latencyMs === null ? {} : { latencyMs }),
      ...(error === null ? {} : { error })
    };
  }
  return {
    status,
    checks,
    timestamp: asString(source.timestamp),
    uptime: asNumber(source.uptime)
  };
}

function postJson<T>(url: string, body: unknown, options?: RequestOptions): Promise<T> {
  const headers = new Headers(options?.headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetchJson<T>(url, { ...options, method: "POST", headers, body: JSON.stringify(body) });
}

export const apiClient = {
  getRegions(params: { level?: "province" | "regency"; parent?: string; pageSize?: number } = {}, options?: RequestOptions) {
    const url = buildUrl("/regions", params);
    return fetchJson<{ data: Region[]; meta: { page: number; pageSize: number; total: number; totalPages: number } }>(
      url,
      options
    ).then((res) => res.data);
  },
  getChoropleth(period: string, options?: RequestOptions & { publicMode?: boolean; level?: number }) {
    const { publicMode, level, ...requestOptions } = options ?? {};
    const url = buildUrl("/geo/choropleth", { period, public: publicMode ? "1" : undefined, level });
    return fetchJson<ChoroplethResponse>(url, requestOptions);
  },
  /** Months (YYYY-MM, newest first) that have payment data. */
  getPeriods(options?: RequestOptions) {
    const url = buildUrl("/geo/periods");
    return fetchJson<{ data: string[] }>(url, options).then((res) => res.data);
  },
  /** When the displayed data last changed and when the MV was last refreshed (any role). */
  getFreshness(options?: RequestOptions) {
    const url = buildUrl("/meta/freshness");
    return fetchJson<{ data: DataFreshness }>(url, options).then((res) => res.data);
  },
  /**
   * Component health from the authenticated `GET /meta/health` (viewer+), through the normal API base
   * (never `/healthz` on the SPA origin). Both 200 and 503 answer `{ data: SystemHealth }` and are
   * returned, not thrown; any other failure (network, parse, 401/403, unexpected body) is "unknown".
   */
  async getSystemHealth(options?: RequestOptions): Promise<SystemHealth> {
    const url = buildUrl("/meta/health");
    try {
      const response = await fetchWithTimeout(url, options);
      if (!response.ok && response.status !== 503) return UNKNOWN_SYSTEM_HEALTH();
      return normalizeSystemHealth(asObject(await response.json()).data);
    } catch {
      return UNKNOWN_SYSTEM_HEALTH();
    }
  },
  /** DefisitWatch watchlist for a month. The server reads `periode`, not `period`. */
  getWatchlist(period: string, options?: RequestOptions) {
    const url = buildUrl("/defisitwatch/watchlist", { periode: period });
    return fetchJson<{ data: WatchlistItem[] }>(url, options).then((res) => res.data);
  },
  /** Recorded IRF alert events, newest first (viewer+). */
  listRecentAlerts(params: { since?: string; limit?: number } = {}, options?: RequestOptions) {
    const url = buildUrl("/defisitwatch/alerts", { since: params.since, limit: params.limit });
    return fetchJson<{ data: RecentAlert[] }>(url, options).then((res) => res.data ?? []);
  },
  /** RankFin league for a month. The server reads `periode`, not `period`. */
  getLeague(period: string, options?: RequestOptions) {
    const url = buildUrl("/rankfin/league", { periode: period });
    return fetchJson<{ data: LeagueItem[] }>(url, options).then((res) => res.data);
  },
  /** FiscalView ranking. The server reads `period` here (not `periode`). */
  getFiscalRanking(params: { jenis?: string; period: string; top?: number }, options?: RequestOptions) {
    const url = buildUrl("/rank", { jenis: params.jenis ?? "pendapatan", period: params.period, top: params.top });
    return fetchJson<{ data: FiscalRankingItem[] }>(url, options).then((res) => res.data ?? []);
  },
  /** Surplus/deficit per region for a month. The server reads `periode`. */
  getSurplusDeficit(period: string, options?: RequestOptions) {
    const url = buildUrl("/surplus-defisit", { periode: period });
    return fetchJson<{ data: SurplusDeficitItem[] }>(url, options).then((res) => res.data ?? []);
  },
  /** DefisitWatch explanation for one region (viewer+). The server reads `periode`. */
  getRegionRiskDetail(regionId: string, period: string, options?: RequestOptions) {
    const url = buildUrl(`/defisitwatch/daerah/${encodeURIComponent(regionId)}/penjelasan`, { periode: period });
    return fetchJson<{ data: RegionRiskDetail }>(url, options).then((res) => res.data);
  },
  getReportingMatrixDetail(regionId: string, period: string, options?: RequestOptions) {
    const url = buildUrl(`/analytics/reporting-matrix/${encodeURIComponent(regionId)}/${encodeURIComponent(period)}`);
    return fetchJson<unknown>(url, options).then(normalizeReportingDetail);
  },
  /** Create or replace the note of one reporting-matrix cell (operator+). */
  upsertReportingNote(regionId: string, period: string, note: string, options?: RequestOptions) {
    const url = buildUrl(`/analytics/reporting-matrix/${encodeURIComponent(regionId)}/${encodeURIComponent(period)}/note`);
    const headers = new Headers(options?.headers);
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    return fetchJson<unknown>(url, { ...options, method: "PUT", headers, body: JSON.stringify({ note }) }).then(
      (payload) => normalizeReportingNote(asObject(payload).data ?? payload)
    );
  },
  /** Delete the note of one reporting-matrix cell (operator+); the server answers 204. */
  async deleteReportingNote(regionId: string, period: string, options?: RequestOptions): Promise<void> {
    const url = buildUrl(`/analytics/reporting-matrix/${encodeURIComponent(regionId)}/${encodeURIComponent(period)}/note`);
    const response = await fetchWithTimeout(url, { ...options, method: "DELETE" });
    if (!response.ok) {
      throw await responseError(response);
    }
  },
  listRegionAliases(
    params: { query?: string; regionId?: string; provinceId?: string; active?: boolean } = {},
    options?: RequestOptions
  ) {
    const { active, ...rest } = params;
    const url = buildUrl("/region-aliases", { ...rest, active: active === undefined ? undefined : String(active) });
    return fetchJson<{ data?: RegionAlias[] } | RegionAlias[]>(url, options).then((payload) => {
      if (Array.isArray(payload)) return payload;
      return payload.data ?? [];
    });
  },
  createRegionAlias(input: { alias: string; regionId: string; provinceId?: string }, options?: RequestOptions) {
    const url = buildUrl("/region-aliases");
    const headers = new Headers(options?.headers);
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    return fetchJson<{ data?: RegionAlias } | RegionAlias>(url, {
      ...options,
      method: "POST",
      headers,
      body: JSON.stringify(input)
    }).then((payload) => (asObject(payload).data ?? payload) as RegionAlias);
  },
  /** Rename, re-point or (re)activate one alias (admin). */
  updateRegionAlias(aliasId: string, input: RegionAliasUpdate, options?: RequestOptions) {
    const url = buildUrl(`/region-aliases/${encodeURIComponent(aliasId)}`);
    const headers = new Headers(options?.headers);
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    return fetchJson<{ data?: RegionAlias } | RegionAlias>(url, {
      ...options,
      method: "PATCH",
      headers,
      body: JSON.stringify(input)
    }).then((payload) => (asObject(payload).data ?? payload) as RegionAlias);
  },
  /** Soft-deactivate one alias (admin); the server answers with the updated alias. */
  deactivateRegionAlias(aliasId: string, options?: RequestOptions) {
    const url = buildUrl(`/region-aliases/${encodeURIComponent(aliasId)}`);
    return fetchJson<{ data?: RegionAlias } | RegionAlias>(url, { ...options, method: "DELETE" }).then(
      (payload) => (asObject(payload).data ?? payload) as RegionAlias
    );
  },
  async uploadFile(formData: FormData, options?: RequestOptions) {
    const url = buildUrl("/uploads");
    const payload = await fetchJson<unknown>(url, {
      ...options,
      method: "POST",
      body: formData
    });
    return normalizeUploadCreated(payload);
  },
  getUpload(uploadId: string, options?: RequestOptions) {
    const url = buildUrl(`/uploads/${encodeURIComponent(uploadId)}`);
    return fetchJson<{ data?: UploadRecord } | UploadRecord>(url, options).then((payload) => {
      const source = asObject(payload);
      const data = asObject(source.data);
      return data.uploadId ? (data as unknown as UploadRecord) : (payload as UploadRecord);
    });
  },
  getUploadRows(uploadId: string, params: { page?: number; pageSize?: number } = {}, options?: RequestOptions) {
    const url = buildUrl(`/uploads/${encodeURIComponent(uploadId)}/rows`, {
      page: params.page,
      pageSize: params.pageSize
    });
    return fetchJson<unknown>(url, options).then(normalizeUploadRows);
  },
  updateUploadRow(uploadId: string, rowId: string, patch: UploadRowPatch, options?: RequestOptions) {
    const url = buildUrl(`/uploads/${encodeURIComponent(uploadId)}/rows/${encodeURIComponent(rowId)}`);
    const headers = new Headers(options?.headers);
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    return fetchJson<unknown>(url, {
      ...options,
      method: "PATCH",
      headers,
      body: JSON.stringify(patch)
    }).then((payload) => normalizeStagedRow(asObject(payload).data ?? payload, 0));
  },
  confirmUpload(uploadId: string, input: UploadConfirmationInput = {}, options?: RequestOptions) {
    const url = buildUrl(`/uploads/${encodeURIComponent(uploadId)}/confirm`);
    const headers = new Headers(options?.headers);
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    return fetchJson<unknown>(url, {
      ...options,
      method: "POST",
      headers,
      body: JSON.stringify(input)
    }).then((payload) => {
      const source = asObject(payload);
      const data = asObject(source.data);
      const value = Object.keys(data).length > 0 ? data : source;
      return {
        uploadId: asString(firstValue(value, ["uploadId", "upload_id", "id"])) ?? uploadId,
        status: normalizeUploadStatus(firstValue(value, ["status", "state"])) || "persisted",
        persistedRows: asNumber(firstValue(value, ["persistedRows", "persisted_rows", "rows"])) ?? undefined,
        overwrittenRows: asNumber(firstValue(value, ["overwrittenRows", "overwritten_rows", "overwrites"])) ?? undefined
      } satisfies UploadConfirmationResult;
    });
  },
  cancelUpload(uploadId: string, options?: RequestOptions) {
    const url = buildUrl(`/uploads/${encodeURIComponent(uploadId)}/cancel`);
    return fetchJson<unknown>(url, { ...options, method: "POST" }).then((payload) => {
      const source = asObject(payload);
      const data = asObject(source.data);
      const value = Object.keys(data).length > 0 ? data : source;
      return {
        uploadId: asString(firstValue(value, ["uploadId", "upload_id", "id"])) ?? uploadId,
        status: normalizeUploadStatus(firstValue(value, ["status", "state"]))
      };
    });
  },
  async downloadUploadTemplate(options?: RequestOptions) {
    const url = buildUrl("/uploads/template");
    const response = await fetchWithTimeout(url, options);
    if (!response.ok) {
      throw await responseError(response);
    }
    // Re-wrap the bytes with the current realm's Blob constructor. Node 18/20
    // fetch implementations can return an undici Blob that fails
    // `instanceof Blob` in the jsdom/browser test realm.
    return new Blob([await response.arrayBuffer()], {
      type: response.headers.get("content-type") ?? "application/octet-stream"
    });
  },
  createReport(payload: ReportRequest, options?: RequestOptions) {
    const url = buildUrl("/reports/export");
    const headers = new Headers(options?.headers);
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    return fetchJson<{ data: ReportJob }>(url, {
      ...options,
      method: "POST",
      headers,
      body: JSON.stringify(payload)
    }).then((res) => res.data);
  },
  listUploads(options?: RequestOptions) {
    const url = buildUrl("/uploads");
    return fetchJson<{ data: UploadRecord[] }>(url, options).then((res) => res.data);
  },
  listReportJobs(params: ReportJobListParams = {}, options?: RequestOptions) {
    const url = buildUrl("/reports", { status: params.status, limit: params.limit });
    return fetchJson<{ data: ReportJob[] }>(url, options).then((res) => res.data);
  },
  listApprovals(params: ApprovalListParams = {}, options?: RequestOptions) {
    const url = buildUrl("/approvals", {
      status: params.status,
      period: params.period,
      page: params.page,
      pageSize: params.pageSize
    });
    return fetchJson<ApprovalListResponse>(url, options).then((res) => ({ data: res.data ?? [], total: res.total ?? 0 }));
  },
  submitApproval(uploadId: string, period?: string, options?: RequestOptions) {
    const url = buildUrl(`/approvals/uploads/${encodeURIComponent(uploadId)}/submit`);
    return postJson<{ data: ApprovalWorkflow }>(url, period ? { period } : {}, options).then((res) => res.data);
  },
  reviewApproval(workflowId: string, notes?: string, options?: RequestOptions) {
    const url = buildUrl(`/approvals/uploads/${encodeURIComponent(workflowId)}/review`);
    return postJson<{ data: ApprovalWorkflow }>(url, notes ? { notes } : {}, options).then((res) => res.data);
  },
  approveApproval(workflowId: string, options?: RequestOptions) {
    const url = buildUrl(`/approvals/uploads/${encodeURIComponent(workflowId)}/approve`);
    return postJson<{ data: ApprovalWorkflow }>(url, {}, options).then((res) => res.data);
  },
  publishApproval(workflowId: string, options?: RequestOptions) {
    const url = buildUrl(`/approvals/uploads/${encodeURIComponent(workflowId)}/publish`);
    return postJson<{ data: ApprovalWorkflow }>(url, {}, options).then((res) => res.data);
  },
  listPeriodLocks(options?: RequestOptions) {
    const url = buildUrl("/approvals/periods/locks");
    return fetchJson<{ data: FiscalPeriodLock[] }>(url, options).then((res) => res.data ?? []);
  },
  lockPeriod(period: string, reason?: string, options?: RequestOptions) {
    const url = buildUrl(`/approvals/periods/${encodeURIComponent(period)}/lock`);
    return postJson<{ data: FiscalPeriodLock }>(url, reason ? { reason } : {}, options).then((res) => res.data);
  },
  unlockPeriod(period: string, reason?: string, options?: RequestOptions) {
    const url = buildUrl(`/approvals/periods/${encodeURIComponent(period)}/unlock`);
    return postJson<{ data: { period: string; unlockedBy: string; unlockedAt: string } }>(url, reason ? { reason } : {}, options).then(
      (res) => res.data
    );
  },
  /** Revenue targets (viewer+). `provinceIds` is sent comma-separated, as the server parses it. */
  listTargets(params: RevenueTargetListParams = {}, options?: RequestOptions) {
    const url = buildUrl("/analytics/targets", {
      regionId: params.regionId,
      period: params.period,
      from: params.from,
      to: params.to,
      provinceIds: params.provinceIds?.length ? params.provinceIds.join(",") : undefined
    });
    return fetchJson<{ data: RevenueTarget[] }>(url, options).then((res) => res.data ?? []);
  },
  /** Upsert one target on (regionId, period) (operator+). A locked period answers 409. */
  registerTarget(payload: RevenueTargetInput, options?: RequestOptions) {
    const url = buildUrl("/analytics/targets");
    return postJson<{ data: RevenueTarget }>(url, payload, options).then((res) => res.data);
  },
  /** Shared report-template library (operator+ read). */
  listReportTemplates(options?: RequestOptions) {
    const url = buildUrl("/report-templates");
    return fetchJson<{ data: ReportTemplate[] }>(url, options).then((res) => res.data ?? []);
  },
  getReportTemplate(id: string, options?: RequestOptions) {
    const url = buildUrl(`/report-templates/${encodeURIComponent(id)}`);
    return fetchJson<{ data: ReportTemplate }>(url, options).then((res) => res.data);
  },
  /** Create a template (admin); the server answers 201, or 409 for a duplicate (case-insensitive) name. */
  createReportTemplate(input: ReportTemplateInput, options?: RequestOptions) {
    const url = buildUrl("/report-templates");
    return postJson<{ data: ReportTemplate }>(url, input, options).then((res) => res.data);
  },
  /** Replace a template's name, description, layout and branding (admin). */
  updateReportTemplate(id: string, input: ReportTemplateInput, options?: RequestOptions) {
    const url = buildUrl(`/report-templates/${encodeURIComponent(id)}`);
    const headers = new Headers(options?.headers);
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    return fetchJson<{ data: ReportTemplate }>(url, {
      ...options,
      method: "PUT",
      headers,
      body: JSON.stringify(input)
    }).then((res) => res.data);
  },
  /** Delete a template (admin); the server answers 204. */
  async deleteReportTemplate(id: string, options?: RequestOptions): Promise<void> {
    const url = buildUrl(`/report-templates/${encodeURIComponent(id)}`);
    const response = await fetchWithTimeout(url, { ...options, method: "DELETE" });
    if (!response.ok) {
      throw await responseError(response);
    }
  },
  /** The current user's saved views, optionally for one page (viewer+). */
  listSavedViews(page?: SavedViewPage, options?: RequestOptions) {
    const url = buildUrl("/saved-views", { page });
    return fetchJson<{ data: SavedView[] }>(url, options).then((res) => res.data ?? []);
  },
  /** Save the current filters under a name; a duplicate name for the page answers 409. */
  createSavedView(input: SavedViewInput, options?: RequestOptions) {
    const url = buildUrl("/saved-views");
    return postJson<{ data: SavedView }>(url, input, options).then((res) => res.data);
  },
  /** Delete one of the current user's views; the server answers 204. */
  async deleteSavedView(id: string, options?: RequestOptions): Promise<void> {
    const url = buildUrl(`/saved-views/${encodeURIComponent(id)}`);
    const response = await fetchWithTimeout(url, { ...options, method: "DELETE" });
    if (!response.ok) {
      throw await responseError(response);
    }
  },
  /** The caller's identity and effective region scope (any authenticated role). */
  getMe(options?: RequestOptions) {
    const url = buildUrl("/me");
    return fetchJson<{ data: MeResponse }>(url, options).then((res) => res.data);
  },
  /** Known users with their region scope (admin). */
  listRegionScopes(options?: RequestOptions) {
    const url = buildUrl("/admin/region-scopes");
    return fetchJson<{ data: RegionScopeUser[] }>(url, options).then((res) => res.data ?? []);
  },
  /** Assigned regions of one user (admin). */
  getRegionScopes(userSub: string, options?: RequestOptions) {
    const url = buildUrl(`/admin/region-scopes/${encodeURIComponent(userSub)}`);
    return fetchJson<{ data: RegionScopeDetail }>(url, options).then((res) => res.data);
  },
  /** Replace a user's scope set (admin); an empty list makes the user unscoped again. */
  replaceRegionScopes(userSub: string, regionIds: string[], options?: RequestOptions) {
    const url = buildUrl(`/admin/region-scopes/${encodeURIComponent(userSub)}`);
    const headers = new Headers(options?.headers);
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    return fetchJson<{ data: RegionScopeDetail }>(url, {
      ...options,
      method: "PUT",
      headers,
      body: JSON.stringify({ regionIds })
    }).then((res) => res.data);
  },
  listAuditLogs(params: AuditLogQuery, options?: RequestOptions) {
    const url = buildUrl("/audit-logs", { ...params });
    return fetchJson<AuditLogResponse>(url, options);
  },
  async exportAuditLogs(filters: AuditLogFilters, options?: RequestOptions) {
    const url = buildUrl("/audit-logs/export", { ...filters });
    const response = await fetchWithTimeout(url, {
      ...options,
      headers: {
        ...(options?.headers as Record<string, string> | undefined),
        Accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      }
    });
    if (!response.ok) {
      throw await responseError(response);
    }
    // Re-wrap with this realm's Blob (see downloadUploadTemplate).
    return new Blob([await response.arrayBuffer()], {
      type: response.headers.get("content-type") ?? "application/octet-stream"
    });
  }
};
