import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, screen } from "@testing-library/react";

import { TOAST_DURATION_MS, ToastProvider, useToast } from "../useToast";

function Trigger({ kind, message }: { kind: "success" | "error" | "info"; message: string }) {
  const { addToast } = useToast();
  return (
    <button type="button" onClick={() => addToast(kind, message)}>
      tambah
    </button>
  );
}

describe("useToast", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("throws outside the provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => renderHook(() => useToast())).toThrow(/ToastProvider/);
    spy.mockRestore();
  });

  it("renders a toast inside a polite live region and auto-dismisses it", () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger kind="success" message="Tersimpan." />
      </ToastProvider>
    );

    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "false");

    act(() => {
      screen.getByRole("button", { name: "tambah" }).click();
    });
    expect(screen.getByText("Tersimpan.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();

    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS + 1);
    });
    expect(screen.queryByText("Tersimpan.")).toBeNull();
  });

  it("marks error toasts as role=alert", () => {
    render(
      <ToastProvider>
        <Trigger kind="error" message="Gagal menyimpan." />
      </ToastProvider>
    );
    act(() => {
      screen.getByRole("button", { name: "tambah" }).click();
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Gagal menyimpan.");
  });

  it("dismisses a toast via its close button", () => {
    render(
      <ToastProvider>
        <Trigger kind="info" message="Info." />
      </ToastProvider>
    );
    act(() => {
      screen.getByRole("button", { name: "tambah" }).click();
    });
    act(() => {
      screen.getByRole("button", { name: /Tutup notifikasi/ }).click();
    });
    expect(screen.queryByText("Info.")).toBeNull();
  });
});
