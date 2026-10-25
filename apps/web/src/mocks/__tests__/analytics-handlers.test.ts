import { beforeEach, describe, expect, it } from "vitest";
import { getResponse } from "msw";

import { handlers } from "../handlers";
import { resetTargetsStore } from "../data/analytics";
import { getPaymentsByPeriod, getScenarioDataset } from "../data/scenarios";
import { normalizeAnalyticsOverview } from "../../hooks/useAnalytics";

const ORIGIN = window.location.origin;
const PERIOD = "2025-08";

async function call(path: string, init?: RequestInit) {
  const response = await getResponse(handlers, new Request(`${ORIGIN}${path}`, init));
  if (!response) throw new Error(`No MSW handler for ${path}`);
  return response;
}

interface ChoroplethBody {
  features: Array<{ properties: { regionId: string; value?: number } }>;
}

interface OverviewBody {
  data: {
    kpis: { nationalTotal: number };
    targetVsActual: { regions: Array<{ regionId: string; actual: number; target: number }> };
    crossProvinceComparison: Array<{ provinceId: string; grossAmount: number; shareAmount: number; netAmount: number }>;
    yoyComparison: { previousTotal: number; growthPercentage: number };
  };
}

describe("MSW analytics handlers", () => {
  beforeEach(() => {
    resetTargetsStore();
  });

  it.each(["/api/analytics/overview", "/api/v1/analytics/overview"])("serves %s", async (path) => {
    const response = await call(`${path}?period=${PERIOD}&from=${PERIOD}&to=${PERIOD}`);
    expect(response.status).toBe(200);
  });

  it("overview totals agree with the choropleth for the same period", async () => {
    const overview = (await (await call(`/api/analytics/overview?period=${PERIOD}&from=${PERIOD}&to=${PERIOD}&amountBasis=gross`)).json()) as OverviewBody;
    const choropleth = (await (await call(`/api/geo/choropleth?period=${PERIOD}`)).json()) as ChoroplethBody;

    // Both are derived from the same scenario payments.
    const paymentTotal = getPaymentsByPeriod(getScenarioDataset("normal"), PERIOD).reduce((sum, record) => sum + record.amount, 0);
    expect(overview.data.kpis.nationalTotal).toBe(paymentTotal);

    // Every mapped region carries exactly the overview's actual for that region.
    const actualByRegion = new Map(overview.data.targetVsActual.regions.map((row) => [row.regionId, row.actual]));
    expect(choropleth.features.length).toBeGreaterThan(0);
    for (const feature of choropleth.features) {
      expect(feature.properties.value).toBe(actualByRegion.get(feature.properties.regionId));
    }
  });

  it("returns a prior-year baseline, targets and per-province amounts the UI needs", async () => {
    const response = await call(`/api/v1/analytics/overview?period=${PERIOD}&from=${PERIOD}&to=${PERIOD}`);
    const body = (await response.json()) as OverviewBody;

    expect(body.data.yoyComparison.previousTotal).toBeGreaterThan(0);
    expect(body.data.targetVsActual.regions.some((row) => row.target > 0)).toBe(true);
    for (const province of body.data.crossProvinceComparison) {
      expect(province.shareAmount + province.netAmount).toBeCloseTo(province.grossAmount);
    }

    const normalized = normalizeAnalyticsOverview(body);
    expect(normalized.yoyComparison[0]?.previousActual).toBeGreaterThan(0);
    expect(normalized.provinceComparison.length).toBeGreaterThan(0);
    expect(normalized.provinceComparison[0]?.grossAmount).not.toBeNull();
  });

  it("filters the overview by provinceIds", async () => {
    const body = (await (await call(`/api/analytics/overview?period=${PERIOD}&provinceIds=prov-35`)).json()) as OverviewBody;
    expect(body.data.crossProvinceComparison.map((row) => row.provinceId)).toEqual(["prov-35"]);
  });

  it.each(["/api/analytics/rankings", "/api/v1/analytics/rankings"])("serves %s ordered by rank", async (path) => {
    const body = (await (await call(`${path}?from=${PERIOD}&to=${PERIOD}&limit=3`)).json()) as {
      data: { rankings: Array<{ rank: number; actual: number }> };
    };
    expect(body.data.rankings.map((row) => row.rank)).toEqual([1, 2, 3]);
    expect(body.data.rankings[0].actual).toBeGreaterThanOrEqual(body.data.rankings[1].actual);
  });

  it("upserts targets via POST and lists them via GET", async () => {
    const seeded = (await (await call(`/api/analytics/targets?regionId=city-bandung&period=${PERIOD}`)).json()) as {
      data: Array<{ target: number }>;
    };
    expect(seeded.data).toHaveLength(1);

    const created = await call("/api/v1/analytics/targets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regionId: "city-bandung", period: PERIOD, target: 123_000_000 })
    });
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { data: { regionId: string; period: string; target: number; id: string } };
    expect(createdBody.data).toMatchObject({ regionId: "city-bandung", period: PERIOD, target: 123_000_000 });

    const listed = (await (await call(`/api/analytics/targets?regionId=city-bandung&period=${PERIOD}`)).json()) as {
      data: Array<{ id: string; target: number }>;
    };
    expect(listed.data).toEqual([expect.objectContaining({ id: createdBody.data.id, target: 123_000_000 })]);

    const invalid = await call("/api/analytics/targets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regionId: "city-bandung", period: "2025-13", target: -1 })
    });
    expect(invalid.status).toBe(400);
  });

  it("a saved target shows up in the overview's targetVsActual (Targets page -> /analytics)", async () => {
    const created = await call("/api/analytics/targets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regionId: "city-bandung", period: PERIOD, target: 456_000_000 })
    });
    expect(created.status).toBe(201);

    const body = (await (await call(`/api/analytics/overview?period=${PERIOD}&from=${PERIOD}&to=${PERIOD}`)).json()) as OverviewBody;
    const row = body.data.targetVsActual.regions.find((item) => item.regionId === "city-bandung");
    expect(row?.target).toBe(456_000_000);
  });

  it("rejects a target for a locked period with the Indonesian 409, and a viewer with 403", async () => {
    const lockPeriod = "2025-07";
    const locked = await call(`/api/approvals/periods/${lockPeriod}/lock`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    expect(locked.status).toBe(200);
    try {
      const response = await call("/api/v1/analytics/targets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regionId: "city-bandung", period: lockPeriod, target: 1 })
      });
      expect(response.status).toBe(409);
      const payload = (await response.json()) as { error: string; details: { lockedPeriods: string[] } };
      expect(payload.error).toMatch(/^Periode 2025-07 telah dikunci oleh admin/);
      expect(payload.details.lockedPeriods).toEqual([lockPeriod]);
    } finally {
      await call(`/api/approvals/periods/${lockPeriod}/unlock`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    }

    const viewerToken = `x.${btoa(JSON.stringify({ sub: "viewer-1", role: "viewer" }))}.y`;
    const forbidden = await call("/api/analytics/targets", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${viewerToken}` },
      body: JSON.stringify({ regionId: "city-bandung", period: PERIOD, target: 1 })
    });
    expect(forbidden.status).toBe(403);
  });

  it.each(["/api/defisitwatch/alerts", "/api/v1/defisitwatch/alerts"])("serves %s to viewers with the seeded red alert", async (path) => {
    const viewerToken = `x.${btoa(JSON.stringify({ sub: "viewer-1", role: "viewer" }))}.y`;
    const response = await call(`${path}?limit=50`, { headers: { Authorization: `Bearer ${viewerToken}` } });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: Array<{ category: string; regionName: string; createdAt: string }> };
    expect(body.data.some((item) => item.category === "red")).toBe(true);
    expect(body.data[0]?.createdAt.slice(0, 10)).toBe(new Date().toISOString().slice(0, 10));

    const publicToken = `x.${btoa(JSON.stringify({ sub: "anon", role: "public" }))}.y`;
    const denied = await call(path, { headers: { Authorization: `Bearer ${publicToken}` } });
    expect(denied.status).toBe(403);
  });
});
