import express, { json } from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { savedViewService } from "../../services/saved-view-service";
import { errorHandler } from "../../utils/error-handler";

import { savedViewRouter } from "./saved-views";

import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type { NextFunction, Request, Response } from "express";

vi.mock("../../middleware/auth", async () => {
  const actual = await vi.importActual<typeof import("../../middleware/auth")>("../../middleware/auth");
  return {
    ...actual,
    // Tests inject the decoded identity directly; role checks stay real.
    requireAuth: (req: Request, _res: Response, next: NextFunction) => {
      const header = req.headers["x-test-user"];
      if (typeof header === "string") {
        req.user = JSON.parse(header) as Request["user"];
      }
      next();
    },
  };
});

vi.mock("../../services/saved-view-service", () => ({
  savedViewService: {
    listSavedViews: vi.fn(),
    createSavedView: vi.fn(),
    deleteSavedView: vi.fn(),
  },
}));

const VIEW_ID = "22222222-2222-4222-8222-222222222222";

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use(json());
  app.use("/api/saved-views", savedViewRouter);
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  vi.mocked(savedViewService.listSavedViews).mockReset();
  vi.mocked(savedViewService.createSavedView).mockReset();
  vi.mocked(savedViewService.deleteSavedView).mockReset();
});

function as(role: string, sub = `${role}-1`) {
  return { "x-test-user": JSON.stringify({ sub, role }), "content-type": "application/json" };
}

function post(body: unknown, role = "viewer") {
  return fetch(`${baseUrl}/api/saved-views`, { method: "POST", headers: as(role), body: JSON.stringify(body) });
}

describe("saved-views routes", () => {
  it("lists the caller's own views for a page", async () => {
    vi.mocked(savedViewService.listSavedViews).mockResolvedValue([]);

    const response = await fetch(`${baseUrl}/api/saved-views?page=analytics`, { headers: as("viewer") });

    expect(response.status).toBe(200);
    expect(savedViewService.listSavedViews).toHaveBeenCalledWith("viewer-1", "analytics");
  });

  it("rejects an unknown page filter and the public role", async () => {
    const badPage = await fetch(`${baseUrl}/api/saved-views?page=reports`, { headers: as("viewer") });
    const publicRole = await fetch(`${baseUrl}/api/saved-views`, { headers: as("public") });

    expect(badPage.status).toBe(400);
    expect(publicRole.status).toBe(403);
  });

  it("creates a view with whitelisted analytics params (201)", async () => {
    vi.mocked(savedViewService.createSavedView).mockResolvedValue({
      id: VIEW_ID,
      page: "analytics",
      name: "Pertumbuhan H1",
      params: { from: "2025-01", to: "2025-06", rank: "growth" },
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
    });

    const response = await post({ page: "analytics", name: "  Pertumbuhan H1 ", params: { from: "2025-01", to: "2025-06", rank: "growth" } });

    expect(response.status).toBe(201);
    expect(savedViewService.createSavedView).toHaveBeenCalledWith("viewer-1", {
      page: "analytics",
      name: "Pertumbuhan H1",
      params: { from: "2025-01", to: "2025-06", rank: "growth" },
    });
  });

  it("rejects params outside the per-page whitelist and over-long names", async () => {
    const cases = [
      { page: "map", name: "x", params: { rank: "growth" } },
      { page: "analytics", name: "x", params: { region: "Bandung" } },
      { page: "analytics", name: "x", params: { rank: "bogus" } },
      { page: "analytics", name: "x", params: { from: "2025-13" } },
      { page: "map", name: "a".repeat(81), params: {} },
      { page: "map", name: "   ", params: {} },
      { page: "reports", name: "x", params: {} },
    ];
    for (const body of cases) {
      const response = await post(body);
      expect(response.status, JSON.stringify(body)).toBe(400);
    }
    expect(savedViewService.createSavedView).not.toHaveBeenCalled();
  });

  it("accepts an 80-character name", async () => {
    vi.mocked(savedViewService.createSavedView).mockResolvedValue({
      id: VIEW_ID, page: "map", name: "a".repeat(80), params: {}, createdAt: "", updatedAt: "",
    });

    const response = await post({ page: "map", name: "a".repeat(80), params: { period: "2025-06", region: "Kota Bandung" } });

    expect(response.status).toBe(201);
  });

  it("deletes the caller's view (204) and answers 404 for a malformed id", async () => {
    vi.mocked(savedViewService.deleteSavedView).mockResolvedValue(undefined);

    const ok = await fetch(`${baseUrl}/api/saved-views/${VIEW_ID}`, { method: "DELETE", headers: as("viewer") });
    const malformed = await fetch(`${baseUrl}/api/saved-views/not-a-uuid`, { method: "DELETE", headers: as("viewer") });

    expect(ok.status).toBe(204);
    expect(savedViewService.deleteSavedView).toHaveBeenCalledWith("viewer-1", VIEW_ID);
    expect(malformed.status).toBe(404);
  });
});
