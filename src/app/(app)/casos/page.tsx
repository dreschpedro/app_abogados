import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { caseStatusSchema, STATUS_BADGE, STATUS_LABEL } from '@/lib/cases';
import { formatDate } from '@/lib/format';

export const metadata: Metadata = { title: 'Casos' };

const PAGE_SIZE = 20;

type SearchParams = { q?: string | string[]; estado?: string | string[]; page?: string | string[] };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Deja solo letras, números, espacios y . - / para usar el término dentro de un filtro .or() de PostgREST. */
function sanitizeTerm(raw: string): string {
  return raw
    .replace(/[^\p{L}\p{N}\s./-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export default async function CasosPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  await requireProfile();

  const q = sanitizeTerm(first(sp.q) ?? '');
  const estadoParsed = caseStatusSchema.safeParse(first(sp.estado));
  const estado = estadoParsed.success ? estadoParsed.data : undefined;
  const pageNum = Number.parseInt(first(sp.page) ?? '1', 10);
  const page = Number.isFinite(pageNum) && pageNum > 0 ? Math.min(pageNum, 10000) : 1;
  const from = (page - 1) * PAGE_SIZE;

  // RLS: cada usuario ve solo sus casos (el superadmin, todos).
  const supabase = await createClient();
  let query = supabase
    .from('cases')
    .select('id, title, case_number, client_name, status, updated_at', { count: 'exact' })
    .order('updated_at', { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  if (estado) query = query.eq('status', estado);
  if (q) query = query.or(`title.ilike.%${q}%,case_number.ilike.%${q}%,client_name.ilike.%${q}%`);
  const { data: cases, count, error: queryError } = await query;
  // Página fuera de rango: PostgREST responde PGRST103; se muestra como lista vacía.
  const error = queryError && queryError.code !== 'PGRST103' ? queryError : null;

  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = Boolean(q || estado);

  const href = (p: number) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (estado) params.set('estado', estado);
    if (p > 1) params.set('page', String(p));
    const s = params.toString();
    return s ? `/casos?${s}` : '/casos';
  };

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Casos</h1>
        <Link href="/casos/nuevo" className="btn-primary">
          <Plus className="size-4" aria-hidden="true" /> Nuevo caso
        </Link>
      </div>

      <form action="/casos" method="get" role="search" className="mt-5 flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <label htmlFor="q" className="label">
            Buscar
          </label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={80}
            placeholder="Título, nº de expediente o cliente"
            className="input"
          />
        </div>
        <div>
          <label htmlFor="estado" className="label">
            Estado
          </label>
          <select id="estado" name="estado" defaultValue={estado ?? ''} className="input">
            <option value="">Todos</option>
            <option value="activo">Activos</option>
            <option value="archivado">Archivados</option>
            <option value="cerrado">Cerrados</option>
          </select>
        </div>
        <button type="submit" className="btn-secondary">
          <Search className="size-4" aria-hidden="true" /> Buscar
        </button>
        {hasFilters && (
          <Link href="/casos" className="btn-secondary">
            Limpiar
          </Link>
        )}
      </form>

      <div className="card mt-6 p-0">
        {error ? (
          <p role="alert" className="p-5 text-sm text-danger">
            No pudimos cargar los casos. Intentá de nuevo.
          </p>
        ) : !cases || cases.length === 0 ? (
          <div className="p-8 text-center">
            {hasFilters ? (
              <>
                <p className="font-medium">No hay casos que coincidan con la búsqueda.</p>
                <p className="mt-1 text-sm text-muted">Probá con otro término o quitá los filtros.</p>
              </>
            ) : (
              <>
                <p className="font-medium">Todavía no tenés casos.</p>
                <p className="mt-1 text-sm text-muted">Creá el primero para empezar a cargar archivos, notas y alertas.</p>
                <Link href="/casos/nuevo" className="btn-primary mt-4">
                  <Plus className="size-4" aria-hidden="true" /> Nuevo caso
                </Link>
              </>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {cases.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/casos/${c.id}`}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-brand-soft"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{c.title}</p>
                    <p className="truncate text-sm text-muted">
                      {[c.case_number, c.client_name].filter(Boolean).join(' · ') || 'Sin expediente ni cliente'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-sm text-muted">
                    <span>Act. {formatDate(c.updated_at)}</span>
                    <span className={`badge ${STATUS_BADGE[c.status]}`}>{STATUS_LABEL[c.status]}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      {total > PAGE_SIZE && (
        <nav aria-label="Paginación" className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={href(page - 1)} className="btn-secondary">
              <ChevronLeft className="size-4" aria-hidden="true" /> Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">
            Página {page} de {totalPages} · {total} casos
          </span>
          {page < totalPages ? (
            <Link href={href(page + 1)} className="btn-secondary">
              Siguiente <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </section>
  );
}
