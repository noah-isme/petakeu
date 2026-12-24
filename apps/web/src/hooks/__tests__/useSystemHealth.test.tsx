import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createTestQueryClient } from "../../test/render";
import { SYSTEM_HEALTH_QUERY_KEY, useSystemHealth } from "../useSystemHealth";

import type { ReactNode } from "react";

function wrapper() {
  const queryClient = createTestQueryClient();
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  }
  return { queryClient, Wrapper };
}

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("useSystemHealth", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns a healthy payload from a 200 response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse(
        {
          data: {
            status: "healthy",
            checks: { database: { status: "healthy", latencyMs: 4 } },
            timestamp: "2026-11-01T08:00:00.000Z",
            uptime: 100
          }
        },
        200
      )
    );
    const { Wrapper, queryClient } = wrapper();
    const { result } = renderHook(() => useSystemHealth(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.status).toBe("healthy");
    expect(result.current.data?.checks.database).toEqual({ status: "healthy", latencyMs: 4 });
    expect(queryClient.getQueryData(SYSTEM_HEALTH_QUERY_KEY)).toEqual(result.current.data);
  });

  it("parses the 503 body as unhealthy instead of failing", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse(
        {
          data: {
            status: "unhealthy",
            checks: { database: { status: "unhealthy", error: "connection refused" }, redis: { status: "healthy" } },
            timestamp: "2026-11-01T08:00:00.000Z",
            uptime: 10
          }
        },
        503
      )
    );
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useSystemHealth(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.status).toBe("unhealthy");
    expect(result.current.data?.checks.database.error).toBe("connection refused");
  });

  it("maps a network error to unknown", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useSystemHealth(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ status: "unknown", checks: {}, timestamp: null, uptime: null });
  });

  it("does not fetch while disabled", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useSystemHealth({ enabled: false }), { wrapper: Wrapper });

    expect(result.current.fetchStatus).toBe("idle");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
