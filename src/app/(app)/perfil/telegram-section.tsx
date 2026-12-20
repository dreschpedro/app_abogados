'use client';

import { useActionState } from 'react';
import { CircleCheck, ExternalLink, Send, TriangleAlert, Unlink } from 'lucide-react';
import { connectTelegram, disconnectTelegram, type TelegramState } from './telegram-actions';

const initial: TelegramState = { link: null, error: null };

export function TelegramSection({ connected }: { connected: boolean }) {
  const [connectState, connectAction, connecting] = useActionState(connectTelegram, initial);
  const [disconnectState, disconnectAction, disconnecting] = useActionState(disconnectTelegram, initial);
  const error = connectState.error ?? disconnectState.error;

  return (
    <section className="card mt-6 space-y-4" aria-labelledby="telegram-title">
      <div className="flex items-center justify-between gap-3">
        <h2 id="telegram-title" className="text-base font-semibold">
          Telegram
        </h2>
        {connected ? (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-ok-soft px-2 py-1 text-sm text-ok">
            <CircleCheck className="size-4" aria-hidden="true" /> Conectado
          </span>
        ) : (
          <span className="text-sm text-muted">No conectado</span>
        )}
      </div>

      {error && (
        <p role="alert" className="flex items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" /> {error}
        </p>
      )}

      {connected ? (
        <form action={disconnectAction}>
          <p className="mb-3 text-sm">Tu cuenta recibe los recordatorios en un chat de Telegram.</p>
          <button type="submit" className="btn-secondary inline-flex items-center gap-2" disabled={disconnecting}>
            <Unlink className="size-4" aria-hidden="true" />
            {disconnecting ? 'Desconectando...' : 'Desconectar'}
          </button>
        </form>
      ) : (
        <form action={connectAction}>
          <p className="mb-3 text-sm">
            Vinculá tu chat de Telegram para recibir los recordatorios. El enlace es de un solo uso y vence en 15
            minutos.
          </p>
          <button type="submit" className="btn-primary inline-flex items-center gap-2" disabled={connecting}>
            <Send className="size-4" aria-hidden="true" />
            {connecting ? 'Generando enlace...' : 'Conectar Telegram'}
          </button>
        </form>
      )}

      {!connected && connectState.link && (
        <div role="status" className="rounded-md bg-paper px-3 py-3 text-sm">
          <p className="mb-2">Abrí este enlace, tocá Iniciar en Telegram y volvé a esta página:</p>
          <a
            href={connectState.link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 font-medium underline"
          >
            Abrir Telegram <ExternalLink className="size-4" aria-hidden="true" />
          </a>
          <p className="mt-2 text-muted">Después de vincular, recargá la página para ver el estado.</p>
        </div>
      )}
    </section>
  );
}
