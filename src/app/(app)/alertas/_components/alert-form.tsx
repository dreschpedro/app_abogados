'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { TriangleAlert } from 'lucide-react';
import { KIND_LABEL, REMIND_OPTIONS, remindLabel } from '@/lib/alerts';
import type { AlertKind } from '@/lib/db-types';
import type { AlertFormState } from '../actions';

export type AlertFormDefaults = {
  title: string;
  kind: AlertKind;
  due_at: string; // valor datetime-local en hora de Argentina
  location: string;
  responsible_id: string;
  contact_person: string;
  notes: string;
  remind_days_before: number[];
};

type Props = {
  action: (prev: AlertFormState, formData: FormData) => Promise<AlertFormState>;
  defaults: AlertFormDefaults;
  responsibles: { id: string; name: string }[];
  caseInfo: { id: string; title: string } | null;
  /** Edición: id de la alerta (el caso no se puede cambiar). */
  alertId?: string;
  cancelHref: string;
  submitLabel: string;
  pendingLabel: string;
};

const initial: AlertFormState = { error: null };

export function AlertForm({
  action,
  defaults,
  responsibles,
  caseInfo,
  alertId,
  cancelHref,
  submitLabel,
  pendingLabel,
}: Props) {
  const [state, formAction, pending] = useActionState(action, initial);

  return (
    <form action={formAction} className="card mt-6 grid gap-4 sm:grid-cols-2">
      {state.error && (
        <p
          role="alert"
          className="flex items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger sm:col-span-2"
        >
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" /> {state.error}
        </p>
      )}
      {alertId && <input type="hidden" name="id" value={alertId} />}
      {caseInfo && <input type="hidden" name="case_id" value={caseInfo.id} />}

      <div className="sm:col-span-2">
        <label htmlFor="title" className="label">
          Título
        </label>
        <input id="title" name="title" required maxLength={200} defaultValue={defaults.title} className="input" />
      </div>
      <div>
        <label htmlFor="kind" className="label">
          Tipo
        </label>
        <select id="kind" name="kind" defaultValue={defaults.kind} className="input">
          {(Object.keys(KIND_LABEL) as AlertKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="due_at" className="label">
          Fecha y hora (hora de Argentina)
        </label>
        <input id="due_at" name="due_at" type="datetime-local" required defaultValue={defaults.due_at} className="input" />
      </div>
      <div>
        <label htmlFor="location" className="label">
          Lugar (opcional)
        </label>
        <input id="location" name="location" maxLength={300} defaultValue={defaults.location} className="input" />
      </div>
      <div>
        <label htmlFor="responsible_id" className="label">
          Responsable (opcional)
        </label>
        <select id="responsible_id" name="responsible_id" defaultValue={defaults.responsible_id} className="input">
          <option value="">Sin responsable</option>
          {responsibles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="contact_person" className="label">
          Con quién hablar (opcional)
        </label>
        <input
          id="contact_person"
          name="contact_person"
          maxLength={200}
          defaultValue={defaults.contact_person}
          className="input"
          placeholder="Nombre y teléfono o email de contacto"
        />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="notes" className="label">
          Notas (opcional)
        </label>
        <textarea id="notes" name="notes" rows={4} maxLength={5000} defaultValue={defaults.notes} className="input py-2" />
      </div>

      <fieldset className="sm:col-span-2">
        <legend className="label">Avisos (se envían a las 8:00)</legend>
        <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2">
          {REMIND_OPTIONS.map((d) => (
            <label key={d} className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="remind_days_before"
                value={d}
                defaultChecked={defaults.remind_days_before.includes(d)}
                className="size-4 accent-brand"
              />
              {remindLabel(d)}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted">Elegí al menos uno.</p>
      </fieldset>

      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? pendingLabel : submitLabel}
        </button>
        <Link href={cancelHref} className="btn-secondary">
          Cancelar
        </Link>
      </div>
    </form>
  );
}
