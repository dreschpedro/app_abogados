const SECRET_VARS = ['RESEND_API_KEY', 'TELEGRAM_BOT_TOKEN', 'SUPABASE_SERVICE_ROLE_KEY', 'CRON_SECRET'];

/** Mensaje de error apto para guardar/loguear: sin secretos y truncado. */
export function safeError(err: unknown, max = 300): string {
  let msg = err instanceof Error ? (err.name === 'Error' ? err.message : `${err.name}: ${err.message}`) : String(err);
  for (const name of SECRET_VARS) {
    const v = process.env[name];
    if (v) msg = msg.split(v).join('[oculto]');
  }
  msg = msg.replace(/bot\d+:[A-Za-z0-9_-]+/g, 'bot[oculto]');
  return msg.slice(0, max);
}
