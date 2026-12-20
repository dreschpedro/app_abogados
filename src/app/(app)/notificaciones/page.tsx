import type { Metadata } from 'next';
import Link from 'next/link';
import { BellRing, CircleCheck, TriangleAlert } from 'lucide-react';
import { requireSuperadmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { formatDateTime } from '@/lib/format';
import type { NotifStatus } from '@/lib/db-types';
import { processNow } from './actions';

export const metadata: Metadata = { title: 'Notificaciones' };

const STATUS_LABEL: Record<NotifStatus, string> = {
  pendiente: 'Pendiente',
  enviada: 'Enviada',
  error: 'Error (se reintenta)',
  fallida: 'Fallida',
};
const STATUS_BADGE: Record<NotifStatus, string> = {
  pendiente: 'bg-brand-soft text-brand',
  enviada: 'bg-ok-soft text-ok',
  error: 'bg-line text-muted',
  fallida: 'bg-danger-soft text-danger',
};
const CHANNEL_LABEL = { email: 'Email', telegram: 'Telegram' } as const;

const ERR: Record<string, string> = {
  config: 'Falta configuración del servidor para procesar. Revisá las variables de entorno y el log.',
  server: 'Ocurrió un error al procesar. Revisá el log del servidor.',
};

function num(v: string | undefined): number {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 100000) : 0;
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; r?: string; s?: string; f?: string; e?: string }>;
}) {
  const [, sp] = await Promise.all([requireSuperadmin(), searchParams]);
  const supabase = await createClient();

  const selectLog =
    'id, status, channel, attempts, last_error, sent_at, alert_reminders(remind_at, alerts(id, title)), profiles(email, full_name)';
  const [pendingRes, ordered] = await Promise.all([
    supabase
      .from('alert_reminders')
      .select('id', { count: 'exact', head: true })
      .is('processed_at', null)
      .lte('remind_at', new Date().toISOString()),
    supabase
      .from('notification_log')
      .select(selectLog)
      .order('alert_reminders(remind_at)', { ascending: false })
      .limit(100),
  ]);
  // Si el orden por tabla relacionada no está soportado, se reintenta sin ordenar por recordatorio.
  const logRes = ordered.error ? await supabase.from('notification_log').select(selectLog).limit(100) : ordered;
  const rows = logRes.data ?? [];

  const okMsg =
    sp.ok === 'processed'
      ? `Procesado: ${num(sp.r)} recordatorios, ${num(sp.s)} enviados, ${num(sp.f)} fallidos, ${num(sp.e)} con error (se reintentan).`
      : undefined;
  const errMsg = sp.error ? (ERR[sp.error] ?? ERR.server) : undefined;
  const pendingCount = pendingRes.count ?? 0;

  return (
    <section>
      <h1 className="page-title">Notificaciones</h1>
      <p className="mt-1 text-sm text-muted">Registro de envíos de recordatorios (últimos 100).</p>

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

      <div className="card mt-6 flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm">
          <span className="font-medium">{pendingRes.error ? '—' : pendingCount}</span> recordatorios vencidos sin procesar.
        </p>
        <form action={processNow}>
          <button type="submit" className="btn-primary inline-flex items-center gap-2">
            <BellRing className="size-4" aria-hidden="true" /> Procesar pendientes ahora
          </button>
        </form>
      </div>

      <div className="card mt-6 overflow-x-auto p-0">
        {logRes.error ? (
          <p role="alert" className="p-5 text-sm text-danger">
            No pudimos cargar el registro.
          </p>
        ) : rows.length === 0 ? (
          <p className="p-5 text-sm text-muted">Todavía no hay envíos registrados.</p>
        ) : (
          <table className="w-full min-w-[56rem] text-left text-sm">
            <caption className="sr-only">Registro de notificaciones</caption>
            <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
              <tr>
                {['Estado', 'Alerta', 'Destinatario', 'Canal', 'Intentos', 'Recordatorio', 'Enviada', 'Error'].map((h) => (
                  <th key={h} scope="col" className="px-4 py-3 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => {
                const alert = r.alert_reminders?.alerts;
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-3">
                      <span className={`badge ${STATUS_BADGE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                    </td>
                    <td className="px-4 py-3">
                      {alert ? (
                        <Link href={`/alertas/${alert.id}`} className="font-medium text-brand hover:underline">
                          {alert.title}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p>{r.profiles?.full_name || '—'}</p>
                      <p className="text-muted">{r.profiles?.email}</p>
                    </td>
                    <td className="px-4 py-3">{CHANNEL_LABEL[r.channel]}</td>
                    <td className="px-4 py-3">{r.attempts}</td>
                    <td className="px-4 py-3">{r.alert_reminders ? formatDateTime(r.alert_reminders.remind_at) : '—'}</td>
                    <td className="px-4 py-3">{r.sent_at ? formatDateTime(r.sent_at) : '—'}</td>
                    <td className="max-w-[16rem] break-words px-4 py-3 text-muted">{r.last_error ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
