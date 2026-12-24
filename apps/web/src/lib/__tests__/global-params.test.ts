import { describe, expect, it } from "vitest";

import { globalSearch, pickGlobalParams } from "../global-params";

describe("pickGlobalParams", () => {
  it("keeps period, region, public and scenario", () => {
    const params = pickGlobalParams("?period=2026-08&region=Aceh&public=1&scenario=demo");
    expect(params.get("period")).toBe("2026-08");
    expect(params.get("region")).toBe("Aceh");
    expect(params.get("public")).toBe("1");
    expect(params.get("scenario")).toBe("demo");
  });

  it("drops page-local params such as status, page and q", () => {
    const params = pickGlobalParams("?status=pending&page=3&q=bandung&period=2026-08&tab=riwayat");
    expect([...params.keys()]).toEqual(["period"]);
  });

  it("handles empty input", () => {
    expect(pickGlobalParams("").toString()).toBe("");
    expect(pickGlobalParams("?").toString()).toBe("");
    expect(globalSearch("")).toBe("");
    expect(globalSearch("?status=pending")).toBe("");
  });

  it("formats a search string with a leading question mark", () => {
    expect(globalSearch("?page=2&period=2026-08&public=1")).toBe("?period=2026-08&public=1");
  });
});
