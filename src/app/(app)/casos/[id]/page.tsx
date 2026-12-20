import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, CircleCheck, TriangleAlert } from 'lucide-react';
import { z } from 'zod';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { STATUS_BADGE, STATUS_LABEL } from '@/lib/cases';
import { driveErrorMessage } from '@/lib/case-drive';
import { ResumenTab } from './_tabs/resumen';
import { ArchivosTab } from './_tabs/archivos';
import { NotasTab } from './_tabs/notas';
import { AlertasTab } from './_tabs/alertas';

export const metadata: Metadata = { title: 'Caso' };

const TABS = [
  { key: 'resumen', label: 'Resumen' },
  { key: 'archivos', label: 'Archivos' },
  { key: 'notas', label: 'Notas' },
  { key: 'alertas', label: 'Alertas' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

const OK: Record<string, string> = {
  saved: 'Cambios guardados.',
  status_activo: 'Caso reactivado.',
  status_archivado: 'Caso archivado.',
  status_cerrado: 'Caso cerrado.',
  member_added: 'Miembro agregado.',
  member_removed: 'Miembro quitado.',
  responsable_set: 'Responsable actualizado.',
  responsable_cleared: 'Se quitó la marca de responsable.',
  note_added: 'Nota agregada.',
  note_deleted: 'Nota borrada.',
};

const ERR: Record<string, string> = {
  invalid: 'Datos inválidos. Revisá el formulario (el título es obligatorio).',
  drive: 'No reconocimos la carpeta de Drive. Pegá el link de la carpeta o su ID.',
  denied: 'No se pudo actualizar el caso.',
  member_invalid: 'El usuario elegido no existe, está inactivo o no es miembro.',
  member_exists: 'Esa persona ya es miembro del caso.',
  note_invalid: 'La nota tiene que tener entre 1 y 5000 caracteres.',
  note_file: 'El archivo no pertenece a la carpeta del caso (o el caso no tiene carpeta vinculada). No se guardó la nota.',
  note_denied: 'Solo el autor de la nota o un superadmin pueden borrarla.',
  note_missing: 'La nota no existe o ya fue borrada.',
  server: 'Ocurrió un error en el servidor. Intentá de nuevo.',
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function CasoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    tab?: string | string[];
    folder?: string | string[];
    ok?: string | string[];
    error?: string | string[];
  }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();

  const me = await requireProfile();
  const supabase = await createClient();

  // RLS oculta los casos ajenos: query vacía => 404.
  const { data: caseRow } = await supabase.from('cases').select('*').eq('id', id).maybeSingle();
  if (!caseRow) notFound();

  // Marca la última vez que el usuario abrió el caso.
  const { error: viewError } = await supabase
    .from('case_views')
    .upsert({ user_id: me.id, case_id: id, viewed_at: new Date().toISOString() });
  if (viewError) console.error('[casos] case_views upsert fallo:', viewError.message);

  const tabParam = first(sp.tab);
  const tab: TabKey = TABS.find((t) => t.key === tabParam)?.key ?? 'resumen';
  const okCode = first(sp.ok);
  const errCode = first(sp.error);
  const okMsg = okCode ? OK[okCode] : undefined;
  const errMsg = errCode ? (ERR[errCode] ?? driveErrorMessage(errCode) ?? ERR.server) : undefined;
  const viewer = { id: me.id, isSuperadmin: me.role === 'superadmin' };

  return (
    <section>
      <Link href="/casos" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden="true" /> Casos
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="page-title">{caseRow.title}</h1>
        <span className={`badge ${STATUS_BADGE[caseRow.status]}`}>{STATUS_LABEL[caseRow.status]}</span>
      </div>
      <p className="mt-1 text-sm text-muted">
        {[caseRow.case_number, caseRow.client_name, caseRow.court].filter(Boolean).join(' · ') || 'Sin datos de expediente'}
      </p>

      <nav aria-label="Secciones del caso" className="mt-5 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === 'resumen' ? `/casos/${id}` : `/casos/${id}?tab=${t.key}`}
            aria-current={t.key === tab ? 'page' : undefined}
            className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium ${
              t.key === tab ? 'border-brand text-brand' : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {okMsg && (
        <p role="status" className="mt-4 flex items-center gap-2 rounded-md bg-ok-soft px-3 py-2 text-sm text-ok">
          <CircleCheck className="size-4 shrink-0" aria-hidden="true" /> {okMsg}
        </p>
      )}
      {errMsg && (
        <p role="alert" className="mt-4 flex items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" /> {errMsg}
        </p>
      )}

      <div className="mt-6">
        {tab === 'resumen' && <ResumenTab caseRow={caseRow} isSuperadmin={me.role === 'superadmin'} />}
        {tab === 'archivos' && <ArchivosTab caseId={id} folderParam={first(sp.folder) ?? null} viewer={viewer} />}
        {tab === 'notas' && <NotasTab caseId={id} viewer={viewer} />}
        {tab === 'alertas' && <AlertasTab caseId={id} />}
      </div>
    </section>
  );
}
