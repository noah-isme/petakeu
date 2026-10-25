import { Download, RefreshCw } from "lucide-react";

import { REPORT_STATUS_LABELS, reportDisplayStatus, reportPeriodLabel, type ReportJobDisplayStatus } from "./report-job-utils";

import type { ReportJob } from "../../types/report";

interface MyReportJobsProps {
  jobs: ReportJob[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onRegenerate: (job: ReportJob) => void;
  regeneratingJobId?: string | null;
  highlightedJobId?: string | null;
}

const STATUS_CLASSES: Record<ReportJobDisplayStatus, string> = {
  queued: "border-slate-200 bg-slate-50 text-slate-700",
  processing: "border-amber-200 bg-amber-50 text-amber-800",
  completed: "border-emerald-200 bg-emerald-50 text-emerald-800",
  failed: "border-rose-200 bg-rose-50 text-rose-800",
  expired: "border-slate-200 bg-slate-100 text-slate-500"
};

const requestedAtFormatter = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" });

function formatRequestedAt(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : requestedAtFormatter.format(date);
}

export function MyReportJobs({
  jobs,
  isLoading,
  isError,
  onRetry,
  onRegenerate,
  regeneratingJobId,
  highlightedJobId
}: MyReportJobsProps) {
  return (
    <section className="rounded-[24px] border border-slate-100 bg-white p-6 shadow-xs" aria-labelledby="my-reports-title">
      <div className="mb-4">
        <h3 id="my-reports-title" className="text-lg font-bold text-slate-900 font-['Outfit']">Laporan saya</h3>
        <p className="text-xs text-slate-500">Status diperbarui otomatis selama ada laporan yang sedang diproses.</p>
      </div>
      {isError && !jobs ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800" role="alert">
          <span>Gagal memuat daftar laporan.</span>
          <button type="button" onClick={onRetry} className="rounded-full border border-rose-300 bg-white px-3 py-1 font-bold hover:bg-rose-100">Coba lagi</button>
        </div>
      ) : isLoading && !jobs ? (
        <p className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500" role="status">Memuat daftar laporan…</p>
      ) : !jobs?.length ? (
        <p className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">Belum ada laporan yang Anda minta.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200" tabIndex={0} aria-label="Tabel laporan saya">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-100/80 font-bold uppercase text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3">Periode</th>
                <th scope="col" className="px-4 py-3">Format</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">Diminta pada</th>
                <th scope="col" className="px-4 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 font-medium text-slate-700">
              {jobs.map((job) => {
                const status = reportDisplayStatus(job);
                const periodLabel = reportPeriodLabel(job);
                const highlighted = job.jobId === highlightedJobId;
                return (
                  <tr
                    key={job.jobId}
                    data-testid="report-job-row"
                    data-status={status}
                    aria-current={highlighted ? "true" : undefined}
                    className={highlighted ? "bg-emerald-50/70" : "hover:bg-slate-50"}
                  >
                    <th scope="row" className="px-4 py-3 font-bold text-slate-900">{periodLabel}</th>
                    <td className="px-4 py-3">{job.format === "excel" ? "Excel" : "PDF"}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${STATUS_CLASSES[status]}`}>
                        {REPORT_STATUS_LABELS[status]}
                      </span>
                    </td>
                    <td className="px-4 py-3">{formatRequestedAt(job.requestedAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {status === "completed" && job.downloadUrl && (
                          <a
                            href={job.downloadUrl}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Unduh laporan ${periodLabel}`}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3 py-1 font-bold text-white hover:bg-emerald-800"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            Unduh
                          </a>
                        )}
                        {status === "failed" && (
                          <span className="text-rose-700">{job.errorMessage ?? "Laporan gagal dibuat."}</span>
                        )}
                        {status !== "queued" && status !== "processing" && (
                          <button
                            type="button"
                            onClick={() => onRegenerate(job)}
                            disabled={regeneratingJobId === job.jobId}
                            aria-label={`Buat ulang laporan ${periodLabel}`}
                            className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1 font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            Buat ulang
                          </button>
                        )}
                        {(status === "queued" || status === "processing") && <span className="text-slate-400">—</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
