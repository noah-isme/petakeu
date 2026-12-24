import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "../api/client";

import type { RegionAliasUpdate } from "../types/upload";

export const REGION_ALIASES_QUERY_KEY = ["region-aliases"] as const;

export interface RegionAliasListParams {
  query?: string;
  regionId?: string;
  provinceId?: string;
  active?: boolean;
}

/** Region aliases used by the import matcher (viewer+ on the server; the admin page manages them). */
export function useRegionAliases(params: RegionAliasListParams = {}) {
  return useQuery({
    queryKey: [...REGION_ALIASES_QUERY_KEY, params],
    queryFn: () => apiClient.listRegionAliases(params),
    placeholderData: keepPreviousData
  });
}

/** Rename / re-point / reactivate one alias (admin); refreshes every alias list. */
export function useUpdateRegionAlias() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ aliasId, input }: { aliasId: string; input: RegionAliasUpdate }) => apiClient.updateRegionAlias(aliasId, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: REGION_ALIASES_QUERY_KEY })
  });
}

/** Soft-deactivate one alias (admin); refreshes every alias list. */
export function useDeactivateRegionAlias() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (aliasId: string) => apiClient.deactivateRegionAlias(aliasId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: REGION_ALIASES_QUERY_KEY })
  });
}
