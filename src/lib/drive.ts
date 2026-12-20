import 'server-only';
import { JWT } from 'google-auth-library';
import { z } from 'zod';

// Cliente minimo de Google Drive API v3 (REST + fetch) con una service account.
// IMPORTANTE: la service account ve TODO lo compartido con ella. Este modulo no
// sabe de casos ni de usuarios: las lecturas de la app pasan por src/lib/case-drive.ts,
// que valida que cada ID este dentro de la carpeta raiz del caso.

const API = 'https://www.googleapis.com/drive/v3/files';
const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const TIMEOUT_MS = 10_000;
const MAX_DEPTH = 10;
const MAX_PAGES = 5;

export const FOLDER_MIME = 'application/vnd.google-apps.folder';

const DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,}$/;

export function isValidDriveId(id: unknown): id is string {
  return typeof id === 'string' && id.length <= 200 && DRIVE_ID_RE.test(id);
}

export type DriveErrorCode = 'not_configured' | 'invalid_id' | 'not_found' | 'no_access' | 'not_folder' | 'unavailable';

export class DriveError extends Error {
  constructor(
    public readonly code: DriveErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DriveError';
  }
}

// ============ Autenticacion ============

const credentialsSchema = z.object({
  client_email: z.email(),
  private_key: z.string().min(1),
});

let cached: { client: JWT; email: string } | null = null;

function getAuth(): { client: JWT; email: string } {
  if (cached) return cached;
  const b64 = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_B64;
  if (!b64) {
    throw new DriveError(
      'not_configured',
      'Falta la variable de entorno GOOGLE_SERVICE_ACCOUNT_JSON_B64. Configurala en .env.local (ver .env.example) o en Vercel.',
    );
  }
  let parsed: z.infer<typeof credentialsSchema>;
  try {
    const json: unknown = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    parsed = credentialsSchema.parse(json);
  } catch {
    // No se incluye el detalle: podria contener partes de la clave.
    throw new DriveError(
      'not_configured',
      'GOOGLE_SERVICE_ACCOUNT_JSON_B64 no es valida: debe ser el JSON de la service account en base64 (con client_email y private_key).',
    );
  }
  const client = new JWT({ email: parsed.client_email, key: parsed.private_key, scopes: [SCOPE] });
  cached = { client, email: parsed.client_email };
  return cached;
}

/** client_email de la service account, o null si no esta configurada (para mostrar en la UI). */
export function getServiceAccountEmail(): string | null {
  try {
    return getAuth().email;
  } catch {
    return null;
  }
}

// ============ HTTP ============

async function driveGet(path: string, params: Record<string, string>): Promise<unknown> {
  const { client } = getAuth();
  let token: string | null | undefined;
  try {
    token = (await client.getAccessToken()).token;
  } catch (e) {
    console.error('[drive] no se pudo obtener el token de la service account:', e instanceof Error ? e.name : 'error');
    throw new DriveError('unavailable', 'No se pudo autenticar la service account con Google.');
  }
  if (!token) throw new DriveError('unavailable', 'No se pudo autenticar la service account con Google.');

  const qs = new URLSearchParams({ ...params, supportsAllDrives: 'true' });
  let res: Response;
  try {
    res = await fetch(`${API}${path}?${qs.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch (e) {
    const timeout = e instanceof Error && e.name === 'TimeoutError';
    console.error('[drive] fallo la llamada a Drive:', timeout ? 'timeout' : 'red');
    throw new DriveError('unavailable', 'Google Drive no respondió. Intentá de nuevo.');
  }

  if (res.ok) return res.json();
  if (res.status === 404) throw new DriveError('not_found', 'No encontrado en Drive.');
  if (res.status === 403) {
    // 403 tambien puede ser cuota/rate limit: se distingue por el motivo.
    const body = (await res.json().catch(() => null)) as { error?: { errors?: { reason?: string }[] } } | null;
    const reason = body?.error?.errors?.[0]?.reason ?? '';
    if (/rateLimit|quota/i.test(reason)) {
      console.error('[drive] limite de cuota:', reason);
      throw new DriveError('unavailable', 'Google Drive limitó las consultas. Intentá en unos minutos.');
    }
    throw new DriveError('no_access', 'Sin acceso en Drive.');
  }
  console.error('[drive] respuesta inesperada de Drive:', res.status);
  throw new DriveError('unavailable', 'Google Drive devolvió un error. Intentá de nuevo.');
}

function assertId(id: string): void {
  if (!isValidDriveId(id)) throw new DriveError('invalid_id', 'ID de Drive inválido.');
}

/** Escapa un valor para usarlo entre comillas simples en el parametro q de Drive. */
function escapeQ(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

// ============ API ============

export type DriveFolder = { id: string; name: string; mimeType: string };

export type DriveItem = {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string | null;
  lastModifyingUser: { displayName: string | null; emailAddress: string | null } | null;
  webViewLink: string | null;
  size: string | null;
};

const metaSchema = z.object({ id: z.string(), name: z.string(), mimeType: z.string() });

/** Metadatos de una carpeta. Error tipado: not_found / no_access / not_folder / unavailable / not_configured. */
export async function getFolder(id: string): Promise<DriveFolder> {
  assertId(id);
  const data = metaSchema.parse(await driveGet(`/${encodeURIComponent(id)}`, { fields: 'id,name,mimeType' }));
  if (data.mimeType !== FOLDER_MIME) throw new DriveError('not_folder', 'El ID no corresponde a una carpeta.');
  return data;
}

const itemSchema = z.object({
  id: z.string(),
  name: z.string(),
  mimeType: z.string(),
  modifiedTime: z.string().nullish(),
  lastModifyingUser: z
    .object({ displayName: z.string().nullish(), emailAddress: z.string().nullish() })
    .nullish(),
  webViewLink: z.string().nullish(),
  size: z.string().nullish(),
});
const listSchema = z.object({ nextPageToken: z.string().nullish(), files: z.array(itemSchema).default([]) });

/**
 * Contenido directo de una carpeta (sin papelera). Carpetas primero, luego por modificacion desc.
 * Hasta MAX_PAGES paginas de 100; `truncated` indica que hay mas.
 */
export async function listFolder(id: string): Promise<{ items: DriveItem[]; truncated: boolean }> {
  assertId(id);
  const items: DriveItem[] = [];
  let pageToken: string | undefined;
  let truncated = false;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params: Record<string, string> = {
      q: `'${escapeQ(id)}' in parents and trashed=false`,
      fields:
        'nextPageToken,files(id,name,mimeType,modifiedTime,lastModifyingUser(displayName,emailAddress),webViewLink,size)',
      pageSize: '100',
      includeItemsFromAllDrives: 'true',
    };
    if (pageToken) params.pageToken = pageToken;
    const data = listSchema.parse(await driveGet('', params));
    for (const f of data.files) {
      items.push({
        id: f.id,
        name: f.name,
        mimeType: f.mimeType,
        modifiedTime: f.modifiedTime ?? null,
        lastModifyingUser: f.lastModifyingUser
          ? {
              displayName: f.lastModifyingUser.displayName ?? null,
              emailAddress: f.lastModifyingUser.emailAddress ?? null,
            }
          : null,
        webViewLink: f.webViewLink ?? null,
        size: f.size ?? null,
      });
    }
    pageToken = data.nextPageToken ?? undefined;
    if (!pageToken) break;
    if (page === MAX_PAGES - 1) truncated = true;
  }

  items.sort((a, b) => {
    const fa = a.mimeType === FOLDER_MIME ? 0 : 1;
    const fb = b.mimeType === FOLDER_MIME ? 0 : 1;
    if (fa !== fb) return fa - fb;
    return (b.modifiedTime ?? '').localeCompare(a.modifiedTime ?? '');
  });
  return { items, truncated };
}

const parentsSchema = z.object({
  id: z.string(),
  name: z.string(),
  mimeType: z.string(),
  parents: z.array(z.string()).nullish(),
});

/**
 * Camino desde rootId (exclusive) hasta fileId (inclusive), subiendo por `parents`
 * hasta MAX_DEPTH niveles. null si fileId no esta dentro de rootId (o se corta,
 * no tiene parents, o Drive responde 404/403). fileId === rootId devuelve [].
 */
export async function getPathWithinRoot(fileId: string, rootId: string): Promise<DriveFolder[] | null> {
  assertId(fileId);
  assertId(rootId);
  if (fileId === rootId) return [];

  const chain: DriveFolder[] = [];
  let current = fileId;
  for (let depth = 0; depth < MAX_DEPTH; depth++) {
    let meta: z.infer<typeof parentsSchema>;
    try {
      meta = parentsSchema.parse(
        await driveGet(`/${encodeURIComponent(current)}`, { fields: 'id,name,mimeType,parents' }),
      );
    } catch (e) {
      if (e instanceof DriveError && (e.code === 'not_found' || e.code === 'no_access')) return null;
      throw e;
    }
    chain.unshift({ id: meta.id, name: meta.name, mimeType: meta.mimeType });
    const parents = meta.parents ?? [];
    if (parents.length === 0) return null;
    if (parents.includes(rootId)) return chain;
    const next = parents[0];
    if (!isValidDriveId(next)) return null;
    current = next;
  }
  return null;
}

/** true si fileId === rootId o si subiendo por `parents` (max 10 niveles) se llega a rootId. */
export async function isDescendantOf(fileId: string, rootId: string): Promise<boolean> {
  if (!isValidDriveId(fileId) || !isValidDriveId(rootId)) return false;
  return (await getPathWithinRoot(fileId, rootId)) !== null;
}
