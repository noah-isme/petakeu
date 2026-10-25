import { useMemo, useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, MapPinned, RefreshCw, X } from "lucide-react";

import { ApiHttpError } from "../../api/client";
import { useRegions } from "../../hooks/useRegions";
import { useRegionScopes, useReplaceRegionScopes, useUserRegionScopes } from "../../hooks/useRegionScopes";

import type { Region } from "../../types/region";
import type { RegionScopeUser, ScopeRegion } from "../../types/scope";

const REGION_PAGE_SIZE = 1000;

/** Amber badge text for a user without scope rows. */
export const UNSCOPED_BADGE = "Belum dibatasi — akses semua wilayah";

export function unscopedWarning(count: number): string {
  return `${count} operator belum dibatasi dan dapat mengubah data semua wilayah`;
}

function errorText(error: unknown, fallback: string): string {
  if (error instanceof ApiHttpError && error.status === 403) return "Anda tidak berwenang mengatur cakupan wilayah.";
  return error instanceof Error && error.message ? error.message : fallback;
}

function formatLastSeen(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function ScopeBadge({ user }: { user: RegionScopeUser }) {
  if (!user.scoped) {
    return (
      <span
        data-testid="scope-badge"
        data-scoped="false"
        className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900"
      >
        {UNSCOPED_BADGE}
      </span>
    );
  }
  return (
    <span
      data-testid="scope-badge"
      data-scoped="true"
      className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800"
      title={user.regions.map((region) => region.name).join(", ")}
    >
      Dibatasi: {user.regions.length} wilayah
    </span>
  );
}

function ScopeDrawer({ userSub, onClose }: { userSub: string; onClose: () => void }) {
  const detailQuery = useUserRegionScopes(userSub);
  const replace = useReplaceRegionScopes();
  const provincesQuery = useRegions({ level: "province", pageSize: REGION_PAGE_SIZE });
  const [provinceFilter, setProvinceFilter] = useState("");
  const regenciesQuery = useRegions(
    { level: "regency", parent: provinceFilter || undefined, pageSize: REGION_PAGE_SIZE },
    { enabled: Boolean(provinceFilter) }
  );
  // `null` = not edited yet: show the stored set.
  const [draft, setDraft] = useState<Map<string, string> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stored = useMemo(
    () => new Map((detailQuery.data?.regions ?? []).map((region: ScopeRegion) => [region.regionId, region.name])),
    [detailQuery.data?.regions]
  );
  const selected = draft ?? stored;
  const provinces = useMemo(
    () => [...(provincesQuery.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, "id")),
    [provincesQuery.data]
  );
  const regencies = useMemo(
    () =>
      [...(regenciesQuery.data ?? [])]
        .filter((region) => !provinceFilter || region.parentId === undefined || region.parentId === provinceFilter)
        .sort((a, b) => a.name.localeCompare(b.name, "id")),
    [regenciesQuery.data, provinceFilter]
  );

  const toggle = (region: Region) => {
    const next = new Map(selected);
    if (next.has(region.id)) next.delete(region.id);
    else next.set(region.id, region.name);
    setDraft(next);
  };

  const remove = (regionId: string) => {
    const next = new Map(selected);
    next.delete(regionId);
    setDraft(next);
  };

  const save = () => {
    setError(null);
    replace.mutate(
      { userSub, regionIds: [...selected.keys()] },
      {
        onSuccess: () => onClose(),
        onError: (err) => setError(errorText(err, "Gagal menyimpan cakupan wilayah."))
      }
    );
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[9998] bg-slate-900/40" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-[9999] flex w-[min(100vw,520px)] flex-col overflow-y-auto border-l border-slate-200 bg-white p-6 shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="text-lg font-bold text-slate-900">Atur cakupan wilayah</Dialog.Title>
              <Dialog.Description className="mt-1 break-all text-xs text-slate-500">Pengguna: {userSub}</Dialog.Description>
            </div>
            <Dialog.Close className="rounded-full p-1 text-slate-500 hover:bg-slate-100" aria-label="Tutup panel">
              <X className="h-4 w-4" aria-hidden="true" />
            </Dialog.Close>
          </div>

          <section className="mt-4" aria-labelledby="scope-current-title">
            <h3 id="scope-current-title" className="text-xs font-bold uppercase text-slate-500">Wilayah terpilih</h3>
            {detailQuery.isLoading ? (
              <p className="mt-2 text-xs text-slate-500" role="status">Memuat cakupan…</p>
            ) : detailQuery.isError ? (
              <p className="mt-2 text-xs text-rose-700" role="alert">Gagal memuat cakupan pengguna ini.</p>
            ) : selected.size === 0 ? (
              <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-900" data-testid="drawer-unscoped">
                Tidak ada wilayah dipilih: pengguna ini tidak dibatasi dan dapat mengubah data semua wilayah.
              </p>
            ) : (
              <ul className="mt-2 flex flex-wrap gap-2" aria-label="Wilayah terpilih">
                {[...selected.entries()].map(([regionId, name]) => (
                  <li key={regionId} className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                    {name}
                    <button type="button" onClick={() => remove(regionId)} aria-label={`Hapus ${name}`} className="rounded-full p-0.5 hover:bg-emerald-100">
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <fieldset className="mt-5">
            <legend className="text-xs font-bold uppercase text-slate-500">Provinsi (mencakup semua kabupaten/kota di dalamnya)</legend>
            {provincesQuery.isError ? (
              <p className="mt-2 text-xs text-rose-700" role="alert">Gagal memuat daftar provinsi.</p>
            ) : (
              <div className="mt-2 grid max-h-48 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
                {provinces.map((province) => (
                  <label key={province.id} className="flex items-center gap-2 text-xs text-slate-700">
                    <input type="checkbox" checked={selected.has(province.id)} onChange={() => toggle(province)} />
                    {province.name}
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <fieldset className="mt-5">
            <legend className="text-xs font-bold uppercase text-slate-500">Kabupaten/Kota</legend>
            <label className="mt-2 block text-xs font-bold text-slate-700">
              Tampilkan kabupaten/kota di provinsi
              <select
                value={provinceFilter}
                onChange={(event) => setProvinceFilter(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
              >
                <option value="">Pilih provinsi…</option>
                {provinces.map((province) => (
                  <option key={province.id} value={province.id}>
                    {province.name}
                  </option>
                ))}
              </select>
            </label>
            {provinceFilter && (
              <div className="mt-2 grid max-h-48 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
                {regenciesQuery.isLoading ? (
                  <p className="text-xs text-slate-500" role="status">Memuat kabupaten/kota…</p>
                ) : regencies.length === 0 ? (
                  <p className="text-xs text-slate-500">Tidak ada kabupaten/kota untuk provinsi ini.</p>
                ) : (
                  regencies.map((regency) => (
                    <label key={regency.id} className="flex items-center gap-2 text-xs text-slate-700">
                      <input type="checkbox" checked={selected.has(regency.id)} onChange={() => toggle(regency)} />
                      {regency.name}
                    </label>
                  ))
                )}
              </div>
            )}
          </fieldset>

          {error && (
            <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800" role="alert">
              {error}
            </p>
          )}

          <div className="mt-auto flex justify-end gap-2 pt-6">
            <Dialog.Close className="rounded-full border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Batal</Dialog.Close>
            <button
              type="button"
              onClick={save}
              disabled={replace.isPending || detailQuery.isLoading}
              className="rounded-full bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {replace.isPending ? "Menyimpan…" : "Simpan"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function RegionScopesPage() {
  const scopesQuery = useRegionScopes();
  const [editing, setEditing] = useState<string | null>(null);
  const [newSub, setNewSub] = useState("");
  const users = scopesQuery.data ?? [];
  const unscopedCount = users.filter((user) => !user.scoped).length;

  const openNew = (event: FormEvent) => {
    event.preventDefault();
    const sub = newSub.trim();
    if (!sub) return;
    setEditing(sub);
    setNewSub("");
  };

  return (
    <div className="mx-auto max-w-5xl pb-12">
      <section className="rounded-[24px] border border-slate-100 bg-white p-6 shadow-xs" aria-labelledby="region-scopes-title">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-700">
            <MapPinned className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 id="region-scopes-title" className="text-xl font-bold text-slate-900">Cakupan wilayah operator</h1>
            <p className="text-xs text-slate-500">
              Batasi wilayah yang dapat diunggah, dikoreksi, dan dikonfirmasi oleh setiap operator. Pembatasan diterapkan di server.
            </p>
          </div>
        </div>

        {unscopedCount > 0 && (
          <p
            className="mt-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-900"
            role="alert"
            data-testid="unscoped-warning"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {unscopedWarning(unscopedCount)}
          </p>
        )}

        <p className="mt-4 text-[11px] text-slate-500">
          Daftar pengguna disusun dari pembuat unggahan dan log audit endpoint unggahan (perkiraan aktivitas operator). Operator yang belum
          pernah aktif belum muncul; isi ID penggunanya di bawah untuk mengatur cakupan lebih awal.
        </p>

        <form onSubmit={openNew} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block flex-1 text-xs font-bold text-slate-700">
            ID pengguna (sub)
            <input
              value={newSub}
              onChange={(event) => setNewSub(event.target.value)}
              maxLength={200}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
              placeholder="contoh: operator-jatim"
            />
          </label>
          <button
            type="submit"
            disabled={!newSub.trim()}
            className="rounded-full bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            Atur pengguna ini
          </button>
        </form>

        <div className="mt-5">
          {scopesQuery.isError ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800" role="alert">
              <span>{errorText(scopesQuery.error, "Gagal memuat daftar cakupan wilayah.")}</span>
              <button
                type="button"
                onClick={() => void scopesQuery.refetch()}
                className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-white px-3 py-1 font-bold"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Coba lagi
              </button>
            </div>
          ) : scopesQuery.isLoading ? (
            <p className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500" role="status">
              Memuat daftar pengguna…
            </p>
          ) : users.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
              Belum ada pengguna yang tercatat. Gunakan isian ID pengguna di atas.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200" tabIndex={0} aria-label="Tabel cakupan wilayah pengguna">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-100/80 font-bold uppercase text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3">Pengguna</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3">Terakhir aktif</th>
                    <th scope="col" className="px-4 py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 text-slate-700">
                  {users.map((user) => (
                    <tr key={user.userSub} data-testid="scope-row" data-user-sub={user.userSub}>
                      <th scope="row" className="break-all px-4 py-3 font-bold text-slate-900">{user.userSub}</th>
                      <td className="px-4 py-3"><ScopeBadge user={user} /></td>
                      <td className="px-4 py-3">{formatLastSeen(user.lastSeenAt)}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setEditing(user.userSub)}
                          aria-label={`Atur cakupan ${user.userSub}`}
                          className="rounded-full border border-slate-300 px-3 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          Atur
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
      {editing && <ScopeDrawer key={editing} userSub={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
