import { useQuery } from "@tanstack/react-query";

import { apiClient } from "../api/client";

/** Data freshness (`GET /meta/freshness`); readable by every role, including public. */
export function useFreshness() {
  return useQuery({
    queryKey: ["freshness"],
    queryFn: () => apiClient.getFreshness(),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000
  });
}
