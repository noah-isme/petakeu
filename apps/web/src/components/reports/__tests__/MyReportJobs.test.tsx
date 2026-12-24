import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "../../../test/render";
import { MyReportJobs } from "../MyReportJobs";

import type { ReportJob, ReportStatus } from "../../../types/report";

function job(id: number, status: ReportStatus): ReportJob {
  return {
    jobId: `job-${id}`,
    period: "2026-07",
    regionIds: ["r1"],
    format: "pdf",
    status,
    downloadUrl: status === "completed" ? `https://files.test/${id}.pdf` : null,
    requestedAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z"
  };
}

function renderJobs(jobs: ReportJob[] | undefined, extra: Partial<React.ComponentProps<typeof MyReportJobs>> = {}, entry = "/reports") {
  const onRetry = vi.fn();
  const utils = renderWithProviders(
    <MyReportJobs jobs={jobs} isLoading={false} isError={false} onRetry={onRetry} onRegenerate={vi.fn()} {...extra} />,
    { initialEntries: [entry] }
  );
  return { ...utils, onRetry };
}

describe("MyReportJobs", () => {
  it("filters rows by status on the client", () => {
    renderJobs([job(1, "completed"), job(2, "failed"), job(3, "completed"), job(4, "queued")]);
    expect(screen.getAllByTestId("report-job-row")).toHaveLength(4);
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "completed" } });
    const rows = screen.getAllByTestId("report-job-row");
    expect(rows).toHaveLength(2);
    rows.forEach((row) => expect(row).toHaveAttribute("data-status", "completed"));
  });

  it("shows a filtered empty state", () => {
    renderJobs([job(1, "completed")]);
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "failed" } });
    expect(screen.queryAllByTestId("report-job-row")).toHaveLength(0);
    expect(screen.getByText("Tidak ada laporan dengan status ini.")).toBeInTheDocument();
  });

  it("shows the unfiltered empty state when there are no jobs", () => {
    renderJobs([]);
    expect(screen.getByText("Belum ada laporan yang Anda minta.")).toBeInTheDocument();
  });

  it("paginates 10 per page and resets to page 1 when the filter changes", () => {
    const jobs = Array.from({ length: 23 }, (_, index) => job(index + 1, index % 2 === 0 ? "completed" : "failed"));
    renderJobs(jobs);
    expect(screen.getAllByTestId("report-job-row")).toHaveLength(10);
    expect(screen.getByText("Halaman 1 dari 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sebelumnya" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
    expect(screen.getByText("Halaman 2 dari 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
    expect(screen.getByText("Halaman 3 dari 3")).toBeInTheDocument();
    expect(screen.getAllByTestId("report-job-row")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Berikutnya" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "failed" } });
    expect(screen.getByText("Halaman 1 dari 2")).toBeInTheDocument();
    expect(screen.getAllByTestId("report-job-row")).toHaveLength(10);
  });

  it("restores filter and page from the URL", () => {
    const jobs = Array.from({ length: 12 }, (_, index) => job(index + 1, "completed"));
    renderJobs(jobs, {}, "/reports?js=completed&jp=2");
    expect(screen.getByLabelText("Status")).toHaveValue("completed");
    expect(screen.getByText("Halaman 2 dari 2")).toBeInTheDocument();
    expect(screen.getAllByTestId("report-job-row")).toHaveLength(2);
  });

  it("renders loading and error states via QueryState", () => {
    const { unmount } = renderJobs(undefined, { isLoading: true });
    expect(screen.getByText("Memuat daftar laporan…")).toBeInTheDocument();
    unmount();
    const { onRetry } = renderJobs(undefined, { isError: true });
    expect(screen.getByRole("alert")).toHaveTextContent("Gagal memuat daftar laporan.");
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("states that only the 100 newest jobs are listed", () => {
    renderJobs([job(1, "completed")]);
    expect(screen.getByText(/100 pekerjaan terbaru/)).toBeInTheDocument();
  });
});
