import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLocation } from "react-router-dom";

import { DEFAULT_DARK_TILES, DEFAULT_LIGHT_TILES } from "../../lib/map-tiles";
import { renderWithProviders } from "../../test/render";
import { MapPage, type MapStatus } from "../MapPage";
import { MAP_PALETTE } from "../MapRoute";

import { QUANTILE_RANGES, makeChoropleth } from "./map-test-fixtures";

import type { ComponentProps, ReactNode } from "react";

vi.mock("../../lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/auth")>();
  return { ...actual, useAdminAccess: () => ({ role: "viewer", isAdmin: false }) };
});

vi.mock("../../hooks/useAnalytics", () => ({
  useAnalytics: () => ({
    data: {
      monthlyTrend: [{ period: "2025-08", actual: 90, target: 100 }],
      yoyComparison: [{ growthPercentage: 12.5, previousActual: 100, actual: 112.5 }],
      targetVsActual: [
        { regionId: "city-surabaya", regionName: "Kota Surabaya", rank: 1, target: 100, actual: 90, achievementPercentage: 90, yoyPercentage: 5 }
      ]
    },
    isError: false,
    isPlaceholderData: false,
    refetch: vi.fn()
  })
}));

vi.mock("../../hooks/useMapPanels", () => ({
  useWatchlist: () => ({ data: [], isError: false, refetch: vi.fn() }),
  useLeague: () => ({
    data: [{ regionId: "city-surabaya", regionName: "Kota Surabaya", rank: 1, tier: "gold", score: 91, badges: [] }],
    isError: false,
    refetch: vi.fn()
  })
}));

vi.mock("../../hooks/useRegions", () => ({
  useRegions: () => ({ data: [], isError: false })
}));

vi.mock("../../components/dashboard/SavedViewsMenu", () => ({ SavedViewsMenu: () => null }));
vi.mock("../../components/dashboard/AlertBanner", () => ({ AlertBanner: () => null }));

vi.mock("react-leaflet", () => ({
  MapContainer: ({ children }: { children: ReactNode }) => <div data-testid="leaflet-map">{children}</div>,
  TileLayer: ({ url, attribution }: { url: string; attribution: string }) => (
    <div data-testid="tile-layer" data-url={url} data-attribution={attribution} />
  ),
  GeoJSON: () => <div data-testid="geojson" />,
  useMap: () => ({ fitBounds: vi.fn(), invalidateSize: vi.fn(), getContainer: () => document.createElement("div") })
}));

const legend = QUANTILE_RANGES.map((range, classIndex) => ({
  classIndex,
  color: MAP_PALETTE[classIndex],
  label: range.label,
  range: [range.min, range.max] as [number, number]
}));

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function renderPage(overrides: Partial<ComponentProps<typeof MapPage>> = {}) {
  const status: MapStatus = overrides.status ?? "success";
  return renderWithProviders(
    <>
      <MapPage
        period="2025-08"
        isPublic={false}
        status={status}
        featureCollection={status === "success" ? makeChoropleth() : null}
        dataUpdatedAt={Date.UTC(2025, 7, 31, 3, 0)}
        legend={legend}
        legendHighlight={null}
        activeRegion={null}
        selectedRegionName={null}
        onRegionFocus={vi.fn()}
        onHoverLegend={vi.fn()}
        onRetry={vi.fn()}
        onClassificationChange={vi.fn()}
        {...overrides}
      />
      <LocationProbe />
    </>,
    { initialEntries: ["/map?period=2025-08"] }
  );
}

const iconOnlyButtons = () => screen.getAllByRole("button").filter((button) => (button.textContent ?? "").trim() === "");

describe("MapPage", () => {
  describe("YTD gauge (Step 2.1)", () => {
    it("mounts the YTD gauge for viewer+", () => {
      renderPage();
      expect(screen.getByRole("heading", { name: "Capaian target tahun berjalan" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Capaian Realisasi Bulan Ini" })).toBeInTheDocument();
    });

    it("shows Data terbatas for public", () => {
      renderPage({ isPublic: true });
      const gauge = screen.getByRole("heading", { name: "Capaian target tahun berjalan" }).closest("section")!;
      expect(within(gauge).getAllByText("Data terbatas").length).toBeGreaterThan(0);
    });
  });

  const clearDark = () => {
    if (document.documentElement.classList.contains("dark")) document.documentElement.classList.remove("dark");
  };
  beforeEach(clearDark);
  afterEach(clearDark);

  describe("copy (C.2 d–e)", () => {
    it("labels the reports button honestly and keeps its navigation", async () => {
      const user = userEvent.setup();
      renderPage();
      const button = screen.getByRole("button", { name: "Buka halaman laporan untuk periode ini" });
      expect(button).toHaveTextContent("Buat Laporan");
      expect(screen.queryByText("Ekspor Laporan")).not.toBeInTheDocument();
      await user.click(button);
      expect(screen.getByTestId("location")).toHaveTextContent("/reports?period=2025-08");
    });

    it("uses Indonesian map, table and league copy", () => {
      renderPage({ classification: "jenks" });
      expect(screen.getByRole("heading", { name: "Peta Panas Realisasi Spasial" })).toBeInTheDocument();
      expect(screen.getByTestId("map-classification-badge")).toHaveTextContent("Klasifikasi Jenks");
      expect(screen.queryByText(/Heatmap|PostGIS|QUANTILES|\(IDR\)/)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Target \(Rp\)/ })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Realisasi \(Rp\)/ })).toBeInTheDocument();
      expect(screen.getByText("1 Emas")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Tutup legenda" })).toBeInTheDocument();
      const yoy = screen.getByTestId("kpi-yoy");
      expect(yoy).toHaveAttribute("title", "Tahun ke tahun");
      expect(yoy.getAttribute("aria-label")).toMatch(/^Pertumbuhan tahun ke tahun /);
    });

    it("does not mount the info/legend HUDs while not in the success state", () => {
      renderPage({ status: "loading" });
      expect(screen.queryByText("Wilayah Dipilih")).not.toBeInTheDocument();
      expect(screen.queryByText("Skala Kuantil Pendapatan")).not.toBeInTheDocument();
    });
  });

  describe("mobile + touch + dark tiles (C.4)", () => {
    it("lifts the map card above the KPIs below lg and uses a 2×2 KPI grid", () => {
      renderPage();
      const mapCard = screen.getByTestId("map-card");
      expect(mapCard).toHaveClass("order-first", "lg:order-none");
      expect(screen.getByTestId("kpi-grid")).toHaveClass("grid-cols-2", "lg:grid-cols-4");
      // The map card is a flex item of the same column as the KPI grid (display: contents in between).
      const layout = screen.getByTestId("map-layout");
      expect(layout).toHaveClass("flex", "flex-col");
      expect(layout.contains(screen.getByTestId("kpi-grid"))).toBe(true);
      expect(mapCard.parentElement).toHaveClass("contents");
      expect(mapCard.parentElement?.parentElement).toHaveClass("contents");
      expect(mapCard.parentElement?.parentElement?.parentElement).toBe(layout);
    });

    it("gives every icon-only button in MapPage/LegendCard/InfoCard a 44px hit area", () => {
      renderPage();
      const buttons = iconOnlyButtons();
      expect(buttons.length).toBeGreaterThanOrEqual(6);
      expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(
        expect.arrayContaining([
          "Detail Realisasi Nominal",
          "Detail Setoran Bersih",
          "Detail Potongan 15%",
          "Detail Wilayah Spasial",
          "Tutup legenda",
          "Tutup rincian"
        ])
      );
      for (const button of buttons) {
        const big = button.classList.contains("h-11") && button.classList.contains("w-11");
        const minBig = button.classList.contains("min-h-11") && button.classList.contains("min-w-11");
        expect(big || minBig, `${button.getAttribute("aria-label")} is under 44px`).toBe(true);
      }
    });

    it("switches the tile layer when the dark class toggles on <html>", async () => {
      renderPage();
      expect(screen.getByTestId("tile-layer")).toHaveAttribute("data-url", DEFAULT_LIGHT_TILES.url);
      await act(async () => {
        document.documentElement.classList.add("dark");
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(screen.getByTestId("tile-layer")).toHaveAttribute("data-url", DEFAULT_DARK_TILES.url);
      expect(screen.getByTestId("tile-layer").getAttribute("data-attribution")).toContain("CARTO");
      await act(async () => {
        document.documentElement.classList.remove("dark");
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(screen.getByTestId("tile-layer")).toHaveAttribute("data-url", DEFAULT_LIGHT_TILES.url);
    });
  });

  describe("table view (C.3)", () => {
    it("renders the region table in place of the canvas", async () => {
      const user = userEvent.setup();
      renderPage();
      await user.click(screen.getByRole("radio", { name: "Tabel" }));
      const canvas = screen.getByTestId("map-canvas");
      expect(within(canvas).queryByTestId("leaflet-map")).not.toBeInTheDocument();
      expect(within(canvas).getByTestId("region-table")).toBeInTheDocument();
      expect(within(canvas).queryByText("Skala Kuantil Pendapatan")).not.toBeInTheDocument();
    });
  });
});
