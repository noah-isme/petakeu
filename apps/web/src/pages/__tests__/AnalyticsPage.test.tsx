import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AnalyticsPage } from "../AnalyticsPage";
import { renderWithProviders } from "../../test/render";
import { __resetFocusTrapStackForTests } from "../../hooks/useFocusTrap";
import { createEmptyAnalyticsOverview } from "../../types/analytics";

import type { AnalyticsOverview } from "../../types/analytics";

const analyticsState = vi.hoisted(() => ({ result: {} as Record<string, unknown> }));

vi.mock("../../hooks/useAnalytics", () => ({ useAnalytics: () => analyticsState.result }));
vi.mock("../../hooks/useRegions", () => ({ useRegions: () => ({ data: [] }) }));
vi.mock("../../lib/auth", () => ({ useAdminAccess: () => ({ role: "viewer" }) }));
vi.mock("../../components/dashboard/SavedViewsMenu", () => ({ SavedViewsMenu: () => null }));
vi.mock("../../api/client", () => ({
  apiClient: { getReportingMatrixDetail: vi.fn().mockResolvedValue({ note: null }) }
}));
vi.mock("../../components/analytics/YtdTargetGauge", () => ({ YtdTargetGauge: () => <div data-testid="ytd-gauge" /> }));

function overview(): AnalyticsOverview {
  return {
    ...createEmptyAnalyticsOverview({ period: "2025-08" }),
    monthlyTrend: [{ period: "2025-08", actual: 100, target: 200 }],
    reportingMatrix: {
      periods: ["2025-08"],
      regions: [
        {
          regionId: "r1",
          regionName: "Kota Contoh",
          provinceName: null,
          cells: [
            {
              period: "2025-08",
              status: "Reporting",
              submittedAt: null,
              actual: null,
              detail: {
                grossAmount: 1000,
                shareAmount: 150,
                netAmount: 850,
                targetAmount: 2000,
                importFilename: "a.xlsx",
                importedBy: "op",
                importedAt: null,
                validationFindings: [],
                note: null
              }
            }
          ]
        }
      ]
    }
  };
}

function ready(data: AnalyticsOverview) {
  analyticsState.result = { data, isLoading: false, isError: false, isFetching: false, error: null, refetch: vi.fn() };
}

describe("AnalyticsPage", () => {
  beforeEach(() => {
    __resetFocusTrapStackForTests();
    ready(overview());
  });

  it("shows QueryState loading and error instead of ad-hoc markup", () => {
    analyticsState.result = { data: undefined, isLoading: true, isError: false, isFetching: true, error: null, refetch: vi.fn() };
    const { unmount } = renderWithProviders(<AnalyticsPage period="2025-08" />);
    expect(screen.getByText("Memuat analitik…")).toHaveAttribute("aria-busy", "true");
    unmount();

    analyticsState.result = { data: undefined, isLoading: false, isError: true, isFetching: false, error: new Error("boom"), refetch: vi.fn() };
    renderWithProviders(<AnalyticsPage period="2025-08" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Data analitik belum dapat dimuat");
  });

  describe("reporting detail drawer", () => {
    function openDrawer() {
      renderWithProviders(<AnalyticsPage period="2025-08" />);
      const trigger = screen.getByRole("button", { name: /Lihat detail Kota Contoh/ });
      trigger.focus();
      fireEvent.click(trigger);
      return trigger;
    }

    it("is a labelled modal dialog and focuses the close button", () => {
      openDrawer();
      const dialog = screen.getByRole("dialog", { name: "Detail pelaporan" });
      expect(dialog).toHaveAttribute("aria-modal", "true");
      expect(screen.getByRole("button", { name: "Tutup detail pelaporan" })).toHaveFocus();
    });

    it("closes on Escape and returns focus to the matrix cell", () => {
      const trigger = openDrawer();
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();
    });

    it("keeps Tab inside the dialog", () => {
      openDrawer();
      const dialog = screen.getByRole("dialog", { name: "Detail pelaporan" });
      const close = screen.getByRole("button", { name: "Tutup detail pelaporan" });
      close.focus();
      fireEvent.keyDown(document, { key: "Tab" });
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
      fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    });
  });
});
