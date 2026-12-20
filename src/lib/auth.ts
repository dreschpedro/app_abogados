import 'server-only';
import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { Tables } from '@/lib/db-types';

export type Profile = Tables<'profiles'>;

/** Perfil del usuario actual (null si no hay sesion o no tiene perfil). Cacheado por request. */
export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return null;
  const { data } = await supabase.from('profiles').select('*').eq('id', userData.user.id).maybeSingle();
  return data;
});

/** Exige un usuario activo; si no, vuelve a /login. */
export async function requireProfile(): Promise<Profile> {
  const profile = await getCurrentProfile();
  if (!profile) redirect('/login');
  if (!profile.active) redirect('/login?error=inactive');
  return profile;
}

/** Exige un superadmin activo; si no, 404 (no revela la existencia de la ruta). */
export async function requireSuperadmin(): Promise<Profile> {
  const profile = await requireProfile();
  if (profile.role !== 'superadmin') notFound();
  return profile;
}
