import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "../api/client";

import type { SavedViewInput } from "../types/saved-view";

export const SAVED_VIEWS_QUERY_KEY = ["saved-views"] as const;

/** All of the current user's saved views (both pages), so any page can load any view. */
export function useSavedViews(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: SAVED_VIEWS_QUERY_KEY,
    queryFn: () => apiClient.listSavedViews(),
    enabled: options.enabled ?? true,
    staleTime: 60 * 1000
  });
}

export function useCreateSavedView() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SavedViewInput) => apiClient.createSavedView(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: SAVED_VIEWS_QUERY_KEY })
  });
}

export function useDeleteSavedView() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.deleteSavedView(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: SAVED_VIEWS_QUERY_KEY })
  });
}
