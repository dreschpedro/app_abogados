import Link from 'next/link';
import { Briefcase, MapPin, User } from 'lucide-react';
import { isOverdue, KIND_LABEL, STATUS_BADGE, STATUS_LABEL } from '@/lib/alerts';
import { formatDateTime } from '@/lib/format';
import type { AlertKind, AlertStatus } from '@/lib/db-types';

export type AlertRowData = {
  id: string;
  title: string;
  kind: AlertKind;
  due_at: string;
  status: AlertStatus;
  location: string | null;
  cases: { title: string } | null;
  responsible: { full_name: string | null; email: string } | null;
};

export function AlertRow({ alert, now, showCase = true }: { alert: AlertRowData; now: Date; showCase?: boolean }) {
  const overdue = isOverdue(alert.status, alert.due_at, now);
  return (
    <li>
      <Link
        href={`/alertas/${alert.id}`}
        className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-brand-soft ${
          overdue ? 'border-l-4 border-danger bg-danger-soft/40' : 'border-l-4 border-transparent'
        }`}
      >
        <div className="min-w-0">
          <p className={`truncate font-medium ${alert.status === 'pendiente' ? '' : 'text-muted line-through'}`}>
            {alert.title}
          </p>
          <p className={`text-sm ${overdue ? 'font-medium text-danger' : 'text-muted'}`}>
            {KIND_LABEL[alert.kind]} · {formatDateTime(alert.due_at)}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted">
            {alert.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3" aria-hidden="true" /> {alert.location}
              </span>
            )}
            {showCase && alert.cases && (
              <span className="inline-flex items-center gap-1">
                <Briefcase className="size-3" aria-hidden="true" /> {alert.cases.title}
              </span>
            )}
            {alert.responsible && (
              <span className="inline-flex items-center gap-1">
                <User className="size-3" aria-hidden="true" /> {alert.responsible.full_name || alert.responsible.email}
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {overdue && <span className="badge bg-danger text-white">Vencida</span>}
          <span className={`badge ${STATUS_BADGE[alert.status]}`}>{STATUS_LABEL[alert.status]}</span>
        </div>
      </Link>
    </li>
  );
}

export const ALERT_ROW_SELECT =
  'id, title, kind, due_at, status, location, cases(title), responsible:profiles!alerts_responsible_id_fkey(full_name, email)';
