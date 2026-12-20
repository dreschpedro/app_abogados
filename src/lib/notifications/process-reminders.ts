import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import type { NotifChannel, Tables, TablesInsert } from '@/lib/db-types';
import { sendEmail } from './email';
import { sendTelegram } from './telegram';
import type { ReminderContent } from './message';
import { safeError } from './secrets';

export const MAX_ATTEMPTS = 5;
const BATCH_LIMIT = 100;
// maxDuration de la ruta es 60 s: se corta el envío antes y lo pendiente sigue en la próxima corrida.
const TIME_BUDGET_MS = 50_000;

export type ProcessSummary = { reminders: number; sent: number; failed: number; errors: number };

type Admin = ReturnType<typeof createAdminClient>;
type Alert = Pick<
  Tables<'alerts'>,
  'id' | 'case_id' | 'title' | 'due_at' | 'location' | 'contact_person' | 'responsible_id' | 'created_by' | 'status'
>;
type Profile = Pick<
  Tables<'profiles'>,
  'id' | 'email' | 'full_name' | 'active' | 'notify_email' | 'notify_telegram' | 'telegram_chat_id'
>;

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

/** Canales posibles de un perfil según sus preferencias. */
function channelsOf(p: Profile): NotifChannel[] {
  const out: NotifChannel[] = [];
  if (p.notify_email && p.email) out.push('email');
  if (p.notify_telegram && p.telegram_chat_id !== null) out.push('telegram');
  return out;
}

/**
 * Procesa los recordatorios vencidos. Idempotente: las filas de notification_log
 * (unique reminder/usuario/canal) impiden duplicar envíos entre corridas.
 * Usa el cliente service-role: el llamador debe haber autorizado la ejecución.
 */
export async function processDueReminders({ origin }: { origin: string }): Promise<ProcessSummary> {
  const started = Date.now();
  const admin = createAdminClient();
  const summary: ProcessSummary = { reminders: 0, sent: 0, failed: 0, errors: 0 };

  // 1) Recordatorios vencidos sin procesar.
  const { data: reminders, error: remErr } = await admin
    .from('alert_reminders')
    .select('id, alert_id, remind_at')
    .is('processed_at', null)
    .lte('remind_at', new Date().toISOString())
    .order('remind_at', { ascending: true })
    .limit(BATCH_LIMIT);
  if (remErr) throw new Error(`No se pudieron leer los recordatorios: ${remErr.message}`);
  if (!reminders || reminders.length === 0) return summary;
  summary.reminders = reminders.length;

  const { data: alertRows, error: alertErr } = await admin
    .from('alerts')
    .select('id, case_id, title, due_at, location, contact_person, responsible_id, created_by, status')
    .in('id', unique(reminders.map((r) => r.alert_id)));
  if (alertErr) throw new Error(`No se pudieron leer las alertas: ${alertErr.message}`);
  const alerts = new Map<string, Alert>((alertRows ?? []).map((a) => [a.id, a]));

  // Recordatorios de alertas no pendientes: se marcan procesados sin enviar nada.
  const skipIds = reminders.filter((r) => alerts.get(r.alert_id)?.status !== 'pendiente').map((r) => r.id);
  await markProcessed(admin, skipIds);
  const active = reminders.filter((r) => alerts.get(r.alert_id)?.status === 'pendiente');
  if (active.length === 0) return summary;

  // 2) Destinatarios.
  const caseIds = unique(active.map((r) => alerts.get(r.alert_id)?.case_id).filter((c): c is string => !!c));
  const members = new Map<string, string[]>();
  if (caseIds.length > 0) {
    const { data, error } = await admin.from('case_members').select('case_id, user_id').in('case_id', caseIds);
    if (error) throw new Error(`No se pudieron leer los miembros: ${error.message}`);
    for (const m of data ?? []) members.set(m.case_id, [...(members.get(m.case_id) ?? []), m.user_id]);
  }

  const recipientIds = (a: Alert): string[] =>
    a.case_id
      ? unique([...(members.get(a.case_id) ?? []), ...(a.responsible_id ? [a.responsible_id] : [])])
      : unique([...(a.responsible_id ? [a.responsible_id] : []), a.created_by]);

  const profiles = new Map<string, Profile>();
  async function loadProfiles(ids: string[]) {
    const missing = unique(ids).filter((id) => !profiles.has(id));
    if (missing.length === 0) return;
    const { data, error } = await admin
      .from('profiles')
      .select('id, email, full_name, active, notify_email, notify_telegram, telegram_chat_id')
      .in('id', missing);
    if (error) throw new Error(`No se pudieron leer los perfiles: ${error.message}`);
    for (const p of data ?? []) profiles.set(p.id, p);
  }
  await loadProfiles(
    active.flatMap((r) => {
      const a = alerts.get(r.alert_id)!;
      return [...recipientIds(a), ...(a.responsible_id ? [a.responsible_id] : [])];
    }),
  );

  // 3 y 4) Filas de log (ON CONFLICT DO NOTHING).
  const logRows: TablesInsert<'notification_log'>[] = [];
  for (const r of active) {
    const a = alerts.get(r.alert_id)!;
    for (const uid of recipientIds(a)) {
      const p = profiles.get(uid);
      if (!p || !p.active) continue;
      const channels = channelsOf(p);
      if (channels.length === 0) {
        logRows.push({ reminder_id: r.id, user_id: uid, channel: 'email', status: 'fallida', last_error: 'sin canal' });
      }
      for (const channel of channels) logRows.push({ reminder_id: r.id, user_id: uid, channel });
    }
  }
  if (logRows.length > 0) {
    const { error } = await admin
      .from('notification_log')
      .upsert(logRows, { onConflict: 'reminder_id,user_id,channel', ignoreDuplicates: true });
    if (error) throw new Error(`No se pudo registrar el log de notificaciones: ${error.message}`);
  }

  // 5) Envío de filas pendientes o con error (con intentos disponibles).
  const reminderIds = active.map((r) => r.id);
  const { data: toSend, error: sendListErr } = await admin
    .from('notification_log')
    .select('id, reminder_id, user_id, channel, attempts')
    .in('reminder_id', reminderIds)
    .in('status', ['pendiente', 'error'])
    .lt('attempts', MAX_ATTEMPTS);
  if (sendListErr) throw new Error(`No se pudo leer el log de notificaciones: ${sendListErr.message}`);

  const reminderById = new Map(active.map((r) => [r.id, r]));
  await loadProfiles((toSend ?? []).map((l) => l.user_id));

  for (const log of toSend ?? []) {
    if (Date.now() - started > TIME_BUDGET_MS) break;
    const reminder = reminderById.get(log.reminder_id);
    const alert = reminder ? alerts.get(reminder.alert_id) : undefined;
    const profile = profiles.get(log.user_id);
    if (!reminder || !alert) continue;

    try {
      if (!profile || !profile.active) throw new Unavailable('destinatario inactivo');
      const content = buildContent(alert, profile, alert.responsible_id ? profiles.get(alert.responsible_id) : undefined, origin);
      if (log.channel === 'email') {
        if (!profile.notify_email || !profile.email) throw new Unavailable('canal email no disponible');
        await sendEmail(profile.email, content, log.id);
      } else {
        if (!profile.notify_telegram || profile.telegram_chat_id === null) {
          throw new Unavailable('canal telegram no disponible');
        }
        await sendTelegram(profile.telegram_chat_id, content);
      }
      await updateLog(admin, log.id, { status: 'enviada', attempts: log.attempts + 1, last_error: null, sent_at: new Date().toISOString() });
      summary.sent++;
    } catch (err) {
      const message = safeError(err);
      const attempts = log.attempts + 1;
      const final = err instanceof Unavailable || attempts >= MAX_ATTEMPTS;
      console.error(`[notificaciones] fallo envio log=${log.id} canal=${log.channel} intento=${attempts}: ${message}`);
      try {
        await updateLog(admin, log.id, { status: final ? 'fallida' : 'error', attempts, last_error: message });
      } catch (updateErr) {
        console.error(`[notificaciones] no se pudo actualizar log=${log.id}: ${safeError(updateErr)}`);
      }
      if (final) summary.failed++;
      else summary.errors++;
    }
  }

  // 6) Marcar procesados los recordatorios sin filas pendientes o en error.
  const { data: open, error: openErr } = await admin
    .from('notification_log')
    .select('reminder_id')
    .in('reminder_id', reminderIds)
    .in('status', ['pendiente', 'error']);
  if (openErr) throw new Error(`No se pudo verificar el log de notificaciones: ${openErr.message}`);
  const stillOpen = new Set((open ?? []).map((o) => o.reminder_id));
  await markProcessed(admin, reminderIds.filter((id) => !stillOpen.has(id)));

  return summary;
}

class Unavailable extends Error {}

function buildContent(alert: Alert, _recipient: Profile, responsible: Profile | undefined, origin: string): ReminderContent {
  return {
    alertId: alert.id,
    title: alert.title,
    dueAt: alert.due_at,
    location: alert.location,
    contactPerson: alert.contact_person,
    responsibleName: responsible?.full_name ?? null,
    responsibleEmail: responsible?.email ?? null,
    origin,
  };
}

async function updateLog(admin: Admin, id: string, values: Partial<Tables<'notification_log'>>) {
  const { error } = await admin.from('notification_log').update(values).eq('id', id);
  if (error) throw new Error(`update notification_log: ${error.message}`);
}

async function markProcessed(admin: Admin, ids: string[]) {
  if (ids.length === 0) return;
  const { error } = await admin
    .from('alert_reminders')
    .update({ processed_at: new Date().toISOString() })
    .in('id', ids)
    .is('processed_at', null);
  if (error) throw new Error(`No se pudo marcar recordatorios procesados: ${error.message}`);
}
