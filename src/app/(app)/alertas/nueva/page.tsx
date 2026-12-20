import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Briefcase } from 'lucide-react';
import { z } from 'zod';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_REMIND } from '@/lib/alerts';
import { AlertForm } from '../_components/alert-form';
import { createAlert } from '../actions';
import { loadResponsibles } from '../_lib';

export const metadata: Metadata = { title: 'Nueva alerta' };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function NuevaAlertaPage({
  searchParams,
}: {
  searchParams: Promise<{ case?: string | string[] }>;
}) {
  const sp = await searchParams;
  const me = await requireProfile();
  const supabase = await createClient();

  // ?case=ID: debe ser uuid y el caso tiene que ser visible para el usuario (RLS); si no, se ignora.
  const caseParsed = z.uuid().safeParse(first(sp.case));
  let caseInfo: { id: string; title: string } | null = null;
  if (caseParsed.success) {
    const { data } = await supabase.from('cases').select('id, title').eq('id', caseParsed.data).maybeSingle();
    caseInfo = data;
  }

  const [responsibles, { data: cases }] = await Promise.all([
    loadResponsibles(supabase, caseInfo?.id ?? null),
    caseInfo
      ? Promise.resolve({ data: null })
      : supabase.from('cases').select('id, title').eq('status', 'activo').order('title').limit(200),
  ]);

  return (
    <section className="max-w-3xl">
      <Link
        href={caseInfo ? `/casos/${caseInfo.id}?tab=alertas` : '/alertas'}
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> {caseInfo ? 'Volver al caso' : 'Alertas'}
      </Link>
      <h1 className="page-title mt-2">Nueva alerta</h1>

      {caseInfo ? (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
          <Briefcase className="size-4" aria-hidden="true" /> Caso: <span className="font-medium text-ink">{caseInfo.title}</span>
          <Link href="/alertas/nueva" className="underline hover:text-ink">
            Quitar caso
          </Link>
        </p>
      ) : (
        cases &&
        cases.length > 0 && (
          <form action="/alertas/nueva" method="get" className="mt-3 flex flex-wrap items-end gap-3">
            <div className="min-w-56">
              <label htmlFor="case" className="label">
                Asociar a un caso (opcional)
              </label>
              <select id="case" name="case" defaultValue="" className="input">
                <option value="">Sin caso</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn-secondary">
              Asociar
            </button>
          </form>
        )
      )}

      <AlertForm
        action={createAlert}
        defaults={{
          title: '',
          kind: 'otro',
          due_at: '',
          location: '',
          responsible_id: responsibles.some((r) => r.id === me.id) ? me.id : '',
          contact_person: '',
          notes: '',
          remind_days_before: DEFAULT_REMIND,
        }}
        responsibles={responsibles}
        caseInfo={caseInfo}
        cancelHref={caseInfo ? `/casos/${caseInfo.id}?tab=alertas` : '/alertas'}
        submitLabel="Crear alerta"
        pendingLabel="Creando…"
      />
    </section>
  );
}
