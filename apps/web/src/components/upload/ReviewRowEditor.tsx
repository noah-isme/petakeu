import { RefreshCw, Save } from "lucide-react";

import { Button } from "../ui/button";

import type { StagedUploadRow, UploadRowPatch, ValidationSeverity } from "../../types/upload";

/** Everything the review table and the review cards need to render and edit staged rows. */
export interface ReviewRowsProps {
  rows: StagedUploadRow[];
  draftFor: (row: StagedUploadRow) => UploadRowPatch;
  onPatch: (row: StagedUploadRow, field: keyof UploadRowPatch, value: string) => void;
  onSave: (row: StagedUploadRow) => void;
  onRetry: (row: StagedUploadRow) => void;
  onSaveAlias: (row: StagedUploadRow) => void;
  aliasStatus: Record<string, string>;
  saveErrorRowId: string | null;
  conflictRowId: string | null;
  savePending: boolean;
}

export function findingClasses(severity: ValidationSeverity): string {
  if (severity === "error") return "border-rose-200 bg-rose-50 text-rose-800";
  if (severity === "warning") return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-sky-200 bg-sky-50 text-sky-800";
}

export function rowHasError(row: StagedUploadRow): boolean {
  return row.findings.some((finding) => finding.severity === "error");
}

export function RowInput({
  label,
  value,
  onChange,
  type = "text"
}: {
  label: string;
  value: string | number | null | undefined;
  onChange: (value: string) => void;
  type?: "text" | "month" | "number";
}) {
  return (
    <label className="block min-w-32">
      <span className="sr-only">{label}</span>
      <input
        aria-label={label}
        type={type}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
      />
    </label>
  );
}

type EditableField = Exclude<keyof UploadRowPatch, "revision" | "regionCode" | "regionName" | "source">;

/** Editable columns after the region name, in table order. `heading` is the table/card label. */
export const ROW_EDIT_FIELDS: ReadonlyArray<{ field: EditableField; heading: string; inputLabel: string; type: "text" | "month" | "number" }> = [
  { field: "province", heading: "Provinsi", inputLabel: "Provinsi", type: "text" },
  { field: "period", heading: "Periode", inputLabel: "Periode", type: "month" },
  { field: "grossAmount", heading: "Bruto", inputLabel: "Nominal bruto", type: "number" },
  { field: "shareAmount", heading: "Bagian Provinsi", inputLabel: "Bagian provinsi", type: "number" },
  { field: "netAmount", heading: "Netto", inputLabel: "Nominal netto", type: "number" },
  { field: "targetAmount", heading: "Target", inputLabel: "Target", type: "number" }
];

export function RowFieldInput({ row, field, editor }: { row: StagedUploadRow; field: (typeof ROW_EDIT_FIELDS)[number]; editor: ReviewRowsProps }) {
  const draft = editor.draftFor(row);
  return (
    <RowInput
      label={`${field.inputLabel} baris ${row.rowNumber}`}
      type={field.type}
      value={draft[field.field] ?? row[field.field]}
      onChange={(value) => editor.onPatch(row, field.field, value)}
    />
  );
}

/** Region code, editable region name and the Simpan-sebagai-alias shortcut for region findings. */
export function RowRegionEditor({ row, editor }: { row: StagedUploadRow; editor: ReviewRowsProps }) {
  const draft = editor.draftFor(row);
  const hasRegionFinding = row.findings.some(
    (finding) => finding.column?.toLowerCase().includes("region") || finding.code?.toLowerCase().includes("region")
  );
  return (
    <>
      <p className="font-mono text-[11px] text-slate-500">{row.regionCode ?? "—"}</p>
      <RowInput label={`Nama wilayah baris ${row.rowNumber}`} value={draft.regionName ?? row.regionName} onChange={(value) => editor.onPatch(row, "regionName", value)} />
      {hasRegionFinding && (
        <button type="button" className="mt-1 text-[10px] font-bold text-cyan-700 underline" onClick={() => editor.onSaveAlias(row)}>
          Simpan sebagai alias
        </button>
      )}
      {editor.aliasStatus[row.rowId] && <p className="mt-1 text-[10px] text-slate-500">{editor.aliasStatus[row.rowId]}</p>}
    </>
  );
}

export function RowFindings({ row }: { row: StagedUploadRow }) {
  if (row.findings.length === 0) return <span className="text-emerald-700">Valid</span>;
  return (
    <div className="space-y-1">
      {row.findings.map((finding) => (
        <p key={finding.findingId} className={`rounded-lg border px-2 py-1 text-[10px] ${findingClasses(finding.severity)}`}>
          {finding.message}
        </p>
      ))}
    </div>
  );
}

/** Per-row Simpan, retry after a failed save, and the optimistic-lock conflict notice. */
export function RowSaveActions({ row, editor }: { row: StagedUploadRow; editor: ReviewRowsProps }) {
  const draft = editor.draftFor(row);
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="gap-1"
        disabled={editor.savePending || Object.keys(draft).length === 0}
        onClick={() => editor.onSave(row)}
        aria-label={`Simpan perubahan baris ${row.rowNumber}`}
      >
        <Save className="h-3.5 w-3.5" aria-hidden="true" />Simpan
      </Button>
      {editor.saveErrorRowId === row.rowId && (
        <Button type="button" size="sm" variant="ghost" className="mt-1 gap-1 text-rose-700" disabled={editor.savePending} onClick={() => editor.onRetry(row)}>
          <RefreshCw className={`h-3.5 w-3.5 ${editor.savePending ? "animate-spin" : ""}`} aria-hidden="true" />Coba lagi
        </Button>
      )}
      {editor.conflictRowId === row.rowId && (
        <p className="mt-1 max-w-40 text-[10px] text-amber-800" role="alert">
          Perubahan Anda dipertahankan. Baris terbaru sudah dimuat; simpan ulang untuk menerapkan perubahan.
        </p>
      )}
    </>
  );
}
