import { z } from 'zod';
import type { AlertKind, AlertStatus } from '@/lib/db-types';
import { artDayNumber, parseArtInput } from '@/lib/datetime';

export const KIND_LABEL: Record<AlertKind, string> = {
  audiencia: 'Audiencia',
  vencimiento: 'Vencimiento',
  reunion: 'Reunión',
  tramite: 'Trámite',
  otro: 'Otro',
};

export const STATUS_LABEL: Record<AlertStatus, string> = {
  pendiente: 'Pendiente',
  cumplida: 'Cumplida',
  cancelada: 'Cancelada',
};

export const STATUS_BADGE: Record<AlertStatus, string> = {
  pendiente: 'bg-brand-soft text-brand',
  cumplida: 'bg-ok-soft text-ok',
  cancelada: 'bg-line text-muted',
};

export const REMIND_OPTIONS = [7, 3, 2, 1, 0] as const;
export const DEFAULT_REMIND = [7, 2, 1, 0];

export const kindSchema = z.enum(['audiencia', 'vencimiento', 'reunion', 'tramite', 'otro']);
export const statusSchema = z.enum(['pendiente', 'cumplida', 'cancelada']);

export function remindLabel(d: number): string {
  if (d === 0) return 'El mismo día';
  return d === 1 ? '1 día antes' : `${d} días antes`;
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v));

const optionalUuid = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === '') return null;
    if (!z.uuid().safeParse(v).success) {
      ctx.addIssue({ code: 'custom', message: 'uuid' });
      return z.NEVER;
    }
    return v;
  });

/** Campos del formulario de alerta (alta y edición). `due_at` sale en ISO UTC. */
export const alertFieldsSchema = z.object({
  title: z.string().trim().min(1).max(200),
  kind: kindSchema,
  due_at: z.string().transform((v, ctx) => {
    const iso = parseArtInput(v.trim());
    if (!iso) {
      ctx.addIssue({ code: 'custom', message: 'due' });
      return z.NEVER;
    }
    return iso;
  }),
  location: optionalText(300),
  responsible_id: optionalUuid,
  contact_person: optionalText(200),
  notes: optionalText(5000),
  case_id: optionalUuid,
  remind_days_before: z.array(z.string()).transform((raw, ctx) => {
    const nums = raw.map(Number);
    const allowed: readonly number[] = REMIND_OPTIONS;
    if (nums.length === 0 || nums.some((n) => !allowed.includes(n))) {
      ctx.addIssue({ code: 'custom', message: 'remind' });
      return z.NEVER;
    }
    return [...new Set(nums)].sort((x, y) => y - x);
  }),
});

export type AlertFields = z.infer<typeof alertFieldsSchema>;

export function readAlertFields(formData: FormData) {
  return alertFieldsSchema.safeParse({
    title: formData.get('title') ?? '',
    kind: formData.get('kind') ?? '',
    due_at: formData.get('due_at') ?? '',
    location: formData.get('location') ?? '',
    responsible_id: formData.get('responsible_id') ?? '',
    contact_person: formData.get('contact_person') ?? '',
    notes: formData.get('notes') ?? '',
    case_id: formData.get('case_id') ?? '',
    remind_days_before: formData.getAll('remind_days_before').map(String),
  });
}

export function alertErrorMessage(issuePaths: (string | number | symbol)[]): string {
  if (issuePaths.includes('title')) return 'Ingresá un título (hasta 200 caracteres).';
  if (issuePaths.includes('due_at')) return 'Ingresá una fecha y hora válidas.';
  if (issuePaths.includes('remind_days_before')) return 'Elegí al menos un día de aviso.';
  return 'Datos inválidos. Revisá el formulario.';
}

export type AlertGroup = 'vencidas' | 'hoy' | 'manana' | 'semana' | 'mas_adelante' | 'anteriores';

export const GROUP_ORDER: AlertGroup[] = ['vencidas', 'hoy', 'manana', 'semana', 'mas_adelante', 'anteriores'];
export const GROUP_LABEL: Record<AlertGroup, string> = {
  vencidas: 'Vencidas',
  hoy: 'Hoy',
  manana: 'Mañana',
  semana: 'Esta semana',
  mas_adelante: 'Más adelante',
  anteriores: 'Anteriores',
};

/** Una alerta pendiente cuya fecha ya pasó. */
export function isOverdue(status: AlertStatus, dueIso: string, now: Date): boolean {
  return status === 'pendiente' && Date.parse(dueIso) < now.getTime();
}

/** Grupo de la alerta según el calendario de Argentina. */
export function groupOf(status: AlertStatus, dueIso: string, now: Date): AlertGroup {
  if (isOverdue(status, dueIso, now)) return 'vencidas';
  const diff = artDayNumber(dueIso) - artDayNumber(now);
  if (diff < 0) return 'anteriores';
  if (diff === 0) return 'hoy';
  if (diff === 1) return 'manana';
  if (diff <= 7) return 'semana';
  return 'mas_adelante';
}
