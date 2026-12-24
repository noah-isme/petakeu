/** Section kinds a report template can contain (Report Builder). Mirrors the web `ReportSectionType`. */
export const REPORT_SECTION_TYPES = [
  'executive-summary',
  'heatmap-snapshot',
  'top-10-rank',
  'fiscal-gap-analysis',
  'custom-text',
] as const;
export type ReportSectionType = (typeof REPORT_SECTION_TYPES)[number];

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

export type ReportTemplateInput = Pick<ReportTemplate, 'name' | 'description' | 'layout' | 'branding'>;
