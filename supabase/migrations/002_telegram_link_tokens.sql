-- Tokens de un solo uso para vincular el chat de Telegram de un usuario.
-- Solo el service role accede (cron/webhook/server actions de administracion).
create table public.telegram_link_tokens (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  user_id uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index telegram_link_tokens_user_idx on public.telegram_link_tokens(user_id);

-- RLS activado sin policies: nadie con anon/authenticated puede leer ni escribir.
alter table public.telegram_link_tokens enable row level security;
revoke all on public.telegram_link_tokens from anon, authenticated;
