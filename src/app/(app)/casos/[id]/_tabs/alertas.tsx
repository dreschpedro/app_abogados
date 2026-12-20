import Link from 'next/link';
import { Plus } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { ALERT_ROW_SELECT, AlertRow } from '../../../alertas/_components/alert-row';

const LIMIT = 100;

export async function AlertasTab({ caseId }: { caseId: string }) {
  const supabase = await createClient();
  const { data: alerts, error } = await supabase
    .from('alerts')
    .select(ALERT_ROW_SELECT)
    .eq('case_id', caseId)
    .order('status', { ascending: true })
    .order('due_at', { ascending: true })
    .limit(LIMIT);
  const now = new Date();

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-lg font-semibold">Alertas del caso</h2>
        <Link href={`/alertas/nueva?case=${caseId}`} className="btn-primary">
          <Plus className="size-4" aria-hidden="true" /> Nueva alerta
        </Link>
      </div>
      <div className="card mt-4 p-0">
        {error ? (
          <p role="alert" className="p-5 text-sm text-danger">
            No pudimos cargar las alertas. Intentá de nuevo.
          </p>
        ) : !alerts || alerts.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted">Este caso todavía no tiene alertas.</p>
        ) : (
          <ul className="divide-y divide-line">
            {alerts.map((a) => (
              <AlertRow key={a.id} alert={a} now={now} showCase={false} />
            ))}
          </ul>
        )}
      </div>
      {alerts && alerts.length >= LIMIT && (
        <p className="mt-2 text-xs text-muted">Se muestran las primeras {LIMIT} alertas.</p>
      )}
    </div>
  );
}
