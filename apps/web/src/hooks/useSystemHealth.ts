import { useQuery } from "@tanstack/react-query";

import { apiClient } from "../api/client";

export const SYSTEM_HEALTH_QUERY_KEY = ["system-health"] as const;
export const SYSTEM_HEALTH_REFETCH_MS = 60_000;

/**
 * Live API health (GET /meta/health, viewer+). The client never throws here: a 503 still
 * carries a parsed { data } body, and network or auth failures resolve to the unknown state.
 */
export function useSystemHealth({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: SYSTEM_HEALTH_QUERY_KEY,
    queryFn: () => apiClient.getSystemHealth(),
    enabled,
    refetchInterval: SYSTEM_HEALTH_REFETCH_MS,
    retry: 1
  });
}
