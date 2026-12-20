import { createBrowserClient } from '@supabase/ssr';
import { publicEnv } from '@/lib/env';
import type { Database } from '@/lib/db-types';

// Cliente de navegador (anon). Usarlo solo en Client Components que lo necesiten.
export function createClient() {
  return createBrowserClient<Database>(publicEnv.supabaseUrl(), publicEnv.supabaseAnonKey());
}
