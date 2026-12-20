import Link from 'next/link';
import {
  ChevronRight,
  ExternalLink,
  File,
  FileArchive,
  FileImage,
  FileMusic,
  FileSpreadsheet,
  FileText,
  FileVideoCamera,
  Folder,
  FolderX,
  HardDrive,
  Link2,
  Presentation,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { openCaseFolder, type CaseFolderView } from '@/lib/case-drive';
import { DriveError, FOLDER_MIME, getServiceAccountEmail, type DriveItem } from '@/lib/drive';
import { formatDateTime } from '@/lib/format';
import { NOTE_SELECT, NoteForm, NoteList, type NoteView, type Viewer } from '../_components/notes';

const NOTES_LIMIT = 2000;

type Kind = { label: string; icon: LucideIcon };

const KINDS: Record<string, Kind> = {
  [FOLDER_MIME]: { label: 'Carpeta', icon: Folder },
  'application/vnd.google-apps.document': { label: 'Documento de Google', icon: FileText },
  'application/vnd.google-apps.spreadsheet': { label: 'Hoja de cálculo de Google', icon: FileSpreadsheet },
  'application/vnd.google-apps.presentation': { label: 'Presentación de Google', icon: Presentation },
  'application/vnd.google-apps.form': { label: 'Formulario de Google', icon: FileText },
  'application/vnd.google-apps.drawing': { label: 'Dibujo de Google', icon: FileImage },
  'application/vnd.google-apps.shortcut': { label: 'Acceso directo', icon: Link2 },
  'application/pdf': { label: 'PDF', icon: FileText },
  'application/msword': { label: 'Word', icon: FileText },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { label: 'Word', icon: FileText },
  'application/vnd.ms-excel': { label: 'Excel', icon: FileSpreadsheet },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { label: 'Excel', icon: FileSpreadsheet },
  'application/vnd.ms-powerpoint': { label: 'PowerPoint', icon: Presentation },
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': { label: 'PowerPoint', icon: Presentation },
  'text/plain': { label: 'Texto', icon: FileText },
  'text/csv': { label: 'CSV', icon: FileSpreadsheet },
  'application/zip': { label: 'ZIP', icon: FileArchive },
  'application/x-rar-compressed': { label: 'RAR', icon: FileArchive },
};

function kindOf(mime: string): Kind {
  if (KINDS[mime]) return KINDS[mime];
  if (mime.startsWith('image/')) return { label: 'Imagen', icon: FileImage };
  if (mime.startsWith('video/')) return { label: 'Video', icon: FileVideoCamera };
  if (mime.startsWith('audio/')) return { label: 'Audio', icon: FileMusic };
  if (mime.startsWith('application/vnd.google-apps.')) return { label: 'Archivo de Google', icon: File };
  return { label: 'Archivo', icon: File };
}

/** Solo links https a *.google.com (lo que devuelve Drive en webViewLink). */
function safeDriveLink(link: string | null): string | null {
  if (!link) return null;
  try {
    const u = new URL(link);
    if (u.protocol !== 'https:') return null;
    if (u.hostname !== 'google.com' && !u.hostname.endsWith('.google.com')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function formatSize(size: string | null): string | null {
  const n = size ? Number(size) : NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function Notice({ icon: Icon, title, children, tone = 'muted' }: { icon: LucideIcon; title: string; children: React.ReactNode; tone?: 'muted' | 'danger' }) {
  return (
    <div role={tone === 'danger' ? 'alert' : undefined} className="card flex gap-4">
      <Icon className={`mt-0.5 size-6 shrink-0 ${tone === 'danger' ? 'text-danger' : 'text-muted'}`} aria-hidden="true" />
      <div className="space-y-2 text-sm">
        <h2 className="font-serif text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function ShareInstructions() {
  const email = getServiceAccountEmail();
  return (
    <p>
      Abrí la carpeta en Google Drive, elegí <strong>Compartir</strong> y agregá{' '}
      {email ? (
        <code className="rounded bg-brand-soft px-1.5 py-0.5 text-xs break-all text-brand">{email}</code>
      ) : (
        'la cuenta de servicio'
      )}{' '}
      con permiso de <strong>Lector</strong>. Después recargá esta pestaña.
    </p>
  );
}

export async function ArchivosTab({
  caseId,
  folderParam,
  viewer,
}: {
  caseId: string;
  folderParam: string | null;
  viewer: Viewer;
}) {
  let view: CaseFolderView;
  try {
    // Guard: RLS sobre el caso, raíz desde la base y ?folder= validado contra la raíz (si no, 404).
    view = await openCaseFolder(caseId, folderParam);
  } catch (e) {
    if (!(e instanceof DriveError)) throw e;
    if (e.code === 'not_configured') {
      console.error('[drive]', e.message);
      return (
        <Notice icon={TriangleAlert} title="Google Drive no está configurado" tone="danger">
          <p>
            Falta configurar la cuenta de servicio de Google (variable <code>GOOGLE_SERVICE_ACCOUNT_JSON_B64</code>). Avisale
            al administrador del sistema. El resto del caso funciona normalmente.
          </p>
        </Notice>
      );
    }
    return (
      <Notice icon={TriangleAlert} title="No pudimos consultar Google Drive" tone="danger">
        <p>{e.message}</p>
      </Notice>
    );
  }

  if (view.status === 'unlinked') {
    if (!viewer.isSuperadmin) {
      return (
        <Notice icon={HardDrive} title="Este caso no tiene una carpeta de Drive vinculada">
          <p>Pedile al administrador que vincule la carpeta de Drive. Cuando esté vinculada, vas a ver los archivos acá.</p>
        </Notice>
      );
    }
    return (
      <Notice icon={HardDrive} title="Este caso no tiene una carpeta de Drive vinculada">
        <p>
          Para ver los archivos, andá a{' '}
          <Link href={`/casos/${caseId}`} className="font-medium text-brand hover:underline">
            Resumen
          </Link>
          , pegá el link de la carpeta de Google Drive (o su ID) en <strong>Carpeta de Drive</strong> y guardá los cambios.
          Cada carpeta puede estar vinculada a un solo caso.
        </p>
        <ShareInstructions />
      </Notice>
    );
  }

  if (view.status === 'root_inaccessible') {
    return (
      <Notice icon={FolderX} title="No podemos acceder a la carpeta del caso" tone="danger">
        {!viewer.isSuperadmin ? (
          <p>La carpeta vinculada no está disponible. Pedile al administrador que la revise.</p>
        ) : view.reason === 'not_folder' ? (
          <p>
            El ID vinculado no es una carpeta. Corregilo en{' '}
            <Link href={`/casos/${caseId}`} className="font-medium text-brand hover:underline">
              Resumen
            </Link>
            .
          </p>
        ) : (
          <>
            <p>La carpeta vinculada no existe o no está compartida con la cuenta de servicio.</p>
            <ShareInstructions />
          </>
        )}
      </Notice>
    );
  }

  const { root, path, folder, items, truncated } = view;

  // Notas de archivos del caso: una sola consulta (RLS), agrupadas por drive_file_id en código.
  const supabase = await createClient();
  const { data: notesData, error: notesError } = await supabase
    .from('case_notes')
    .select(NOTE_SELECT)
    .eq('case_id', caseId)
    .not('drive_file_id', 'is', null)
    .order('created_at', { ascending: false })
    .limit(NOTES_LIMIT);
  if (notesError) console.error('[archivos] notas fallo:', notesError.message);
  const notesByFile = new Map<string, NoteView[]>();
  const fileNotes: NoteView[] = notesData ?? [];
  for (const n of fileNotes) {
    if (!n.drive_file_id) continue;
    const list = notesByFile.get(n.drive_file_id) ?? [];
    list.push(n);
    notesByFile.set(n.drive_file_id, list);
  }

  const folderHref = (id: string) =>
    id === root.id ? `/casos/${caseId}?tab=archivos` : `/casos/${caseId}?tab=archivos&folder=${encodeURIComponent(id)}`;
  const crumbs = [root, ...path];
  const to = { tab: 'archivos' as const, folder: folder.id === root.id ? null : folder.id };

  return (
    <div className="space-y-4">
      <nav aria-label="Ubicación en Drive" className="flex flex-wrap items-center gap-1 text-sm">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <span key={c.id} className="inline-flex items-center gap-1">
              {i > 0 && <ChevronRight className="size-4 text-muted" aria-hidden="true" />}
              {last ? (
                <span aria-current="page" className="font-semibold">
                  {c.name}
                </span>
              ) : (
                <Link href={folderHref(c.id)} className="text-brand hover:underline">
                  {c.name}
                </Link>
              )}
            </span>
          );
        })}
      </nav>

      {notesError && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          No pudimos cargar las notas de los archivos.
        </p>
      )}

      <div className="card p-0">
        {items.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted">Esta carpeta está vacía.</p>
        ) : (
          <ul className="divide-y divide-line">
            {items.map((item) => (
              <FileRow
                key={item.id}
                item={item}
                notes={notesByFile.get(item.id) ?? []}
                caseId={caseId}
                viewer={viewer}
                to={to}
                folderHref={folderHref(item.id)}
              />
            ))}
          </ul>
        )}
      </div>
      {truncated && <p className="text-xs text-muted">La carpeta tiene más elementos de los que se muestran (500).</p>}
    </div>
  );
}

function FileRow({
  item,
  notes,
  caseId,
  viewer,
  to,
  folderHref,
}: {
  item: DriveItem;
  notes: NoteView[];
  caseId: string;
  viewer: Viewer;
  to: { tab: 'archivos'; folder: string | null };
  folderHref: string;
}) {
  const isFolder = item.mimeType === FOLDER_MIME;
  const kind = kindOf(item.mimeType);
  const Icon = kind.icon;
  const link = safeDriveLink(item.webViewLink);
  const who = item.lastModifyingUser?.displayName || item.lastModifyingUser?.emailAddress || null;
  const size = isFolder ? null : formatSize(item.size);
  const meta = [
    kind.label,
    size,
    item.modifiedTime ? `Modificado ${formatDateTime(item.modifiedTime)}${who ? ` por ${who}` : ''}` : null,
  ].filter(Boolean);

  return (
    <li className="px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Icon className={`size-5 shrink-0 ${isFolder ? 'text-accent' : 'text-muted'}`} aria-hidden="true" />
        <div className="min-w-0 flex-1 basis-48">
          {isFolder ? (
            <Link href={folderHref} className="block truncate font-medium text-brand hover:underline">
              {item.name}
            </Link>
          ) : (
            <p className="truncate font-medium">{item.name}</p>
          )}
          <p className="text-xs text-muted">{meta.join(' · ')}</p>
        </div>
        <div className="flex items-center gap-2">
          {!isFolder && notes.length > 0 && (
            <span className="badge bg-brand-soft text-brand">
              {notes.length} {notes.length === 1 ? 'nota' : 'notas'}
            </span>
          )}
          {link && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary !min-h-9"
              aria-label={`${isFolder ? 'Abrir en Drive' : 'Abrir / Editar'}: ${item.name} (se abre en otra pestaña)`}
            >
              <ExternalLink className="size-4" aria-hidden="true" /> {isFolder ? 'Abrir en Drive' : 'Abrir / Editar'}
            </a>
          )}
        </div>
      </div>
      {!isFolder && (
        <details className="mt-2 sm:ml-8">
          <summary className="cursor-pointer text-sm font-medium text-brand">
            Notas del archivo ({notes.length})
          </summary>
          <div className="mt-3 space-y-4">
            <NoteList notes={notes} caseId={caseId} viewer={viewer} to={to} empty="Este archivo todavía no tiene notas." />
            <NoteForm
              caseId={caseId}
              driveFileId={item.id}
              to={to}
              label="Nueva nota sobre este archivo"
              inputId={`note-${item.id}`}
            />
          </div>
        </details>
      )}
    </li>
  );
}
