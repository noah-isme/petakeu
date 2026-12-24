import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ClassificationToggle } from "../ClassificationToggle";
import { MapViewToggle } from "../MapViewToggle";
import { useIsDarkClass } from "../useIsDarkClass";

describe("MapViewToggle", () => {
  it("is a radio group with Peta | Tabel and arrow-key selection", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MapViewToggle value="peta" onChange={onChange} />);
    expect(screen.getByRole("radiogroup", { name: "Tampilan peta" })).toBeInTheDocument();
    const peta = screen.getByRole("radio", { name: "Peta" });
    expect(peta).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Tabel" })).toHaveAttribute("tabindex", "-1");
    peta.focus();
    await user.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenLastCalledWith("tabel");
    await user.click(screen.getByRole("radio", { name: "Peta" }));
    expect(onChange).toHaveBeenLastCalledWith("peta");
  });
});

describe("ClassificationToggle", () => {
  it("switches between Kuantil and Jenks", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ClassificationToggle value="quantile" onChange={onChange} />);
    expect(screen.getByRole("radiogroup", { name: "Metode klasifikasi" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Jenks" }));
    expect(onChange).toHaveBeenCalledWith("jenks");
  });

  it("can be disabled with an explanation", () => {
    render(<ClassificationToggle value="quantile" onChange={vi.fn()} disabled disabledReason="Tidak tersedia" />);
    expect(screen.getByRole("radiogroup")).toHaveAttribute("title", "Tidak tersedia");
    expect(screen.getByRole("radio", { name: "Jenks" })).toBeDisabled();
  });
});

describe("useIsDarkClass", () => {
  afterEach(() => {
    if (document.documentElement.classList.contains("dark")) document.documentElement.classList.remove("dark");
  });

  it("follows the dark class on <html>", async () => {
    const { result } = renderHook(() => useIsDarkClass());
    expect(result.current).toBe(false);
    await act(async () => {
      document.documentElement.classList.add("dark");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(result.current).toBe(true);
    await act(async () => {
      document.documentElement.classList.remove("dark");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(result.current).toBe(false);
  });
});
