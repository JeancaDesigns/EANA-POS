-- ============================================================================
-- Grupos (holdings) de restaurantes (2026-12-10).
--
-- Un grupo reúne varias sedes (cada sede sigue siendo un restaurante, con su caja, carta, mesas y usuarios).
-- restaurants.marca agrupa las sedes de una misma marca dentro del grupo (p. ej. G3: Amasa Cabecera,
-- Amasa Cañaveral y Amasa Sotomayor son la marca "Amasa"). Vacío = el nombre del restaurante.
--
-- grupo_resumen(): el panel del holding. Junta ventas, pagos, ticket promedio, cajas y productos de las
-- sedes del grupo en un rango de días (hora de Colombia), SOLO de las sedes donde la persona es admin
-- (o dev). Mismo cálculo que eana_metricas. Solo lectura.
--
-- Deshacer: drop function if exists public.grupo_resumen(uuid, date, date), public.mis_grupos();
--   alter table public.restaurants drop column if exists grupo_id, drop column if exists marca;
--   drop table if exists public.grupos;
-- ============================================================================

create table if not exists public.grupos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre)) >= 2),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  logo_url text,
  theme text check (theme is null or theme ~ '^#[0-9A-Fa-f]{6}$'),
  creado timestamptz not null default now()
);
alter table public.grupos enable row level security;
revoke all on public.grupos from anon, authenticated;
-- Se lee con mis_grupos() / grupo_resumen(); el dev lo administra
drop policy if exists grupos_dev on public.grupos;
create policy grupos_dev on public.grupos for all to authenticated
  using ((select public.is_dev())) with check ((select public.is_dev()));
grant select, insert, update, delete on public.grupos to authenticated;

alter table public.restaurants add column if not exists grupo_id uuid references public.grupos (id) on delete set null;
alter table public.restaurants add column if not exists marca text;
create index if not exists restaurants_grupo on public.restaurants (grupo_id);

-- ¿Es admin (o dev) en ese restaurante?
create or replace function public._admin_en(p_restaurante uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_dev() or exists (
    select 1 from public.users u
    where u.auth_user_id = auth.uid() and u.restaurant_id = p_restaurante and u.active and 'admin' = any(u.roles))
$$;
revoke all on function public._admin_en(uuid) from public, anon, authenticated;

-- Grupos donde la persona administra al menos una sede
create or replace function public.mis_grupos()
returns table (id uuid, nombre text, slug text, logo_url text, theme text, sedes bigint)
language sql stable security definer set search_path = public as $$
  select g.id, g.nombre, g.slug, g.logo_url, g.theme, count(r.id)
  from public.grupos g join public.restaurants r on r.grupo_id = g.id
  where public._admin_en(r.id)
  group by g.id order by g.nombre
$$;

create or replace function public.grupo_resumen(p_grupo uuid, p_desde date, p_hasta date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  g public.grupos;
  ini timestamptz;
  fin timestamptz;
  ids uuid[];
  out jsonb;
begin
  select * into g from public.grupos where id = p_grupo;
  if g.id is null then raise exception 'Grupo no encontrado'; end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 92 then
    raise exception 'Rango de fechas no válido (máximo 93 días)';
  end if;
  ids := array(select r.id from public.restaurants r where r.grupo_id = g.id and public._admin_en(r.id));
  if cardinality(ids) = 0 then raise exception 'No administra ninguna sede de este grupo'; end if;
  ini := (p_desde::timestamp) at time zone 'America/Bogota';
  fin := ((p_hasta + 1)::timestamp) at time zone 'America/Bogota';

  with pagos as (
    select p.restaurant_id, p.total, p.cash, p.transfer, p.is_delivery,
      coalesce(p.tip_cash, 0) + coalesce(p.tip_transfer, 0) propina, (p.created_at at time zone 'America/Bogota') local
    from public.payments p
    where p.restaurant_id = any(ids) and p.created_at >= ini and p.created_at < fin
      and not coalesce(p.voided, false) and not coalesce(p.abono, false)
  ),
  vendidos as (
    select o.restaurant_id, coalesce(pr.name, 'Producto') nombre, sum(oi.quantity) cantidad,
      sum(oi.quantity * coalesce(oi.unit_price, pr.price, 0)) total
    from public.orders o
    join public.order_items oi on oi.order_id = o.id
    left join public.products pr on pr.id = oi.product_id
    where o.restaurant_id = any(ids) and o.paid_at >= ini and o.paid_at < fin
      and o.status <> 'cancelled' and coalesce(oi.status, '') <> 'cancelled'
    group by 1, 2
  )
  select jsonb_build_object(
    'grupo', jsonb_build_object('id', g.id, 'nombre', g.nombre, 'logo_url', g.logo_url, 'theme', g.theme),
    'desde', p_desde, 'hasta', p_hasta,
    'sedes', (select coalesce(jsonb_agg(s order by s.ventas desc, s.nombre), '[]') from (
        select r.id, r.slug, r.name nombre, coalesce(nullif(trim(r.marca), ''), r.name) marca, r.theme, r.logo_url, r.address direccion,
          coalesce(sum(p.total), 0) ventas, count(p.*) pagos, coalesce(round(avg(p.total)), 0) ticket,
          coalesce(sum(p.cash), 0) efectivo, coalesce(sum(p.transfer), 0) transferencia,
          coalesce(sum(p.propina), 0) propinas, count(p.*) filter (where p.is_delivery) domicilios,
          exists (select 1 from public.cash_registers c where c.restaurant_id = r.id and c.status = 'open') caja_abierta,
          (select coalesce(sum(c.difference_amount), 0) from public.cash_registers c
            where c.restaurant_id = r.id and c.status = 'closed' and c.closed_at >= ini and c.closed_at < fin) descuadre,
          (select count(*) from public.orders o where o.restaurant_id = r.id
            and o.status in ('draft', 'confirmed', 'inDelivery', 'delivered', 'dispatched')) activos
        from public.restaurants r left join pagos p on p.restaurant_id = r.id
        where r.id = any(ids) group by r.id) s),
    'por_dia', (select coalesce(jsonb_agg(d order by d.fecha, d.restaurant_id), '[]') from (
        select local::date fecha, restaurant_id, sum(total) ventas from pagos group by 1, 2) d),
    'por_hora', (select coalesce(jsonb_agg(h order by h.hora), '[]') from (
        select extract(hour from local)::int hora, sum(total) ventas, count(*) pagos from pagos group by 1) h),
    'productos', (select coalesce(jsonb_agg(v order by v.total desc), '[]') from (
        select coalesce(nullif(trim(r.marca), ''), r.name) marca, v.nombre,
          sum(v.cantidad) cantidad, sum(v.total) total
        from vendidos v join public.restaurants r on r.id = v.restaurant_id
        group by 1, 2 order by 4 desc limit 20) v)
  ) into out;
  return out;
end;
$$;

revoke all on function public.mis_grupos(), public.grupo_resumen(uuid, date, date) from public, anon;
grant execute on function public.mis_grupos(), public.grupo_resumen(uuid, date, date) to authenticated;

-- Las sedes de un grupo no salen en la lista pública del inicio: entran por su enlace (/<sede>/login)
create or replace function public.restaurantes_publicos()
returns table (id uuid, name text, slug text)
language sql stable security definer set search_path = public as $$
  select r.id, r.name, r.slug from public.restaurants r where r.grupo_id is null order by r.name
$$;
