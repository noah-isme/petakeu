import { describe, expect, it } from "vitest";

import { pickSavedViewParams, savedViewHref } from "../saved-views";

describe("pickSavedViewParams", () => {
  it("keeps only the analytics whitelist", () => {
    expect(pickSavedViewParams("analytics", "?from=2025-01&to=2025-06&rank=growth&region=Bandung&foo=1")).toEqual({
      from: "2025-01",
      to: "2025-06",
      rank: "growth"
    });
  });

  it("keeps only period and region on the map", () => {
    expect(pickSavedViewParams("map", new URLSearchParams("period=2025-06&region=Kota+Bandung&rank=growth"))).toEqual({
      period: "2025-06",
      region: "Kota Bandung"
    });
  });

  it("preserves an empty bound", () => {
    expect(pickSavedViewParams("analytics", "from=&to=2025-06")).toEqual({ from: "", to: "2025-06" });
  });
});

describe("savedViewHref", () => {
  it("builds the page URL from whitelisted params only", () => {
    expect(savedViewHref({ page: "analytics", params: { from: "2025-01", to: "2025-06", rank: "growth", evil: "x" } })).toBe(
      "/analytics?from=2025-01&to=2025-06&rank=growth"
    );
  });

  it("returns the bare path when there are no params", () => {
    expect(savedViewHref({ page: "map", params: {} })).toBe("/map");
  });
});
