import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { __resetFocusTrapStackForTests } from "../../../hooks/useFocusTrap";
import { ConfirmDialog } from "../ConfirmDialog";

function setup(props: Partial<React.ComponentProps<typeof ConfirmDialog>> = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <ConfirmDialog open title="Hapus item?" description="Permanen." onConfirm={onConfirm} onCancel={onCancel} {...props} />
  );
  return { onConfirm, onCancel };
}

describe("ConfirmDialog", () => {
  afterEach(() => __resetFocusTrapStackForTests());

  it("renders nothing when closed", () => {
    setup({ open: false });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("exposes labelled alertdialog and focuses Cancel", () => {
    setup();
    const dialog = screen.getByRole("alertdialog", { name: "Hapus item?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("Permanen.");
    expect(screen.getByRole("button", { name: "Batal" })).toHaveFocus();
  });

  it("calls onCancel on Escape and scrim click", async () => {
    const { onCancel } = setup();
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByTestId("confirm-dialog-scrim"));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("calls onConfirm", async () => {
    const { onConfirm } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Hapus" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("accepts a ReactNode description and keeps it as the accessible description", () => {
    setup({
      description: (
        <>
          Pengguna akan melihat <strong>semua</strong> wilayah.
        </>
      )
    });
    const dialog = screen.getByRole("alertdialog", { name: "Hapus item?" });
    expect(dialog).toHaveAccessibleDescription("Pengguna akan melihat semua wilayah.");
    expect(screen.getByText("semua").tagName).toBe("STRONG");
  });

  it("uses a non-destructive confirm button when destructive is false", () => {
    setup({ destructive: false, confirmLabel: "Kunci periode" });
    expect(screen.getByRole("button", { name: "Kunci periode" })).toBeInTheDocument();
  });

  it("disables both buttons while pending", () => {
    setup({ pending: true });
    expect(screen.getByRole("button", { name: "Batal" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Hapus" })).toBeDisabled();
  });
});
