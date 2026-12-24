import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiHttpError } from "../../api/client";
import { __resetFocusTrapStackForTests } from "../../hooks/useFocusTrap";
import { renderWithProviders } from "../../test/render";
import { RegionAliasesPage } from "../admin/RegionAliasesPage";

import type { RegionAlias } from "../../types/upload";

const aliases: RegionAlias[] = [
  { aliasId: "a1", alias: "Surabaya", regionId: "city-surabaya", regionName: "Kota Surabaya", active: true, updatedAt: "2026-09-01T03:00:00.000Z" },
  { aliasId: "a2", alias: "Ujung Pandang", regionId: "city-makassar", region: { name: "Kota Makassar" }, active: false, updatedAt: "2026-08-15T08:15:00.000Z" }
];

type MutateOptions = { onSuccess?: () => void; onError?: (error: unknown) => void };
const updateMutate = vi.fn<(vars: unknown, options?: MutateOptions) => void>();
const deactivateMutate = vi.fn<(vars: unknown, options?: MutateOptions) => void>();
const listParams = vi.fn();
let listState: { data?: RegionAlias[]; isLoading: boolean; isError: boolean; error?: unknown } = { data: aliases, isLoading: false, isError: false };

vi.mock("../../hooks/useRegionAliases", () => ({
  useRegionAliases: (params: unknown) => {
    listParams(params);
    return { ...listState, refetch: vi.fn() };
  },
  useUpdateRegionAlias: () => ({ mutate: updateMutate, isPending: false }),
  useDeactivateRegionAlias: () => ({ mutate: deactivateMutate, isPending: false })
}));

function rowFor(alias: string) {
  const row = screen.getAllByTestId("alias-row").find((candidate) => within(candidate).queryByText(alias) !== null);
  if (!row) throw new Error(`row ${alias} not found`);
  return row;
}

describe("RegionAliasesPage", () => {
  beforeEach(() => {
    listState = { data: aliases, isLoading: false, isError: false };
    updateMutate.mockReset();
    deactivateMutate.mockReset();
    listParams.mockReset();
  });
  afterEach(() => __resetFocusTrapStackForTests());

  it("renders alias rows with region, status and only active aliases requested by default", () => {
    renderWithProviders(<RegionAliasesPage />);
    expect(screen.getAllByTestId("alias-row")).toHaveLength(2);
    expect(within(rowFor("Surabaya")).getByText("Kota Surabaya")).toBeInTheDocument();
    expect(within(rowFor("Surabaya")).getByTestId("alias-status")).toHaveTextContent("Aktif");
    expect(within(rowFor("Ujung Pandang")).getByText("Kota Makassar")).toBeInTheDocument();
    expect(within(rowFor("Ujung Pandang")).getByTestId("alias-status")).toHaveTextContent("Nonaktif");
    expect(listParams).toHaveBeenLastCalledWith({ query: undefined, active: true });
  });

  it("requests all aliases when 'Tampilkan nonaktif' is checked", async () => {
    renderWithProviders(<RegionAliasesPage />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Tampilkan nonaktif" }));
    expect(listParams).toHaveBeenLastCalledWith({ query: undefined, active: undefined });
  });

  it("shows the empty state outside the table", () => {
    listState = { data: [], isLoading: false, isError: false };
    renderWithProviders(<RegionAliasesPage />);
    expect(screen.getByText("Belum ada alias wilayah.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("renames inline and submits a PATCH with the new alias", async () => {
    updateMutate.mockImplementation((_vars, options) => options?.onSuccess?.());
    renderWithProviders(<RegionAliasesPage />);
    await userEvent.click(screen.getByRole("button", { name: "Ubah alias Surabaya" }));
    const input = screen.getByLabelText("Alias baru untuk Surabaya");
    fireEvent.change(input, { target: { value: "Kota Sby" } });
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(updateMutate).toHaveBeenCalledWith({ aliasId: "a1", input: { alias: "Kota Sby" } }, expect.any(Object));
    expect(screen.queryByLabelText("Alias baru untuk Surabaya")).toBeNull();
  });

  it("shows the server's 409 message inline and keeps the editor open", async () => {
    updateMutate.mockImplementation((_vars, options) =>
      options?.onError?.(new ApiHttpError(409, "Alias sudah ada dalam cakupan ini"))
    );
    renderWithProviders(<RegionAliasesPage />);
    await userEvent.click(screen.getByRole("button", { name: "Ubah alias Surabaya" }));
    fireEvent.change(screen.getByLabelText("Alias baru untuk Surabaya"), { target: { value: "Kodya Bandung" } });
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(within(rowFor("Kota Surabaya")).getByRole("alert")).toHaveTextContent("Alias sudah ada dalam cakupan ini");
    expect(screen.getByLabelText("Alias baru untuk Surabaya")).toBeInTheDocument();
  });

  it("reports non-conflict errors as a toast and not inline", async () => {
    updateMutate.mockImplementation((_vars, options) => options?.onError?.(new ApiHttpError(403, "x")));
    renderWithProviders(<RegionAliasesPage />);
    await userEvent.click(screen.getByRole("button", { name: "Ubah alias Surabaya" }));
    fireEvent.change(screen.getByLabelText("Alias baru untuk Surabaya"), { target: { value: "Sby" } });
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText("Anda tidak berwenang mengelola alias wilayah.")).toBeInTheDocument();
    expect(within(rowFor("Kota Surabaya")).queryByRole("alert")).toBeNull();
  });

  it("shows a success toast after deactivating", async () => {
    deactivateMutate.mockImplementation((_vars, options) => options?.onSuccess?.());
    renderWithProviders(<RegionAliasesPage />);
    await userEvent.click(screen.getByRole("button", { name: "Nonaktifkan alias Surabaya" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Nonaktifkan" }));
    expect(await screen.findByText('Alias "Surabaya" dinonaktifkan.')).toBeInTheDocument();
  });

  it("reads q and inactive from the URL", () => {
    renderWithProviders(<RegionAliasesPage />, { initialEntries: ["/admin/region-aliases?q=sby&inactive=1"] });
    expect(screen.getByLabelText("Cari alias")).toHaveValue("sby");
    expect(screen.getByRole("checkbox", { name: "Tampilkan nonaktif" })).toBeChecked();
    expect(listParams).toHaveBeenLastCalledWith({ query: "sby", active: undefined });
  });

  it("cancels an edit without calling the API", async () => {
    renderWithProviders(<RegionAliasesPage />);
    await userEvent.click(screen.getByRole("button", { name: "Ubah alias Surabaya" }));
    await userEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(updateMutate).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Alias baru untuk Surabaya")).toBeNull();
  });

  it("deactivates only after confirming in the ConfirmDialog", async () => {
    deactivateMutate.mockImplementation((_vars, options) => options?.onSuccess?.());
    renderWithProviders(<RegionAliasesPage />);
    await userEvent.click(screen.getByRole("button", { name: "Nonaktifkan alias Surabaya" }));
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText('Nonaktifkan alias "Surabaya"?')).toBeInTheDocument();
    expect(deactivateMutate).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Nonaktifkan" }));
    expect(deactivateMutate).toHaveBeenCalledWith("a1", expect.any(Object));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("does not deactivate when the dialog is cancelled", async () => {
    renderWithProviders(<RegionAliasesPage />);
    await userEvent.click(screen.getByRole("button", { name: "Nonaktifkan alias Surabaya" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Batal" }));
    expect(deactivateMutate).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("reactivates an inactive alias with PATCH { active: true }", async () => {
    renderWithProviders(<RegionAliasesPage />);
    await userEvent.click(screen.getByRole("button", { name: "Aktifkan kembali alias Ujung Pandang" }));
    expect(updateMutate).toHaveBeenCalledWith({ aliasId: "a2", input: { active: true } }, expect.any(Object));
  });
});
