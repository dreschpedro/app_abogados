import 'server-only';
import { serverEnv } from '@/lib/env';
import { htmlBody, plainText, subject, type ReminderContent } from './message';

const TIMEOUT_MS = 10_000;

/** Envía un email por Resend (fetch). Lanza Error si falla. `idempotencyKey` evita duplicados en reintentos. */
export async function sendEmail(to: string, content: ReminderContent, idempotencyKey: string): Promise<void> {
  const apiKey = serverEnv('RESEND_API_KEY');
  const from = serverEnv('EMAIL_FROM');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: subject(content),
      html: htmlBody(content),
      text: plainText(content),
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    let detail = '';
    try {
      const j = (await res.json()) as { message?: unknown };
      if (typeof j.message === 'string') detail = j.message;
    } catch {
      // cuerpo no JSON
    }
    throw new Error(`Resend HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
  }
}
