import { render, type RenderOptions, type RenderResult } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

import { ToastProvider } from "../hooks/useToast";

import type { ReactElement, ReactNode } from "react";

export interface RenderWithProvidersOptions extends Omit<RenderOptions, "wrapper"> {
  /** Router history entries (default `["/"]`). */
  initialEntries?: string[];
  /** Supply your own client to pre-seed or inspect the cache; defaults to one with retries off. */
  queryClient?: QueryClient;
}

export type RenderWithProvidersResult = RenderResult & { queryClient: QueryClient };

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false }
    }
  });
}

/**
 * Render inside the app's providers: React Query (retry off), `MemoryRouter` and `ToastProvider`.
 * Mock the API/hooks with `vi.mock` as the existing tests do; no MSW server is started here.
 */
export function renderWithProviders(
  ui: ReactElement,
  { initialEntries = ["/"], queryClient = createTestQueryClient(), ...options }: RenderWithProvidersOptions = {}
): RenderWithProvidersResult {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={initialEntries}>
          <ToastProvider>{children}</ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );
  }

  return { ...render(ui, { wrapper: Wrapper, ...options }), queryClient };
}
