import 'server-only';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import {
  DriveError,
  FOLDER_MIME,
  getFolder,
  getPathWithinRoot,
  getServiceAccountEmail,
  isValidDriveId,
  listFolder,
  type DriveErrorCode,
  type DriveFolder,
  type DriveItem,
} from '@/lib/drive';

// GUARD UNICO de lectura de Drive por caso. Toda lectura de Drive de la app pasa por aca:
// (a) el caso se lee con el cliente de usuario (RLS): si no lo ve => 404;
// (b) la raiz sale de cases.drive_folder_id en la base, nunca del cliente;
// (c) cualquier ID pedido se valida con el camino de parents hasta la raiz (isDescendantOf);
// (d) para listar, ademas, el destino tiene que ser una carpeta.
// La unica otra llamada a Drive es validateFolderForSave (validar la carpeta que se va a vincular).

/** Raiz de Drive del caso, leida por RLS. notFound() si el usuario no ve el caso. */
async function getCaseRoot(caseId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from('cases').select('id, drive_folder_id').eq('id', caseId).maybeSingle();
  if (error) {
    console.error('[case-drive] leer caso fallo:', error.message);
    throw new Error('No se pudo leer el caso.');
  }
  if (!data) notFound();
  return data.drive_folder_id && isValidDriveId(data.drive_folder_id) ? data.drive_folder_id : null;
}

export type CaseFolderView =
  | { status: 'unlinked' }
  | { status: 'root_inaccessible'; reason: 'not_found' | 'no_access' | 'not_folder' }
  | {
      status: 'ok';
      root: DriveFolder;
      /** Carpetas desde la raiz (exclusive) hasta la actual (inclusive). */
      path: DriveFolder[];
      folder: DriveFolder;
      items: DriveItem[];
      truncated: boolean;
    };

/**
 * Abre una carpeta del caso (la raiz si requestedFolderId es null). Un ID fuera de la raiz,
 * invalido o que no es carpeta => notFound(). Errores de configuracion/red: DriveError.
 */
export async function openCaseFolder(caseId: string, requestedFolderId: string | null): Promise<CaseFolderView> {
  const rootId = await getCaseRoot(caseId);
  if (!rootId) return { status: 'unlinked' };
  if (requestedFolderId !== null && !isValidDriveId(requestedFolderId)) notFound();

  let root: DriveFolder;
  try {
    root = await getFolder(rootId);
  } catch (e) {
    if (e instanceof DriveError && (e.code === 'not_found' || e.code === 'no_access' || e.code === 'not_folder')) {
      return { status: 'root_inaccessible', reason: e.code };
    }
    throw e;
  }

  const target = requestedFolderId ?? rootId;
  const path = await getPathWithinRoot(target, rootId);
  if (path === null) notFound();
  const folder = path.length > 0 ? path[path.length - 1] : root;
  if (folder.mimeType !== FOLDER_MIME) notFound();

  const { items, truncated } = await listFolder(folder.id);
  return { status: 'ok', root, path, folder, items, truncated };
}

/**
 * Archivo (o carpeta) dentro de la raiz del caso, con su nombre actual en Drive.
 * null si el caso no tiene carpeta, el ID es invalido, es la raiz misma o no esta dentro de la raiz.
 */
export async function resolveCaseFile(caseId: string, fileId: string): Promise<DriveFolder | null> {
  const rootId = await getCaseRoot(caseId);
  if (!rootId || !isValidDriveId(fileId) || fileId === rootId) return null;
  const path = await getPathWithinRoot(fileId, rootId);
  if (!path || path.length === 0) return null;
  return path[path.length - 1];
}

/** Valida la carpeta que se va a vincular a un caso: existe, es carpeta y la service account la ve. */
export async function validateFolderForSave(folderId: string): Promise<DriveErrorCode | null> {
  try {
    await getFolder(folderId);
    return null;
  } catch (e) {
    if (e instanceof DriveError) {
      if (e.code === 'not_configured') console.error('[drive]', e.message);
      return e.code;
    }
    console.error('[drive] validar carpeta fallo:', e instanceof Error ? e.name : 'error');
    return 'unavailable';
  }
}

/**
 * true si otro caso (id distinto de exceptCaseId) ya tiene esa carpeta vinculada.
 * Usa el cliente de usuario: pensado para superadmin, que ve todos los casos por RLS.
 * null si la consulta fallo.
 */
export async function isFolderUsedByOtherCase(folderId: string, exceptCaseId: string | null): Promise<boolean | null> {
  const supabase = await createClient();
  let q = supabase.from('cases').select('id').eq('drive_folder_id', folderId);
  if (exceptCaseId) q = q.neq('id', exceptCaseId);
  const { data, error } = await q.limit(1);
  if (error) {
    console.error('[case-drive] buscar carpeta duplicada fallo:', error.message);
    return null;
  }
  return data.length > 0;
}

/** Codigo de error para query string (?error=) a partir de un DriveErrorCode. */
export function driveErrorParam(code: DriveErrorCode): string {
  if (code === 'not_found' || code === 'no_access') return 'drive_access';
  return `drive_${code}`;
}

/** Mensajes en castellano para los errores de Drive (incluye el client_email cuando sirve). */
export function driveErrorMessage(param: string): string | undefined {
  const email = getServiceAccountEmail();
  const share = email
    ? `Compartí la carpeta en Drive como Lector con ${email} y volvé a intentar.`
    : 'Compartí la carpeta en Drive como Lector con la cuenta de servicio y volvé a intentar.';
  switch (param) {
    case 'drive_denied':
      return 'Solo el administrador puede vincular o cambiar la carpeta de Drive del caso. No se guardaron los cambios.';
    case 'drive_in_use':
      return 'Esa carpeta de Drive ya está vinculada a otro caso. Cada caso tiene que tener su propia carpeta.';
    case 'drive_access':
      return `No pudimos acceder a la carpeta de Drive (no existe o no está compartida). ${share}`;
    case 'drive_not_folder':
      return 'El link o ID corresponde a un archivo, no a una carpeta de Drive.';
    case 'drive_invalid_id':
      return 'No reconocimos la carpeta de Drive. Pegá el link de la carpeta o su ID.';
    case 'drive_not_configured':
      return 'La integración con Google Drive no está configurada (falta GOOGLE_SERVICE_ACCOUNT_JSON_B64). No se guardaron los cambios.';
    case 'drive_unavailable':
      return 'Google Drive no respondió. No se guardaron los cambios; intentá de nuevo en unos minutos.';
    default:
      return undefined;
  }
}
