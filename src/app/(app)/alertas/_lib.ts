import { createClient } from '@/lib/supabase/server';

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Posibles responsables: miembros activos del caso, o (sin caso) los usuarios activos que RLS deja ver
 * (el propio usuario y quienes comparten algún caso con él; el superadmin ve a todos).
 */
export async function loadResponsibles(supabase: Supabase, caseId: string | null) {
  if (caseId) {
    const { data } = await supabase
      .from('case_members')
      .select('user_id, profiles(email, full_name, active)')
      .eq('case_id', caseId);
    return (data ?? [])
      .filter((m) => m.profiles?.active)
      .map((m) => ({ id: m.user_id, name: m.profiles?.full_name || m.profiles?.email || 'Usuario' }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }
  const { data } = await supabase
    .from('profiles')
    .select('id, email, full_name')
    .eq('active', true)
    .order('email', { ascending: true });
  return (data ?? []).map((p) => ({ id: p.id, name: p.full_name || p.email }));
}
