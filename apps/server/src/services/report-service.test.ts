import { beforeEach, describe, expect, it, vi } from "vitest";

import { enqueueReport, getReport, listReports } from "./report-service";

const { query, queueAdd } = vi.hoisted(() => ({
  query: vi.fn(),
  queueAdd: vi.fn(),
}));

vi.mock("../db/postgres", () => ({
  getPgPool: () => ({ query }),
}));

vi.mock("../jobs/report-worker", () => ({
  reportQueue: { add: queueAdd },
}));

type Row = Record<string, unknown>;

function jobRow(overrides: Row): Row {
  return {
    id: "job-x",
    period: "2026-07",
    region_ids: ["region-1"],
    format: "pdf",
    status: "completed",
    download_url: null,
    requested_at: "2026-08-01T00:00:00.000Z",
    updated_at: "2026-08-01T00:01:00.000Z",
    expires_at: "2026-08-02T00:01:00.000Z",
    summary: null,
    period_from: null,
    period_to: null,
    province_ids: [],
    ranking_criterion: null,
    amount_basis: null,
    report_type: null,
    requested_by: null,
    error: null,
    ...overrides,
  };
}

const rows: Row[] = [
  jobRow({ id: "own-1", requested_by: "viewer-a" }),
  jobRow({ id: "other-1", requested_by: "viewer-b" }),
  jobRow({ id: "legacy-1", requested_by: null }),
  jobRow({ id: "scheduled-1", requested_by: "system:scheduler" }),
  jobRow({ id: "own-failed", requested_by: "viewer-a", status: "failed", error: "Template rusak" }),
];

/**
 * A tiny evaluator for the two query shapes report-service issues, so tests
 * assert behaviour (which rows come back) rather than SQL text alone.
 */
function installDb() {
  query.mockImplementation(async (sql: string, values: unknown[] = []) => {
    if (sql.startsWith("SELECT * FROM report_jobs WHERE id = $1")) {
      return { rows: rows.filter((row) => row.id === values[0]) };
    }
    if (sql.startsWith("SELECT * FROM report_jobs")) {
      let result = [...rows];
      let index = 0;
      if (sql.includes("requested_by = $")) {
        const sub = values[index++];
        result = result.filter((row) => row.requested_by === sub);
      }
      if (sql.includes("status = $")) {
        const status = values[index++];
        result = result.filter((row) => row.status === status);
      }
      const limit = values[index] as number;
      return { rows: result.slice(0, limit) };
    }
    if (sql.includes("INSERT INTO report_jobs")) {
      return { rows: [jobRow({ id: "new-job", status: "queued", requested_by: values[9] })] };
    }
    throw new Error(`unexpected query: ${sql}`);
  });
}

beforeEach(() => {
  query.mockReset();
  queueAdd.mockReset();
  queueAdd.mockResolvedValue(undefined);
  installDb();
});

const viewer = { sub: "viewer-a", role: "viewer" };
const admin = { sub: "admin-1", role: "admin" };

describe("report-service ownership", () => {
  it("lists only the viewer's own jobs", async () => {
    const jobs = await listReports(viewer);
    expect(jobs.map((job) => job.jobId)).toEqual(["own-1", "own-failed"]);
    expect(jobs.every((job) => job.requestedBy === "viewer-a")).toBe(true);
    expect(query.mock.calls[0]?.[1]).toEqual(["viewer-a", 100]);
  });

  it("lists every job for an admin, including legacy and scheduler rows", async () => {
    const jobs = await listReports(admin);
    expect(jobs.map((job) => job.jobId)).toEqual([
      "own-1",
      "other-1",
      "legacy-1",
      "scheduled-1",
      "own-failed",
    ]);
    expect(String(query.mock.calls[0]?.[0])).not.toContain("requested_by");
  });

  it("applies status and limit filters", async () => {
    const jobs = await listReports(viewer, { status: "failed", limit: 5 });
    expect(jobs.map((job) => job.jobId)).toEqual(["own-failed"]);
    expect(query.mock.calls[0]?.[1]).toEqual(["viewer-a", "failed", 5]);
  });

  it("caps the limit at 100", async () => {
    await listReports(admin, { limit: 5000 });
    expect(query.mock.calls[0]?.[1]).toEqual([100]);
  });

  it("hides someone else's job from a viewer (404 semantics)", async () => {
    await expect(getReport("other-1", viewer)).resolves.toBeUndefined();
    await expect(getReport("own-1", viewer)).resolves.toMatchObject({ jobId: "own-1" });
  });

  it("keeps legacy NULL and scheduler jobs admin-only", async () => {
    await expect(getReport("legacy-1", viewer)).resolves.toBeUndefined();
    await expect(getReport("scheduled-1", viewer)).resolves.toBeUndefined();
    await expect(getReport("legacy-1", admin)).resolves.toMatchObject({ jobId: "legacy-1" });
    expect((await getReport("legacy-1", admin))?.requestedBy).toBeUndefined();
    expect((await listReports(viewer)).some((job) => job.jobId === "legacy-1")).toBe(false);
  });

  it("returns errorMessage for a failed job and leaves expiresAt unchanged", async () => {
    const job = await getReport("own-failed", viewer);
    expect(job?.errorMessage).toBe("Template rusak");
    expect(job?.expiresAt).toBe("2026-08-02T00:01:00.000Z");
    const ok = await getReport("own-1", viewer);
    expect(ok?.errorMessage).toBeUndefined();
    expect(ok?.expiresAt).toBe("2026-08-02T00:01:00.000Z");
  });

  it("returns 404 semantics for an unknown job", async () => {
    await expect(getReport("missing", admin)).resolves.toBeUndefined();
  });

  it("writes the requester's sub on enqueue", async () => {
    const job = await enqueueReport(
      { period: "2026-07", regionIds: ["region-1"], format: "pdf" },
      { sub: "viewer-a" }
    );
    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("requested_by");
    expect(values[9]).toBe("viewer-a");
    expect(job.requestedBy).toBe("viewer-a");
    expect(queueAdd).toHaveBeenCalledOnce();
  });
});
