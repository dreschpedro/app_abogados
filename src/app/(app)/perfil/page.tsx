import type { Metadata } from 'next';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { requireProfile } from '@/lib/auth';
import { updateProfile } from './actions';
import { TelegramSection } from './telegram-section';

export const metadata: Metadata = { title: 'Perfil' };

export default async function PerfilPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const [profile, { status }] = await Promise.all([requireProfile(), searchParams]);

  return (
    <section className="max-w-xl">
      <h1 className="page-title">Perfil</h1>

      {status === 'ok' && (
        <p role="status" className="mt-4 flex items-center gap-2 rounded-md bg-ok-soft px-3 py-2 text-sm text-ok">
          <CircleCheck className="size-4" aria-hidden="true" /> Cambios guardados.
        </p>
      )}
      {(status === 'error' || status === 'invalid') && (
        <p role="alert" className="mt-4 flex items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          <TriangleAlert className="size-4" aria-hidden="true" />
          {status === 'invalid' ? 'Revisá el nombre ingresado.' : 'No pudimos guardar los cambios. Intentá de nuevo.'}
        </p>
      )}

      <form action={updateProfile} className="card mt-6 space-y-5">
        <div>
          <label htmlFor="email" className="label">
            Email
          </label>
          <input id="email" className="input bg-paper" value={profile.email} readOnly disabled />
        </div>

        <div>
          <label htmlFor="full_name" className="label">
            Nombre completo
          </label>
          <input
            id="full_name"
            name="full_name"
            className="input"
            defaultValue={profile.full_name ?? ''}
            maxLength={120}
            autoComplete="name"
          />
        </div>

        <fieldset>
          <legend className="label">Notificaciones</legend>
          <div className="space-y-3">
            <label className="flex min-h-10 items-center gap-3 text-sm">
              <input
                type="checkbox"
                name="notify_email"
                defaultChecked={profile.notify_email}
                className="size-4 accent-brand"
              />
              Recibir recordatorios por email
            </label>
            <label className="flex min-h-10 items-center gap-3 text-sm">
              <input
                type="checkbox"
                name="notify_telegram"
                defaultChecked={profile.notify_telegram}
                className="size-4 accent-brand"
              />
              Recibir recordatorios por Telegram
            </label>
          </div>
        </fieldset>

        <button type="submit" className="btn-primary">
          Guardar cambios
        </button>
      </form>

      <TelegramSection connected={profile.telegram_chat_id !== null} />
    </section>
  );
}
