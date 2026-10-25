import * as Tooltip from "@radix-ui/react-tooltip";
import { Clock } from "lucide-react";

import { useFreshness } from "../../hooks/useFreshness";
import { formatUpdatedAt } from "../analytics/analytics-utils";

const REFRESH_NOTE = "Tampilan diperbarui otomatis setiap 15 menit";

/** "Data per …" chip: when the displayed data last changed (`GET /meta/freshness`). */
export function DataFreshness() {
  const freshness = useFreshness();
  const dataAsOf = freshness.data?.dataAsOf ?? null;
  const label = dataAsOf ? `Data per ${formatUpdatedAt(dataAsOf)}` : "Data per —";

  return (
    <Tooltip.Provider delayDuration={200}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <span
            tabIndex={0}
            data-testid="data-freshness"
            aria-label={`${label}. ${REFRESH_NOTE}`}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
          >
            <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            {label}
          </span>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            sideOffset={6}
            className="z-[9999] rounded-xl bg-slate-900 px-3 py-2 text-[11px] font-medium text-white shadow-lg dark:bg-slate-100 dark:text-slate-900"
          >
            {REFRESH_NOTE}
            <Tooltip.Arrow className="fill-slate-900 dark:fill-slate-100" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
