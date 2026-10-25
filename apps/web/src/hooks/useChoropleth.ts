import { useQuery } from "@tanstack/react-query";

import { apiClient } from "../api/client";

export function useChoropleth(period: string | undefined, opts?: { publicMode?: boolean }) {
  const publicMode = Boolean(opts?.publicMode);
  return useQuery({
    queryKey: ["choropleth", period ?? null, publicMode],
    queryFn: () => apiClient.getChoropleth(period as string, { publicMode }),
    enabled: Boolean(period),
    staleTime: 2 * 60 * 1000,
    placeholderData: (previousData) => previousData
  });
}
