import 'server-only';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { publicEnv, serverEnv } from '@/lib/env';
import type { Database } from '@/lib/db-types';

// Cliente service-role: SALTEA RLS. Solo para administracion de usuarios,
// cron y webhook de Telegram. Verificar autorizacion en el servidor antes de usarlo.
export function createAdminClient() {
  return createSupabaseClient<Database>(publicEnv.supabaseUrl(), serverEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
