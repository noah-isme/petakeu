import { useEffect, useRef, type RefObject } from "react";

export interface FocusTrapOptions {
  active: boolean; // callers pass `open && isRendered` for animated components
  initialFocusRef?: RefObject<HTMLElement | null>; // default: first tabbable in the container
  onEscape?: () => void;
  returnFocus?: boolean; // default true: refocus the element that was active at activation
}

const TABBABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])'
].join(", ");

interface TrapHandle {
  container: HTMLElement;
  options: { current: FocusTrapOptions };
  returnTarget: HTMLElement | null;
}

/** Module-level stack of active traps; only the topmost handles keys. */
const trapStack: TrapHandle[] = [];
let listenerAttached = false;

function isVisible(element: HTMLElement): boolean {
  if (element.hidden || element.closest("[hidden]")) return false;
  if (element.closest('[aria-hidden="true"]')) return false;
  if (typeof element.checkVisibility === "function" && !element.checkVisibility()) return false;
  return true;
}

function getTabbables(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter(isVisible);
}

function handleDocumentKeyDown(event: KeyboardEvent) {
  const top = trapStack[trapStack.length - 1];
  if (!top) return;

  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    top.options.current.onEscape?.();
    return;
  }

  if (event.key !== "Tab") return;

  const tabbables = getTabbables(top.container);
  if (tabbables.length === 0) {
    event.preventDefault();
    return;
  }

  const first = tabbables[0];
  const last = tabbables[tabbables.length - 1];
  const current = document.activeElement;

  if (!(current instanceof Node) || !top.container.contains(current)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }

  if (event.shiftKey && current === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && current === last) {
    event.preventDefault();
    first.focus();
  }
}

function syncListener() {
  if (trapStack.length > 0 && !listenerAttached) {
    document.addEventListener("keydown", handleDocumentKeyDown, true);
    listenerAttached = true;
  } else if (trapStack.length === 0 && listenerAttached) {
    document.removeEventListener("keydown", handleDocumentKeyDown, true);
    listenerAttached = false;
  }
}

function activateTrap(container: HTMLElement, options: { current: FocusTrapOptions }): TrapHandle {
  const activeElement = document.activeElement;
  const handle: TrapHandle = {
    container,
    options,
    returnTarget: activeElement instanceof HTMLElement ? activeElement : null
  };
  trapStack.push(handle);
  syncListener();

  const initial = options.current.initialFocusRef?.current ?? getTabbables(container)[0];
  initial?.focus();
  return handle;
}

function deactivateTrap(handle: TrapHandle) {
  const index = trapStack.indexOf(handle);
  if (index !== -1) trapStack.splice(index, 1);
  syncListener();

  const { returnTarget } = handle;
  if (handle.options.current.returnFocus !== false && returnTarget?.isConnected) {
    returnTarget.focus();
  }
}

/** Test helper: drops every active trap without restoring focus. */
export function __resetFocusTrapStackForTests() {
  trapStack.length = 0;
  syncListener();
}

/**
 * Traps Tab/Shift+Tab focus inside `containerRef` while `options.active` is true and the
 * container is mounted, routes Escape to `onEscape` (without letting it propagate), and
 * restores focus to the previously focused element on deactivation. Nested traps form a
 * stack: only the topmost handles keys.
 */
export function useFocusTrap(containerRef: RefObject<HTMLElement | null>, options: FocusTrapOptions): void {
  const optionsRef = useRef(options);
  const trapRef = useRef<TrapHandle | null>(null);

  // No dependency array: activation depends on both `active` and `containerRef.current`,
  // and a ref change does not re-render, so re-check after every commit.
  useEffect(() => {
    optionsRef.current = options;
    const container = options.active ? containerRef.current : null;
    const current = trapRef.current;
    if (current?.container === container) return;

    if (current) {
      trapRef.current = null;
      deactivateTrap(current);
    }
    if (container) {
      trapRef.current = activateTrap(container, optionsRef);
    }
  });

  useEffect(
    () => () => {
      const current = trapRef.current;
      if (current) {
        trapRef.current = null;
        deactivateTrap(current);
      }
    },
    []
  );
}
