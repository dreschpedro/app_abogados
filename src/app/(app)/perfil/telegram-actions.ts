'use server';

import { randomBytes } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireProfile } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';

const TOKEN_TTL_MS = 15 * 60 * 1000;

export type TelegramState = { link: string | null; error: string | null };

/** Genera un token de un solo uso y devuelve el deep link al bot (no se loguea ni viaja en la URL de la app). */
export async function connectTelegram(): Promise<TelegramState> {
  const profile = await requireProfile();

  const botUsername = process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '');
  if (!botUsername) {
    console.error('[perfil/telegram] Falta la variable de entorno TELEGRAM_BOT_USERNAME.');
    return {
      link: null,
      error: 'Falta configurar TELEGRAM_BOT_USERNAME en el servidor. Avisale al administrador.',
    };
  }

  const admin = createAdminClient();
  // Invalida los tokens previos sin usar del usuario.
  const { error: delError } = await admin
    .from('telegram_link_tokens')
    .delete()
    .eq('user_id', profile.id)
    .is('used_at', null);
  if (delError) {
    console.error('[perfil/telegram] invalidar tokens fallo:', delError.message);
    return { link: null, error: 'No pudimos generar el enlace. Intentá de nuevo.' };
  }

  const token = randomBytes(32).toString('hex');
  const { error } = await admin.from('telegram_link_tokens').insert({
    token,
    user_id: profile.id,
    expires_at: new Date(Date.now() + TOKEN_TTL_MS).toISOString(),
  });
  if (error) {
    console.error('[perfil/telegram] crear token fallo:', error.message);
    return { link: null, error: 'No pudimos generar el enlace. Intentá de nuevo.' };
  }

  return { link: `https://t.me/${botUsername}?start=${token}`, error: null };
}

/** Desvincula el chat y apaga las notificaciones por Telegram. */
export async function disconnectTelegram(): Promise<TelegramState> {
  const profile = await requireProfile();
  const admin = createAdminClient();

  const { error } = await admin
    .from('profiles')
    .update({ telegram_chat_id: null, notify_telegram: false })
    .eq('id', profile.id);
  if (error) {
    console.error('[perfil/telegram] desconectar fallo:', error.message);
    return { link: null, error: 'No pudimos desconectar Telegram. Intentá de nuevo.' };
  }

  revalidatePath('/perfil');
  revalidatePath('/', 'layout');
  return { link: null, error: null };
}
