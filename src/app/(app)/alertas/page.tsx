import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus, TriangleAlert } from 'lucide-react';
import { z } from 'zod';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { GROUP_LABEL, GROUP_ORDER, groupOf, type AlertGroup } from '@/lib/alerts';
import { ALERT_ROW_SELECT, AlertRow } from './_components/alert-row';

export const metadata: Metadata = { title: 'Alertas' };

const LIMIT = 100;
const ESTADOS = ['pendiente', 'cumplida', 'cancelada', 'todas'] as const;
type Estado = (typeof ESTADOS)[number];
const ESTADO_LABEL: Record<Estado, string> = {
  pendiente: 'Pendientes',
  cumplida: 'Cumplidas',
  cancelada: 'Canceladas',
  todas: 'Todas',
};

type SearchParams = {
  estado?: string | string[];
  mias?: string | string[];
  caso?: string | string[];
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AlertasPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const me = await requireProfile();

  const estadoRaw = first(sp.estado);
  const estado: Estado = ESTADOS.find((e) => e === estadoRaw) ?? 'pendiente';
  const mias = first(sp.mias) === '1';
  const casoParsed = z.uuid().safeParse(first(sp.caso));
  const caso = casoParsed.success ? casoParsed.data : undefined;

  const supabase = await createClient();

  let query = supabase
    .from('alerts')
    .select(ALERT_ROW_SELECT, { count: 'exact' })
    // Pendientes: la más próxima primero. Resto: la más reciente primero.
    .order('due_at', { ascending: estado === 'pendiente' })
    .limit(LIMIT);
  if (estado !== 'todas') query = query.eq('status', estado);
  if (mias) query = query.or(`responsible_id.eq.${me.id},created_by.eq.${me.id}`);
  if (caso) query = query.eq('case_id', caso);

  const [{ data: alerts, count, error }, { data: cases }] = await Promise.all([
    query,
    supabase.from('cases').select('id, title').order('title', { ascending: true }).limit(200),
  ]);

  const now = new Date();
  const total = count ?? 0;
  const hasFilters = estado !== 'pendiente' || mias || Boolean(caso);

  const groups = new Map<AlertGroup, NonNullable<typeof alerts>>();
  for (const a of alerts ?? []) {
    const g = groupOf(a.status, a.due_at, now);
    const list = groups.get(g) ?? [];
    list.push(a);
    groups.set(g, list);
  }

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Alertas</h1>
        <Link href="/alertas/nueva" className="btn-primary">
          <Plus className="size-4" aria-hidden="true" /> Nueva alerta
        </Link>
      </div>

      <form action="/alertas" method="get" role="search" className="mt-5 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="estado" className="label">
            Estado
          </label>
          <select id="estado" name="estado" defaultValue={estado} className="input">
            {ESTADOS.map((e) => (
              <option key={e} value={e}>
                {ESTADO_LABEL[e]}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-48">
          <label htmlFor="caso" className="label">
            Caso
          </label>
          <select id="caso" name="caso" defaultValue={caso ?? ''} className="input">
            <option value="">Todos los casos</option>
            {(cases ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </div>
        <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" name="mias" value="1" defaultChecked={mias} className="size-4 accent-brand" />
          Solo mías
        </label>
        <button type="submit" className="btn-secondary">
          Filtrar
        </button>
        {hasFilters && (
          <Link href="/alertas" className="btn-secondary">
            Limpiar
          </Link>
        )}
      </form>

      {error ? (
        <p role="alert" className="card mt-6 text-sm text-danger">
          No pudimos cargar las alertas. Intentá de nuevo.
        </p>
      ) : !alerts || alerts.length === 0 ? (
        <div className="card mt-6 p-8 text-center">
          <p className="font-medium">{hasFilters ? 'No hay alertas con esos filtros.' : 'No tenés alertas pendientes.'}</p>
          <p className="mt-1 text-sm text-muted">
            {hasFilters ? 'Probá quitando algún filtro.' : 'Creá una para que te avisemos antes de cada fecha importante.'}
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {GROUP_ORDER.filter((g) => groups.has(g)).map((g) => (
            <div key={g}>
              <h2
                className={`mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide ${
                  g === 'vencidas' ? 'text-danger' : 'text-muted'
                }`}
              >
                {g === 'vencidas' && <TriangleAlert className="size-4" aria-hidden="true" />}
                {GROUP_LABEL[g]} ({groups.get(g)!.length})
              </h2>
              <ul className="card divide-y divide-line p-0">
                {groups.get(g)!.map((a) => (
                  <AlertRow key={a.id} alert={a} now={now} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {total > LIMIT && (
        <p className="mt-4 text-sm text-muted">
          Se muestran {LIMIT} de {total} alertas. Usá los filtros para acotar la lista.
        </p>
      )}
    </section>
  );
}
