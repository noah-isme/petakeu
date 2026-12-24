import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "../../test/render";
import { ReportBuilderPage } from "../ReportBuilderPage";

import type { ReportTemplate, ReportTemplateInput } from "../../types/report-template";

const state = vi.hoisted(() => ({
  templates: [] as ReportTemplate[],
  isLoading: false,
  isError: false,
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn()
}));

vi.mock("../../hooks/useReportTemplates", () => ({
  useReportTemplates: () => ({
    data: state.isLoading || state.isError ? undefined : state.templates,
    isLoading: state.isLoading,
    isError: state.isError,
    error: state.isError ? new Error("Server tidak tersedia") : null,
    refetch: vi.fn()
  }),
  useReportTemplateMutations: () => ({
    create: { mutateAsync: state.create, isPending: false },
    update: { mutateAsync: state.update, isPending: false },
    remove: { mutateAsync: state.remove, isPending: false }
  })
}));

const saved: ReportTemplate = {
  id: "t-1",
  name: "Laporan Triwulan",
  description: "Untuk rapat pimpinan",
  layout: [
    { id: "a", type: "top-10-rank", title: "Peringkat Daerah" },
    { id: "b", type: "custom-text", title: "Catatan Kepala Badan" }
  ],
  branding: { instansiName: "BPKAD Jawa Barat", pejabatName: "Siti Aminah", pejabatNIP: "19800101", includeAnnexes: false },
  isDefault: false,
  createdBy: "admin-1",
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-05T03:00:00.000Z"
};

beforeEach(() => {
  state.templates = [];
  state.isLoading = false;
  state.isError = false;
  state.create.mockReset();
  state.update.mockReset();
  state.remove.mockReset();
});

function library() {
  return screen.getByRole("region", { name: "Pustaka templat" });
}

describe("ReportBuilderPage", () => {
  it("states that templates are for reuse here and do not change generated reports", () => {
    renderWithProviders(<ReportBuilderPage />);

    expect(
      screen.getByText("Templat disimpan untuk digunakan kembali di halaman ini; belum memengaruhi laporan yang dibuat.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Simpan templat" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Templat baru" })).toBeInTheDocument();
    expect(screen.queryByText(/Template/)).not.toBeInTheDocument();
  });

  it("requires a name before saving", async () => {
    renderWithProviders(<ReportBuilderPage />);

    fireEvent.click(screen.getByRole("button", { name: "Simpan templat" }));

    expect(await screen.findByText("Nama templat wajib diisi sebelum menyimpan.")).toBeInTheDocument();
    expect(state.create).not.toHaveBeenCalled();
  });

  it("creates a new template, then the re-rendered library shows it", async () => {
    state.create.mockImplementation(async (input: ReportTemplateInput) => {
      const created = { ...saved, ...input, id: "t-new" };
      state.templates = [created];
      return created;
    });
    const view = renderWithProviders(<ReportBuilderPage />);
    expect(within(library()).getByText("Belum ada templat tersimpan.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Nama templat"), { target: { value: "  Laporan Baru " } });
    fireEvent.change(screen.getByLabelText("Deskripsi templat"), { target: { value: "Uji" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan templat" }));

    await waitFor(() => expect(state.create).toHaveBeenCalledTimes(1));
    expect(state.create).toHaveBeenCalledWith({
      name: "Laporan Baru",
      description: "Uji",
      layout: [
        { id: "1", type: "executive-summary", title: "Ringkasan Eksekutif" },
        { id: "2", type: "heatmap-snapshot", title: "Cuplikan Peta Panas" }
      ],
      branding: { instansiName: "Kementerian Keuangan", pejabatName: "", pejabatNIP: "", includeAnnexes: true }
    });
    expect(await screen.findByText('Templat "Laporan Baru" berhasil disimpan.')).toBeInTheDocument();

    view.rerender(<ReportBuilderPage />);
    expect(within(library()).getByText("Laporan Baru")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sunting templat" })).toBeInTheDocument();
  });

  it("shows a save error as a toast", async () => {
    state.create.mockRejectedValue(new Error("Nama templat sudah digunakan"));
    renderWithProviders(<ReportBuilderPage />);

    fireEvent.change(screen.getByLabelText("Nama templat"), { target: { value: "Duplikat" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan templat" }));

    expect(await screen.findByText("Nama templat sudah digunakan")).toBeInTheDocument();
  });

  it("lists templates, loads one into the builder and updates it on save", async () => {
    state.templates = [saved];
    state.update.mockImplementation(async ({ input }: { id: string; input: ReportTemplateInput }) => ({ ...saved, ...input }));
    renderWithProviders(<ReportBuilderPage />);

    expect(within(library()).getByText("Laporan Triwulan")).toBeInTheDocument();
    fireEvent.click(within(library()).getByRole("button", { name: "Muat templat Laporan Triwulan" }));

    expect(screen.getByLabelText("Nama templat")).toHaveValue("Laporan Triwulan");
    expect(screen.getByLabelText("Deskripsi templat")).toHaveValue("Untuk rapat pimpinan");
    expect(screen.getByDisplayValue("BPKAD Jawa Barat")).toBeInTheDocument();
    expect(screen.getByText("Peringkat Daerah")).toBeInTheDocument();
    expect(screen.getByText("Catatan Kepala Badan")).toBeInTheDocument();
    expect(screen.queryByText("Cuplikan Peta Panas", { selector: "h3" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Simpan templat" }));
    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    expect(state.update).toHaveBeenCalledWith({
      id: "t-1",
      input: { name: saved.name, description: saved.description, layout: saved.layout, branding: saved.branding }
    });
    expect(state.create).not.toHaveBeenCalled();
  });

  it("'Templat baru' resets the builder so the next save creates", async () => {
    state.templates = [saved];
    state.create.mockResolvedValue({ ...saved, id: "t-2", name: "Salinan" });
    renderWithProviders(<ReportBuilderPage />);
    fireEvent.click(within(library()).getByRole("button", { name: "Muat templat Laporan Triwulan" }));

    fireEvent.click(screen.getByRole("button", { name: "Templat baru" }));

    expect(screen.getByLabelText("Nama templat")).toHaveValue("");
    expect(screen.getByDisplayValue("Kementerian Keuangan")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nama templat"), { target: { value: "Salinan" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan templat" }));
    await waitFor(() => expect(state.create).toHaveBeenCalledTimes(1));
    expect(state.update).not.toHaveBeenCalled();
  });

  it("deletes a template only after confirmation", async () => {
    state.templates = [saved];
    state.remove.mockResolvedValue(undefined);
    renderWithProviders(<ReportBuilderPage />);

    fireEvent.click(within(library()).getByRole("button", { name: "Hapus templat Laporan Triwulan" }));
    const dialog = screen.getByRole("alertdialog", { name: "Hapus templat?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(state.remove).not.toHaveBeenCalled();

    fireEvent.click(within(library()).getByRole("button", { name: "Hapus templat Laporan Triwulan" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Hapus templat" }));

    await waitFor(() => expect(state.remove).toHaveBeenCalledWith("t-1"));
    expect(await screen.findByText('Templat "Laporan Triwulan" dihapus.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("renders the library's error state with QueryState", () => {
    state.isError = true;
    renderWithProviders(<ReportBuilderPage />);

    expect(within(library()).getByRole("alert")).toHaveTextContent("Gagal memuat pustaka templat.");
  });
});
