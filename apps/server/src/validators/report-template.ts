import { z } from 'zod';

import { REPORT_SECTION_TYPES } from '../types/report-template';

export const REPORT_TEMPLATE_NAME_MAX_LENGTH = 80;
export const REPORT_TEMPLATE_DESCRIPTION_MAX_LENGTH = 500;
export const REPORT_TEMPLATE_MAX_SECTIONS = 40;

const brandingString = z.string().max(120, 'Maksimal 120 karakter');

export const reportSectionSchema = z
  .object({
    id: z.string().min(1).max(100),
    type: z.enum(REPORT_SECTION_TYPES),
    title: z.string().trim().min(1, 'Judul bagian wajib diisi').max(120, 'Judul bagian maksimal 120 karakter'),
  })
  .strict();

export const reportTemplateBrandingSchema = z
  .object({
    instansiName: brandingString,
    pejabatName: brandingString,
    pejabatNIP: brandingString,
    includeAnnexes: z.boolean(),
  })
  .strict();

export const reportTemplateInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nama templat wajib diisi')
      .max(REPORT_TEMPLATE_NAME_MAX_LENGTH, 'Nama templat maksimal 80 karakter'),
    description: z
      .string()
      .max(REPORT_TEMPLATE_DESCRIPTION_MAX_LENGTH, 'Deskripsi templat maksimal 500 karakter')
      .nullable(),
    layout: z.array(reportSectionSchema).max(REPORT_TEMPLATE_MAX_SECTIONS, 'Templat maksimal 40 bagian'),
    branding: reportTemplateBrandingSchema,
  })
  .strict();

export const reportTemplateIdSchema = z.string().uuid();

export type ReportTemplateInputBody = z.infer<typeof reportTemplateInputSchema>;
