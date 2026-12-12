-- ============================================================================
-- Migración: Permisos explícitos de esquema/tablas para PostgREST (Supabase)
-- Corrige "permission denied for table profiles" (42501) cuando las tablas
-- no tienen GRANTs explícitos para los roles de la API.
-- ============================================================================

-- 1. Acceso al esquema public para los roles de API de Supabase
grant usage on schema public to anon, authenticated, service_role;

-- 2. Permisos explícitos por tabla (principio de mínimo privilegio + RLS)
revoke all on table public.profiles from anon;
grant select, insert, update on table public.profiles to authenticated;
grant all on table public.profiles to service_role;

revoke all on table public.user_doll_states from anon;
grant select, insert, update, delete on table public.user_doll_states to authenticated;
grant all on table public.user_doll_states to service_role;

revoke all on table public.user_shop_states from anon;
grant select, insert, update, delete on table public.user_shop_states to authenticated;
grant all on table public.user_shop_states to service_role;

revoke all on table public.user_purchases from anon;
grant select, insert, update, delete on table public.user_purchases to authenticated;
grant all on table public.user_purchases to service_role;

revoke all on table public.user_goals from anon;
grant select, insert, update, delete on table public.user_goals to authenticated;
grant all on table public.user_goals to service_role;

revoke all on table public.user_custom_dolls from anon;
grant select, insert, update, delete on table public.user_custom_dolls to authenticated;
grant all on table public.user_custom_dolls to service_role;

revoke all on table public.user_photos from anon;
grant select, insert, update, delete on table public.user_photos to authenticated;
grant all on table public.user_photos to service_role;

revoke all on table public.catalog_overrides from anon;
grant select on table public.catalog_overrides to anon;
grant select, insert, update, delete on table public.catalog_overrides to authenticated;
grant all on table public.catalog_overrides to service_role;

-- 3. Permisos de ejecución de funciones usadas por triggers y políticas RLS
revoke all on function public.is_current_user_admin() from public, anon;
grant execute on function public.is_current_user_admin() to authenticated, service_role;
grant execute on function public.set_updated_at() to authenticated, service_role;

-- 4. Limpiar políticas heredadas de Prisma 8 si la BBDD se migró desde esa versión
--    (en especial profiles_owner_all_a662f4a3, que permitía modificar is_admin)
drop policy if exists "profiles_owner_all_a662f4a3" on public.profiles;
drop policy if exists "custom_dolls_owner_all_8e8762ee" on public.user_custom_dolls;
drop policy if exists "doll_states_owner_all_8e8762ee" on public.user_doll_states;
drop policy if exists "goals_owner_all_8e8762ee" on public.user_goals;
drop policy if exists "photos_owner_all_8e8762ee" on public.user_photos;
drop policy if exists "catalog_overrides_admin_write_6668a14f" on public.catalog_overrides;
drop policy if exists "catalog_overrides_public_read_fe8f1189" on public.catalog_overrides;

-- 5. Recargar caché de esquema de PostgREST
notify pgrst, 'reload schema';
