import { describe, expect, it } from "vitest";

import { selectUnseenRedAlerts } from "../AlertBanner";

import type { RecentAlert } from "../../../types/fiscal";

function alert(id: string, regionId: string, category: RecentAlert["category"], createdAt: string): RecentAlert {
  return { id, regionId, regionName: `Wilayah ${regionId}`, period: "2026-08", category, irf: 60, reasons: [], createdAt };
}

describe("selectUnseenRedAlerts", () => {
  const alerts = [
    alert("a1", "r1", "red", "2026-09-02T00:00:00.000Z"),
    alert("a2", "r2", "orange", "2026-09-03T00:00:00.000Z"),
    alert("a3", "r3", "red", "2026-09-01T00:00:00.000Z"),
    alert("a4", "r1", "red", "2026-08-01T00:00:00.000Z")
  ];

  it("keeps only red alerts, newest first, one per region", () => {
    expect(selectUnseenRedAlerts(alerts, null).map((item) => item.id)).toEqual(["a1", "a3"]);
  });

  it("hides alerts at or before the stored seen_at", () => {
    expect(selectUnseenRedAlerts(alerts, "2026-09-01T00:00:00.000Z").map((item) => item.id)).toEqual(["a1"]);
    expect(selectUnseenRedAlerts(alerts, "2026-09-02T00:00:00.000Z")).toEqual([]);
  });

  it("treats a missing or garbage seen_at as never seen", () => {
    expect(selectUnseenRedAlerts(alerts, "bukan-tanggal")).toHaveLength(2);
    expect(selectUnseenRedAlerts(undefined, null)).toEqual([]);
  });
});
