import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../../api/client";
import { renderWithProviders } from "../../test/render";
import { UploadPage } from "../UploadPage";

import type { UserRole } from "../../lib/auth";
import type { StagedUploadRow, UploadRecord, UploadRowsPage, UploadStatus } from "../../types/upload";

let role: UserRole | null = "operator";
vi.mock("../../lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/auth")>()),
  useAdminAccess: () => ({ role, isAdmin: role === "admin", token: null })
}));

vi.mock("../../hooks/useMe", () => ({ useMe: () => ({ data: undefined }) }));
vi.mock("../../hooks/useApprovals", () => ({
  usePeriodLocks: () => ({ data: [], refetch: vi.fn() }),
  useApprovalActions: () => ({ submit: { mutate: vi.fn(), isPending: false, isError: false, error: null } })
}));

type QueryStub<T> = { data: T | undefined; isLoading: boolean; isError: boolean; isFetching: boolean; error: unknown; refetch: () => Promise<unknown> };
function stub<T>(data: T | undefined, overrides: Partial<QueryStub<T>> = {}): QueryStub<T> {
  return { data, isLoading: false, isError: false, isFetching: false, error: null, refetch: vi.fn(() => Promise.resolve()), ...overrides };
}

let uploadState: QueryStub<UploadRecord> = stub<UploadRecord>(undefined);
let pageRowsState: QueryStub<UploadRowsPage> = stub<UploadRowsPage>(undefined);
let allRowsState: QueryStub<UploadRowsPage> = stub<UploadRowsPage>(undefined);
let uploadsState: QueryStub<UploadRecord[]> = stub<UploadRecord[]>([]);

vi.mock("../../hooks/useUploads", () => ({
  useUpload: () => uploadState,
  useUploadRows: () => pageRowsState,
  useAllUploadRows: () => allRowsState,
  useUploads: () => uploadsState
}));

function stagedRow(rowNumber: number, findings: StagedUploadRow["findings"] = []): StagedUploadRow {
  return {
    rowId: `row-${rowNumber}`,
    rowNumber,
    revision: 1,
    regionId: "r1",
    regionCode: "3301",
    regionName: "Cilacap",
    province: "Jawa Tengah",
    period: "2026-07",
    grossAmount: 1000,
    shareAmount: 100,
    netAmount: 900,
    targetAmount: 1200,
    source: null,
    findings
  };
}

function record(status: UploadStatus, overrides: Partial<UploadRecord> = {}): UploadRecord {
  return {
    uploadId: "up-1",
    filename: "laporan.csv",
    mimetype: "text/csv",
    size: 10,
    status,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    hash: "h",
    fileUrl: null,
    errorCount: 0,
    approval: null,
    ...overrides
  };
}

const pageRows = [stagedRow(1), stagedRow(2, [{ findingId: "f-err", severity: "error", column: "kode_daerah", code: "REGION_NOT_FOUND", message: "Wilayah tidak dikenal" }])];
// Row 40 lives on another page: the invalid-rows table must still list it.
const allRows = [...pageRows, stagedRow(40, [{ findingId: "f-warn", severity: "warning", column: "periode", message: "Periode di masa depan" }])];

function rowsPage(rows: StagedUploadRow[], total = rows.length, totalPages = 1): UploadRowsPage {
  return { data: rows, meta: { page: 1, pageSize: 25, total, totalPages } };
}

function setUpload(status: UploadStatus | null, rows: StagedUploadRow[] = []) {
  uploadState = status ? stub(record(status, { totalRows: rows.length })) : stub<UploadRecord>(undefined);
  pageRowsState = stub(rowsPage(rows.filter((row) => row.rowNumber < 25), rows.length, rows.some((row) => row.rowNumber >= 25) ? 2 : 1));
  allRowsState = stub(rowsPage(rows, rows.length));
}

function mockMatchMedia(matches: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.search}</output>;
}

function renderPage(entry = "/uploads?upload=up-1") {
  return renderWithProviders(
    <>
      <UploadPage />
      <LocationProbe />
    </>,
    { initialEntries: [entry] }
  );
}

function currentSearch(): URLSearchParams {
  return new URLSearchParams(screen.getByTestId("location").textContent ?? "");
}

function activeStep(): string {
  const steps = screen.getAllByTestId("upload-step");
  const active = steps.filter((step) => step.getAttribute("aria-current") === "step");
  expect(active).toHaveLength(1);
  return `${steps.indexOf(active[0])}:${active[0].textContent?.replace(/^\d/, "")}`;
}

describe("UploadPage phases (stepper, label and progress agree)", () => {
  beforeEach(() => {
    role = "operator";
    mockMatchMedia(true);
    setUpload(null);
    uploadsState = stub<UploadRecord[]>([]);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("idle: step Unggah, no progress bar yet, four steps without Parse", () => {
    renderPage("/uploads");
    expect(screen.getAllByTestId("upload-step").map((step) => step.textContent?.replace(/^\d/, ""))).toEqual(["Unggah", "Validasi", "Tinjau & Koreksi", "Konfirmasi"]);
    expect(activeStep()).toBe("0:Unggah");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.getByText(/Unggah → Validasi → Tinjau & Koreksi → Konfirmasi/)).toBeInTheDocument();
    expect(screen.queryByText(/Parse/)).not.toBeInTheDocument();
  });

  it("uploading: step Unggah at 0 % while the file is sent", async () => {
    vi.spyOn(apiClient, "uploadFile").mockReturnValue(new Promise(() => undefined));
    const { container } = renderPage("/uploads");
    const input = container.querySelector<HTMLInputElement>("#upload-file");
    if (!input) throw new Error("file input missing");
    fireEvent.change(input, { target: { files: [new File(["a"], "data.csv", { type: "text/csv" })] } });
    const bar = await screen.findByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "0");
    expect(bar).toHaveAttribute("aria-valuetext", "Mengunggah berkas");
    expect(activeStep()).toBe("0:Unggah");
  });

  const statusCases: Array<[string, UploadStatus | null, StagedUploadRow[], string, string, string]> = [
    ["status not loaded yet", null, [], "1:Validasi", "33", "Memvalidasi berkas"],
    ["server parsing", "parsing", [], "1:Validasi", "33", "Memvalidasi berkas"],
    ["review", "awaiting_confirmation", pageRows, "2:Tinjau & Koreksi", "67", "Menunggu tinjauan dan konfirmasi"],
    ["server committing", "committing", pageRows, "3:Konfirmasi", "100", "Menyimpan data"],
    ["done", "confirmed", pageRows, "3:Konfirmasi", "100", "Tersimpan"],
    ["failed", "failed", [], "1:Validasi", "33", "Gagal diproses"],
    ["cancelled", "cancelled", pageRows, "2:Tinjau & Koreksi", "67", "Dibatalkan"]
  ];

  it.each(statusCases)("%s → %s, %s %%, %s", (_name, status, rows, step, percent, label) => {
    setUpload(status, rows);
    if (status === null) uploadState = stub<UploadRecord>(undefined, { isLoading: true });
    renderPage();
    expect(activeStep()).toBe(step);
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", percent);
    expect(bar).toHaveAttribute("aria-valuetext", label);
    expect(screen.getByTestId("upload-phase-label")).toHaveTextContent(label);
  });

  it("committing: a confirmation in flight moves to Konfirmasi with the same label", async () => {
    setUpload("awaiting_confirmation", [stagedRow(1)]);
    vi.spyOn(apiClient, "confirmUpload").mockReturnValue(new Promise(() => undefined));
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Konfirmasi & simpan" }));
    expect(activeStep()).toBe("3:Konfirmasi");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
    expect(screen.getByTestId("upload-phase-label")).toHaveTextContent("Menyimpan data");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "Menyimpan data");
  });
});

describe("UploadPage review layout and invalid rows", () => {
  beforeEach(() => {
    role = "operator";
    setUpload("awaiting_confirmation", allRows);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders cards and no table on small screens", () => {
    mockMatchMedia(false);
    renderPage();
    expect(screen.getAllByTestId("review-row-card")).toHaveLength(2);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Nama wilayah baris 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Simpan perubahan baris 2" })).toBeInTheDocument();
  });

  it("renders the table and no cards from the md breakpoint", () => {
    mockMatchMedia(true);
    renderPage();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByTestId("review-row-card")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Nama wilayah baris 2" })).toBeInTheDocument();
  });

  it("defaults to the table when matchMedia is unavailable", () => {
    vi.stubGlobal("matchMedia", undefined);
    renderPage();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("saves a corrected row from a card", async () => {
    mockMatchMedia(false);
    const update = vi.spyOn(apiClient, "updateUploadRow").mockResolvedValue(stagedRow(2));
    renderPage();
    const card = screen.getAllByTestId("review-row-card")[1];
    await userEvent.type(within(card).getByRole("textbox", { name: "Nama wilayah baris 2" }), "X");
    await userEvent.click(within(card).getByRole("button", { name: "Simpan perubahan baris 2" }));
    expect(update).toHaveBeenCalledWith("up-1", "row-2", expect.objectContaining({ regionName: "CilacapX", revision: 1 }));
  });

  it("shows one invalid-rows table covering every page with a CSV download", async () => {
    mockMatchMedia(true);
    renderPage();
    await userEvent.click(screen.getAllByRole("button", { name: /Lihat Rincian Validasi/ })[0]);
    expect(screen.getAllByText("Rincian Baris Tidak Valid")).toHaveLength(1);
    const items = screen.getAllByTestId("invalid-row");
    expect(items.map((item) => within(item).getAllByRole("cell")[0].textContent)).toEqual(["2", "40"]);
    expect(screen.getByRole("button", { name: "Unduh CSV baris tidak valid" })).toBeEnabled();
    expect(screen.getByTestId("upload-validation-summary")).toHaveTextContent("Validasi menemukan 1 kesalahan");
  });
});

describe("UploadPage history tab", () => {
  beforeEach(() => {
    role = "operator";
    mockMatchMedia(true);
    setUpload(null);
    uploadsState = stub<UploadRecord[]>([record("failed", { uploadId: "up-7", filename: "lama.csv" })]);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("switches to Riwayat via ?tab=riwayat and keeps other params", async () => {
    renderPage("/uploads?period=2026-07");
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Unggah", "Riwayat"]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByRole("tab", { name: "Riwayat" }));
    expect(screen.getByRole("tab", { name: "Riwayat" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Riwayat unggahan");
    expect(currentSearch().get("tab")).toBe("riwayat");
    expect(currentSearch().get("period")).toBe("2026-07");
  });

  it("supports arrow-key navigation between tabs", async () => {
    renderPage("/uploads");
    screen.getByRole("tab", { name: "Unggah" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Riwayat" })).toHaveFocus();
    expect(currentSearch().get("tab")).toBe("riwayat");
  });

  it("resumes an upload from history: sets ?upload= and returns to the Unggah tab", async () => {
    renderPage("/uploads?tab=riwayat&period=2026-07");
    await userEvent.click(screen.getByRole("button", { name: "Buka unggahan lama.csv" }));
    const search = currentSearch();
    expect(search.get("upload")).toBe("up-7");
    expect(search.get("tab")).toBeNull();
    expect(search.get("period")).toBe("2026-07");
    expect(screen.getByRole("tab", { name: "Unggah" })).toHaveAttribute("aria-selected", "true");
  });

  it("hides the tabs from viewers and ignores ?tab=riwayat", () => {
    role = "viewer";
    renderPage("/uploads?tab=riwayat");
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.getByText("Tarik berkas Excel / CSV ke area ini")).toBeInTheDocument();
  });
});
