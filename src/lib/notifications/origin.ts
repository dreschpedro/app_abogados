/** Origen (https://host) a partir de headers de request. Falla si no hay host válido. */
export function originFromHeaders(h: Pick<Headers, 'get'>): string {
  const host = (h.get('x-forwarded-host') ?? h.get('host') ?? '').split(',')[0].trim();
  if (!/^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(host)) throw new Error('No se pudo determinar el origen de la app (host).');
  const forwarded = (h.get('x-forwarded-proto') ?? '').split(',')[0].trim();
  const proto = forwarded === 'http' || forwarded === 'https' ? forwarded : host.startsWith('localhost') ? 'http' : 'https';
  return `${proto}://${host}`;
}
