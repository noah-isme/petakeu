import { useQuery } from "@tanstack/react-query";

import { apiClient } from "../api/client";

import type { RegionLevel } from "../types/region";

interface UseRegionsParams {
  level?: RegionLevel;
  parent?: string;
  /** Mock (MSW) responses paginate at 25 by default; the server returns every row. */
  pageSize?: number;
}

export function useRegions(params: UseRegionsParams = {}, options: { enabled?: boolean } = {}) {
  return useQuery({
    enabled: options.enabled ?? true,
    queryKey: ["regions", params],
    queryFn: () => apiClient.getRegions(params),
    staleTime: 5 * 60 * 1000
  });
}
