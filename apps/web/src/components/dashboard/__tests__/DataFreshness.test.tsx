import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useAnalytics } from "../../../hooks/useAnalytics";
import { COVERAGE_WARN_THRESHOLD, DataFreshness, coverageBadgeFor } from "../DataFreshness";

import type { UserRole } from "../../../lib/auth";

const config = vi.hoisted(() => ({ appConfig: { publicMode: false, scenario: "normal" } }));
vi.mock("../../../config/app", () => config);
vi.mock("../../../hooks/useFreshness", () => ({
  useFreshness: () => ({ data: { dataAsOf: "2026-10-31T08:00:00.000Z", mvRefreshedAt: null, lastUploadId: null } })
}));
vi.mock("../../../hooks/useAnalytics", () => ({ useAnalytics: vi.fn() }));

const mockedAnalytics = vi.mocked(useAnalytics);

interface Kpis {
  activeReportingCoverage: number | null;
  reportingExpected: number | null | undefined;
  reportingSubmitted: number | null;
}

function setAnalytics(kpis: Kpis | undefined, state: { isSuccess?: boolean; isPlaceholderData?: boolean } = {}) {
  mockedAnalytics.mockReturnValue({
    data: kpis ? { kpis } : undefined,
    isSuccess: state.isSuccess ?? kpis !== undefined,
    isPlaceholderData: state.isPlaceholderData ?? false
  } as unknown as ReturnType<typeof useAnalytics>);
}

function renderFreshness(role: UserRole | null = "viewer", period: string | undefined = "2026-10") {
  return render(<DataFreshness period={period} role={role} />);
}

const badge = () => screen.queryByTestId("coverage-badge");

describe("DataFreshness coverage badge", () => {
  beforeEach(() => {
    config.appConfig.publicMode = false;
    mockedAnalytics.mockReset();
  });

  it("keeps the Data per timestamp", () => {
    setAnalytics(undefined);
    renderFreshness();
    expect(screen.getByTestId("data-freshness")).toHaveTextContent(/^Data per /);
  });

  it("queries the same overview params as MapPage/ReportsPage", () => {
    setAnalytics(undefined);
    renderFreshness();
    expect(mockedAnalytics).toHaveBeenLastCalledWith(
      { period: "2026-10", from: "2026-10", to: "2026-10", provinceIds: [], ranking: "total", amountBasis: "gross" },
      { enabled: true }
    );
  });

  it("shows no badge at or above the threshold", () => {
    expect(COVERAGE_WARN_THRESHOLD).toBe(80);
    setAnalytics({ activeReportingCoverage: 80, reportingExpected: 10, reportingSubmitted: 8 });
    renderFreshness();
    expect(badge()).toBeNull();
  });

  it("shows an amber badge at 50 % with the submitted/expected title", () => {
    setAnalytics({ activeReportingCoverage: 50, reportingExpected: 10, reportingSubmitted: 5 });
    renderFreshness();
    const el = screen.getByRole("status");
    expect(el).toHaveTextContent("Data belum lengkap (50%)");
    expect(el).toHaveAttribute("data-kind", "incomplete");
    expect(el).toHaveAttribute("title", "5/10 kab/kota sudah melapor");
  });

  it("shows a neutral Belum ada data badge when nothing was submitted", () => {
    setAnalytics({ activeReportingCoverage: 0, reportingExpected: 10, reportingSubmitted: 0 });
    renderFreshness();
    const el = screen.getByRole("status");
    expect(el).toHaveTextContent("Belum ada data");
    expect(el).toHaveAttribute("data-kind", "empty");
    expect(el).not.toHaveTextContent("%");
  });

  it.each([0, null, undefined])("shows no badge when expected is %s", (expected) => {
    setAnalytics({ activeReportingCoverage: 50, reportingExpected: expected, reportingSubmitted: 5 });
    renderFreshness();
    expect(badge()).toBeNull();
  });

  it("does not fetch or show a badge in public mode", () => {
    config.appConfig.publicMode = true;
    setAnalytics({ activeReportingCoverage: 50, reportingExpected: 10, reportingSubmitted: 5 });
    renderFreshness("admin");
    expect(mockedAnalytics).toHaveBeenLastCalledWith(expect.anything(), { enabled: false });
    expect(badge()).toBeNull();
  });

  it("fetches for viewer but not for the public role", () => {
    setAnalytics({ activeReportingCoverage: 50, reportingExpected: 10, reportingSubmitted: 5 });
    const { unmount } = renderFreshness("viewer");
    expect(mockedAnalytics).toHaveBeenLastCalledWith(expect.anything(), { enabled: true });
    expect(badge()).not.toBeNull();
    unmount();

    renderFreshness("public");
    expect(mockedAnalytics).toHaveBeenLastCalledWith(expect.anything(), { enabled: false });
    expect(badge()).toBeNull();
  });

  it("shows no badge while loading", () => {
    setAnalytics(undefined, { isSuccess: false });
    renderFreshness();
    expect(badge()).toBeNull();
  });

  it("never shows a previous period's coverage (isPlaceholderData)", () => {
    setAnalytics(
      { activeReportingCoverage: 50, reportingExpected: 10, reportingSubmitted: 5 },
      { isSuccess: true, isPlaceholderData: true }
    );
    renderFreshness();
    expect(badge()).toBeNull();
  });

  it("does not fetch before a period is known", () => {
    setAnalytics(undefined);
    render(<DataFreshness period={undefined} role="viewer" />);
    expect(mockedAnalytics).toHaveBeenLastCalledWith(expect.anything(), { enabled: false });
  });
});

describe("coverageBadgeFor", () => {
  it("floors values just under the threshold", () => {
    expect(coverageBadgeFor({ activeReportingCoverage: 79.9, reportingExpected: 1000, reportingSubmitted: 799 })?.label).toBe(
      "Data belum lengkap (79%)"
    );
  });

  it("derives coverage from the counts when the percentage is missing", () => {
    expect(coverageBadgeFor({ activeReportingCoverage: null, reportingExpected: 4, reportingSubmitted: 1 })?.label).toBe(
      "Data belum lengkap (25%)"
    );
  });

  it("returns null without kpis", () => {
    expect(coverageBadgeFor(undefined)).toBeNull();
  });
});
