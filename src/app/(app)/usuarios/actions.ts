'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireSuperadmin } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';

// Las acciones devuelven el resultado por redirect (?ok=codigo / ?error=codigo).
// Todas verifican en el servidor que el usuario actual es superadmin activo.

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  full_name: z.string().trim().max(120),
  role: z.enum(['superadmin', 'abogado']),
});

const idSchema = z.uuid();
const roleSchema = z.enum(['superadmin', 'abogado']);

function done(code: string): never {
  revalidatePath('/usuarios');
  redirect(`/usuarios?ok=${code}`);
}

function fail(code: string): never {
  redirect(`/usuarios?error=${code}`);
}

/** Cantidad de superadmins activos distintos de `excludeId`. */
async function otherActiveSuperadmins(excludeId: string) {
  const admin = createAdminClient();
  const { count, error } = await admin
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'superadmin')
    .eq('active', true)
    .neq('id', excludeId);
  if (error) {
    console.error('[usuarios] conteo de superadmins fallo:', error.message);
    fail('server');
  }
  return count ?? 0;
}

export async function inviteUser(formData: FormData) {
  await requireSuperadmin();

  const parsed = inviteSchema.safeParse({
    email: formData.get('email') ?? '',
    full_name: formData.get('full_name') ?? '',
    role: formData.get('role') ?? 'abogado',
  });
  if (!parsed.success) fail('invalid');
  const { email, full_name, role } = parsed.data;

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: full_name ? { full_name } : undefined,
  });

  if (error || !data.user) {
    console.error('[usuarios] createUser fallo:', error?.message);
    const msg = error?.message.toLowerCase() ?? '';
    fail(msg.includes('already') || msg.includes('registered') ? 'exists' : 'server');
  }

  // El trigger handle_new_user crea el profile con rol abogado; se ajusta el rol si hace falta.
  if (role !== 'abogado') {
    const { error: roleError } = await admin.from('profiles').update({ role }).eq('id', data.user.id);
    if (roleError) {
      console.error('[usuarios] asignar rol fallo:', roleError.message);
      fail('role_partial');
    }
  }

  done('invited');
}

export async function setUserActive(formData: FormData) {
  await requireSuperadmin();

  const id = idSchema.safeParse(formData.get('id'));
  const active = formData.get('active');
  if (!id.success || (active !== 'true' && active !== 'false')) fail('invalid');
  const nextActive = active === 'true';

  const admin = createAdminClient();

  if (!nextActive) {
    const { data: target } = await admin.from('profiles').select('role, active').eq('id', id.data).maybeSingle();
    if (!target) fail('invalid');
    if (target.role === 'superadmin' && target.active && (await otherActiveSuperadmins(id.data)) === 0) {
      fail('last_superadmin');
    }
  }

  const { error } = await admin.from('profiles').update({ active: nextActive }).eq('id', id.data);
  if (error) {
    console.error('[usuarios] cambiar active fallo:', error.message);
    fail('server');
  }
  done(nextActive ? 'activated' : 'deactivated');
}

export async function setUserRole(formData: FormData) {
  await requireSuperadmin();

  const id = idSchema.safeParse(formData.get('id'));
  const role = roleSchema.safeParse(formData.get('role'));
  if (!id.success || !role.success) fail('invalid');

  const admin = createAdminClient();

  if (role.data === 'abogado') {
    const { data: target } = await admin.from('profiles').select('role, active').eq('id', id.data).maybeSingle();
    if (!target) fail('invalid');
    if (target.role === 'superadmin' && target.active && (await otherActiveSuperadmins(id.data)) === 0) {
      fail('last_superadmin');
    }
  }

  const { error } = await admin.from('profiles').update({ role: role.data }).eq('id', id.data);
  if (error) {
    console.error('[usuarios] cambiar rol fallo:', error.message);
    fail('server');
  }
  done('role_changed');
}
