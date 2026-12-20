import 'server-only';
import { serverEnv } from '@/lib/env';
import { plainText, type ReminderContent } from './message';

const TIMEOUT_MS = 10_000;

/** Envía un texto plano por Telegram (sin parse_mode). Lanza Error si falla. */
export async function sendTelegramText(chatId: number | string, text: string): Promise<void> {
  const token = serverEnv('TELEGRAM_BOT_TOKEN');
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: text.slice(0, 4000),
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    let detail = '';
    try {
      const j = (await res.json()) as { description?: unknown };
      if (typeof j.description === 'string') detail = j.description;
    } catch {
      // cuerpo no JSON
    }
    throw new Error(`Telegram HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
  }
}

/** Envía un recordatorio por Telegram. Lanza Error si falla. */
export async function sendTelegram(chatId: number | string, content: ReminderContent): Promise<void> {
  await sendTelegramText(chatId, plainText(content));
}
