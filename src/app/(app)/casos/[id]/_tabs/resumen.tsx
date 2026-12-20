import { Archive, CircleCheck, FolderOpen, RotateCcw, Save } from 'lucide-react';
import type { Tables } from '@/lib/db-types';
import { STATUS_BADGE, STATUS_LABEL } from '@/lib/cases';
import { formatDateTime } from '@/lib/format';
import { Members } from '../_components/members';
import { setCaseStatus, updateCase } from '../actions';

type Props = { caseRow: Tables<'cases'>; isSuperadmin: boolean };

export async function ResumenTab({ caseRow: c, isSuperadmin }: Props) {
  const statusButton = (status: 'activo' | 'archivado' | 'cerrado', label: string, icon: React.ReactNode, danger = false) => (
    <form action={setCaseStatus}>
      <input type="hidden" name="id" value={c.id} />
      <input type="hidden" name="status" value={status} />
      <button type="submit" className={danger ? 'btn-danger' : 'btn-secondary'}>
        {icon} {label}
      </button>
    </form>
  );

  return (
    <div className="space-y-6">
      <div className="card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium">Estado</span>
          <span className={`badge ${STATUS_BADGE[c.status]}`}>{STATUS_LABEL[c.status]}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {c.status === 'activo' ? (
            <>
              {statusButton('archivado', 'Archivar', <Archive className="size-4" aria-hidden="true" />)}
              {statusButton('cerrado', 'Cerrar', <CircleCheck className="size-4" aria-hidden="true" />, true)}
            </>
          ) : (
            statusButton('activo', 'Reactivar', <RotateCcw className="size-4" aria-hidden="true" />)
          )}
        </div>
      </div>

      <form action={updateCase} className="card grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="id" value={c.id} />
        <h2 className="font-serif text-lg font-semibold sm:col-span-2">Datos del caso</h2>
        <div className="sm:col-span-2">
          <label htmlFor="title" className="label">
            Título
          </label>
          <input id="title" name="title" required maxLength={200} defaultValue={c.title} className="input" />
        </div>
        <div>
          <label htmlFor="case_number" className="label">
            Nº de expediente
          </label>
          <input id="case_number" name="case_number" maxLength={80} defaultValue={c.case_number ?? ''} className="input" />
        </div>
        <div>
          <label htmlFor="client_name" className="label">
            Cliente
          </label>
          <input id="client_name" name="client_name" maxLength={200} defaultValue={c.client_name ?? ''} className="input" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="court" className="label">
            Juzgado / tribunal
          </label>
          <input id="court" name="court" maxLength={200} defaultValue={c.court ?? ''} className="input" />
        </div>
        <div className="sm:col-span-2">
          {/* Solo el superadmin edita la carpeta: los abogados no mandan el campo (el servidor no la toca). */}
          {isSuperadmin ? (
            <label htmlFor="drive_folder_id" className="label">
              Carpeta de Drive
            </label>
          ) : (
            <p className="label">Carpeta de Drive</p>
          )}
          <div className="flex items-center gap-2">
            {isSuperadmin ? (
              <input
                id="drive_folder_id"
                name="drive_folder_id"
                maxLength={500}
                defaultValue={c.drive_folder_id ?? ''}
                placeholder="Link de la carpeta o ID"
                className="input"
                autoComplete="off"
              />
            ) : (
              <p className="min-w-0 flex-1 text-sm break-all">
                {c.drive_folder_id ? (
                  <code className="rounded bg-brand-soft px-1.5 py-0.5 text-xs text-brand">{c.drive_folder_id}</code>
                ) : (
                  <span className="text-muted">No vinculada</span>
                )}
              </p>
            )}
            {c.drive_folder_id && (
              <a
                href={`https://drive.google.com/drive/folders/${encodeURIComponent(c.drive_folder_id)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary shrink-0"
              >
                <FolderOpen className="size-4" aria-hidden="true" /> Abrir
              </a>
            )}
          </div>
          {!isSuperadmin && !c.drive_folder_id && (
            <p className="mt-1 text-xs text-muted">Pedile al administrador que vincule la carpeta de Drive.</p>
          )}
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="description" className="label">
            Descripción
          </label>
          <textarea id="description" name="description" rows={4} maxLength={5000} defaultValue={c.description ?? ''} className="input py-2" />
        </div>
        <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
          <button type="submit" className="btn-primary">
            <Save className="size-4" aria-hidden="true" /> Guardar cambios
          </button>
          <p className="text-xs text-muted">Creado {formatDateTime(c.created_at)} · Actualizado {formatDateTime(c.updated_at)}</p>
        </div>
      </form>

      <Members caseId={c.id} isSuperadmin={isSuperadmin} />
    </div>
  );
}
