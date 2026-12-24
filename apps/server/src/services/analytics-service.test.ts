import { beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.fn();

vi.mock("../db/postgres", () => ({ getPgPool: () => ({ query }) }));
// Bypass Redis: always build the overview from the (mocked) database.
vi.mock("../db/redis", () => ({
  getCached: vi.fn((_key: string, loader: () => Promise<unknown>) => loader()),
  invalidateCacheByPrefix: vi.fn(),
}));

import { getOverview } from "./analytics-service";

import type { AnalyticsOverviewParams } from "../types/analytics";

const params: AnalyticsOverviewParams = {
  period: "2026-03",
  from: "2026-03",
  to: "2026-03",
  provinceIds: [],
  rankingCriterion: "total",
  amountBasis: "gross",
};

function regionalRow(overrides: Record<string, unknown>) {
  return {
    region_id: "r",
    region_name: "R",
    province_id: "p",
    province_name: "P",
    current_actual: "0",
    current_gross: "0",
    current_share: "0",
    current_net: "0",
    previous_month_actual: "0",
    previous_year_actual: "0",
    current_target: "0",
    current_reported: "0",
    range_actual: "0",
    range_target: "0",
    range_reported: "0",
    previous_range_actual: "0",
    ...overrides,
  };
}

describe("getOverview crossProvinceComparison amounts", () => {
  beforeEach(() => {
    query.mockReset();
    query.mockImplementation((sql: string) => {
      if (sql.includes("current_gross")) {
        return Promise.resolve({
          rows: [
            // Province A: two regencies, share is 10% (not 15%) of gross.
            regionalRow({
              region_id: "a1", region_name: "Kab A1", province_id: "pa", province_name: "Prov A",
              current_actual: "1000", current_gross: "1000", current_share: "100", current_net: "900", current_reported: "1",
            }),
            regionalRow({
              region_id: "a2", region_name: "Kab A2", province_id: "pa", province_name: "Prov A",
              current_actual: "500", current_gross: "500", current_share: "50", current_net: "450", current_reported: "1",
            }),
            // Province B: standard 15%.
            regionalRow({
              region_id: "b1", region_name: "Kab B1", province_id: "pb", province_name: "Prov B",
              current_actual: "200", current_gross: "200", current_share: "30", current_net: "170", current_reported: "1",
            }),
          ],
        });
      }
      return Promise.resolve({ rows: [] });
    });
  });

  it("returns server-computed grossAmount, shareAmount and netAmount per province", async () => {
    const overview = await getOverview(params);
    const provA = overview.crossProvinceComparison.find((row) => row.provinceId === "pa");
    const provB = overview.crossProvinceComparison.find((row) => row.provinceId === "pb");

    expect(provA).toMatchObject({ grossAmount: 1500, shareAmount: 150, netAmount: 1350, actual: 1500 });
    // A browser-side `actual * 0.15` would give 225 — the stored share must win.
    expect(provA?.shareAmount).not.toBe(1500 * 0.15);
    expect(provB).toMatchObject({ grossAmount: 200, shareAmount: 30, netAmount: 170 });
  });

  it("computes the three amounts with the stored payment financials, independent of amountBasis", async () => {
    await getOverview({ ...params, amountBasis: "net" });
    const regionalSql = query.mock.calls.map(([sql]) => String(sql)).find((sql) => sql.includes("current_gross"));

    expect(regionalSql).toBeDefined();
    expect(regionalSql).toContain("SUM(COALESCE(f.gross_amount, m.amount)) FILTER (WHERE m.period = $1::date) AS current_gross");
    expect(regionalSql).toContain("SUM(COALESCE(f.share_amount, m.cut_amount)) FILTER (WHERE m.period = $1::date) AS current_share");
    expect(regionalSql).toContain("SUM(COALESCE(f.net_amount, m.net_amount)) FILTER (WHERE m.period = $1::date) AS current_net");
  });
});

describe("getOverview kpis reporting counts", () => {
  beforeEach(() => {
    query.mockReset();
    query.mockImplementation((sql: string) => {
      if (sql.includes("current_gross")) {
        return Promise.resolve({
          rows: [
            regionalRow({ region_id: "r1", current_actual: "100", current_gross: "100", current_reported: "2" }),
            regionalRow({ region_id: "r2", current_actual: "50", current_gross: "50", current_reported: "1" }),
            regionalRow({ region_id: "r3", current_reported: "0" }),
            regionalRow({ region_id: "r4", current_reported: "0" }),
          ],
        });
      }
      return Promise.resolve({ rows: [] });
    });
  });

  it("exposes reportingExpected and reportingSubmitted next to reportingCoverage", async () => {
    const overview = await getOverview(params);

    expect(overview.kpis.reportingExpected).toBe(4);
    expect(overview.kpis.reportingSubmitted).toBe(2);
    expect(overview.kpis.reportingCoverage).toBe(50);
  });

  it("reports zero counts when no regency is in scope", async () => {
    query.mockImplementation(() => Promise.resolve({ rows: [] }));

    const overview = await getOverview(params);

    expect(overview.kpis.reportingExpected).toBe(0);
    expect(overview.kpis.reportingSubmitted).toBe(0);
  });
});
