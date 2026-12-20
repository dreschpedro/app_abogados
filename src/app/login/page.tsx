import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Scale, TriangleAlert } from 'lucide-react';
import { getCurrentProfile } from '@/lib/auth';
import { signInWithGoogle } from './actions';

export const metadata: Metadata = { title: 'Ingresar' };

const MESSAGES: Record<string, string> = {
  not_enabled: 'Tu cuenta no está habilitada. Pedile acceso al administrador.',
  inactive: 'Tu cuenta está desactivada. Pedile acceso al administrador.',
  auth_failed: 'No pudimos iniciar sesión. Intentá de nuevo.',
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const profile = await getCurrentProfile();
  if (profile?.active) redirect('/');

  const message = error ? (MESSAGES[error] ?? MESSAGES.auth_failed) : null;

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="card w-full max-w-sm">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-md bg-brand text-white">
            <Scale className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-serif text-xl font-semibold leading-tight">Estudio Jurídico</h1>
            <p className="text-sm text-muted">Gestión de casos y alertas</p>
          </div>
        </div>

        {message && (
          <p
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {message}
          </p>
        )}

        <form action={signInWithGoogle}>
          <button type="submit" className="btn-primary w-full">
            Continuar con Google
          </button>
        </form>
        <p className="mt-4 text-xs text-muted">El acceso es solo para cuentas habilitadas por el administrador.</p>
      </div>
    </main>
  );
}
