import { useEffect } from "react";
import { describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";

import { useUrlFilters, type UrlFilterSpec } from "../url-filters";

type Filters = { status: string; page: number; inactive: boolean };

const spec: UrlFilterSpec<Filters> = {
  status: { default: "all", parse: (raw) => (["all", "pending", "approved"].includes(raw) ? raw : null) },
  page: { default: 1, parse: (raw) => (/^\d+$/.test(raw) && Number(raw) >= 1 ? Math.min(Number(raw), 50) : null) },
  inactive: { default: false }
};

let api: { filters: Filters; setFilters: (patch: Partial<Filters>) => void; navigate: ReturnType<typeof useNavigate> };

function Probe() {
  const [filters, setFilters] = useUrlFilters<Filters>(spec);
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    api = { filters, setFilters, navigate };
  });
  return <output data-testid="search">{location.search}</output>;
}

function renderAt(entry: string) {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Probe />
    </MemoryRouter>
  );
}

const search = () => new URLSearchParams(screen.getByTestId("search").textContent ?? "");

describe("useUrlFilters", () => {
  it("returns defaults when keys are absent", () => {
    renderAt("/admin/approvals");
    expect(api.filters).toEqual({ status: "all", page: 1, inactive: false });
  });

  it("round-trips typed values through the URL", () => {
    renderAt("/admin/approvals");
    act(() => api.setFilters({ status: "pending", page: 3, inactive: true }));
    expect(search().get("status")).toBe("pending");
    expect(search().get("page")).toBe("3");
    expect(search().get("inactive")).toBe("1");
    expect(api.filters).toEqual({ status: "pending", page: 3, inactive: true });
  });

  it("omits keys equal to their default", () => {
    renderAt("/admin/approvals?status=pending&page=2");
    act(() => api.setFilters({ status: "all", page: 1 }));
    expect(search().has("status")).toBe(false);
    expect(search().has("page")).toBe(false);
    expect(screen.getByTestId("search").textContent).toBe("");
  });

  it("preserves unrelated params", () => {
    renderAt("/uploads?period=2026-08&region=Aceh&upload=abc&public=1&scenario=demo");
    act(() => api.setFilters({ status: "approved" }));
    const params = search();
    expect(params.get("period")).toBe("2026-08");
    expect(params.get("region")).toBe("Aceh");
    expect(params.get("upload")).toBe("abc");
    expect(params.get("public")).toBe("1");
    expect(params.get("scenario")).toBe("demo");
    expect(params.get("status")).toBe("approved");
  });

  it("falls back to the default for invalid values and clamps via parse", () => {
    renderAt("/admin/approvals?status=bogus&page=-4&inactive=maybe");
    expect(api.filters).toEqual({ status: "all", page: 1, inactive: false });
    act(() => api.navigate("/admin/approvals?page=999"));
    expect(api.filters.page).toBe(50);
  });

  it("composes two patches written in the same tick", () => {
    renderAt("/admin/approvals?period=2026-08");
    act(() => {
      api.setFilters({ status: "pending" });
      api.setFilters({ page: 4 });
    });
    const params = search();
    expect(params.get("status")).toBe("pending");
    expect(params.get("page")).toBe("4");
    expect(params.get("period")).toBe("2026-08");
  });

  it("builds on the new search after an external navigation", () => {
    renderAt("/admin/approvals?status=pending");
    act(() => api.navigate("/admin/approvals?period=2026-09&page=2"));
    act(() => api.setFilters({ inactive: true }));
    const params = search();
    expect(params.get("period")).toBe("2026-09");
    expect(params.get("page")).toBe("2");
    expect(params.get("inactive")).toBe("1");
    expect(params.has("status")).toBe(false);
  });
});
