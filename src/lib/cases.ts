import { z } from 'zod';
import type { CaseStatus } from '@/lib/db-types';
import { extractDriveId } from '@/lib/drive-id';

export const STATUS_LABEL: Record<CaseStatus, string> = {
  activo: 'Activo',
  archivado: 'Archivado',
  cerrado: 'Cerrado',
};

export const STATUS_BADGE: Record<CaseStatus, string> = {
  activo: 'bg-ok-soft text-ok',
  archivado: 'bg-brand-soft text-muted',
  cerrado: 'bg-danger-soft text-danger',
};

export const caseStatusSchema = z.enum(['activo', 'archivado', 'cerrado']);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v));

/** Campos editables de un caso (los permitidos por el grant de UPDATE sobre cases, salvo status). */
export const caseFieldsSchema = z.object({
  title: z.string().trim().min(1).max(200),
  case_number: optionalText(80),
  court: optionalText(200),
  client_name: optionalText(200),
  description: optionalText(5000),
  drive_folder_id: z
    .string()
    .trim()
    .max(500)
    .transform((v, ctx) => {
      if (!v) return null;
      const id = extractDriveId(v);
      if (!id) {
        ctx.addIssue({ code: 'custom', message: 'drive' });
        return z.NEVER;
      }
      return id;
    }),
});

export function readCaseFields(formData: FormData) {
  return caseFieldsSchema.safeParse({
    title: formData.get('title') ?? '',
    case_number: formData.get('case_number') ?? '',
    court: formData.get('court') ?? '',
    client_name: formData.get('client_name') ?? '',
    description: formData.get('description') ?? '',
    drive_folder_id: formData.get('drive_folder_id') ?? '',
  });
}
