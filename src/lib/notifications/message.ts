import { formatDateTime } from '@/lib/format';

export type ReminderContent = {
  alertId: string;
  title: string;
  dueAt: string;
  location: string | null;
  contactPerson: string | null;
  responsibleName: string | null;
  responsibleEmail: string | null;
  origin: string;
};

export function alertUrl(origin: string, alertId: string): string {
  return `${origin}/alertas/${alertId}`;
}

function responsibleLabel(c: ReminderContent): string | null {
  if (c.responsibleName && c.responsibleEmail) return `${c.responsibleName} (${c.responsibleEmail})`;
  return c.responsibleName ?? c.responsibleEmail;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function lines(c: ReminderContent): [string, string][] {
  const rows: [string, string][] = [['Fecha y hora', `${formatDateTime(c.dueAt)} (hora de Argentina)`]];
  if (c.location) rows.push(['Lugar', c.location]);
  if (c.contactPerson) rows.push(['Con quién hablar', c.contactPerson]);
  const resp = responsibleLabel(c);
  if (resp) rows.push(['Responsable', resp]);
  return rows;
}

export function subject(c: ReminderContent): string {
  return `Recordatorio: ${c.title} (${formatDateTime(c.dueAt)})`.slice(0, 200);
}

export function plainText(c: ReminderContent): string {
  const body = lines(c).map(([k, v]) => `${k}: ${v}`);
  return [`Recordatorio: ${c.title}`, '', ...body, '', `Ver alerta: ${alertUrl(c.origin, c.alertId)}`].join('\n');
}

export function htmlBody(c: ReminderContent): string {
  const rows = lines(c)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#555;vertical-align:top">${escapeHtml(k)}</td><td style="padding:4px 0">${escapeHtml(v)}</td></tr>`,
    )
    .join('');
  const url = escapeHtml(alertUrl(c.origin, c.alertId));
  return `<!doctype html><html lang="es"><body style="font-family:Arial,sans-serif;color:#222;line-height:1.5">
<h2 style="margin:0 0 12px">Recordatorio: ${escapeHtml(c.title)}</h2>
<table style="border-collapse:collapse">${rows}</table>
<p style="margin-top:16px"><a href="${url}">Ver alerta</a></p>
</body></html>`;
}
