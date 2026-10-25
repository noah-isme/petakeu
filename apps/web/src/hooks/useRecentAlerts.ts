import { useQuery } from "@tanstack/react-query";

import { apiClient } from "../api/client";

export const RECENT_ALERTS_QUERY_KEY = ["recent-alerts"] as const;
export const RECENT_ALERTS_POLL_MS = 5 * 60 * 1000;

/** Recent IRF alert events (viewer+), polled every 5 minutes. */
export function useRecentAlerts(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: RECENT_ALERTS_QUERY_KEY,
    queryFn: () => apiClient.listRecentAlerts({ limit: 50 }),
    enabled: options.enabled ?? true,
    staleTime: RECENT_ALERTS_POLL_MS,
    refetchInterval: RECENT_ALERTS_POLL_MS
  });
}
