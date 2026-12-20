import { Star, UserMinus, UserPlus } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { addMember, removeMember, setResponsable } from '../actions';

type Props = { caseId: string; isSuperadmin: boolean };

export async function Members({ caseId, isSuperadmin }: Props) {
  const supabase = await createClient();

  const { data: members, error } = await supabase
    .from('case_members')
    .select('user_id, is_responsable, added_at, profiles(email, full_name)')
    .eq('case_id', caseId)
    .order('added_at', { ascending: true });

  // Solo el superadmin puede agregar: usuarios activos que aún no son miembros.
  let candidates: { id: string; email: string; full_name: string | null }[] = [];
  if (isSuperadmin) {
    const { data } = await supabase
      .from('profiles')
      .select('id, email, full_name')
      .eq('active', true)
      .order('email', { ascending: true });
    const memberIds = new Set((members ?? []).map((m) => m.user_id));
    candidates = (data ?? []).filter((p) => !memberIds.has(p.id));
  }

  return (
    <div className="card">
      <h2 className="font-serif text-lg font-semibold">Miembros</h2>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          No pudimos cargar los miembros.
        </p>
      ) : !members || members.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Este caso no tiene miembros.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {members.map((m) => {
            const name = m.profiles?.full_name || m.profiles?.email || 'Usuario';
            return (
              <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-medium">
                    <span className="truncate">{name}</span>
                    {m.is_responsable && (
                      <span className="badge bg-brand-soft text-brand">
                        <Star className="mr-1 size-3" aria-hidden="true" /> Responsable
                      </span>
                    )}
                  </p>
                  {m.profiles?.full_name && <p className="truncate text-sm text-muted">{m.profiles.email}</p>}
                </div>
                {isSuperadmin && (
                  <div className="flex gap-2">
                    <form action={setResponsable}>
                      <input type="hidden" name="id" value={caseId} />
                      <input type="hidden" name="user_id" value={m.user_id} />
                      <input type="hidden" name="make" value={m.is_responsable ? 'false' : 'true'} />
                      <button type="submit" className="btn-secondary !min-h-9">
                        {m.is_responsable ? 'Quitar responsable' : 'Marcar responsable'}
                      </button>
                    </form>
                    <form action={removeMember}>
                      <input type="hidden" name="id" value={caseId} />
                      <input type="hidden" name="user_id" value={m.user_id} />
                      <button type="submit" className="btn-danger !min-h-9" aria-label={`Quitar a ${name} del caso`}>
                        <UserMinus className="size-4" aria-hidden="true" /> Quitar
                      </button>
                    </form>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {isSuperadmin ? (
        <form action={addMember} className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
          <input type="hidden" name="id" value={caseId} />
          <div className="min-w-56 flex-1">
            <label htmlFor="member-user" className="label">
              Agregar miembro
            </label>
            <select id="member-user" name="user_id" required defaultValue="" className="input" disabled={candidates.length === 0}>
              <option value="" disabled>
                {candidates.length === 0 ? 'No hay usuarios activos para agregar' : 'Elegí un usuario'}
              </option>
              {candidates.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name ? `${p.full_name} (${p.email})` : p.email}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-primary" disabled={candidates.length === 0}>
            <UserPlus className="size-4" aria-hidden="true" /> Agregar
          </button>
        </form>
      ) : (
        <p className="mt-4 border-t border-line pt-4 text-sm text-muted">Pedile al administrador que agregue a otra persona</p>
      )}
    </div>
  );
}
