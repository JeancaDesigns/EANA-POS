-- Desempeño del menú: unidades vendidas por producto en cada una de las últimas semanas
-- (bloques de 7 días hacia atrás desde hoy, hora de Colombia). La clasificación (En fuego, Constante,
-- Tibio, Frío) se hace en el POS: src/utils/desempeno.js.
create or replace function public.menu_desempeno(p_restaurante uuid, p_semanas int default 4)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  fin timestamptz;
  ini timestamptz;
  out jsonb;
begin
  if not public._admin_en(p_restaurante) then raise exception 'Solo el administrador puede ver esto'; end if;
  p_semanas := least(greatest(coalesce(p_semanas, 4), 2), 12);
  fin := ((now() at time zone 'America/Bogota')::date + 1)::timestamp at time zone 'America/Bogota';
  ini := fin - make_interval(days => 7 * p_semanas);

  select jsonb_build_object(
    'semanas', p_semanas,
    'desde', ini, 'hasta', fin,
    'productos', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'nombre', p.name, 'precio', p.price, 'categoria', coalesce(c.name, 'Sin categoría'),
        'creado', p.created_at, 'disponible', coalesce(p.available, true)) order by c.name, p.name), '[]')
      from public.products p left join public.categories c on c.id = p.category_id
      where p.restaurant_id = p_restaurante and coalesce(p.active, true)),
    'ventas', (select coalesce(jsonb_agg(v), '[]') from (
        select oi.product_id id, floor(extract(epoch from (fin - o.paid_at)) / (7 * 86400))::int semana,
          sum(oi.quantity) unidades, sum(oi.quantity * coalesce(oi.unit_price, 0)) total, count(distinct o.id) pedidos
        from public.orders o join public.order_items oi on oi.order_id = o.id
        where o.restaurant_id = p_restaurante and o.status = 'paid' and o.paid_at >= ini and o.paid_at < fin
          and coalesce(oi.status, '') <> 'cancelled' and oi.product_id is not null
        group by 1, 2) v),
    -- Días con al menos una venta: para no castigar semanas en que el local estuvo cerrado
    'dias_abiertos', (select coalesce(jsonb_agg(d), '[]') from (
        select floor(extract(epoch from (fin - p.created_at)) / (7 * 86400))::int semana,
          count(distinct (p.created_at at time zone 'America/Bogota')::date) dias
        from public.payments p
        where p.restaurant_id = p_restaurante and p.created_at >= ini and p.created_at < fin and not coalesce(p.voided, false)
        group by 1) d)
  ) into out;
  return out;
end;
$$;

revoke all on function public.menu_desempeno(uuid, int) from public, anon;
grant execute on function public.menu_desempeno(uuid, int) to authenticated;
