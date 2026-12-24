import { AlertCircle } from "lucide-react";

import type { ReactNode } from "react";

export interface QueryStateProps {
  isLoading: boolean;
  isError: boolean;
  error?: unknown;
  isEmpty: boolean;
  onRetry?: () => void;
  loadingLabel?: string;
  errorTitle?: string;
  emptyTitle?: string;
  emptyDescription?: ReactNode;
  compact?: boolean;
  children: ReactNode;
}

/**
 * Block-level loading / error / empty / ready switch. Precedence:
 * error -> loading -> empty -> children. Never render inside `<tbody>`.
 */
export function QueryState({
  isLoading,
  isError,
  error,
  isEmpty,
  onRetry,
  loadingLabel = "Memuat data…",
  errorTitle = "Gagal memuat data.",
  emptyTitle = "Belum ada data.",
  emptyDescription,
  compact = false,
  children
}: QueryStateProps) {
  const pad = compact ? "py-2" : "px-4 py-12";
  const text = compact ? "text-xs" : "text-sm";

  if (isError) {
    const message = error instanceof Error && error.message ? error.message : null;
    return (
      <div
        role="alert"
        className={`flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200 ${compact ? "p-2" : "mx-5 my-5 p-4 sm:mx-7"} ${text}`}
      >
        <AlertCircle className={`mt-0.5 shrink-0 ${compact ? "h-4 w-4" : "h-5 w-5"}`} aria-hidden="true" />
        <div className="flex-1">
          <p className="font-bold">{errorTitle}</p>
          {message && <p className="mt-1 text-rose-700 dark:text-rose-300">{message}</p>}
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 font-bold underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              Coba lagi
            </button>
          )}
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div role="status" aria-busy="true" className={`text-center text-slate-500 dark:text-slate-400 ${pad} ${text}`}>
        {loadingLabel}
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div role="status" className={`text-center ${pad}`}>
        <p className={`${compact ? "text-xs text-slate-500 dark:text-slate-400" : "font-semibold text-slate-700 dark:text-slate-200"}`}>{emptyTitle}</p>
        {emptyDescription && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{emptyDescription}</p>}
      </div>
    );
  }

  return <>{children}</>;
}

interface QueryLike {
  isLoading: boolean;
  isError: boolean;
  error?: unknown;
  data?: unknown;
  refetch?: () => unknown;
}

/** Map a React Query result; stale data keeps rendering children. */
export function queryStateProps(query: QueryLike, isEmpty: boolean) {
  const hasData = query.data !== undefined && query.data !== null;
  return {
    isLoading: query.isLoading && !hasData,
    isError: query.isError && !hasData,
    error: query.error,
    isEmpty,
    onRetry: query.refetch ? () => void query.refetch?.() : undefined
  };
}
