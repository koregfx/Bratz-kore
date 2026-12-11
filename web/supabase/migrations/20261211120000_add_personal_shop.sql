-- ============================================================================
-- Migración: Gestor de Colección + Modo Tienda Propia + Puntos Diarios + RFID
-- ============================================================================

alter table public.user_doll_states
  add column if not exists display_status text not null default 'displayed',
  add column if not exists shop_price integer;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_doll_states_display_status_check'
  ) then
    alter table public.user_doll_states
      add constraint user_doll_states_display_status_check
      check (display_status in ('displayed', 'stored'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_doll_states_shop_price_check'
  ) then
    alter table public.user_doll_states
      add constraint user_doll_states_shop_price_check
      check (shop_price is null or shop_price >= 0);
  end if;
end $$;

create table if not exists public.user_shop_states (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  shop_name text not null default 'Mi Tienda Propia',
  points_balance integer not null default 0 check (points_balance >= 0),
  daily_points integer not null default 100 check (daily_points >= 1),
  default_doll_price integer not null default 300 check (default_doll_price >= 0),
  last_daily_claim_date text,
  streak_days integer not null default 0 check (streak_days >= 0),
  linked_card jsonb,
  require_linked_card boolean not null default false,
  require_physical_rfid boolean not null default false,
  accept_non_ndef_tap boolean not null default true,
  sound_enabled boolean not null default true,
  transactions jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_user_shop_states_updated_at on public.user_shop_states;
create trigger trg_user_shop_states_updated_at
  before update on public.user_shop_states
  for each row execute procedure public.set_updated_at();

alter table public.user_shop_states enable row level security;

drop policy if exists "shop_states_all_own" on public.user_shop_states;
create policy "shop_states_all_own" on public.user_shop_states
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
