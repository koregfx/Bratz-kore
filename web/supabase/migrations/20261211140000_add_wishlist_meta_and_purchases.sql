-- ============================================================================
-- Migración: Wishlist Visual (prioridad, precio objetivo, enlace) + Compras por mes
-- ============================================================================

-- 1. Presupuesto mensual en el perfil del usuario
alter table public.profiles
  add column if not exists monthly_budget numeric(10, 2);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_monthly_budget_check'
  ) then
    alter table public.profiles
      add constraint profiles_monthly_budget_check
      check (monthly_budget is null or monthly_budget >= 0);
  end if;
end $$;

-- 2. Metadatos de Wishlist en user_doll_states
alter table public.user_doll_states
  add column if not exists wish_priority text not null default 'medium',
  add column if not exists wish_target_price numeric(10, 2),
  add column if not exists wish_link text not null default '',
  add column if not exists wish_added_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_doll_states_wish_priority_check'
  ) then
    alter table public.user_doll_states
      add constraint user_doll_states_wish_priority_check
      check (wish_priority in ('grail', 'high', 'medium', 'low'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_doll_states_wish_target_price_check'
  ) then
    alter table public.user_doll_states
      add constraint user_doll_states_wish_target_price_check
      check (wish_target_price is null or wish_target_price >= 0);
  end if;
end $$;

-- 3. Registro histórico de compras mensuales reales
create table if not exists public.user_purchases (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  doll_id text,
  title text not null,
  brand text,
  character text,
  line text,
  cover text,
  price numeric(10, 2) not null default 0 check (price >= 0),
  currency text not null default 'EUR',
  purchase_date text not null,
  store text not null default '',
  condition text not null default 'complete',
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_user_purchases_user_date
  on public.user_purchases (user_id, purchase_date desc);

drop trigger if exists trg_user_purchases_updated_at on public.user_purchases;
create trigger trg_user_purchases_updated_at
  before update on public.user_purchases
  for each row execute procedure public.set_updated_at();

alter table public.user_purchases enable row level security;

drop policy if exists "purchases_all_own" on public.user_purchases;
create policy "purchases_all_own" on public.user_purchases
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
