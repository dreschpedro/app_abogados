import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Briefcase } from 'lucide-react';
import { z } from 'zod';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { toArtInput } from '@/lib/datetime';
import { AlertForm } from '../../_components/alert-form';
import { updateAlert } from '../../actions';
import { loadResponsibles } from '../../_lib';

export const metadata: Metadata = { title: 'Editar alerta' };

export default async function EditarAlertaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  await requireProfile();

  const supabase = await createClient();
  const { data: alert } = await supabase.from('alerts').select('*, cases(id, title)').eq('id', id).maybeSingle();
  if (!alert) notFound();

  const responsibles = await loadResponsibles(supabase, alert.case_id);
  // Si el responsable actual no figura en la lista (p. ej. RLS no lo deja ver), se conserva igual.
  const current = alert.responsible_id;
  if (current && !responsibles.some((r) => r.id === current)) {
    responsibles.push({ id: current, name: 'Responsable actual' });
  }

  return (
    <section className="max-w-3xl">
      <Link href={`/alertas/${id}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden="true" /> Volver a la alerta
      </Link>
      <h1 className="page-title mt-2">Editar alerta</h1>
      {alert.cases && (
        <p className="mt-2 flex items-center gap-2 text-sm text-muted">
          <Briefcase className="size-4" aria-hidden="true" /> Caso:{' '}
          <span className="font-medium text-ink">{alert.cases.title}</span>
        </p>
      )}
      <AlertForm
        action={updateAlert}
        alertId={id}
        defaults={{
          title: alert.title,
          kind: alert.kind,
          due_at: toArtInput(alert.due_at),
          location: alert.location ?? '',
          responsible_id: current && responsibles.some((r) => r.id === current) ? current : '',
          contact_person: alert.contact_person ?? '',
          notes: alert.notes ?? '',
          remind_days_before: alert.remind_days_before,
        }}
        responsibles={responsibles}
        caseInfo={null}
        cancelHref={`/alertas/${id}`}
        submitLabel="Guardar cambios"
        pendingLabel="Guardando…"
      />
    </section>
  );
}
