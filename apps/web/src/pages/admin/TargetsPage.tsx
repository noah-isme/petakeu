import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Target } from "lucide-react";

import { ApiHttpError } from "../../api/client";
import { formatPeriod } from "../../components/analytics/analytics-utils";
import { usePeriodLocks } from "../../hooks/useApprovals";
import { usePeriods } from "../../hooks/usePeriods";
import { useRegions } from "../../hooks/useRegions";
import { useRegisterTarget, useTargets } from "../../hooks/useTargets";
import { formatCurrency } from "../../lib/format";

import type { Region } from "../../types/region";

/** Shown both before saving (known lock) and when the server answers 409. */
export const LOCKED_TARGET_MESSAGE = "Periode terkunci; target tidak dapat diubah";

const REGION_PAGE_SIZE = 1000;

type RowState = { kind: "saving" } | { kind: "saved" } | { kind: "error"; text: string };

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function saveErrorText(error: unknown): string {
  if (error instanceof ApiHttpError && error.status === 409) return LOCKED_TARGET_MESSAGE;
  if (error instanceof ApiHttpError && error.status === 403) return "Anda tidak berwenang mengubah target.";
  return error instanceof Error && error.message ? error.message : "Gagal menyimpan target.";
}

function parseTargetInput(value: string): number | null {
  const normalized = value.trim();
  if (normalized === "") return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function TargetRow({
  region,
  period,
  currentTarget,
  locked
}: {
  region: Region;
  period: string;
  currentTarget: number | undefined;
  locked: boolean;
}) {
  const [draft, setDraft] = useState(currentTarget === undefined ? "" : String(currentTarget));
  const [state, setState] = useState<RowState | null>(null);
  const registerTarget = useRegisterTarget();

  // Sync the draft when the stored target changes (e.g. after a save refetch).
  // Rows are keyed by region + period, so a period change remounts the row.
  useEffect(() => {
    setDraft(currentTarget === undefined ? "" : String(currentTarget));
  }, [currentTarget]);

  const parsed = parseTargetInput(draft);
  const unchanged = parsed !== null && parsed === currentTarget;
  const inputId = `target-${region.id}`;

  const save = () => {
    if (parsed === null) {
      setState({ kind: "error", text: "Masukkan angka target yang valid (≥ 0)." });
      return;
    }
    setState({ kind: "saving" });
    registerTarget.mutate(
      { regionId: region.id, period, target: parsed },
      {
        onSuccess: () => setState({ kind: "saved" }),
        onError: (error) => setState({ kind: "error", text: saveErrorText(error) })
      }
    );
  };

  return (
    <tr data-testid="target-row" data-region-id={region.id}>
      <th scope="row" className="px-4 py-3 font-bold text-slate-900">
        {region.name}
      </th>
      <td className="px-4 py-3 tabular-nums" data-testid="target-current">
        {currentTarget === undefined ? "—" : formatCurrency(currentTarget)}
      </td>
      <td className="px-4 py-3">
        <label htmlFor={inputId} className="sr-only">
          Target baru {region.name}
        </label>
        <input
          id={inputId}
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          value={draft}
          disabled={locked}
          onChange={(event) => {
            setDraft(event.target.value);
            setState(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") save();
          }}
          className="w-full min-w-[160px] rounded-xl border border-slate-200 px-3 py-1.5 text-sm tabular-nums outline-none focus:border-emerald-500 disabled:bg-slate-50"
          placeholder="Rupiah"
        />
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-col items-start gap-1">
          <button
            type="button"
            onClick={save}
            disabled={locked || state?.kind === "saving" || draft.trim() === "" || unchanged}
            aria-label={`Simpan target ${region.name}`}
            className="rounded-full bg-emerald-700 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {state?.kind === "saving" ? "Menyimpan…" : "Simpan"}
          </button>
          {state?.kind === "saved" && (
            <span className="text-[11px] font-bold text-emerald-700" role="status">
              Tersimpan
            </span>
          )}
          {state?.kind === "error" && (
            <span className="text-[11px] font-bold text-rose-700" role="alert">
              {state.text}
            </span>
          )}
        </div>
      </td>
    </tr>
  );
}

export function TargetsPage() {
  const periodsQuery = usePeriods();
  const [period, setPeriod] = useState<string>("");
  const [provinceId, setProvinceId] = useState<string>("");

  // Default to the newest month with data, else the current month.
  useEffect(() => {
    if (period) return;
    if (periodsQuery.data?.length) setPeriod(periodsQuery.data[0]);
    else if (periodsQuery.isError || (periodsQuery.isSuccess && !periodsQuery.data?.length)) setPeriod(currentMonth());
  }, [period, periodsQuery.data, periodsQuery.isError, periodsQuery.isSuccess]);

  const provincesQuery = useRegions({ level: "province", pageSize: REGION_PAGE_SIZE });
  const provinces = useMemo(
    () => [...(provincesQuery.data ?? [])].sort((left, right) => left.name.localeCompare(right.name, "id")),
    [provincesQuery.data]
  );

  useEffect(() => {
    if (!provinceId && provinces.length) setProvinceId(provinces[0].id);
  }, [provinceId, provinces]);

  const regenciesQuery = useRegions(
    { level: "regency", parent: provinceId || undefined, pageSize: REGION_PAGE_SIZE },
    { enabled: Boolean(provinceId) }
  );
  const regencies = useMemo(
    () =>
      [...(regenciesQuery.data ?? [])]
        // Defensive: also filter client-side in case a deployment ignores `parent`.
        .filter((region) => !provinceId || region.parentId === undefined || region.parentId === provinceId)
        .sort((left, right) => left.name.localeCompare(right.name, "id")),
    [regenciesQuery.data, provinceId]
  );

  const targetsQuery = useTargets(
    { period: period || undefined, provinceIds: provinceId ? [provinceId] : undefined },
    { enabled: Boolean(period && provinceId) }
  );
  const targetByRegion = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of targetsQuery.data ?? []) {
      if (item.period === period) map.set(item.regionId, item.target);
    }
    return map;
  }, [targetsQuery.data, period]);

  const locksQuery = usePeriodLocks();
  const locked = Boolean(period && locksQuery.data?.some((lock) => lock.period.slice(0, 7) === period));

  const loading = provincesQuery.isLoading || (Boolean(provinceId) && (regenciesQuery.isLoading || targetsQuery.isLoading));
  const failed = provincesQuery.isError || regenciesQuery.isError || targetsQuery.isError;

  return (
    <div className="mx-auto max-w-5xl pb-12">
      <section className="rounded-[24px] border border-slate-100 bg-white p-6 shadow-xs" aria-labelledby="targets-title">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-700">
            <Target className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 id="targets-title" className="text-xl font-bold text-slate-900">Target pendapatan</h1>
            <p className="text-xs text-slate-500">
              Isi target bulanan per kabupaten/kota. Target dipakai pada perbandingan target vs realisasi di Analitik.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-bold text-slate-700">
            Periode
            <input
              type="month"
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </label>
          <label className="block text-xs font-bold text-slate-700">
            Provinsi
            <select
              value={provinceId}
              onChange={(event) => setProvinceId(event.target.value)}
              disabled={!provinces.length}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
            >
              {!provinces.length && <option value="">Memuat provinsi…</option>}
              {provinces.map((province) => (
                <option key={province.id} value={province.id}>
                  {province.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {locked && (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-900" role="status" data-testid="targets-locked">
            {LOCKED_TARGET_MESSAGE} (periode {formatPeriod(period)} dikunci oleh admin).
          </p>
        )}

        <div className="mt-4">
          {failed ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800" role="alert">
              <span>Gagal memuat data target.</span>
              <button
                type="button"
                onClick={() => {
                  void provincesQuery.refetch();
                  void regenciesQuery.refetch();
                  void targetsQuery.refetch();
                }}
                className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-white px-3 py-1 font-bold"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Coba lagi
              </button>
            </div>
          ) : loading || !period ? (
            <p className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500" role="status">
              Memuat daftar wilayah dan target…
            </p>
          ) : regencies.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
              Tidak ada kabupaten/kota untuk provinsi ini.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200" tabIndex={0} aria-label="Tabel target pendapatan">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-100/80 font-bold uppercase text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3">Kabupaten/Kota</th>
                    <th scope="col" className="px-4 py-3">Target saat ini</th>
                    <th scope="col" className="px-4 py-3">Target baru (Rp)</th>
                    <th scope="col" className="px-4 py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 text-slate-700">
                  {regencies.map((region) => (
                    <TargetRow
                      key={`${region.id}-${period}`}
                      region={region}
                      period={period}
                      currentTarget={targetByRegion.get(region.id)}
                      locked={locked}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <p className="mt-3 text-[11px] text-slate-500">Impor target dari Excel belum tersedia; isi target per baris.</p>
      </section>
    </div>
  );
}
