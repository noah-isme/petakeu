import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handlers } from "../../mocks/handlers";
import { MapDashboard } from "../MapDashboard";

// Leaflet and the recharts summary panel are not under test here.
vi.mock("../../components/MapView", () => ({ MapView: () => <div data-testid="map-view" /> }));
vi.mock("../../components/RegionDetailPanel", () => ({ RegionDetailPanel: () => <div data-testid="region-detail-panel" /> }));

const TOKEN = "test-token";
const requests: Array<{ url: URL; authorization: string | null }> = [];

function renderDashboard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MapDashboard />
    </QueryClientProvider>
  );
}

function openTab(label: string) {
  const button = screen
    .getAllByText(label)
    .map((element) => element.closest("button"))
    .find((element): element is HTMLButtonElement => element !== null);
  fireEvent.click(button as HTMLButtonElement);
}

function requestsTo(pathSuffix: string) {
  return requests.filter((request) => request.url.pathname.endsWith(pathSuffix));
}

describe("MapDashboard (MSW mode)", () => {
  beforeEach(() => {
    requests.length = 0;
    window.localStorage.setItem("petakeu.access_token", TOKEN);
    vi.stubGlobal("scrollTo", vi.fn());
    // Route every request through the MSW handlers, recording what was sent.
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      // jsdom's AbortSignal is not accepted by Node's Request, so rebuild without it.
      const headers = new Headers(init?.headers);
      const url = new URL(String(input instanceof Request ? input.url : input));
      requests.push({ url, authorization: headers.get("Authorization") });
      const response = await getResponse(handlers, new Request(url, { method: init?.method ?? "GET", headers, body: init?.body ?? null }));
      return response ?? new Response("not mocked", { status: 404 });
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("renders the fiscal tab from /rank and /surplus-defisit with sortable headers", async () => {
    renderDashboard();
    openTab("Dasbor Keuangan");

    const heading = await screen.findByRole("heading", { name: "Peringkat Penerimaan" });
    const table = within(heading.parentElement as HTMLElement).getByRole("table");
    await waitFor(() => expect(within(table).getAllByRole("row").length).toBeGreaterThan(1));

    const realisasi = within(table).getByRole("columnheader", { name: /Realisasi/ });
    expect(realisasi).toHaveAttribute("aria-sort", "none");
    fireEvent.click(within(realisasi).getByRole("button"));
    expect(realisasi).toHaveAttribute("aria-sort", "descending");

    expect(requestsTo("/rank")[0].url.searchParams.get("period")).toBe("2025-08");
    expect(requestsTo("/surplus-defisit")[0].url.searchParams.get("periode")).toBe("2025-08");
  });

  it("renders the RankFin tab from /rankfin/league", async () => {
    renderDashboard();
    openTab("RankFin");

    const heading = await screen.findByRole("heading", { name: "Peringkat Lengkap" });
    const table = within(heading.parentElement as HTMLElement).getByRole("table");
    await waitFor(() => expect(within(table).getAllByRole("row").length).toBeGreaterThan(1));
    expect(within(table).getByRole("columnheader", { name: /Skor/ })).toHaveAttribute("aria-sort", "none");
    expect(requestsTo("/rankfin/league")[0].url.searchParams.get("periode")).toBe("2025-08");
  });

  it("renders the DefisitWatch tab and loads a region's risk detail", async () => {
    renderDashboard();
    openTab("DefisitWatch");

    await screen.findByRole("heading", { name: "Daftar Pantau Risiko" });
    const firstItem = await waitFor(() => {
      const items = document.querySelectorAll<HTMLElement>(".border-l-4");
      expect(items.length).toBeGreaterThan(0);
      return items[0];
    });
    fireEvent.click(firstItem);

    expect(await screen.findByText("Alasan Utama Risiko:")).toBeInTheDocument();
    const detailRequest = requests.find((request) => request.url.pathname.endsWith("/penjelasan"));
    expect(detailRequest?.url.searchParams.get("periode")).toBe("2025-08");
  });

  it("sends the Authorization header on every tab request and makes no request for closed tabs", async () => {
    renderDashboard();
    await waitFor(() => expect(requests.length).toBeGreaterThan(0));
    expect(requestsTo("/rank")).toHaveLength(0);
    expect(requestsTo("/rankfin/league")).toHaveLength(0);
    expect(requestsTo("/defisitwatch/watchlist")).toHaveLength(0);

    openTab("Dasbor Keuangan");
    await screen.findByRole("heading", { name: "Peringkat Penerimaan" });
    openTab("RankFin");
    await screen.findByRole("heading", { name: "Peringkat Lengkap" });
    openTab("DefisitWatch");
    await screen.findByRole("heading", { name: "Daftar Pantau Risiko" });

    const tabRequests = [
      ...requestsTo("/rank"),
      ...requestsTo("/surplus-defisit"),
      ...requestsTo("/rankfin/league"),
      ...requestsTo("/defisitwatch/watchlist")
    ];
    expect(tabRequests.length).toBeGreaterThanOrEqual(4);
    for (const request of tabRequests) {
      expect(request.authorization).toBe(`Bearer ${TOKEN}`);
    }
  });
});
