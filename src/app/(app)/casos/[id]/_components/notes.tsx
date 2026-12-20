import { Send, Trash2 } from 'lucide-react';
import { formatDateTime } from '@/lib/format';
import { addNote, deleteNote } from '../notas-actions';

/** Columnas de case_notes con el autor (join a profiles; RLS puede ocultarlo => null). */
export const NOTE_SELECT =
  'id, body, created_at, author_id, drive_file_id, drive_file_name, author:profiles!case_notes_author_id_fkey(full_name, email)' as const;

export type NoteView = {
  id: string;
  body: string;
  created_at: string;
  author_id: string;
  drive_file_id: string | null;
  drive_file_name: string | null;
  author: { full_name: string | null; email: string } | null;
};

export type Viewer = { id: string; isSuperadmin: boolean };
export type NotesReturn = { tab: 'notas' | 'archivos'; folder?: string | null };

function ReturnFields({ caseId, to }: { caseId: string; to: NotesReturn }) {
  return (
    <>
      <input type="hidden" name="case_id" value={caseId} />
      <input type="hidden" name="return_tab" value={to.tab} />
      {to.folder && <input type="hidden" name="return_folder" value={to.folder} />}
    </>
  );
}

export function NoteList({
  notes,
  caseId,
  viewer,
  to,
  empty = 'Todavía no hay notas.',
}: {
  notes: NoteView[];
  caseId: string;
  viewer: Viewer;
  to: NotesReturn;
  empty?: string;
}) {
  if (notes.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-3">
      {notes.map((n) => {
        const author = n.author?.full_name || n.author?.email || 'Usuario';
        const canDelete = viewer.isSuperadmin || n.author_id === viewer.id;
        return (
          <li key={n.id} className="rounded-md border border-line bg-paper/60 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-xs text-muted">
                <span className="font-medium text-ink">{author}</span> ·{' '}
                <time dateTime={n.created_at}>{formatDateTime(n.created_at)}</time>
              </p>
              {canDelete && (
                <form action={deleteNote}>
                  <ReturnFields caseId={caseId} to={to} />
                  <input type="hidden" name="note_id" value={n.id} />
                  <button
                    type="submit"
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-danger hover:bg-danger-soft"
                    aria-label={`Borrar nota de ${author} del ${formatDateTime(n.created_at)}`}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" /> Borrar
                  </button>
                </form>
              )}
            </div>
            <p className="mt-1.5 whitespace-pre-wrap break-words text-sm">{n.body}</p>
          </li>
        );
      })}
    </ul>
  );
}

export function NoteForm({
  caseId,
  driveFileId,
  to,
  label,
  inputId,
}: {
  caseId: string;
  driveFileId?: string;
  to: NotesReturn;
  label: string;
  inputId: string;
}) {
  return (
    <form action={addNote} className="space-y-2">
      <ReturnFields caseId={caseId} to={to} />
      {driveFileId && <input type="hidden" name="drive_file_id" value={driveFileId} />}
      <label htmlFor={inputId} className="label">
        {label}
      </label>
      <textarea id={inputId} name="body" required minLength={1} maxLength={5000} rows={3} className="input py-2" />
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted">Hasta 5000 caracteres.</p>
        <button type="submit" className="btn-primary !min-h-9">
          <Send className="size-4" aria-hidden="true" /> Agregar nota
        </button>
      </div>
    </form>
  );
}
