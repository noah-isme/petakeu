import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../../api/client";
import { REGION_ALIASES_QUERY_KEY, useDeactivateRegionAlias, useRegionAliases, useUpdateRegionAlias } from "../useRegionAliases";

import type { ReactNode } from "react";

const alias = { aliasId: "a1", alias: "Surabaya", regionId: "city-surabaya", active: true };

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return { queryClient, invalidate, wrapper };
}

describe("useRegionAliases hooks", () => {
  afterEach(() => vi.restoreAllMocks());

  it("lists aliases with the given params under the region-aliases key", async () => {
    const list = vi.spyOn(apiClient, "listRegionAliases").mockResolvedValue([alias]);
    const { wrapper, queryClient } = setup();
    const { result } = renderHook(() => useRegionAliases({ query: "sura", active: true }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(list).toHaveBeenCalledWith({ query: "sura", active: true });
    expect(queryClient.getQueryData([...REGION_ALIASES_QUERY_KEY, { query: "sura", active: true }])).toEqual([alias]);
  });

  it("update calls the client and invalidates every alias list", async () => {
    const update = vi.spyOn(apiClient, "updateRegionAlias").mockResolvedValue({ ...alias, alias: "Kota Sby" });
    const { wrapper, invalidate } = setup();
    const { result } = renderHook(() => useUpdateRegionAlias(), { wrapper });
    await act(() => result.current.mutateAsync({ aliasId: "a1", input: { alias: "Kota Sby" } }));
    expect(update).toHaveBeenCalledWith("a1", { alias: "Kota Sby" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: REGION_ALIASES_QUERY_KEY });
  });

  it("deactivate calls the client and invalidates every alias list", async () => {
    const deactivate = vi.spyOn(apiClient, "deactivateRegionAlias").mockResolvedValue({ ...alias, active: false });
    const { wrapper, invalidate } = setup();
    const { result } = renderHook(() => useDeactivateRegionAlias(), { wrapper });
    await act(() => result.current.mutateAsync("a1"));
    expect(deactivate).toHaveBeenCalledWith("a1");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: REGION_ALIASES_QUERY_KEY });
  });

  it("does not invalidate when the mutation fails", async () => {
    vi.spyOn(apiClient, "deactivateRegionAlias").mockRejectedValue(new Error("gagal"));
    const { wrapper, invalidate } = setup();
    const { result } = renderHook(() => useDeactivateRegionAlias(), { wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync("a1")).rejects.toThrow("gagal");
    });
    expect(invalidate).not.toHaveBeenCalled();
  });
});
