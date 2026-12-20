import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendTelegramText } from '@/lib/notifications/telegram';
import { safeError } from '@/lib/notifications/secrets';

export const dynamic = 'force-dynamic';

const MSG_HELP = 'Para vincular tu cuenta, usá el botón Conectar Telegram en tu Perfil.';
const MSG_INVALID =
  'El enlace de vinculación no es válido, venció o ya fue usado. Generá uno nuevo desde el botón Conectar Telegram en tu Perfil.';
const MSG_OK = 'Listo, tu cuenta quedó vinculada. Desde ahora vas a recibir los recordatorios por este chat.';
const MSG_ERROR = 'No pudimos vincular tu cuenta por un problema temporal. Intentá de nuevo en unos minutos.';

// Parseo tolerante: solo importa message.chat.id y message.text.
const updateSchema = z.object({
  message: z
    .object({
      text: z.string().optional(),
      chat: z.object({ id: z.number().int() }),
    })
    .optional(),
});

// Token de 32 bytes en hex.
const startRe = /^\/start(?:@\w+)?\s+([0-9a-f]{64})\s*$/i;

function sha(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Comparación en tiempo constante (se comparan los hashes, de igual largo). */
function secretMatches(header: string | null, secret: string): boolean {
  if (!header) return false;
  return timingSafeEqual(sha(header), sha(secret));
}

async function reply(chatId: number, text: string) {
  try {
    await sendTelegramText(chatId, text);
  } catch (err) {
    console.error('[telegram/webhook] sendMessage fallo:', safeError(err));
  }
}

/** Intenta vincular; devuelve el mensaje a responder. */
async function linkAccount(chatId: number, token: string): Promise<string> {
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  // Consumo atomico: solo una solicitud puede pasar de used_at null a no null.
  const { data: consumed, error } = await admin
    .from('telegram_link_tokens')
    .update({ used_at: nowIso })
    .eq('token', token)
    .is('used_at', null)
    .gt('expires_at', nowIso)
    .select('user_id')
    .maybeSingle();

  if (error) {
    console.error('[telegram/webhook] consumo de token fallo:', error.message);
    return MSG_ERROR;
  }
  if (!consumed) return MSG_INVALID;

  const { error: profileError } = await admin
    .from('profiles')
    .update({ telegram_chat_id: chatId, notify_telegram: true })
    .eq('id', consumed.user_id);

  if (profileError) {
    console.error('[telegram/webhook] actualizar perfil fallo:', profileError.message);
    // Devuelve el token a "sin usar" para poder reintentar.
    await admin.from('telegram_link_tokens').update({ used_at: null }).eq('token', token);
    return MSG_ERROR;
  }
  return MSG_OK;
}

export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) {
    console.error('[telegram/webhook] Falta la variable de entorno TELEGRAM_WEBHOOK_SECRET; se rechaza la solicitud.');
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!secretMatches(request.headers.get('x-telegram-bot-api-secret-token'), secret)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  // Desde aca siempre 200: Telegram reintenta ante cualquier otro codigo.
  try {
    const parsed = updateSchema.safeParse(await request.json());
    const message = parsed.success ? parsed.data.message : undefined;
    if (!message) return NextResponse.json({ ok: true });

    const chatId = message.chat.id;
    const match = startRe.exec((message.text ?? '').trim());
    await reply(chatId, match ? await linkAccount(chatId, match[1].toLowerCase()) : MSG_HELP);
  } catch (err) {
    console.error('[telegram/webhook] error procesando update:', safeError(err));
  }
  return NextResponse.json({ ok: true });
}
