import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useFocusTrap } from "../../hooks/useFocusTrap";

import { Button } from "./button";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /**
   * Styles the confirm button as destructive. Defaults to `true`. Callers confirming a
   * non-destructive action (period lock, non-empty scope save, target save) must pass
   * `destructive={false}`.
   */
  destructive?: boolean;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Accessible modal confirmation (replaces the native browser confirm). Renders nothing while closed.
 * `description` accepts any `ReactNode`; `destructive` defaults to `true` (pass `false` for
 * non-destructive confirmations).
 */
export function ConfirmDialog(props: ConfirmDialogProps) {
  if (!props.open) return null;
  return <ConfirmDialogPanel {...props} />;
}

function ConfirmDialogPanel({
  title,
  description,
  confirmLabel = "Hapus",
  cancelLabel = "Batal",
  destructive = true,
  pending = false,
  onConfirm,
  onCancel
}: ConfirmDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useFocusTrap(panelRef, { active: true, initialFocusRef: cancelRef, onEscape: onCancel });

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 dark:bg-black/70" data-testid="confirm-dialog-scrim" onClick={onCancel} />
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className="relative w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl dark:border dark:border-slate-700 dark:bg-slate-900"
      >
        <h2 id={titleId} className="text-sm font-extrabold text-slate-900 dark:text-slate-100">{title}</h2>
        {description && <div id={descriptionId} className="mt-2 text-xs text-slate-600 dark:text-slate-300">{description}</div>}
        <div className="mt-4 flex justify-end gap-2">
          <Button ref={cancelRef} type="button" size="sm" variant="outline" disabled={pending} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button type="button" size="sm" variant={destructive ? "destructive" : "default"} disabled={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
