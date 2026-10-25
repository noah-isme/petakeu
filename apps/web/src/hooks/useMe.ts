import { useQuery } from "@tanstack/react-query";

import { apiClient } from "../api/client";
import { useAdminAccess } from "../lib/auth";

export const ME_QUERY_KEY = ["me"] as const;

/**
 * The caller's identity and region scope (`GET /api/me`). Keyed by the token so
 * a token change refetches; disabled for the anonymous/public shell.
 */
export function useMe(options: { enabled?: boolean } = {}) {
  const { token, role } = useAdminAccess();
  return useQuery({
    queryKey: [...ME_QUERY_KEY, token ?? "anonymous"],
    queryFn: () => apiClient.getMe(),
    enabled: (options.enabled ?? true) && role !== "public",
    staleTime: 30_000
  });
}
