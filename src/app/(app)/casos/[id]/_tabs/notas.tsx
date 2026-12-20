import Link from 'next/link';
import { FileText } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { NOTE_SELECT, NoteForm, NoteList, type NoteView, type Viewer } from '../_components/notes';

const LIMIT = 1000;

// Solo lee la base (RLS): no llama a Drive. Las notas por archivo se agrupan por drive_file_id
// y muestran el drive_file_name guardado al crear la nota más reciente.
export async function NotasTab({ caseId, viewer }: { caseId: string; viewer: Viewer }) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('case_notes')
    .select(NOTE_SELECT)
    .eq('case_id', caseId)
    .order('created_at', { ascending: false })
    .limit(LIMIT);
  const notes: NoteView[] = data ?? [];

  const general = notes.filter((n) => n.drive_file_id === null);
  const byFile = new Map<string, NoteView[]>();
  for (const n of notes) {
    if (!n.drive_file_id) continue;
    const list = byFile.get(n.drive_file_id) ?? [];
    list.push(n);
    byFile.set(n.drive_file_id, list);
  }
  const to = { tab: 'notas' } as const;

  if (error) {
    console.error('[notas] listar fallo:', error.message);
    return (
      <p role="alert" className="card text-sm text-danger">
        No pudimos cargar las notas. Intentá de nuevo.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="notas-generales" className="card space-y-4">
        <h2 id="notas-generales" className="font-serif text-lg font-semibold">
          Notas generales
        </h2>
        <NoteForm caseId={caseId} to={to} label="Nueva nota del caso" inputId="note-general" />
        <NoteList notes={general} caseId={caseId} viewer={viewer} to={to} empty="Todavía no hay notas generales." />
      </section>

      <section aria-labelledby="notas-archivos" className="card space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="notas-archivos" className="font-serif text-lg font-semibold">
            Notas por archivo
          </h2>
          <Link href={`/casos/${caseId}?tab=archivos`} className="text-sm text-brand hover:underline">
            Agregar desde Archivos
          </Link>
        </div>
        {byFile.size === 0 ? (
          <p className="text-sm text-muted">Todavía no hay notas sobre archivos. Se agregan desde la pestaña Archivos.</p>
        ) : (
          <ul className="space-y-5">
            {[...byFile.entries()].map(([fileId, list]) => (
              <li key={fileId}>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <FileText className="size-4 shrink-0 text-muted" aria-hidden="true" />
                  <span className="truncate">{list[0].drive_file_name || 'Archivo sin nombre'}</span>
                  <span className="badge bg-brand-soft text-brand">{list.length}</span>
                </h3>
                <NoteList notes={list} caseId={caseId} viewer={viewer} to={to} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {notes.length >= LIMIT && <p className="text-xs text-muted">Se muestran las {LIMIT} notas más recientes.</p>}
    </div>
  );
}
