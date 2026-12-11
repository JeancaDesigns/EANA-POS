-- ============================================================================
-- Fondo del logo de cada negocio (2026-12-11).
--
-- Cada logo se muestra en un cuadro redondeado. logo_fondo dice qué va detrás:
--   null       placa blanca (como antes)
--   'propio'   el logo ya trae su fondo (un cuadro lleno): se recorta redondeado, sin placa
--   '#rrggbb'  placa de ese color (p. ej. crema para un logo transparente claro, oscura para uno con blanco)
-- Lo usan todas las pantallas: carrusel, barra lateral, panel del holding, animación de entrada,
-- inicio de sesión y carta pública.
--
-- Deshacer: alter table public.restaurants drop column logo_fondo; alter table public.grupos drop column logo_fondo;
--   (y volver a correr las definiciones anteriores de las funciones de abajo)
-- ============================================================================

alter table public.restaurants add column if not exists logo_fondo text
  check (logo_fondo is null or logo_fondo = 'propio' or logo_fondo ~ '^#[0-9A-Fa-f]{6}$');
alter table public.grupos add column if not exists logo_fondo text
  check (logo_fondo is null or logo_fondo = 'propio' or logo_fondo ~ '^#[0-9A-Fa-f]{6}$');
-- Los que no tienen sesión (inicio de sesión, carta) leen la tabla por columnas
grant select (logo_fondo) on public.restaurants to anon;

-- restaurante_publico y grupo_resumen: lo mismo de antes + logo_fondo
do $$ begin
  execute replace(pg_get_functiondef('public.restaurante_publico(text)'::regprocedure),
    '''logo_url'', r.logo_url,', '''logo_url'', r.logo_url, ''logo_fondo'', r.logo_fondo,');
  execute replace(replace(pg_get_functiondef('public.grupo_resumen(uuid,date,date)'::regprocedure),
    '''logo_url'', g.logo_url,', '''logo_url'', g.logo_url, ''logo_fondo'', g.logo_fondo,'),
    'r.theme, r.logo_url, r.address direccion', 'r.theme, r.logo_url, r.logo_fondo, r.address direccion');
end $$;

-- Carrusel: logo_fondo de cada negocio, y los logos chiquitos del grupo con su fondo
drop function if exists public.mis_entradas();
create or replace function public.mis_entradas()
returns table (tipo text, id uuid, name text, slug text, logo_url text, logo_fondo text, theme text,
               address text, roles text[], sedes bigint, marcas bigint, logos jsonb, ultima boolean)
language sql stable security definer set search_path = public as $$
  with mias as (
    select r.* from public.restaurants r
    where public._puede_entrar(r.id) and (coalesce(r.active, true) or public.is_dev())),
  actual as (select restaurant_id from public.restaurante_actual where auth_user_id = auth.uid())
  select * from (
    select 'restaurante'::text, m.id, m.name, m.slug, m.logo_url, m.logo_fondo, m.theme, m.address,
      coalesce((select u.roles from public.users u where u.restaurant_id = m.id and u.auth_user_id = auth.uid() and u.active limit 1),
               array['dev']), 1::bigint, 1::bigint, null::jsonb,
      m.id in (select restaurant_id from actual)
    from mias m where m.grupo_id is null
    union all
    select 'grupo', g.id, g.nombre, g.slug, g.logo_url, g.logo_fondo, g.theme, null::text, null::text[], count(m.id),
      count(distinct coalesce(nullif(trim(m.marca), ''), m.name)),
      (select jsonb_agg(l) from (
         select distinct on (m2.logo_url) m2.logo_url url, m2.logo_fondo fondo
         from mias m2 where m2.grupo_id = g.id and m2.logo_url is not null
         order by m2.logo_url limit 5) l),
      bool_or(m.id in (select restaurant_id from actual))
    from public.grupos g join mias m on m.grupo_id = g.id
    group by g.id
  ) t order by 3
$$;

drop function if exists public.mis_sedes(text);
create or replace function public.mis_sedes(p_grupo text)
returns table (id uuid, name text, slug text, marca text, logo_url text, logo_fondo text, theme text, address text,
               roles text[], ultima boolean)
language sql stable security definer set search_path = public as $$
  select r.id, r.name, r.slug, coalesce(nullif(trim(r.marca), ''), r.name), r.logo_url, r.logo_fondo, r.theme, r.address,
    coalesce(u.roles, case when public.is_dev() then array['dev'] end),
    r.id in (select restaurant_id from public.restaurante_actual where auth_user_id = auth.uid())
  from public.restaurants r
  join public.grupos g on g.id = r.grupo_id and g.slug = p_grupo
  left join public.users u on u.restaurant_id = r.id and u.auth_user_id = auth.uid() and u.active
  where public._puede_entrar(r.id) and (coalesce(r.active, true) or public.is_dev())
  order by 4, 2
$$;

revoke all on function public.mis_entradas(), public.mis_sedes(text) from public;
grant execute on function public.mis_entradas(), public.mis_sedes(text) to authenticated;

-- G3 (elegido el 2026-12-11): fondo propio salvo De Mil Amores (placa crema) y Zekkei (placa oscura)
update public.grupos set logo_fondo = 'propio' where slug = 'g3';
update public.restaurants set logo_fondo = 'propio' where slug in ('amasa-cabecera', 'amasa-canaveral', 'amasa-sotomayor', 'cortes', 'mia-nonna');
update public.restaurants set logo_fondo = '#F6EFE6' where slug = 'de-mil-amores';
update public.restaurants set logo_fondo = '#1C1F27' where slug = 'zekkei';
