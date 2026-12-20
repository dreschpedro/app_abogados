// Extrae el ID de una carpeta de Google Drive desde un link o un ID suelto.
// Puro: no llama a Google. La validacion contra Drive se hace en la fase 6.

const ID_RE = /^[A-Za-z0-9_-]{10,120}$/;

/** Devuelve el ID de carpeta, o null si el texto no parece un link ni un ID de Drive. */
export function extractDriveId(input: string): string | null {
  const text = input.trim();
  if (!text) return null;

  if (ID_RE.test(text)) return text;

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.hostname !== 'drive.google.com' && !url.hostname.endsWith('.drive.google.com')) return null;

  // .../folders/<id> (tambien /drive/u/0/folders/<id> y /drive/folders/<id>)
  const m = url.pathname.match(/\/folders\/([A-Za-z0-9_-]+)/);
  if (m && ID_RE.test(m[1])) return m[1];

  // ...?id=<id> (open?id=..., drive/folders?id=...)
  const id = url.searchParams.get('id');
  if (id && ID_RE.test(id)) return id;

  return null;
}
