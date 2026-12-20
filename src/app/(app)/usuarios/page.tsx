import type { Metadata } from 'next';
import { CircleCheck, TriangleAlert, UserPlus } from 'lucide-react';
import { requireSuperadmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { inviteUser, setUserActive, setUserRole } from './actions';

export const metadata: Metadata = { title: 'Usuarios' };

const OK: Record<string, string> = {
  invited: 'Usuario habilitado. Ya puede ingresar con su cuenta de Google.',
  activated: 'Usuario activado.',
  deactivated: 'Usuario desactivado.',
  role_changed: 'Rol actualizado.',
};

const ERR: Record<string, string> = {
  invalid: 'Datos inválidos. Revisá el formulario.',
  exists: 'Ya existe un usuario con ese email.',
  last_superadmin: 'No se puede desactivar ni quitar el rol al último superadmin activo.',
  role_partial: 'El usuario se creó, pero no se pudo asignar el rol. Cambialo desde la lista.',
  server: 'Ocurrió un error en el servidor. Intentá de nuevo.',
};

export default async function UsuariosPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const [me, { ok, error }] = await Promise.all([requireSuperadmin(), searchParams]);

  // RLS: el superadmin ve todos los perfiles con el cliente de usuario.
  const supabase = await createClient();
  const { data: profiles, error: listError } = await supabase
    .from('profiles')
    .select('id, email, full_name, role, active, created_at')
    .order('created_at', { ascending: true });

  const okMsg = ok ? OK[ok] : undefined;
  const errMsg = error ? (ERR[error] ?? ERR.server) : undefined;

  return (
    <section>
      <h1 className="page-title">Usuarios</h1>
      <p className="mt-1 text-sm text-muted">
        Solo pueden ingresar las cuentas habilitadas acá. No hay registro abierto.
      </p>

      {okMsg && (
        <p role="status" className="mt-4 flex items-center gap-2 rounded-md bg-ok-soft px-3 py-2 text-sm text-ok">
          <CircleCheck className="size-4 shrink-0" aria-hidden="true" /> {okMsg}
        </p>
      )}
      {errMsg && (
        <p role="alert" className="mt-4 flex items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" /> {errMsg}
        </p>
      )}

      <form action={inviteUser} className="card mt-6">
        <h2 className="mb-4 flex items-center gap-2 font-serif text-lg font-semibold">
          <UserPlus className="size-5 text-brand" aria-hidden="true" /> Habilitar usuario
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="email" className="label">
              Email (cuenta de Google)
            </label>
            <input id="email" name="email" type="email" required className="input" autoComplete="off" />
          </div>
          <div>
            <label htmlFor="full_name" className="label">
              Nombre (opcional)
            </label>
            <input id="full_name" name="full_name" maxLength={120} className="input" autoComplete="off" />
          </div>
          <div>
            <label htmlFor="role" className="label">
              Rol
            </label>
            <select id="role" name="role" defaultValue="abogado" className="input">
              <option value="abogado">Abogado/a</option>
              <option value="superadmin">Superadmin</option>
            </select>
          </div>
        </div>
        <button type="submit" className="btn-primary mt-4">
          Habilitar usuario
        </button>
      </form>

      <div className="card mt-6 overflow-x-auto p-0">
        {listError ? (
          <p role="alert" className="p-5 text-sm text-danger">
            No pudimos cargar los usuarios.
          </p>
        ) : (
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="sr-only">Usuarios del sistema</caption>
            <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Usuario
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Rol
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Estado
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(profiles ?? []).map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{p.full_name || '—'}</p>
                    <p className="text-muted">{p.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <form action={setUserRole} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={p.id} />
                      <label htmlFor={`role-${p.id}`} className="sr-only">
                        Rol de {p.email}
                      </label>
                      <select id={`role-${p.id}`} name="role" defaultValue={p.role} className="input !min-h-9 !w-auto">
                        <option value="abogado">Abogado/a</option>
                        <option value="superadmin">Superadmin</option>
                      </select>
                      <button type="submit" className="btn-secondary !min-h-9">
                        Guardar
                      </button>
                    </form>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`badge ${p.active ? 'bg-ok-soft text-ok' : 'bg-danger-soft text-danger'}`}>
                      {p.active ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <form action={setUserActive}>
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="active" value={p.active ? 'false' : 'true'} />
                      <button type="submit" className={`${p.active ? 'btn-danger' : 'btn-secondary'} !min-h-9`}>
                        {p.active ? 'Desactivar' : 'Activar'}
                      </button>
                    </form>
                    {p.id === me.id && <p className="mt-1 text-xs text-muted">Sos vos</p>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
