'use client';

import { useActionState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { createCase, type CreateCaseState } from './actions';

const initial: CreateCaseState = { error: null };

export function NuevoCasoForm({ canLinkDrive }: { canLinkDrive: boolean }) {
  const [state, action, pending] = useActionState(createCase, initial);

  return (
    <form action={action} className="card mt-6 grid gap-4 sm:grid-cols-2">
      {state.error && (
        <p
          role="alert"
          className="flex items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger sm:col-span-2"
        >
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" /> {state.error}
        </p>
      )}
      <div className="sm:col-span-2">
        <label htmlFor="title" className="label">
          Título
        </label>
        <input id="title" name="title" required maxLength={200} className="input" />
      </div>
      <div>
        <label htmlFor="case_number" className="label">
          Nº de expediente (opcional)
        </label>
        <input id="case_number" name="case_number" maxLength={80} className="input" />
      </div>
      <div>
        <label htmlFor="client_name" className="label">
          Cliente (opcional)
        </label>
        <input id="client_name" name="client_name" maxLength={200} className="input" />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="court" className="label">
          Juzgado / tribunal (opcional)
        </label>
        <input id="court" name="court" maxLength={200} className="input" />
      </div>
      {canLinkDrive && (
        <div className="sm:col-span-2">
          <label htmlFor="drive_folder_id" className="label">
            Carpeta de Drive (opcional)
          </label>
          <input
            id="drive_folder_id"
            name="drive_folder_id"
            maxLength={500}
            className="input"
            placeholder="Link de la carpeta o ID"
            autoComplete="off"
          />
        </div>
      )}
      <div className="sm:col-span-2">
        <label htmlFor="description" className="label">
          Descripción (opcional)
        </label>
        <textarea id="description" name="description" rows={4} maxLength={5000} className="input py-2" />
      </div>
      <div className="sm:col-span-2">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? 'Creando…' : 'Crear caso'}
        </button>
      </div>
    </form>
  );
}
