import { useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ClipboardCheck, Lock, LockOpen, RefreshCw, X } from "lucide-react";

import { formatPeriod } from "../../components/analytics/analytics-utils";
import { useApprovalActions, useApprovals, usePeriodLockActions, usePeriodLocks } from "../../hooks/useApprovals";
import { APPROVAL_STATUS_LABELS } from "../../lib/labels";

import type { ApprovalStatus, ApprovalWorkflowListItem } from "../../types/approval";

const PAGE_SIZE = 25;

const FILTER_TABS: ReadonlyArray<{ value: ApprovalStatus | "all"; label: string }> = [
  { value: "all", label: "Semua" },
  { value: "under_review", label: "Dalam Tinjauan" },
  { value: "approved", label: "Disetujui" },
  { value: "published", label: "Dipublikasikan" }
];

const STATUS_CLASSES: Record<ApprovalStatus, string> = {
  draft: "border-slate-200 bg-slate-50 text-slate-700",
  under_review: "border-amber-200 bg-amber-50 text-amber-800",
  approved: "border-cyan-200 bg-cyan-50 text-cyan-800",
  published: "border-emerald-200 bg-emerald-50 text-emerald-800"
};

const dateTimeFormatter = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" });

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateTimeFormatter.format(date);
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function ReviewDialog({
  workflow,
  onClose
}: {
  workflow: ApprovalWorkflowListItem;
  onClose: () => void;
}) {
  const [notes, setNotes] = useState(workflow.reviewNotes ?? "");
  const [error, setError] = useState<string | null>(null);
  const { review, approve } = useApprovalActions();
  const busy = review.isPending || approve.isPending;

  const runApprove = async () => {
    setError(null);
    try {
      // The server requires a review before approval; the review also stores the notes.
      await review.mutateAsync({ workflowId: workflow.id, notes: notes.trim() || undefined });
      await approve.mutateAsync(workflow.id);
      onClose();
    } catch (err) {
      setError(errorText(err, "Gagal menyetujui unggahan."));
    }
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[9998] bg-slate-900/40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[9999] w-[min(92vw,480px)] -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-slate-200 bg-white p-6 shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="text-lg font-bold text-slate-900">Tinjau unggahan</Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-slate-500">
                {workflow.upload.filename ?? workflow.uploadId} · Periode {formatPeriod(workflow.period)}
              </Dialog.Description>
            </div>
            <Dialog.Close className="rounded-full p-1 text-slate-500 hover:bg-slate-100" aria-label="Tutup dialog">
              <X className="h-4 w-4" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <label className="mt-4 block text-xs font-bold text-slate-700">
            Catatan tinjauan
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={4000}
              rows={4}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
              placeholder="Opsional: hasil pemeriksaan data"
            />
          </label>
          {error && (
            <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800" role="alert">
              {error}
            </p>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close className="rounded-full border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Batal</Dialog.Close>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runApprove()}
              className="rounded-full bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {busy ? "Memproses…" : "Setujui"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PeriodLocksPanel() {
  const locksQuery = usePeriodLocks();
  const { lock, unlock } = usePeriodLockActions();
  const [period, setPeriod] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!period) return;
    setMessage(null);
    lock.mutate(
      { period, reason: reason.trim() || undefined },
      {
        onSuccess: () => {
          setMessage({ kind: "success", text: `Periode ${formatPeriod(period)} dikunci.` });
          setPeriod("");
          setReason("");
        },
        onError: (error) => setMessage({ kind: "error", text: errorText(error, "Gagal mengunci periode.") })
      }
    );
  };

  return (
    <section className="rounded-[24px] border border-slate-100 bg-white p-6 shadow-xs" aria-labelledby="period-locks-title">
      <h2 id="period-locks-title" className="flex items-center gap-2 text-lg font-bold text-slate-900">
        <Lock className="h-4 w-4 text-amber-700" aria-hidden="true" />
        Kunci periode
      </h2>
      <p className="mt-1 text-xs text-slate-500">Periode terkunci menolak unggahan, target, dan laporan baru.</p>

      <div className="mt-4">
        {locksQuery.isError && !locksQuery.data ? (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800" role="alert">
            <span>Gagal memuat daftar kunci.</span>
            <button type="button" onClick={() => void locksQuery.refetch()} className="rounded-full border border-rose-300 bg-white px-3 py-1 font-bold">Coba lagi</button>
          </div>
        ) : locksQuery.isLoading ? (
          <p className="text-xs text-slate-500" role="status">Memuat daftar kunci…</p>
        ) : !locksQuery.data?.length ? (
          <p className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">Belum ada periode terkunci.</p>
        ) : (
          <ul className="space-y-2" aria-label="Periode terkunci">
            {locksQuery.data.map((item) => (
              <li key={item.period} className="flex items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-3 text-xs">
                <div>
                  <p className="font-bold text-amber-900">{formatPeriod(item.period)}</p>
                  <p className="text-amber-800">{item.reason || "Tanpa alasan"}</p>
                  <p className="text-[10px] text-amber-700">oleh {item.lockedBy} · {formatDateTime(item.lockedAt)}</p>
                </div>
                <button
                  type="button"
                  disabled={unlock.isPending}
                  onClick={() =>
                    unlock.mutate(
                      { period: item.period },
                      {
                        onSuccess: () => setMessage({ kind: "success", text: `Kunci periode ${formatPeriod(item.period)} dibuka.` }),
                        onError: (error) => setMessage({ kind: "error", text: errorText(error, "Gagal membuka kunci.") })
                      }
                    )
                  }
                  aria-label={`Buka kunci periode ${formatPeriod(item.period)}`}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300 bg-white px-3 py-1 font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Buka kunci
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={submit} className="mt-5 space-y-3 border-t border-slate-100 pt-4">
        <label className="block text-xs font-bold text-slate-700">
          Periode
          <input
            type="month"
            required
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
          />
        </label>
        <label className="block text-xs font-bold text-slate-700">
          Alasan
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={1000}
            rows={2}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
            placeholder="Contoh: tutup buku semester"
          />
        </label>
        <button
          type="submit"
          disabled={!period || lock.isPending}
          className="inline-flex items-center gap-2 rounded-full bg-amber-700 px-4 py-2 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50"
        >
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          {lock.isPending ? "Mengunci…" : "Kunci periode"}
        </button>
        {message && (
          <p
            className={`rounded-xl border p-3 text-xs ${message.kind === "error" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}
            role={message.kind === "error" ? "alert" : "status"}
          >
            {message.text}
          </p>
        )}
      </form>
    </section>
  );
}

export function ApprovalsPage() {
  const [statusFilter, setStatusFilter] = useState<ApprovalStatus | "all">("all");
  const [page, setPage] = useState(1);
  const [reviewing, setReviewing] = useState<ApprovalWorkflowListItem | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const approvalsQuery = useApprovals({
    status: statusFilter === "all" ? undefined : statusFilter,
    page,
    pageSize: PAGE_SIZE
  });
  const { submit, publish } = useApprovalActions();
  const total = approvalsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const items = approvalsQuery.data?.data;

  const runAction = (action: Promise<unknown>, fallback: string) => {
    setActionError(null);
    action.catch((error: unknown) => setActionError(errorText(error, fallback)));
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-6 pb-12 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="rounded-[24px] border border-slate-100 bg-white p-6 shadow-xs" aria-labelledby="approvals-title">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-700">
            <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 id="approvals-title" className="text-xl font-bold text-slate-900">Persetujuan unggahan</h1>
            <p className="text-xs text-slate-500">Tinjau, setujui, lalu publikasikan data unggahan sebelum dipakai resmi.</p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Filter status persetujuan">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.value}
              onClick={() => {
                setStatusFilter(tab.value);
                setPage(1);
              }}
              className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                statusFilter === tab.value ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {actionError && (
          <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800" role="alert">{actionError}</p>
        )}

        <div className="mt-4">
          {approvalsQuery.isError && !items ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800" role="alert">
              <span>Gagal memuat antrean persetujuan.</span>
              <button type="button" onClick={() => void approvalsQuery.refetch()} className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-white px-3 py-1 font-bold">
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Coba lagi
              </button>
            </div>
          ) : !items ? (
            <p className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500" role="status">Memuat antrean persetujuan…</p>
          ) : items.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">Tidak ada unggahan pada filter ini.</p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200" tabIndex={0} aria-label="Tabel antrean persetujuan">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-100/80 font-bold uppercase text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3">Unggahan</th>
                    <th scope="col" className="px-4 py-3">Periode</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3">Diajukan oleh/pada</th>
                    <th scope="col" className="px-4 py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 text-slate-700">
                  {items.map((item) => (
                    <tr key={item.id} data-testid="approval-row" data-status={item.status}>
                      <th scope="row" className="px-4 py-3 font-bold text-slate-900">
                        {item.upload.filename ?? item.uploadId}
                        <span className="block text-[10px] font-medium text-slate-500">
                          {item.upload.rowCount === null ? "—" : `${item.upload.rowCount} baris`}
                        </span>
                      </th>
                      <td className="px-4 py-3">{item.period ? formatPeriod(item.period) : "—"}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${STATUS_CLASSES[item.status]}`}>
                          {APPROVAL_STATUS_LABELS[item.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {item.submittedBy ?? "—"}
                        <span className="block text-[10px] text-slate-500">{formatDateTime(item.submittedAt)}</span>
                      </td>
                      <td className="px-4 py-3">
                        {item.status === "draft" && (
                          <button
                            type="button"
                            disabled={submit.isPending}
                            onClick={() => runAction(submit.mutateAsync({ uploadId: item.uploadId }), "Gagal mengajukan unggahan.")}
                            className="rounded-full border border-slate-300 bg-white px-3 py-1 font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                          >
                            Ajukan
                          </button>
                        )}
                        {item.status === "under_review" && (
                          <button
                            type="button"
                            onClick={() => setReviewing(item)}
                            className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 font-bold text-amber-900 hover:bg-amber-100"
                          >
                            Tinjau
                          </button>
                        )}
                        {item.status === "approved" && (
                          <button
                            type="button"
                            disabled={publish.isPending}
                            onClick={() => runAction(publish.mutateAsync(item.id), "Gagal mempublikasikan unggahan.")}
                            className="rounded-full bg-emerald-700 px-3 py-1 font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                          >
                            Publikasikan
                          </button>
                        )}
                        {item.status === "published" && <span className="text-slate-400">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {total > PAGE_SIZE && (
          <div className="mt-3 flex items-center justify-end gap-2 text-xs">
            <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="rounded-full border border-slate-200 px-3 py-1 font-bold disabled:opacity-50">
              Sebelumnya
            </button>
            <span className="font-bold text-slate-600">Halaman {page} / {totalPages}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)} className="rounded-full border border-slate-200 px-3 py-1 font-bold disabled:opacity-50">
              Berikutnya
            </button>
          </div>
        )}
      </section>

      <PeriodLocksPanel />

      {reviewing && <ReviewDialog workflow={reviewing} onClose={() => setReviewing(null)} />}
    </div>
  );
}
