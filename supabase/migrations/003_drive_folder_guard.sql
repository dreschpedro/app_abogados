-- Solo el superadmin puede vincular o cambiar la carpeta de Drive de un caso, y una carpeta
-- no puede estar vinculada a dos casos (evita que un miembro apunte su caso a la carpeta de otro).
-- La app también lo valida, pero el grant de columna (001) permite UPDATE directo por PostgREST.

-- Paso previo: si esta consulta devuelve filas, desduplicar antes de aplicar (el índice fallaría).
--   select drive_folder_id, count(*), array_agg(id) from public.cases
--   where drive_folder_id is not null group by drive_folder_id having count(*) > 1;

create function public.guard_case_drive_folder() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_changed boolean;
begin
  if tg_op = 'INSERT' then
    v_changed := new.drive_folder_id is not null;
  else
    v_changed := new.drive_folder_id is distinct from old.drive_folder_id;
  end if;

  -- auth.uid() nulo: service role o contexto de servidor sin sesión => se permite.
  if v_changed and auth.uid() is not null and not public.is_superadmin() then
    raise exception 'solo el superadmin puede vincular la carpeta de Drive'
      using errcode = '42501';
  end if;
  return new;
end $$;

create trigger cases_drive_folder_guard
  before insert or update of drive_folder_id on public.cases
  for each row execute function public.guard_case_drive_folder();

revoke execute on function public.guard_case_drive_folder() from public, anon, authenticated;

create unique index cases_drive_folder_unique on public.cases(drive_folder_id)
  where drive_folder_id is not null;
