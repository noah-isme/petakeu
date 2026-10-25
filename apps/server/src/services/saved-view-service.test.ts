import { beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.fn();

vi.mock("../db/postgres", () => ({ getPgPool: () => ({ query }) }));

import { createSavedView, deleteSavedView, listSavedViews } from "./saved-view-service";

const VIEW_ID = "22222222-2222-4222-8222-222222222222";
const row = {
  id: VIEW_ID,
  page: "analytics",
  name: "Pertumbuhan H1",
  params: { from: "2025-01", to: "2025-06", rank: "growth" },
  created_at: new Date("2026-10-01T00:00:00Z"),
  updated_at: new Date("2026-10-01T00:00:00Z"),
};

beforeEach(() => {
  query.mockReset();
});

describe("listSavedViews", () => {
  it("lists only the caller's views, filtered by page", async () => {
    query.mockResolvedValue({ rows: [row] });

    const views = await listSavedViews("viewer-1", "analytics");

    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("WHERE user_sub = $1 AND page = $2");
    expect(values).toEqual(["viewer-1", "analytics", 200]);
    expect(views).toEqual([
      {
        id: VIEW_ID,
        page: "analytics",
        name: "Pertumbuhan H1",
        params: { from: "2025-01", to: "2025-06", rank: "growth" },
        createdAt: "2026-10-01T00:00:00.000Z",
        updatedAt: "2026-10-01T00:00:00.000Z",
      },
    ]);
  });

  it("lists every page when none is given", async () => {
    query.mockResolvedValue({ rows: [] });

    await listSavedViews("viewer-1");

    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).not.toContain("page = $");
    expect(values).toEqual(["viewer-1", 200]);
  });
});

describe("createSavedView", () => {
  it("inserts the view owned by the caller with JSON params", async () => {
    query.mockResolvedValue({ rows: [row] });

    const view = await createSavedView("viewer-1", { page: "analytics", name: "Pertumbuhan H1", params: row.params });

    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("INSERT INTO saved_views");
    expect(values).toEqual(["viewer-1", "analytics", "Pertumbuhan H1", JSON.stringify(row.params)]);
    expect(view.id).toBe(VIEW_ID);
  });

  it("maps a duplicate (user, page, name) to 409", async () => {
    query.mockRejectedValue(Object.assign(new Error("duplicate key"), { code: "23505" }));

    await expect(createSavedView("viewer-1", { page: "map", name: "Dup", params: {} })).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it("rethrows other database errors", async () => {
    query.mockRejectedValue(Object.assign(new Error("boom"), { code: "XX000" }));

    await expect(createSavedView("viewer-1", { page: "map", name: "x", params: {} })).rejects.toThrow("boom");
  });
});

describe("deleteSavedView", () => {
  it("deletes only when the caller owns the view", async () => {
    query.mockResolvedValue({ rowCount: 1, rows: [] });

    await deleteSavedView("viewer-1", VIEW_ID);

    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("WHERE id = $1::uuid AND user_sub = $2");
    expect(values).toEqual([VIEW_ID, "viewer-1"]);
  });

  it("answers 404 for another user's (or an unknown) view", async () => {
    query.mockResolvedValue({ rowCount: 0, rows: [] });

    await expect(deleteSavedView("viewer-2", VIEW_ID)).rejects.toMatchObject({ statusCode: 404 });
  });
});
