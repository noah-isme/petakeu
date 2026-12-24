/** Section kinds a report template can contain (Report Builder). */
export type ReportSectionType =
  | "executive-summary"
  | "heatmap-snapshot"
  | "top-10-rank"
  | "fiscal-gap-analysis"
  | "custom-text";

export interface ReportSection {
  id: string;
  type: ReportSectionType;
  title: string;
}

export interface ReportTemplateBranding {
  instansiName: string;
  pejabatName: string;
  pejabatNIP: string;
  includeAnnexes: boolean;
}

/** Shared report template (`report_templates`; `layout_config` ⇄ `layout`, `branding_config` ⇄ `branding`). */
export interface ReportTemplate {
  id: string;
  name: string;
  description: string | null;
  layout: ReportSection[];
  branding: ReportTemplateBranding;
  isDefault: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ReportTemplateInput = Pick<ReportTemplate, "name" | "description" | "layout" | "branding">;
