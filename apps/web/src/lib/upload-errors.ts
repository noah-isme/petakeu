import { VALIDATION_SEVERITY_LABELS } from "./labels";

import type { StagedUploadRow, ValidationSeverity } from "../types/upload";

export interface InvalidRowItem {
  rowNumber: number;
  column: string;
  code: string;
  severity: ValidationSeverity;
  message: string;
}

const SEVERITY_ORDER: Record<ValidationSeverity, number> = { error: 0, warning: 1, info: 2 };

/**
 * Flatten every validation finding of the staged rows into one list (one item per finding),
 * ordered by row number and then severity. Feed it the complete dataset (`useAllUploadRows`),
 * not a single page, so the table and the CSV cover every invalid row.
 */
export function collectInvalidRows(rows: StagedUploadRow[]): InvalidRowItem[] {
  return rows
    .flatMap((row) =>
      row.findings.map((finding) => ({
        rowNumber: row.rowNumber,
        column: finding.column && finding.column.trim() !== "" ? finding.column : "—",
        code: finding.code && finding.code.trim() !== "" ? finding.code : "—",
        severity: finding.severity,
        message: finding.message
      }))
    )
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        a.item.rowNumber - b.item.rowNumber ||
        SEVERITY_ORDER[a.item.severity] - SEVERITY_ORDER[b.item.severity] ||
        a.index - b.index
    )
    .map(({ item }) => item);
}

const CSV_DELIMITER = ";";
const CSV_HEADER = ["Baris", "Kolom", "Kode", "Tingkat", "Alasan"];

/** Quote a CSV cell; a leading = + - @ tab or CR gets an apostrophe prefix so spreadsheets never evaluate it. */
export function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  const needsQuotes = text.includes(CSV_DELIMITER) || text.includes('"') || text.includes("\n") || text.includes("\r") || text.startsWith("'");
  return needsQuotes ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Serialise invalid rows as CSV for id-ID Excel: UTF-8 BOM, `;` delimiter, CRLF line endings,
 * formula-safe cells. An empty list yields the BOM and the header row only.
 */
export function invalidRowsToCsv(items: InvalidRowItem[]): string {
  const lines = [CSV_HEADER, ...items.map((item) => [item.rowNumber, item.column, item.code, VALIDATION_SEVERITY_LABELS[item.severity], item.message])];
  return `\uFEFF${lines.map((cells) => cells.map(csvCell).join(CSV_DELIMITER)).join("\r\n")}\r\n`;
}

export function invalidRowsFilename(uploadId: string): string {
  return `baris-tidak-valid-${uploadId}.csv`;
}
