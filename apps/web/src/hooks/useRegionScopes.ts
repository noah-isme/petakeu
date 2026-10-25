import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "../api/client";

import { ME_QUERY_KEY } from "./useMe";

export const REGION_SCOPES_QUERY_KEY = ["region-scopes"] as const;

/** Known users and their scope status (admin). */
export function useRegionScopes(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: REGION_SCOPES_QUERY_KEY,
    queryFn: () => apiClient.listRegionScopes(),
    enabled: options.enabled ?? true
  });
}

/** Assigned regions of one user (admin); disabled until a user is selected. */
export function useUserRegionScopes(userSub: string | null) {
  return useQuery({
    queryKey: [...REGION_SCOPES_QUERY_KEY, "user", userSub],
    queryFn: () => apiClient.getRegionScopes(userSub as string),
    enabled: Boolean(userSub)
  });
}

/** Replace one user's scope set; refreshes the list, the user detail and `/me`. */
export function useReplaceRegionScopes() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userSub, regionIds }: { userSub: string; regionIds: string[] }) =>
      apiClient.replaceRegionScopes(userSub, regionIds),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: REGION_SCOPES_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })
      ])
  });
}
