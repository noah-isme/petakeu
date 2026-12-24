import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { QueryState, queryStateProps } from "../QueryState";

const base = { isLoading: false, isError: false, isEmpty: false };

describe("QueryState", () => {
  it("renders children when ready", () => {
    render(<QueryState {...base}><p>isi</p></QueryState>);
    expect(screen.getByText("isi")).toBeInTheDocument();
  });

  it("prefers error over loading and empty, and retries", () => {
    const onRetry = vi.fn();
    render(
      <QueryState isLoading isError isEmpty error={new Error("boom")} onRetry={onRetry}>
        <p>isi</p>
      </QueryState>
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Gagal memuat data.");
    expect(screen.getByRole("alert")).toHaveTextContent("boom");
    expect(screen.queryByText("isi")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("prefers loading over empty", () => {
    render(<QueryState {...base} isLoading isEmpty><p>isi</p></QueryState>);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Memuat data…");
    expect(status).toHaveAttribute("aria-busy", "true");
  });

  it("renders the empty state", () => {
    render(<QueryState {...base} isEmpty emptyDescription="Coba lagi nanti"><p>isi</p></QueryState>);
    expect(screen.getByRole("status")).toHaveTextContent("Belum ada data.");
    expect(screen.getByText("Coba lagi nanti")).toBeInTheDocument();
  });
});

describe("queryStateProps", () => {
  it("keeps stale data rendering children", () => {
    const props = queryStateProps({ isLoading: true, isError: true, data: [1] }, false);
    expect(props.isLoading).toBe(false);
    expect(props.isError).toBe(false);
  });

  it("flags loading and error without data and wires refetch", () => {
    const refetch = vi.fn();
    const props = queryStateProps({ isLoading: false, isError: true, data: undefined, refetch }, true);
    expect(props.isError).toBe(true);
    props.onRetry?.();
    expect(refetch).toHaveBeenCalled();
  });
});
