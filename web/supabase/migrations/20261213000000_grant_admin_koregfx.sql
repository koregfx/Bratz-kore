-- ============================================================================
-- Migración: Autorizar cuenta koregfx@gmail.com como administradora global
-- Permite que koregfx@gmail.com edite, junte fichas y cree versiones
-- en public.catalog_overrides mediante RLS sin depender solo de env vars.
-- ============================================================================

-- 1. Si koregfx@gmail.com ya existe en auth.users, promover su perfil a admin
insert into public.profiles (id, display_name, is_admin)
select
  u.id,
  coalesce(
    nullif(trim(u.raw_user_meta_data->>'display_name'), ''),
    split_part(coalesce(u.email, ''), '@', 1)
  ),
  true
from auth.users u
where lower(coalesce(u.email, '')) = 'koregfx@gmail.com'
on conflict (id) do update
  set is_admin = true;

-- 2. Si koregfx@gmail.com se registra más adelante, asignar is_admin = true al crear perfil
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_email text := lower(coalesce(new.email, ''));
begin
  insert into public.profiles (id, display_name, is_admin)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
      split_part(coalesce(new.email, ''), '@', 1)
    ),
    normalized_email = 'koregfx@gmail.com'
  )
  on conflict (id) do update
    set is_admin = case
      when excluded.is_admin then true
      else public.profiles.is_admin
    end;
  return new;
end;
$$;

-- 3. is_current_user_admin(): verdad si profiles.is_admin = true O el JWT pertenece a koregfx@gmail.com
create or replace function public.is_current_user_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'koregfx@gmail.com'
    or coalesce(
      (select p.is_admin from public.profiles p where p.id = auth.uid()),
      false
    );
$$;

revoke all on function public.is_current_user_admin() from public, anon;
grant execute on function public.is_current_user_admin() to authenticated, service_role;

-- 4. Permitir actualizar preferencias propias sin bloquear al admin, impidiendo auto-promoción a terceros
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and (
      is_admin = false
      or public.is_current_user_admin()
    )
  );

notify pgrst, 'reload schema';
