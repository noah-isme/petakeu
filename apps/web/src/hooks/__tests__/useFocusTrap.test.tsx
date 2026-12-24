import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { __resetFocusTrapStackForTests, useFocusTrap } from "../useFocusTrap";

interface TrapProps {
  name: string;
  active: boolean;
  onEscape?: () => void;
  initialFocus?: boolean;
  children?: ReactNode;
}

function Trap({ name, active, onEscape, initialFocus = false, children }: TrapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const initialRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(containerRef, {
    active,
    onEscape,
    initialFocusRef: initialFocus ? initialRef : undefined
  });
  return (
    <div ref={containerRef} data-testid={`${name}-trap`}>
      <span aria-hidden="true">
        <button type="button">{name} aria-hidden</button>
      </span>
      <button type="button">{name} first</button>
      <button type="button" hidden>
        {name} hidden
      </button>
      <button type="button" ref={initialRef}>
        {name} middle
      </button>
      <button type="button" disabled>
        {name} disabled
      </button>
      <button type="button">{name} last</button>
      {children}
    </div>
  );
}

function Harness({ onEscape, initialFocus }: { onEscape?: () => void; initialFocus?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Opener
      </button>
      <button type="button" onClick={() => setOpen(false)}>
        Outside close
      </button>
      {open && (
        <Trap
          name="dialog"
          active={open}
          initialFocus={initialFocus}
          onEscape={() => {
            onEscape?.();
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

const button = (name: string) => screen.getByRole("button", { name });

afterEach(() => {
  __resetFocusTrapStackForTests();
});

describe("useFocusTrap", () => {
  it("focuses the first visible tabbable on activation", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(button("Opener"));
    expect(button("dialog first")).toHaveFocus();
  });

  it("honours initialFocusRef", async () => {
    const user = userEvent.setup();
    render(<Harness initialFocus />);
    await user.click(button("Opener"));
    expect(button("dialog middle")).toHaveFocus();
  });

  it("wraps Tab from the last tabbable and Shift+Tab from the first, skipping hidden/disabled ones", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(button("Opener"));

    await user.tab();
    expect(button("dialog middle")).toHaveFocus();
    await user.tab();
    expect(button("dialog last")).toHaveFocus();
    await user.tab();
    expect(button("dialog first")).toHaveFocus();
    await user.tab({ shift: true });
    expect(button("dialog last")).toHaveFocus();
  });

  it("calls onEscape and stops Escape from reaching window listeners", async () => {
    const user = userEvent.setup();
    const onEscape = vi.fn();
    const windowListener = vi.fn();
    window.addEventListener("keydown", windowListener);
    try {
      render(<Harness onEscape={onEscape} />);
      await user.click(button("Opener"));
      windowListener.mockClear();
      await user.keyboard("{Escape}");
      expect(onEscape).toHaveBeenCalledTimes(1);
      expect(windowListener).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("keydown", windowListener);
    }
  });

  it("returns focus to the opener on deactivation", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(button("Opener"));
    expect(button("dialog first")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("dialog-trap")).not.toBeInTheDocument();
    expect(button("Opener")).toHaveFocus();
  });

  it("does not trap or handle keys while inactive", async () => {
    const user = userEvent.setup();
    const onEscape = vi.fn();
    render(<Trap name="idle" active={false} onEscape={onEscape} />);
    expect(document.body).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(onEscape).not.toHaveBeenCalled();
  });

  it("lets only the topmost of nested traps handle keys, then hands back to the outer trap", async () => {
    const user = userEvent.setup();
    const outerEscape = vi.fn();
    const innerEscape = vi.fn();

    function Nested() {
      const [innerOpen, setInnerOpen] = useState(false);
      return (
        <Trap name="outer" active onEscape={outerEscape}>
          <button type="button" onClick={() => setInnerOpen(true)}>
            Open inner
          </button>
          {innerOpen && (
            <Trap
              name="inner"
              active
              onEscape={() => {
                innerEscape();
                setInnerOpen(false);
              }}
            />
          )}
        </Trap>
      );
    }

    render(<Nested />);
    expect(button("outer first")).toHaveFocus();

    await user.click(button("Open inner"));
    expect(button("inner first")).toHaveFocus();

    const inner = screen.getByTestId("inner-trap");
    for (let i = 0; i < 5; i += 1) {
      await user.tab();
      expect(inner.contains(document.activeElement)).toBe(true);
    }
    await user.tab({ shift: true });
    expect(inner.contains(document.activeElement)).toBe(true);

    await user.keyboard("{Escape}");
    expect(innerEscape).toHaveBeenCalledTimes(1);
    expect(outerEscape).not.toHaveBeenCalled();
    expect(screen.queryByTestId("inner-trap")).not.toBeInTheDocument();
    expect(button("Open inner")).toHaveFocus();

    // Outer trap is topmost again: Tab from its last tabbable wraps to its first.
    await user.tab();
    expect(button("outer first")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(outerEscape).toHaveBeenCalledTimes(1);
  });
});
