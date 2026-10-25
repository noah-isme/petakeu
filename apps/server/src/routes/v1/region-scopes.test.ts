import express, { json } from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { scopeService } from "../../services/scope-service";
import { errorHandler } from "../../utils/error-handler";

import { meRouter } from "./me";
import { regionScopeRouter } from "./region-scopes";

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

vi.mock("../../services/scope-service", async () => {
  const actual = await vi.importActual<typeof import("../../services/scope-service")>("../../services/scope-service");
  return {
    ...actual,
    scopeService: {
      ...actual.scopeService,
      getUserScope: vi.fn(),
      scopeTopRegions: vi.fn(),
      listRegionScopes: vi.fn(),
      getRegionScopes: vi.fn(),
      replaceRegionScopes: vi.fn(),
    },
  };
});

const JATIM = "00000000-0000-4000-8000-000000000035";

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use(json());
  app.use("/api/me", meRouter);
  app.use("/api/admin/region-scopes", regionScopeRouter);
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  vi.mocked(scopeService.getUserScope).mockReset();
  vi.mocked(scopeService.scopeTopRegions).mockReset();
  vi.mocked(scopeService.listRegionScopes).mockReset();
  vi.mocked(scopeService.getRegionScopes).mockReset();
  vi.mocked(scopeService.replaceRegionScopes).mockReset();
});

function headers(user: Record<string, unknown>) {
  return { "x-test-user": JSON.stringify(user), "content-type": "application/json" };
}

const admin = { sub: "admin-1", role: "admin" };
const operator = { sub: "op-jatim", role: "operator" };

describe("GET /api/me", () => {
  it("returns sub, role and the effective scope for any authenticated role", async () => {
    vi.mocked(scopeService.getUserScope).mockResolvedValue({ unrestricted: false, regionIds: [JATIM] });
    vi.mocked(scopeService.scopeTopRegions).mockResolvedValue([{ regionId: JATIM, name: "Jawa Timur", level: 1 }]);

    const response = await fetch(`${baseUrl}/api/me`, { headers: headers({ ...operator, regionIds: [JATIM] }) });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      data: {
        sub: "op-jatim",
        role: "operator",
        scope: { unrestricted: false, regionIds: [JATIM], regions: [{ regionId: JATIM, name: "Jawa Timur", level: 1 }] },
      },
    });
    expect(scopeService.getUserScope).toHaveBeenCalledWith({ id: "op-jatim", role: "operator", regionIds: [JATIM] });
  });

  it("answers 401 without an identity", async () => {
    const response = await fetch(`${baseUrl}/api/me`);
    expect(response.status).toBe(401);
  });
});

describe("/api/admin/region-scopes", () => {
  it("is admin-only (operator and viewer get 403)", async () => {
    for (const user of [operator, { sub: "v", role: "viewer" }]) {
      expect((await fetch(`${baseUrl}/api/admin/region-scopes`, { headers: headers(user) })).status).toBe(403);
      const put = await fetch(`${baseUrl}/api/admin/region-scopes/op-jatim`, {
        method: "PUT",
        headers: headers(user),
        body: JSON.stringify({ regionIds: [] }),
      });
      expect(put.status).toBe(403);
    }
    expect(scopeService.replaceRegionScopes).not.toHaveBeenCalled();
  });

  it("lists users with scoped flags for an admin", async () => {
    const item = { userSub: "op-jatim", scoped: true, lastSeenAt: null, regions: [{ regionId: JATIM, name: "Jawa Timur", level: 1 }] };
    vi.mocked(scopeService.listRegionScopes).mockResolvedValue([item]);
    const response = await fetch(`${baseUrl}/api/admin/region-scopes`, { headers: headers(admin) });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: [item] });
  });

  it("GET /:userSub returns the assigned regions", async () => {
    vi.mocked(scopeService.getRegionScopes).mockResolvedValue({ userSub: "op-jatim", regions: [] });
    const response = await fetch(`${baseUrl}/api/admin/region-scopes/op-jatim`, { headers: headers(admin) });
    expect(await response.json()).toEqual({ data: { userSub: "op-jatim", regions: [] } });
    expect(scopeService.getRegionScopes).toHaveBeenCalledWith("op-jatim");
  });

  it("PUT replaces the set with the admin as actor and an audit context", async () => {
    vi.mocked(scopeService.replaceRegionScopes).mockResolvedValue({ userSub: "op-jatim", regions: [] });
    const response = await fetch(`${baseUrl}/api/admin/region-scopes/op-jatim`, {
      method: "PUT",
      headers: headers(admin),
      body: JSON.stringify({ regionIds: [JATIM] }),
    });
    expect(response.status).toBe(200);
    expect(scopeService.replaceRegionScopes).toHaveBeenCalledWith(
      "op-jatim",
      [JATIM],
      "admin-1",
      expect.objectContaining({ method: "PUT", endpoint: "/api/admin/region-scopes/op-jatim" })
    );
  });

  it("PUT validates the body: UUIDs only, at most 200, no extra keys", async () => {
    const bodies = [
      { regionIds: ["3578"] },
      { regionIds: Array.from({ length: 201 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`) },
      { regionIds: [], extra: true },
      {},
    ];
    for (const body of bodies) {
      const response = await fetch(`${baseUrl}/api/admin/region-scopes/op-jatim`, {
        method: "PUT",
        headers: headers(admin),
        body: JSON.stringify(body),
      });
      expect(response.status).toBe(400);
    }
    expect(scopeService.replaceRegionScopes).not.toHaveBeenCalled();
  });
});
