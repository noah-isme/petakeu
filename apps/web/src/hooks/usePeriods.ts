import { useQuery } from "@tanstack/react-query";

import { apiClient } from "../api/client";

/** Months with payment data, newest first (`GET /geo/periods`). */
export function usePeriods() {
  return useQuery({
    queryKey: ["periods"],
    queryFn: () => apiClient.getPeriods(),
    staleTime: 60_000,
    refetchOnWindowFocus: true
  });
}
