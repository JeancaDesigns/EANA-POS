-- ============================================================================
-- EANA Cloud: métricas de ventas del POS (2026-11-25). SOLO LECTURA.
--
-- EANA Cloud no tiene la llave maestra de este proyecto. Tiene una llave propia (variable POS_PUENTE en
-- Vercel) que solo sirve para llamar a eana_metricas(); aquí se guarda únicamente su sha256.
-- La función no escribe nada: lee payments, orders, order_items, products y cash_registers.
--
-- Poner o cambiar la llave (el valor nunca se guarda, solo su huella):
--   insert into public.eana_puente (id, huella) values (1, encode(extensions.digest('<llave>', 'sha256'), 'hex'))
--   on conflict (id) do update set huella = excluded.huella, cambiada = now();
-- Deshacer: drop function if exists public.eana_metricas(text, text, date, date); drop table if exists public.eana_puente;
-- ============================================================================

create table if not exists public.eana_puente (
  id int primary key check (id = 1),
  huella text not null,
  cambiada timestamptz not null default now()
);
alter table public.eana_puente enable row level security; -- sin políticas: nadie la lee desde la API
revoke all on public.eana_puente from anon, authenticated;

create or replace function public.eana_metricas(p_llave text, p_restaurante text, p_desde date, p_hasta date)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  r public.restaurants;
  ini timestamptz;
  fin timestamptz;
  out jsonb;
begin
  if p_llave is null or not exists (select 1 from public.eana_puente
      where huella = encode(extensions.digest(p_llave, 'sha256'), 'hex')) then
    raise exception 'Llave no válida' using errcode = '28000';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 92 then
    raise exception 'Rango de fechas no válido (máximo 93 días)' using errcode = '22023';
  end if;
  select * into r from public.restaurants where slug = p_restaurante;
  if r.id is null then raise exception 'Restaurante no encontrado' using errcode = 'P0002'; end if;
  -- Días en hora de Colombia
  ini := (p_desde::timestamp) at time zone 'America/Bogota';
  fin := ((p_hasta + 1)::timestamp) at time zone 'America/Bogota';

  with pagos as (
    select p.*, (p.created_at at time zone 'America/Bogota') local
    from public.payments p
    where p.restaurant_id = r.id and p.created_at >= ini and p.created_at < fin and not coalesce(p.voided, false)
  ),
  vendidos as (
    select coalesce(pr.name, 'Producto') nombre, sum(oi.quantity) cantidad,
      sum(oi.quantity * coalesce(oi.unit_price, pr.price, 0)) total
    from public.orders o
    join public.order_items oi on oi.order_id = o.id
    left join public.products pr on pr.id = oi.product_id
    where o.restaurant_id = r.id and o.paid_at >= ini and o.paid_at < fin
      and o.status <> 'cancelled' and coalesce(oi.status, '') <> 'cancelled'
    group by 1
  )
  select jsonb_build_object(
    'restaurante', jsonb_build_object('slug', r.slug, 'nombre', r.name),
    'desde', p_desde, 'hasta', p_hasta,
    'resumen', (select jsonb_build_object(
        'ventas', coalesce(sum(total), 0),
        'pagos', count(*),
        'ticket_promedio', coalesce(round(avg(total)), 0),
        'efectivo', coalesce(sum(cash), 0),
        'transferencia', coalesce(sum(transfer), 0),
        'propinas', coalesce(sum(coalesce(tip_cash, 0) + coalesce(tip_transfer, 0)), 0),
        'domicilios', count(*) filter (where is_delivery)) from pagos),
    'anulados', (select count(*) from public.payments p where p.restaurant_id = r.id
        and p.created_at >= ini and p.created_at < fin and coalesce(p.voided, false)),
    'por_dia', (select coalesce(jsonb_agg(d order by d.fecha), '[]') from (
        select local::date fecha, sum(total) ventas, count(*) pagos,
          sum(coalesce(tip_cash, 0) + coalesce(tip_transfer, 0)) propinas
        from pagos group by 1) d),
    'por_hora', (select coalesce(jsonb_agg(h order by h.hora), '[]') from (
        select extract(hour from local)::int hora, sum(total) ventas, count(*) pagos from pagos group by 1) h),
    'por_dia_semana', (select coalesce(jsonb_agg(s order by s.dia), '[]') from (
        select extract(isodow from local)::int dia, sum(total) ventas, count(*) pagos from pagos group by 1) s),
    'productos', (select coalesce(jsonb_agg(v order by v.total desc), '[]') from (
        select * from vendidos order by total desc limit 30) v),
    'cajas', (select coalesce(jsonb_agg(c order by c.abierta), '[]') from (
        select (opened_at at time zone 'America/Bogota')::date fecha, opened_at abierta, closed_at cerrada, status estado,
          opening_amount base, expected_amount esperado, closing_amount contado, difference_amount diferencia
        from public.cash_registers
        where restaurant_id = r.id and opened_at >= ini and opened_at < fin) c)
  ) into out;
  return out;
end;
$$;
revoke all on function public.eana_metricas(text, text, date, date) from public;
grant execute on function public.eana_metricas(text, text, date, date) to anon, authenticated;

-- Restaurantes activos (para elegir en el panel de EANA Cloud a cuáles puede mirar cada llave)
create or replace function public.eana_restaurantes(p_llave text)
returns table (slug text, nombre text) language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if p_llave is null or not exists (select 1 from public.eana_puente
      where huella = encode(extensions.digest(p_llave, 'sha256'), 'hex')) then
    raise exception 'Llave no válida' using errcode = '28000';
  end if;
  return query select r.slug, r.name from public.restaurants r where coalesce(r.active, true) order by r.name;
end;
$$;
revoke all on function public.eana_restaurantes(text) from public;
grant execute on function public.eana_restaurantes(text) to anon, authenticated;
