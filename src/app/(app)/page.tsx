import type { Metadata } from 'next';
import Link from 'next/link';
import { Briefcase, CalendarClock, Clock, TriangleAlert } from 'lucide-react';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { STATUS_BADGE as CASE_BADGE, STATUS_LABEL as CASE_LABEL } from '@/lib/cases';
import { formatDateTime } from '@/lib/format';
import { ALERT_ROW_SELECT, AlertRow, type AlertRowData } from './alertas/_components/alert-row';

export const metadata: Metadata = { title: 'Panel' };

const RECENT_CASES = 8;
const ALERTS_LIMIT = 20;
const ALERTS_DAYS = 14;
const STALE_REMINDER_MS = 2 * 60 * 60 * 1000;

async function loadAdminNotice(supabase: Awaited<ReturnType<typeof createClient>>, now: Date) {
  const staleBefore = new Date(now.getTime() - STALE_REMINDER_MS).toISOString();
  const [failed, stale] = await Promise.all([
    supabase.from('notification_log').select('id', { count: 'exact', head: true }).eq('status', 'fallida'),
    supabase
      .from('alert_reminders')
      .select('id', { count: 'exact', head: true })
      .lt('remind_at', staleBefore)
      .is('processed_at', null),
  ]);
  if (failed.error || stale.error) {
    console.error('[panel] avisos de notificaciones fallaron:', failed.error?.message ?? stale.error?.message);
    return null;
  }
  return { failed: failed.count ?? 0, stale: stale.count ?? 0 };
}

export default async function Page() {
  const me = await requireProfile();
  const supabase = await createClient();
  const now = new Date();
  const until = new Date(now.getTime() + ALERTS_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const [views, alerts, active, notice] = await Promise.all([
    supabase
      .from('case_views')
      .select('viewed_at, cases(id, title, status)')
      .eq('user_id', me.id)
      .order('viewed_at', { ascending: false })
      .limit(RECENT_CASES),
    supabase
      .from('alerts')
      .select(ALERT_ROW_SELECT)
      .eq('status', 'pendiente')
      .lte('due_at', until)
      .order('due_at', { ascending: true })
      .limit(ALERTS_LIMIT + 1),
    supabase
      .from('case_members')
      .select('case_id, cases!inner(status)', { count: 'exact', head: true })
      .eq('user_id', me.id)
      .eq('cases.status', 'activo'),
    me.role === 'superadmin' ? loadAdminNotice(supabase, now) : Promise.resolve(null),
  ]);

  if (views.error) console.error('[panel] casos recientes:', views.error.message);
  if (alerts.error) console.error('[panel] alertas:', alerts.error.message);
  if (active.error) console.error('[panel] casos activos:', active.error.message);

  const recent = (views.data ?? []).filter((v) => v.cases);
  const alertList = (alerts.data ?? []) as unknown as AlertRowData[];
  const hasMoreAlerts = alertList.length > ALERTS_LIMIT;
  const shownAlerts = alertList.slice(0, ALERTS_LIMIT);
  const overdueCount = shownAlerts.filter((a) => Date.parse(a.due_at) < now.getTime()).length;
  const showNotice = notice && (notice.failed > 0 || notice.stale > 0);

  return (
    <section>
      <h1 className="page-title">Panel</h1>

      {showNotice && (
        <Link
          href="/notificaciones"
          role="alert"
          className="mt-4 flex items-start gap-3 rounded-lg border border-danger bg-danger-soft/40 p-4 text-sm text-danger hover:bg-danger-soft"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            <span className="font-medium">Hay notificaciones con problemas. </span>
            {notice.failed > 0 && `${notice.failed} ${notice.failed === 1 ? 'fallida' : 'fallidas'}. `}
            {notice.stale > 0 &&
              `${notice.stale} ${notice.stale === 1 ? 'recordatorio vencido' : 'recordatorios vencidos'} sin procesar. `}
            Ver notificaciones.
          </span>
        </Link>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted">
                <CalendarClock className="size-4" aria-hidden="true" /> Próximas alertas
                {overdueCount > 0 && <span className="badge bg-danger text-white">{overdueCount} vencidas</span>}
              </h2>
              <Link href="/alertas" className="text-sm font-medium text-brand hover:underline">
                Ver todas
              </Link>
            </div>
            {alerts.error ? (
              <p role="alert" className="card text-sm text-danger">
                No pudimos cargar las alertas. Intentá de nuevo.
              </p>
            ) : shownAlerts.length === 0 ? (
              <div className="card p-8 text-center">
                <p className="font-medium">No tenés alertas pendientes en los próximos {ALERTS_DAYS} días.</p>
                <p className="mt-1 text-sm text-muted">Las vencidas y las próximas aparecen acá.</p>
              </div>
            ) : (
              <>
                <ul className="card divide-y divide-line p-0">
                  {shownAlerts.map((a) => (
                    <AlertRow key={a.id} alert={a} now={now} />
                  ))}
                </ul>
                {hasMoreAlerts && (
                  <p className="mt-2 text-sm text-muted">
                    Hay más alertas.{' '}
                    <Link href="/alertas" className="font-medium text-brand hover:underline">
                      Ver todas
                    </Link>
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="card">
            <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted">
              <Briefcase className="size-4" aria-hidden="true" /> Mis casos activos
            </p>
            {active.error ? (
              <p className="mt-2 text-sm text-danger">No disponible.</p>
            ) : (
              <p className="mt-2 text-3xl font-semibold">{active.count ?? 0}</p>
            )}
            <Link href="/casos" className="mt-1 inline-block text-sm font-medium text-brand hover:underline">
              Ver casos
            </Link>
          </div>

          <div>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted">
              <Clock className="size-4" aria-hidden="true" /> Casos vistos recientemente
            </h2>
            {views.error ? (
              <p role="alert" className="card text-sm text-danger">
                No pudimos cargar los casos recientes.
              </p>
            ) : recent.length === 0 ? (
              <div className="card p-6 text-center">
                <p className="font-medium">Todavía no abriste ningún caso.</p>
                <p className="mt-1 text-sm text-muted">Los últimos que veas aparecen acá.</p>
              </div>
            ) : (
              <ul className="card divide-y divide-line p-0">
                {recent.map((v) => {
                  const c = v.cases!;
                  return (
                    <li key={c.id}>
                      <Link href={`/casos/${c.id}`} className="block px-4 py-3 hover:bg-brand-soft">
                        <p className="truncate font-medium">{c.title}</p>
                        <p className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                          <span className={`badge ${CASE_BADGE[c.status]}`}>{CASE_LABEL[c.status]}</span>
                          {formatDateTime(v.viewed_at)}
                        </p>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
