'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireSuperadmin } from '@/lib/auth';
import { processDueReminders } from '@/lib/notifications/process-reminders';
import { originFromHeaders } from '@/lib/notifications/origin';
import { safeError } from '@/lib/notifications/secrets';

/** Ejecuta la misma lógica del cron. Solo superadmin (verificado en el servidor). */
export async function processNow() {
  await requireSuperadmin();
  let target: string;
  try {
    const summary = await processDueReminders({ origin: originFromHeaders(await headers()) });
    const q = new URLSearchParams({
      ok: 'processed',
      r: String(summary.reminders),
      s: String(summary.sent),
      f: String(summary.failed),
      e: String(summary.errors),
    });
    target = `/notificaciones?${q}`;
  } catch (err) {
    console.error(`[notificaciones] procesamiento manual fallo: ${safeError(err)}`);
    const missing = err instanceof Error && err.message.startsWith('Falta la variable de entorno');
    target = `/notificaciones?error=${missing ? 'config' : 'server'}`;
  }
  revalidatePath('/notificaciones');
  redirect(target);
}
