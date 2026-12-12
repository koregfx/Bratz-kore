-- ============================================================================
-- Migración: Registro explícito de compras y devoluciones al almacén (rotación)
-- Solo se actualiza mediante acciones explícitas de Tienda (compra / devolución),
-- nunca por cambios silenciosos en el estado Expuesta/Guardada.
-- ============================================================================

alter table public.user_doll_states
  add column if not exists last_shop_purchased_at timestamptz,
  add column if not exists last_shop_returned_at timestamptz,
  add column if not exists shop_purchase_count integer not null default 0,
  add column if not exists shop_return_count integer not null default 0;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_doll_states_shop_purchase_count_check'
  ) then
    alter table public.user_doll_states
      add constraint user_doll_states_shop_purchase_count_check
      check (shop_purchase_count >= 0);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_doll_states_shop_return_count_check'
  ) then
    alter table public.user_doll_states
      add constraint user_doll_states_shop_return_count_check
      check (shop_return_count >= 0);
  end if;
end $$;

alter table public.user_shop_states
  add column if not exists rotation_log jsonb not null default '[]'::jsonb;

notify pgrst, 'reload schema';
