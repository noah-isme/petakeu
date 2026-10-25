import { useQuery } from "@tanstack/react-query";

import { apiClient } from "../api/client";

export function useWatchlist(period: string | undefined, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["watchlist", period ?? null],
    queryFn: () => apiClient.getWatchlist(period as string),
    enabled: Boolean(period) && (options.enabled ?? true),
    staleTime: 2 * 60 * 1000
  });
}

export function useLeague(period: string | undefined, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["league", period ?? null],
    queryFn: () => apiClient.getLeague(period as string),
    enabled: Boolean(period) && (options.enabled ?? true),
    staleTime: 2 * 60 * 1000
  });
}

export function useFiscalRanking(params: { jenis?: string; period: string | undefined; top?: number }, options: { enabled?: boolean } = {}) {
  const { jenis = "pendapatan", period, top } = params;
  return useQuery({
    queryKey: ["fiscal-ranking", jenis, period ?? null, top ?? null],
    queryFn: () => apiClient.getFiscalRanking({ jenis, period: period as string, top }),
    enabled: Boolean(period) && (options.enabled ?? true),
    staleTime: 2 * 60 * 1000
  });
}

export function useSurplusDeficit(period: string | undefined, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["surplus-deficit", period ?? null],
    queryFn: () => apiClient.getSurplusDeficit(period as string),
    enabled: Boolean(period) && (options.enabled ?? true),
    staleTime: 2 * 60 * 1000
  });
}

export function useRegionRiskDetail(regionId: string | null | undefined, period: string | undefined) {
  return useQuery({
    queryKey: ["region-risk-detail", regionId ?? null, period ?? null],
    queryFn: () => apiClient.getRegionRiskDetail(regionId as string, period as string),
    enabled: Boolean(regionId) && Boolean(period),
    staleTime: 2 * 60 * 1000
  });
}
