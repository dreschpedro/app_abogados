/**
 * Lee una variable de entorno requerida. Lanza un error claro si falta,
 * para que la falla sea visible en logs y en la UI (nunca se oculta).
 */
export function requireEnv(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `Falta la variable de entorno ${name}. Configurala en .env.local (ver .env.example) o en Vercel.`,
    );
  }
  return value;
}

/**
 * Next.js solo inlinea NEXT_PUBLIC_* con acceso estatico (process.env.NOMBRE),
 * por eso cada una se lee por separado y se valida con requireEnv.
 */
export const publicEnv = {
  supabaseUrl: () => requireEnv('NEXT_PUBLIC_SUPABASE_URL', process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabaseAnonKey: () =>
    requireEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
};

/** Variables solo de servidor: se leen de forma perezosa para fallar con mensaje claro. */
export function serverEnv(name: string): string {
  return requireEnv(name, process.env[name]);
}
