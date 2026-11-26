-- ============================================================================
-- Cobro rápido (2026-11-26). Antes, al cobrar, el POS hacía todo desde el equipo, un paso tras otro:
-- descuento, marcar las líneas listas y descontar el inventario (2 consultas por producto + 3 por
-- ingrediente: un pedido de 5 cócteles eran ~55 viajes a internet), pago, cerrar el pedido y liberar la mesa.
-- Ahora es una sola llamada que hace todo junto en el servidor (y si algo falla, no queda nada a medias).
--
-- Ambas funciones son SECURITY INVOKER: corren con los permisos (RLS) de quien cobra, igual que antes.
-- Deshacer: drop function if exists public.cobrar_pedido(jsonb, jsonb, boolean), public.marcar_listo_y_descontar(uuid, uuid);
-- ============================================================================

-- Marca como listas las líneas pendientes (de un pedido o de una línea) y descuenta del inventario los
-- ingredientes de su receta, solo de las que cambiaron en este mismo update (un doble toque no descuenta dos veces).
create or replace function public.marcar_listo_y_descontar(p_order uuid, p_item uuid default null)
returns integer language plpgsql set search_path = public as $$
declare n integer;
begin
  with cambiadas as (
    update public.order_items set status = 'done'
    where (case when p_item is not null then id = p_item else order_id = p_order end)
      and status not in ('done', 'cancelled')
    returning product_id, quantity
  ),
  receta as (
    select distinct on (r.product_id) r.product_id, r.id
    from public.recipes r where r.product_id in (select product_id from cambiadas)
    order by r.product_id, r.created_at
  ),
  consumo as (
    select ri.inventory_item_id, sum(ri.quantity * c.quantity) as cantidad
    from cambiadas c join receta r on r.product_id = c.product_id
    join public.recipe_items ri on ri.recipe_id = r.id
    group by ri.inventory_item_id
  ),
  descontado as (
    update public.inventory_items i
    set stock = greatest(0, i.stock - co.cantidad), available = greatest(0, i.stock - co.cantidad) > 0
    from consumo co where i.id = co.inventory_item_id
    returning i.id, co.cantidad
  ),
  movimientos as (
    insert into public.inventory_movements (item_id, type, quantity, reason)
    select id, 'out', cantidad, 'Descuento automático por pedido' from descontado
    returning 1
  )
  select (select count(*) from cambiadas) into n;
  return n;
end;
$$;

-- Cobro completo de un pedido en una sola llamada. p_pago = la fila de payments (con su id fijo: si se reintenta
-- no se duplica). p_descuento = { type, value } o null. p_marcar_listo = true si el local no usa cocina.
create or replace function public.cobrar_pedido(p_pago jsonb, p_descuento jsonb default null, p_marcar_listo boolean default false)
returns void language plpgsql set search_path = public as $$
declare
  v_order uuid := (p_pago->>'order_id')::uuid;
  v_table uuid := nullif(p_pago->>'table_id', '')::uuid;
begin
  if v_order is null then raise exception 'Falta el pedido'; end if;

  if p_descuento is not null then
    update public.orders set discount_type = p_descuento->>'type', discount_value = coalesce((p_descuento->>'value')::numeric, 0)
    where id = v_order;
  end if;

  if p_marcar_listo then perform public.marcar_listo_y_descontar(v_order, null); end if;

  insert into public.payments (id, restaurant_id, order_id, table_id, cash, transfer, total, tip_cash, tip_transfer, voided, is_delivery)
  values ((p_pago->>'id')::uuid, (p_pago->>'restaurant_id')::uuid, v_order, v_table,
    coalesce((p_pago->>'cash')::integer, 0), coalesce((p_pago->>'transfer')::integer, 0), coalesce((p_pago->>'total')::integer, 0),
    coalesce((p_pago->>'tip_cash')::integer, 0), coalesce((p_pago->>'tip_transfer')::integer, 0), false,
    coalesce((p_pago->>'is_delivery')::boolean, false))
  on conflict (id) do nothing;

  update public.orders set status = 'paid', paid_at = now() where id = v_order;
  if not found then raise exception 'No se pudo cerrar el pedido'; end if;

  -- La mesa de domicilio la comparten varios pedidos: solo se libera si no le queda ninguno activo
  if v_table is not null and not exists (
    select 1 from public.orders where table_id = v_table and id <> v_order
      and status in ('draft', 'confirmed', 'inDelivery', 'delivered', 'dispatched')) then
    update public.tables set status = 'free' where id = v_table;
  end if;
end;
$$;

revoke all on function public.marcar_listo_y_descontar(uuid, uuid), public.cobrar_pedido(jsonb, jsonb, boolean) from public, anon;
grant execute on function public.marcar_listo_y_descontar(uuid, uuid), public.cobrar_pedido(jsonb, jsonb, boolean) to authenticated;
