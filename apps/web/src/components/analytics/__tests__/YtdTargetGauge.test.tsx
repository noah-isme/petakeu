import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { YtdTargetGauge, computeYtd } from "../YtdTargetGauge";
import { renderWithProviders } from "../../../test/render";
import { createEmptyAnalyticsOverview } from "../../../types/analytics";

const hook = vi.hoisted(() => ({ useAnalytics: vi.fn() }));
vi.mock("../../../hooks/useAnalytics", () => hook);

const TREND = [
  { period: "2024-12", actual: 999, target: 999 },
  { period: "2025-01", actual: 100, target: 200 },
  { period: "2025-02", actual: 50, target: 200 },
  { period: "2025-03", actual: 50, target: 200 },
  { period: "2025-04", actual: 777, target: 777 }
];

function result(monthlyTrend: Array<{ period: string; actual: number | null; target: number | null }>) {
  return { data: { ...createEmptyAnalyticsOverview({ period: "2025-03" }), monthlyTrend }, isLoading: false, isError: false, error: null, refetch: vi.fn() };
}

describe("computeYtd", () => {
  it("sums only months of the same year up to the period", () => {
    expect(computeYtd(TREND, "2025-03")).toEqual({ actual: 200, target: 600, percentage: (200 / 600) * 100 });
  });

  it("returns a null percentage without a target", () => {
    const totals = computeYtd([{ period: "2025-01", actual: 10, target: null }], "2025-01");
    expect(totals).toEqual({ actual: 10, target: null, percentage: null });
  });
});

describe("YtdTargetGauge", () => {
  beforeEach(() => hook.useAnalytics.mockReset());

  it("queries Jan..period and shows the YTD percentage", () => {
    hook.useAnalytics.mockReturnValue(result(TREND));
    renderWithProviders(<YtdTargetGauge period="2025-03" />);
    expect(hook.useAnalytics).toHaveBeenCalledWith(
      { period: "2025-03", from: "2025-01", to: "2025-03", provinceIds: [], ranking: "total", amountBasis: "gross" },
      { enabled: true }
    );
    expect(screen.getByTestId("ytd-gauge-value")).toHaveTextContent("33,3%");
    expect(screen.getByText("Realisasi YTD")).toBeInTheDocument();
    expect(screen.getByText("Target YTD")).toBeInTheDocument();
  });

  it("says the target is unset when no target exists", () => {
    hook.useAnalytics.mockReturnValue(result([{ period: "2025-01", actual: 10, target: null }]));
    renderWithProviders(<YtdTargetGauge period="2025-03" />);
    expect(screen.getByText("Target belum ditetapkan")).toBeInTheDocument();
  });

  it("shows Data terbatas in public mode and disables the query", () => {
    hook.useAnalytics.mockReturnValue({ data: undefined, isLoading: false, isError: false, error: null, refetch: vi.fn() });
    renderWithProviders(<YtdTargetGauge period="2025-03" publicMode />);
    expect(screen.getByText("Data terbatas")).toBeInTheDocument();
    expect(hook.useAnalytics.mock.calls[0][1]).toEqual({ enabled: false });
  });
});
