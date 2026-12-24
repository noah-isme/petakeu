import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../../api/client";
import { renderWithProviders } from "../../test/render";
import { ReportsPage } from "../ReportsPage";

import type { ReportJob } from "../../types/report";

vi.mock("../../api/client", () => ({
  apiClient: {
    listReportJobs: vi.fn(),
    createReport: vi.fn()
  }
}));

vi.mock("../../hooks/useRegions", () => ({
  useRegions: () => ({
    data: [
      { id: "11", name: "Aceh" },
      { id: "12", name: "Sumatera Utara" }
    ]
  })
}));

vi.mock("../../hooks/useChoropleth", () => ({
  useChoropleth: () => ({
    isPlaceholderData: false,
    isError: false,
    data: {
      features: [
        { properties: { value: 1_000_000_000, normalizedValue: 150_000_000 } },
        { properties: { value: 500_000_000, normalizedValue: 75_000_000 } }
      ]
    }
  })
}));

vi.mock("../../hooks/useAnalytics", () => ({
  useAnalytics: () => ({
    isPlaceholderData: false,
    isError: false,
    refetch: vi.fn(),
    data: {
      provinceComparison: [
        { provinceId: "11", provinceName: "Aceh", grossAmount: 2_000_000_000, shareAmount: 300_000_000, netAmount: 1_700_000_000 },
        { provinceId: "12", provinceName: "Sumatera Utara", grossAmount: 1_000_000_000, shareAmount: 150_000_000, netAmount: 850_000_000 }
      ]
    }
  })
}));

const listReportJobs = vi.mocked(apiClient.listReportJobs);
const createReport = vi.mocked(apiClient.createReport);

function makeJob(id: number, status: ReportJob["status"]): ReportJob {
  return {
    jobId: `job-${id}`,
    period: "2026-07",
    regionIds: ["11"],
    format: "pdf",
    status,
    downloadUrl: null,
    requestedAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z"
  };
}

function renderPage(isPublic = false) {
  return renderWithProviders(<ReportsPage period="2026-07" isPublic={isPublic} />, { initialEntries: ["/reports"] });
}

describe("ReportsPage", () => {
  beforeEach(() => {
    listReportJobs.mockReset();
    createReport.mockReset();
    listReportJobs.mockResolvedValue([makeJob(1, "completed"), makeJob(2, "failed")]);
  });

  it("explains the disabled submit button per state", async () => {
    let resolveCreate: (job: ReportJob) => void = () => undefined;
    createReport.mockReturnValue(new Promise<ReportJob>((resolve) => (resolveCreate = resolve)));
    renderPage();

    const submit = screen.getByRole("button", { name: "Buat laporan" });
    expect(submit).toBeDisabled();
    expect(screen.getByText("Pilih minimal satu provinsi")).toHaveAttribute("id", "report-submit-hint");
    expect(submit).toHaveAttribute("aria-describedby", "report-submit-hint");

    fireEvent.click(screen.getByRole("option", { name: "Aceh" }));
    expect(submit).toBeEnabled();
    expect(screen.queryByText("Pilih minimal satu provinsi")).not.toBeInTheDocument();
    expect(submit).not.toHaveAttribute("aria-describedby");

    fireEvent.click(submit);
    await waitFor(() => expect(screen.getByText("Laporan sedang dibuat…")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Menyiapkan…" })).toBeDisabled();
    expect(createReport).toHaveBeenCalledWith(expect.objectContaining({ regionIds: ["11"], provinceIds: ["11"] }));
    resolveCreate(makeJob(3, "queued"));
    await waitFor(() => expect(screen.queryByText("Laporan sedang dibuat…")).not.toBeInTheDocument());
  });

  it("fetches the job list once and filters it without refetching", async () => {
    renderPage();
    await waitFor(() => expect(screen.getAllByTestId("report-job-row")).toHaveLength(2));
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "failed" } });
    expect(screen.getAllByTestId("report-job-row")).toHaveLength(1);
    expect(listReportJobs).toHaveBeenCalledTimes(1);
    expect(listReportJobs).toHaveBeenCalledWith();
  });

  it("renders rupiah cells with the full value in title and a total row", () => {
    renderPage();
    const provinceTable = screen.getByLabelText("Tabel rincian realisasi per provinsi").querySelector("table")!;
    const acehRow = within(provinceTable).getByRole("row", { name: /Aceh/ });
    const titled = Array.from(acehRow.querySelectorAll("[title]")).map((node) => node.getAttribute("title"));
    expect(titled).toHaveLength(3);
    expect(titled[0]).toContain("2.000.000.000");
    const total = screen.getByTestId("province-total-row");
    const totalTitles = Array.from(total.querySelectorAll("[title]")).map((node) => node.getAttribute("title"));
    expect(totalTitles[0]).toContain("3.000.000.000");
    expect(totalTitles[1]).toContain("450.000.000");
    expect(totalTitles[2]).toContain("2.550.000.000");
  });

  it("uses Rupiah for the metric cards and shows the divergence note", () => {
    renderPage();
    expect(screen.getByText(/Kartu ringkasan memakai agregat peta/)).toBeInTheDocument();
    const card = screen.getByText("Total Nominal").parentElement!.parentElement!;
    expect(card.querySelector("[title]")?.getAttribute("title")).toContain("1.500.000.000");
  });

  it("hides jobs and the province table for public viewers", () => {
    renderPage(true);
    expect(screen.queryByText("Laporan saya")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Tabel rincian realisasi per provinsi")).not.toBeInTheDocument();
    expect(listReportJobs).not.toHaveBeenCalled();
  });
});
