import { describe, expect, it } from "vitest";
import { act, screen } from "@testing-library/react";
import { useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { useToast } from "../../hooks/useToast";
import { renderWithProviders } from "../render";

function ToastConsumer() {
  const { addToast } = useToast();
  return (
    <button type="button" onClick={() => addToast("success", "Berhasil disimpan.")}>
      simpan
    </button>
  );
}

function SearchParamsConsumer() {
  const [params, setParams] = useSearchParams();
  return (
    <div>
      <output data-testid="status">{params.get("status") ?? "none"}</output>
      <button type="button" onClick={() => setParams({ status: "approved" })}>
        ubah
      </button>
    </div>
  );
}

function QueryClientConsumer() {
  const client = useQueryClient();
  return <output data-testid="retry">{String(client.getDefaultOptions().queries?.retry)}</output>;
}

describe("renderWithProviders", () => {
  it("provides ToastProvider so useToast consumers render toasts", () => {
    renderWithProviders(<ToastConsumer />);
    act(() => {
      screen.getByRole("button", { name: "simpan" }).click();
    });
    expect(screen.getByText("Berhasil disimpan.")).toBeInTheDocument();
  });

  it("provides a MemoryRouter seeded from initialEntries for useSearchParams consumers", () => {
    renderWithProviders(<SearchParamsConsumer />, { initialEntries: ["/admin/approvals?status=pending"] });
    expect(screen.getByTestId("status")).toHaveTextContent("pending");
    act(() => {
      screen.getByRole("button", { name: "ubah" }).click();
    });
    expect(screen.getByTestId("status")).toHaveTextContent("approved");
  });

  it("returns the query client, with retries off by default", () => {
    const { queryClient } = renderWithProviders(<QueryClientConsumer />);
    expect(screen.getByTestId("retry")).toHaveTextContent("false");
    expect(queryClient.getDefaultOptions().queries?.retry).toBe(false);
  });
});
