import { afterEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_DARK_TILES, DEFAULT_LIGHT_TILES, getTileConfig } from "../map-tiles";

describe("getTileConfig", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to OpenStreetMap for light and CARTO dark_all for dark", () => {
    vi.stubEnv("VITE_MAP_TILE_URL", "");
    vi.stubEnv("VITE_MAP_TILE_URL_DARK", "");
    expect(getTileConfig("light")).toEqual(DEFAULT_LIGHT_TILES);
    expect(DEFAULT_LIGHT_TILES.url).toContain("tile.openstreetmap.org");
    expect(getTileConfig("dark")).toEqual(DEFAULT_DARK_TILES);
    expect(DEFAULT_DARK_TILES.url).toContain("basemaps.cartocdn.com/dark_all");
    expect(DEFAULT_DARK_TILES.attribution).toContain("OpenStreetMap");
    expect(DEFAULT_DARK_TILES.attribution).toContain("CARTO");
  });

  it("reads the light and dark env overrides independently", () => {
    vi.stubEnv("VITE_MAP_TILE_URL", "https://tiles.example/light/{z}/{x}/{y}.png");
    vi.stubEnv("VITE_MAP_TILE_ATTRIBUTION", "Light credit");
    vi.stubEnv("VITE_MAP_TILE_URL_DARK", "https://tiles.example/dark/{z}/{x}/{y}.png");
    vi.stubEnv("VITE_MAP_TILE_ATTRIBUTION_DARK", "Dark credit");
    expect(getTileConfig("light")).toEqual({ url: "https://tiles.example/light/{z}/{x}/{y}.png", attribution: "Light credit" });
    expect(getTileConfig("dark")).toEqual({ url: "https://tiles.example/dark/{z}/{x}/{y}.png", attribution: "Dark credit" });
  });

  it("keeps the default attribution when only a URL is configured", () => {
    vi.stubEnv("VITE_MAP_TILE_URL_DARK", "https://tiles.example/dark/{z}/{x}/{y}.png");
    vi.stubEnv("VITE_MAP_TILE_ATTRIBUTION_DARK", "  ");
    expect(getTileConfig("dark")).toEqual({
      url: "https://tiles.example/dark/{z}/{x}/{y}.png",
      attribution: DEFAULT_DARK_TILES.attribution
    });
  });
});
