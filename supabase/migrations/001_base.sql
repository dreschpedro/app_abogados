-- ============ Tipos ============
create type public.app_role as enum ('superadmin','abogado');
create type public.case_status as enum ('activo','archivado','cerrado');
create type public.alert_kind as enum ('audiencia','vencimiento','reunion','tramite','otro');
create type public.alert_status as enum ('pendiente','cumplida','cancelada');
create type public.notif_channel as enum ('email','telegram');
create type public.notif_status as enum ('pendiente','enviada','error','fallida');

-- ============ Tablas ============
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text,
  role public.app_role not null default 'abogado',
  active boolean not null default true,
  notify_email boolean not null default true,
  notify_telegram boolean not null default false,
  telegram_chat_id bigint,
  created_at timestamptz not null default now()
);

create table public.cases (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  case_number text,
  court text,
  client_name text,
  status public.case_status not null default 'activo',
  drive_folder_id text,
  description text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.case_members (
  case_id uuid not null references public.cases(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  is_responsable boolean not null default false,
  added_at timestamptz not null default now(),
  primary key (case_id, user_id)
);
create unique index case_one_responsable on public.case_members(case_id) where is_responsable;

create table public.case_views (
  user_id uuid not null references public.profiles(id) on delete cascade,
  case_id uuid not null references public.cases(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (user_id, case_id)
);

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  case_id uuid references public.cases(id) on delete cascade,
  title text not null,
  kind public.alert_kind not null default 'otro',
  due_at timestamptz not null,
  location text,
  responsible_id uuid references public.profiles(id) on delete set null,
  contact_person text,
  notes text,
  remind_days_before int[] not null default '{7,2,1,0}',
  status public.alert_status not null default 'pendiente',
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index alerts_due_idx on public.alerts(due_at) where status = 'pendiente';

create table public.alert_reminders (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references public.alerts(id) on delete cascade,
  remind_at timestamptz not null,
  processed_at timestamptz,
  unique (alert_id, remind_at)
);
create index reminders_due_idx on public.alert_reminders(remind_at) where processed_at is null;

create table public.notification_log (
  id uuid primary key default gen_random_uuid(),
  reminder_id uuid not null references public.alert_reminders(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  channel public.notif_channel not null,
  status public.notif_status not null default 'pendiente',
  attempts int not null default 0,
  last_error text,
  sent_at timestamptz,
  unique (reminder_id, user_id, channel)
);

create table public.case_notes (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  drive_file_id text,            -- null = nota general del caso
  drive_file_name text,          -- nombre del archivo al momento de la nota
  body text not null check (length(body) between 1 and 5000),
  author_id uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);
create index notes_case_file_idx on public.case_notes(case_id, drive_file_id, created_at desc);

-- ============ Funciones ============
create function public.is_superadmin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role = 'superadmin' and active);
$$;

create function public.is_case_member(p_case uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.case_members m
                 join public.profiles p on p.id = m.user_id
                 where m.case_id = p_case and m.user_id = auth.uid() and p.active);
$$;

-- Los casos se crean solo por esta función (el creador queda como miembro).
create function public.create_case(
  p_title text, p_case_number text default null, p_court text default null,
  p_client_name text default null, p_description text default null,
  p_drive_folder_id text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null or not exists
     (select 1 from public.profiles where id = auth.uid() and active) then
    raise exception 'no autorizado';
  end if;
  insert into public.cases (title, case_number, court, client_name, description, drive_folder_id, created_by)
  values (p_title, p_case_number, p_court, p_client_name, p_description, p_drive_folder_id, auth.uid())
  returning id into v_id;
  insert into public.case_members (case_id, user_id) values (v_id, auth.uid());
  return v_id;
end $$;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, lower(new.email),
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger cases_updated before update on public.cases
  for each row execute function public.set_updated_at();
create trigger alerts_updated before update on public.alerts
  for each row execute function public.set_updated_at();

-- Recordatorios: 08:00 hora Argentina, N días antes del vencimiento.
create function public.rebuild_reminders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.alert_reminders where alert_id = new.id and processed_at is null;
  if new.status = 'pendiente' then
    insert into public.alert_reminders (alert_id, remind_at)
    select new.id, x.r from (
      select ((((new.due_at at time zone 'America/Argentina/Buenos_Aires')::date - t.d)::timestamp
               + time '08:00') at time zone 'America/Argentina/Buenos_Aires') as r
      from unnest(new.remind_days_before) as t(d)
    ) x
    where x.r > now()
    on conflict (alert_id, remind_at) do nothing;
  end if;
  return new;
end $$;
create trigger alerts_rebuild_reminders
  after insert or update of due_at, remind_days_before, status on public.alerts
  for each row execute function public.rebuild_reminders();

-- ============ Permisos de funciones ============
revoke execute on function public.is_superadmin(), public.is_case_member(uuid),
  public.create_case(text,text,text,text,text,text) from public, anon;
grant execute on function public.is_superadmin(), public.is_case_member(uuid),
  public.create_case(text,text,text,text,text,text) to authenticated;
revoke execute on function public.handle_new_user(), public.rebuild_reminders(),
  public.set_updated_at() from public, anon, authenticated;

-- ============ RLS ============
alter table public.profiles enable row level security;
alter table public.cases enable row level security;
alter table public.case_members enable row level security;
alter table public.case_views enable row level security;
alter table public.alerts enable row level security;
alter table public.alert_reminders enable row level security;
alter table public.notification_log enable row level security;
alter table public.case_notes enable row level security;

create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid() or public.is_superadmin()
  or exists (select 1 from public.case_members a join public.case_members b on a.case_id = b.case_id
             where a.user_id = auth.uid() and b.user_id = profiles.id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy cases_select on public.cases for select to authenticated
  using (public.is_superadmin() or public.is_case_member(id));
create policy cases_update on public.cases for update to authenticated
  using (public.is_superadmin() or public.is_case_member(id))
  with check (public.is_superadmin() or public.is_case_member(id));
create policy cases_delete on public.cases for delete to authenticated
  using (public.is_superadmin());

create policy members_select on public.case_members for select to authenticated
  using (public.is_superadmin() or public.is_case_member(case_id));
create policy members_write on public.case_members for all to authenticated
  using (public.is_superadmin()) with check (public.is_superadmin());

create policy views_own on public.case_views for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and (public.is_superadmin() or public.is_case_member(case_id)));

create policy alerts_select on public.alerts for select to authenticated using (
  public.is_superadmin() or created_by = auth.uid() or responsible_id = auth.uid()
  or (case_id is not null and public.is_case_member(case_id)));
create policy alerts_insert on public.alerts for insert to authenticated with check (
  created_by = auth.uid()
  and (case_id is null or public.is_superadmin() or public.is_case_member(case_id)));
create policy alerts_update on public.alerts for update to authenticated using (
  public.is_superadmin() or created_by = auth.uid() or responsible_id = auth.uid()
  or (case_id is not null and public.is_case_member(case_id)))
  with check (case_id is null or public.is_superadmin() or public.is_case_member(case_id));
create policy alerts_delete on public.alerts for delete to authenticated
  using (public.is_superadmin() or created_by = auth.uid());

create policy reminders_select on public.alert_reminders for select to authenticated
  using (exists (select 1 from public.alerts a where a.id = alert_id));
create policy notiflog_select on public.notification_log for select to authenticated
  using (exists (select 1 from public.alert_reminders r join public.alerts a on a.id = r.alert_id
                 where r.id = reminder_id));

create policy notes_select on public.case_notes for select to authenticated
  using (public.is_superadmin() or public.is_case_member(case_id));
create policy notes_insert on public.case_notes for insert to authenticated
  with check (author_id = auth.uid() and (public.is_superadmin() or public.is_case_member(case_id)));
create policy notes_modify on public.case_notes for update to authenticated
  using (author_id = auth.uid() or public.is_superadmin())
  with check (author_id = auth.uid() or public.is_superadmin());
create policy notes_delete on public.case_notes for delete to authenticated
  using (author_id = auth.uid() or public.is_superadmin());

-- ============ Grants ============
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
revoke insert, update, delete on public.cases, public.alert_reminders, public.notification_log from authenticated;
grant update (title, case_number, court, client_name, status, drive_folder_id, description) on public.cases to authenticated;
revoke update on public.profiles from authenticated;
grant update (full_name, notify_email, notify_telegram) on public.profiles to authenticated;
