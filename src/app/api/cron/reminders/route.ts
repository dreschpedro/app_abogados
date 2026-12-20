import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { processDueReminders } from '@/lib/notifications/process-reminders';
import { originFromHeaders } from '@/lib/notifications/origin';
import { safeError } from '@/lib/notifications/secrets';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

function sha(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Comparación en tiempo constante (se comparan los hashes, de igual largo). */
function authorized(header: string | null, secret: string): boolean {
  if (!header?.startsWith('Bearer ')) return false;
  return timingSafeEqual(sha(header.slice('Bearer '.length)), sha(secret));
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error('[cron/reminders] Falta la variable de entorno CRON_SECRET; se rechaza la solicitud.');
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!authorized(request.headers.get('authorization'), secret)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  try {
    const summary = await processDueReminders({ origin: originFromHeaders(request.headers) });
    return NextResponse.json(summary);
  } catch (err) {
    console.error(`[cron/reminders] fallo: ${safeError(err)}`);
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
