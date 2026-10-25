import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { useChoropleth } from "../hooks/useChoropleth";
import { formatCurrency } from "../lib/format";

import { MapPage, type MapStatus, type RegionStat } from "./MapPage";

import type { LegendItem } from "../components/dashboard/LegendCard";
import type { ToastKind } from "../components/dashboard/ToastContainer";

/** One colour per server quantile class (ADR-002: 5 classes). */
export const MAP_PALETTE = ["#0f4c5c", "#10b981", "#06b6d4", "#f59e0b", "#eab308"] as const;

interface MapRouteProps {
  period: string | undefined;
  isPublic: boolean;
  periodsStatus: "pending" | "error" | "success";
  selectedRegionName: string | null;
  onRetry: () => void;
  onToast?: (kind: ToastKind, message: string) => void;
}

/**
 * Owns the `/map` data: the choropleth query for the header's period, the
 * derived map status/legend, and the hover/selection state. Mounted only on
 * `/map`, so other routes do not fetch map geometry.
 */
export function MapRoute({ period, isPublic, periodsStatus, selectedRegionName, onRetry, onToast }: MapRouteProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [legendHighlight, setLegendHighlight] = useState<LegendItem | null>(null);
  const [activeRegion, setActiveRegion] = useState<RegionStat | null>(null);
  const choropleth = useChoropleth(period, { publicMode: isPublic });
  const data = choropleth.data;

  // Order matters: a disabled TanStack v5 query stays `isPending`, so "no
  // periods" is resolved before any pending check, and pending uses
  // `isLoading` (pending && fetching). A failed background refetch keeps the
  // last good map instead of replacing it with the error state.
  const status: MapStatus = (() => {
    if (periodsStatus === "error" || (choropleth.isError && !data)) return "error";
    if (periodsStatus === "success" && !period) return "empty";
    if (periodsStatus === "pending" || choropleth.isLoading || choropleth.isPlaceholderData) return "loading";
    if (!data) return "loading";
    if ((data.metadata?.legend?.ranges ?? []).length === 0) return "empty";
    return "success";
  })();

  // Honour a server-forced redaction even if the client-side role lookup disagrees.
  const effectivePublic = isPublic || data?.metadata?.public === true;
  const featureCollection = status === "success" && data ? data : null;

  const legendItems = useMemo<LegendItem[]>(() => {
    if (!featureCollection) return [];
    return (featureCollection.metadata.legend?.ranges ?? []).map((range, index) => {
      const hasBounds = range.min !== undefined && range.max !== undefined;
      return {
        classIndex: index,
        color: MAP_PALETTE[index] ?? MAP_PALETTE[MAP_PALETTE.length - 1],
        range: hasBounds ? [range.min as number, range.max as number] : undefined,
        label:
          !effectivePublic && hasBounds
            ? `${formatCurrency(range.min as number)} - ${formatCurrency(range.max as number)}`
            : range.label
      };
    });
  }, [featureCollection, effectivePublic]);

  useEffect(() => {
    setLegendHighlight(null);
  }, [period, effectivePublic]);

  // Drop a ?region= that does not exist in this period's features.
  useEffect(() => {
    if (!featureCollection || !selectedRegionName) return;
    if (featureCollection.features.some((feature) => feature.properties.name === selectedRegionName)) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("region");
    setSearchParams(nextParams, { replace: true });
  }, [featureCollection, searchParams, selectedRegionName, setSearchParams]);

  useEffect(() => {
    if (!onToast) return;
    if (status === "error") onToast("error", "Gagal memuat data peta.");
    if (status === "empty" && periodsStatus === "success") onToast("info", "Belum ada data untuk periode ini.");
    // Toast once per transition into a terminal state for a period.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, period]);

  const handleRegionFocus = useCallback((region: RegionStat | null) => {
    setActiveRegion(region);
  }, []);

  const handleRetry = useCallback(() => {
    void choropleth.refetch();
    onRetry();
  }, [choropleth, onRetry]);

  return (
    <MapPage
      period={period}
      isPublic={effectivePublic}
      status={status}
      featureCollection={featureCollection}
      dataUpdatedAt={choropleth.dataUpdatedAt}
      legend={legendItems}
      legendHighlight={legendHighlight}
      activeRegion={activeRegion}
      selectedRegionName={selectedRegionName}
      onRegionFocus={handleRegionFocus}
      onHoverLegend={setLegendHighlight}
      onRetry={handleRetry}
    />
  );
}
