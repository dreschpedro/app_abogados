import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Ban, Briefcase, CircleCheck, Pencil, RotateCcw, TriangleAlert } from 'lucide-react';
import { z } from 'zod';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { isOverdue, KIND_LABEL, remindLabel, STATUS_BADGE, STATUS_LABEL } from '@/lib/alerts';
import { formatDateTime } from '@/lib/format';
import { setAlertStatus } from '../actions';

export const metadata: Metadata = { title: 'Alerta' };

const OK: Record<string, string> = {
  created: 'Alerta creada.',
  saved: 'Cambios guardados.',
  status_pendiente: 'Alerta reabierta.',
  status_cumplida: 'Alerta marcada como cumplida.',
  status_cancelada: 'Alerta cancelada.',
};
const ERR: Record<string, string> = {
  invalid: 'Estado inválido.',
  denied: 'No se pudo actualizar la alerta.',
  server: 'Ocurrió un error en el servidor. Intentá de nuevo.',
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AlertaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string | string[]; error?: string | string[] }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  await requireProfile();

  const supabase = await createClient();
  // RLS oculta las alertas ajenas: query vacía => 404.
  const { data: alert } = await supabase
    .from('alerts')
    .select(
      '*, cases(id, title), responsible:profiles!alerts_responsible_id_fkey(full_name, email), creator:profiles!alerts_created_by_fkey(full_name, email)',
    )
    .eq('id', id)
    .maybeSingle();
  if (!alert) notFound();

  const okCode = first(sp.ok);
  const errCode = first(sp.error);
  const okMsg = okCode ? OK[okCode] : undefined;
  const errMsg = errCode ? (ERR[errCode] ?? ERR.server) : undefined;
  const overdue = isOverdue(alert.status, alert.due_at, new Date());
  const name = (p: { full_name: string | null; email: string } | null) => (p ? p.full_name || p.email : null);

  const rows: { label: string; value: string | null }[] = [
    { label: 'Fecha y hora', value: formatDateTime(alert.due_at) },
    { label: 'Lugar', value: alert.location },
    { label: 'Responsable', value: name(alert.responsible) },
    { label: 'Con quién hablar', value: alert.contact_person },
    { label: 'Avisos', value: alert.remind_days_before.map(remindLabel).join(', ') },
    { label: 'Creada por', value: name(alert.creator) },
  ];

  const statusButton = (status: 'pendiente' | 'cumplida' | 'cancelada', label: string, icon: React.ReactNode, cls: string) => (
    <form action={setAlertStatus}>
      <input type="hidden" name="id" value={alert.id} />
      <input type="hidden" name="status" value={status} />
      <button type="submit" className={cls}>
        {icon} {label}
      </button>
    </form>
  );

  return (
    <section className="max-w-3xl">
      <Link href="/alertas" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden="true" /> Alertas
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="page-title">{alert.title}</h1>
        <span className={`badge ${STATUS_BADGE[alert.status]}`}>{STATUS_LABEL[alert.status]}</span>
        {overdue && <span className="badge bg-danger text-white">Vencida</span>}
      </div>
      <p className="mt-1 text-sm text-muted">{KIND_LABEL[alert.kind]}</p>

      {okMsg && (
        <p role="status" className="mt-4 flex items-center gap-2 rounded-md bg-ok-soft px-3 py-2 text-sm text-ok">
          <CircleCheck className="size-4 shrink-0" aria-hidden="true" /> {okMsg}
        </p>
      )}
      {errMsg && (
        <p role="alert" className="mt-4 flex items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" /> {errMsg}
        </p>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        {alert.status === 'pendiente' ? (
          <>
            {statusButton('cumplida', 'Marcar cumplida', <CircleCheck className="size-4" aria-hidden="true" />, 'btn-primary')}
            {statusButton('cancelada', 'Cancelar alerta', <Ban className="size-4" aria-hidden="true" />, 'btn-danger')}
          </>
        ) : (
          statusButton('pendiente', 'Reabrir', <RotateCcw className="size-4" aria-hidden="true" />, 'btn-secondary')
        )}
        <Link href={`/alertas/${alert.id}/editar`} className="btn-secondary">
          <Pencil className="size-4" aria-hidden="true" /> Editar
        </Link>
      </div>

      <div className="card mt-5">
        {alert.cases && (
          <p className="mb-4 flex items-center gap-2 text-sm">
            <Briefcase className="size-4 text-muted" aria-hidden="true" />
            <Link href={`/casos/${alert.cases.id}?tab=alertas`} className="font-medium text-brand underline">
              {alert.cases.title}
            </Link>
          </p>
        )}
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {rows.map((r) => (
            <div key={r.label}>
              <dt className="text-xs font-medium uppercase tracking-wide text-muted">{r.label}</dt>
              <dd className="mt-0.5 text-sm">{r.value || <span className="text-muted">Sin datos</span>}</dd>
            </div>
          ))}
        </dl>
        {alert.notes && (
          <div className="mt-4 border-t border-line pt-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">Notas</p>
            <p className="mt-1 whitespace-pre-wrap text-sm">{alert.notes}</p>
          </div>
        )}
      </div>
    </section>
  );
}
