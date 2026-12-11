-- ============================================================================
-- Bratz & Monster High Archive — Esquema PostgreSQL y RLS (Supabase puro)
-- Compatible con Supabase CLI (migrations/) y ejecución directa en SQL Editor.
-- ============================================================================

-- 1. Perfil y preferencias del usuario
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  is_admin boolean not null default false,
  favorite_brand text not null default 'all',
  theme_accent text not null default 'bratz',
  default_view text not null default 'grid',
  default_sort text not null default 'title-asc',
  card_size integer not null default 235,
  default_backdrop text not null default 'white',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Estado de cada muñeca por usuario (La tengo, Wishlist, Favorita, Notas, Portada)
create table if not exists public.user_doll_states (
  user_id uuid not null references auth.users(id) on delete cascade,
  doll_id text not null,
  owned boolean not null default false,
  wish boolean not null default false,
  fav boolean not null default false,
  note text not null default '',
  custom_cover_photo_id text,
  updated_at timestamptz not null default now(),
  primary key (user_id, doll_id)
);

create index if not exists idx_user_doll_states_user
  on public.user_doll_states (user_id);

-- 3. Objetivos de colección personalizados por usuario
create table if not exists public.user_goals (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name text not null,
  type text not null default 'all',
  brand text,
  characters jsonb not null default '[]'::jsonb,
  lines jsonb not null default '[]'::jsonb,
  doll_ids jsonb not null default '[]'::jsonb,
  is_active boolean not null default false,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_user_goals_user
  on public.user_goals (user_id, sort_order);

-- 4. Muñecas personalizadas añadidas por el usuario
create table if not exists public.user_custom_dolls (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  brand text,
  character text not null default 'Otros',
  line text not null default 'Mi Colección',
  type text not null default 'Mi Muñeca',
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_user_custom_dolls_user
  on public.user_custom_dolls (user_id);

-- 5. Metadatos de fotos personales subidas a Supabase Storage
create table if not exists public.user_photos (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  doll_id text not null,
  name text not null,
  caption text not null default '',
  storage_path text not null,
  width integer not null default 0,
  height integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_user_photos_user_doll
  on public.user_photos (user_id, doll_id);

-- 6. Curaciones globales del administrador (ediciones, agrupaciones, variantes, fotos extra)
create table if not exists public.catalog_overrides (
  doll_id text primary key,
  title text,
  brand text,
  character text,
  line text,
  type text,
  year integer,
  generation text,
  source text,
  badges jsonb,
  hidden boolean not null default false,
  merged_into_id text,
  merge_mode text,
  variant_label text,
  cover_override text,
  extra_images jsonb not null default '[]'::jsonb,
  hidden_image_srcs jsonb not null default '[]'::jsonb,
  custom_variants jsonb not null default '[]'::jsonb,
  admin_notes text not null default '',
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_catalog_overrides_merged_into
  on public.catalog_overrides (merged_into_id);

-- ============================================================================
-- Funciones y triggers
-- ============================================================================

-- Actualización automática de updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute procedure public.set_updated_at();

drop trigger if exists trg_user_doll_states_updated_at on public.user_doll_states;
create trigger trg_user_doll_states_updated_at
  before update on public.user_doll_states
  for each row execute procedure public.set_updated_at();

drop trigger if exists trg_user_goals_updated_at on public.user_goals;
create trigger trg_user_goals_updated_at
  before update on public.user_goals
  for each row execute procedure public.set_updated_at();

drop trigger if exists trg_catalog_overrides_updated_at on public.catalog_overrides;
create trigger trg_catalog_overrides_updated_at
  before update on public.catalog_overrides
  for each row execute procedure public.set_updated_at();

-- Crear perfil automáticamente al registrarse un usuario en auth.users
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
      split_part(coalesce(new.email, ''), '@', 1)
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Comprobar si el usuario actual es administrador (sin aceptar UUIDs externos)
create or replace function public.is_current_user_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.is_admin from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

revoke all on function public.is_current_user_admin() from public;
grant execute on function public.is_current_user_admin() to authenticated;

-- ============================================================================
-- Row Level Security (RLS): aislamiento estricto por usuario y rol admin
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.user_doll_states enable row level security;
alter table public.user_goals enable row level security;
alter table public.user_custom_dolls enable row level security;
alter table public.user_photos enable row level security;
alter table public.catalog_overrides enable row level security;

-- Policies: profiles (sin auto-promoción a is_admin)
drop policy if exists "profiles_owner_all" on public.profiles;
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check (auth.uid() = id and is_admin = false);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and is_admin = public.is_current_user_admin()
  );

-- Policies: user_doll_states
drop policy if exists "doll_states_all_own" on public.user_doll_states;
create policy "doll_states_all_own" on public.user_doll_states
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Policies: user_goals
drop policy if exists "goals_all_own" on public.user_goals;
create policy "goals_all_own" on public.user_goals
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Policies: user_custom_dolls
drop policy if exists "custom_dolls_all_own" on public.user_custom_dolls;
create policy "custom_dolls_all_own" on public.user_custom_dolls
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Policies: user_photos
drop policy if exists "photos_all_own" on public.user_photos;
create policy "photos_all_own" on public.user_photos
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Policies: catalog_overrides (lectura pública, escritura separada solo para admins)
drop policy if exists "catalog_overrides_public_read" on public.catalog_overrides;
create policy "catalog_overrides_public_read" on public.catalog_overrides
  for select to anon, authenticated
  using (true);

drop policy if exists "catalog_overrides_admin_write" on public.catalog_overrides;
drop policy if exists "catalog_overrides_admin_insert" on public.catalog_overrides;
create policy "catalog_overrides_admin_insert" on public.catalog_overrides
  for insert to authenticated
  with check (public.is_current_user_admin());

drop policy if exists "catalog_overrides_admin_update" on public.catalog_overrides;
create policy "catalog_overrides_admin_update" on public.catalog_overrides
  for update to authenticated
  using (public.is_current_user_admin())
  with check (public.is_current_user_admin());

drop policy if exists "catalog_overrides_admin_delete" on public.catalog_overrides;
create policy "catalog_overrides_admin_delete" on public.catalog_overrides
  for delete to authenticated
  using (public.is_current_user_admin());

-- ============================================================================
-- Storage bucket privado para fotos personales (1 GB gratis en Supabase Cloud)
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'user-doll-photos',
  'user-doll-photos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "user_doll_photos_select_own" on storage.objects;
create policy "user_doll_photos_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'user-doll-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "user_doll_photos_insert_own" on storage.objects;
create policy "user_doll_photos_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'user-doll-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "user_doll_photos_update_own" on storage.objects;
create policy "user_doll_photos_update_own" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'user-doll-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'user-doll-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "user_doll_photos_delete_own" on storage.objects;
create policy "user_doll_photos_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'user-doll-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
