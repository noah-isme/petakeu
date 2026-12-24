import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { Rupiah } from "../Rupiah";

const norm = (value: string | null) => (value ?? "").replace(/[\s\u00a0\u202f]+/g, " ");

describe("Rupiah", () => {
  it("renders the compact amount with the full amount in title and tabular digits", () => {
    render(<Rupiah value={16_840_000_000} />);
    const el = screen.getByText("Rp 16,8 M");
    expect(el).toHaveClass("tabular-nums");
    expect(norm(el.getAttribute("title"))).toBe("Rp 16.840.000.000");
  });

  it("renders the full amount when compact is false", () => {
    const { container } = render(<Rupiah value={16_840_000} compact={false} />);
    const el = container.querySelector("span")!;
    expect(norm(el.textContent)).toBe("Rp 16.840.000");
    expect(norm(el.getAttribute("title"))).toBe("Rp 16.840.000");
  });

  it("renders a dash for null, undefined and non-finite values", () => {
    const { rerender } = render(<Rupiah value={null} />);
    expect(screen.getByText("—")).not.toHaveAttribute("title");
    rerender(<Rupiah value={undefined} />);
    expect(screen.getByText("—")).toBeInTheDocument();
    rerender(<Rupiah value={Number.NaN} />);
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("hides the amount in public mode", () => {
    render(<Rupiah value={16_840_000_000} publicMode />);
    const el = screen.getByText("Data terbatas");
    expect(el).not.toHaveAttribute("title");
    expect(screen.queryByText(/Rp/)).toBeNull();
  });

  it("merges className", () => {
    render(<Rupiah value={950} className="text-right font-bold" />);
    expect(screen.getByText("Rp 950")).toHaveClass("tabular-nums", "text-right", "font-bold");
  });
});
