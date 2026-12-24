import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiHttpError } from "../../../api/client";
import { __resetFocusTrapStackForTests } from "../../../hooks/useFocusTrap";
import { renderWithProviders } from "../../../test/render";
import { RegionScopesPage } from "../RegionScopesPage";

import type { RegionScopeUser } from "../../../types/scope";

type MutateOptions = { onSuccess?: () => void; onError?: (error: unknown) => void };
const replaceMutate = vi.fn<(vars: unknown, options?: MutateOptions) => void>();

const users: RegionScopeUser[] = [
  { userSub: "operator-demo", scoped: false, lastSeenAt: "2026-09-01T03:00:00.000Z", regions: [] },
  { userSub: "operator-jatim", scoped: true, lastSeenAt: null, regions: [{ regionId: "prov-35", name: "Jawa Timur", level: 1 }] }
];
let detailRegions: Array<{ regionId: string; name: string; level: number }> = [];
let listState: { data?: RegionScopeUser[]; isLoading: boolean; isError: boolean; error?: unknown } = {
  data: users,
  isLoading: false,
  isError: false
};

vi.mock("../../../hooks/useRegionScopes", () => ({
  useRegionScopes: () => ({ ...listState, refetch: vi.fn() }),
  useUserRegionScopes: () => ({ data: { regions: detailRegions }, isLoading: false, isError: false, refetch: vi.fn() }),
  useReplaceRegionScopes: () => ({ mutate: replaceMutate, isPending: false })
}));

vi.mock("../../../hooks/useRegions", () => ({
  useRegions: (params: { level?: string }) => ({
    data:
      params.level === "province"
        ? [
            { id: "prov-32", name: "Jawa Barat", level: "province" },
            { id: "prov-35", name: "Jawa Timur", level: "province" }
          ]
        : [],
    isLoading: false,
    isError: false
  })
}));

async function openDrawer(userSub: string) {
  await userEvent.click(screen.getByRole("button", { name: `Atur cakupan ${userSub}` }));
  return screen.getByRole("dialog", { name: "Atur cakupan wilayah" });
}

describe("RegionScopesPage", () => {
  beforeEach(() => {
    replaceMutate.mockReset();
    detailRegions = [];
    listState = { data: users, isLoading: false, isError: false };
  });
  afterEach(() => __resetFocusTrapStackForTests());

  it("requires an explicit destructive confirmation to save an empty scope", async () => {
    replaceMutate.mockImplementation((_vars, options) => options?.onSuccess?.());
    renderWithProviders(<RegionScopesPage />);
    const drawer = await openDrawer("operator-demo");
    expect(within(drawer).getByTestId("drawer-unscoped")).toBeInTheDocument();

    await userEvent.click(within(drawer).getByRole("button", { name: "Simpan" }));
    const confirm = screen.getByRole("alertdialog");
    expect(within(confirm).getByText("Beri akses semua wilayah?")).toBeInTheDocument();
    expect(within(confirm).getByText(/melihat dan dapat mengubah data semua wilayah/)).toBeInTheDocument();
    expect(replaceMutate).not.toHaveBeenCalled();

    await userEvent.click(within(confirm).getByRole("button", { name: "Ya, akses semua wilayah" }));
    expect(replaceMutate).toHaveBeenCalledWith({ userSub: "operator-demo", regionIds: [] }, expect.any(Object));
    expect(await screen.findByText(/pengguna dapat mengakses semua wilayah/)).toBeInTheDocument();
  });

  it("uses the non-destructive dialog for a non-empty scope", async () => {
    replaceMutate.mockImplementation((_vars, options) => options?.onSuccess?.());
    renderWithProviders(<RegionScopesPage />);
    const drawer = await openDrawer("operator-demo");
    await userEvent.click(within(drawer).getByRole("checkbox", { name: "Jawa Barat" }));
    await userEvent.click(within(drawer).getByRole("button", { name: "Simpan" }));

    const confirm = screen.getByRole("alertdialog");
    expect(within(confirm).getByText("Simpan cakupan (1 wilayah)?")).toBeInTheDocument();
    expect(replaceMutate).not.toHaveBeenCalled();
    await userEvent.click(within(confirm).getByRole("button", { name: "Simpan" }));
    expect(replaceMutate).toHaveBeenCalledWith({ userSub: "operator-demo", regionIds: ["prov-32"] }, expect.any(Object));
  });

  it("never saves when the confirmation is cancelled or dismissed with Escape, and keeps the draft", async () => {
    renderWithProviders(<RegionScopesPage />);
    let drawer = await openDrawer("operator-demo");
    await userEvent.click(within(drawer).getByRole("checkbox", { name: "Jawa Barat" }));

    await userEvent.click(within(drawer).getByRole("button", { name: "Simpan" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(replaceMutate).not.toHaveBeenCalled();

    drawer = screen.getByRole("dialog", { name: "Atur cakupan wilayah" });
    expect(within(drawer).getByRole("checkbox", { name: "Jawa Barat" })).toBeChecked();
    await userEvent.click(within(drawer).getByRole("button", { name: "Simpan" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(replaceMutate).not.toHaveBeenCalled();
  });

  it("shows mutation errors as a toast", async () => {
    replaceMutate.mockImplementation((_vars, options) => options?.onError?.(new ApiHttpError(403, "x")));
    renderWithProviders(<RegionScopesPage />);
    const drawer = await openDrawer("operator-demo");
    await userEvent.click(within(drawer).getByRole("button", { name: "Simpan" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Ya, akses semua wilayah" }));
    expect(await screen.findByText("Anda tidak berwenang mengatur cakupan wilayah.")).toBeInTheDocument();
  });

  it("renders the list error through QueryState", () => {
    listState = { data: undefined, isLoading: false, isError: true, error: new Error("boom") };
    renderWithProviders(<RegionScopesPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("Gagal memuat daftar cakupan wilayah.");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("persists the province filter in the URL (prov)", async () => {
    renderWithProviders(<RegionScopesPage />, { initialEntries: ["/admin/region-scopes?prov=prov-35"] });
    const drawer = await openDrawer("operator-jatim");
    expect(within(drawer).getByLabelText("Tampilkan kabupaten/kota di provinsi")).toHaveValue("prov-35");
  });
});
