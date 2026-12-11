-- ============================================================================
-- Primero iniciar sesión, después elegir negocio (2026-12-11).
--
-- La página de inicio ya no lista los negocios (nadie ve los clientes de EANA): se inicia sesión con el usuario
-- o el correo y luego salen solo los negocios de esa cuenta. Un grupo (holding) sale como un solo negocio y
-- al tocarlo se eligen sus sedes. Con un solo negocio entra directo; con un solo grupo, pasa a sus sedes.
--
--   correo_para_entrar_global(usuario)  el correo de ese usuario en cualquier negocio ({correo} o {varios: true}
--                                       si hay varias cuentas con ese usuario: entonces se entra con el correo)
--   mis_entradas()                      negocios sueltos + grupos donde la cuenta puede entrar (el dev: todos)
--   mis_sedes(grupo)                    sedes de un grupo donde puede entrar, con la última usada
--
-- restaurantes_publicos() y correo_para_entrar() quedan igual (los usa la versión publicada y /<negocio>/login).
--
-- Deshacer: drop function if exists public.correo_para_entrar_global(text), public.mis_entradas(),
--   public.mis_sedes(text);
-- ============================================================================

drop function if exists public.inicio_publico();
drop function if exists public.grupo_publico(text);
drop function if exists public.correo_para_entrar_grupo(text, text);
drop function if exists public.mis_sedes(text);
drop function if exists public.mis_entradas();

create or replace function public.correo_para_entrar_global(p_usuario text)
returns jsonb language sql stable security definer set search_path = public as $$
  with c as (
    select distinct a.id, a.email::text correo
    from public.users u join auth.users a on a.id = u.auth_user_id
    where lower(u.username) = lower(trim(p_usuario)) and u.active = true)
  select case when count(*) = 0 then null
              when count(*) > 1 then jsonb_build_object('varios', true)
              else jsonb_build_object('correo', min(correo)) end
  from c
$$;

create or replace function public.mis_entradas()
returns table (tipo text, id uuid, name text, slug text, logo_url text, theme text,
               address text, roles text[], sedes bigint, marcas bigint, logos text[], ultima boolean)
language sql stable security definer set search_path = public as $$
  with mias as (
    select r.* from public.restaurants r
    where public._puede_entrar(r.id) and (coalesce(r.active, true) or public.is_dev())),
  actual as (select restaurant_id from public.restaurante_actual where auth_user_id = auth.uid())
  select * from (
    select 'restaurante'::text, m.id, m.name, m.slug, m.logo_url, m.theme, m.address,
      coalesce((select u.roles from public.users u where u.restaurant_id = m.id and u.auth_user_id = auth.uid() and u.active limit 1),
               array['dev']), 1::bigint, 1::bigint, null::text[],
      m.id in (select restaurant_id from actual)
    from mias m where m.grupo_id is null
    union all
    select 'grupo', g.id, g.nombre, g.slug, g.logo_url, g.theme, null::text, null::text[], count(m.id),
      count(distinct coalesce(nullif(trim(m.marca), ''), m.name)),
      (array_agg(distinct m.logo_url) filter (where m.logo_url is not null))[1:5],
      bool_or(m.id in (select restaurant_id from actual))
    from public.grupos g join mias m on m.grupo_id = g.id
    group by g.id
  ) t order by 3
$$;

create or replace function public.mis_sedes(p_grupo text)
returns table (id uuid, name text, slug text, marca text, logo_url text, theme text, address text, roles text[], ultima boolean)
language sql stable security definer set search_path = public as $$
  select r.id, r.name, r.slug, coalesce(nullif(trim(r.marca), ''), r.name), r.logo_url, r.theme, r.address,
    coalesce(u.roles, case when public.is_dev() then array['dev'] end),
    r.id in (select restaurant_id from public.restaurante_actual where auth_user_id = auth.uid())
  from public.restaurants r
  join public.grupos g on g.id = r.grupo_id and g.slug = p_grupo
  left join public.users u on u.restaurant_id = r.id and u.auth_user_id = auth.uid() and u.active
  where public._puede_entrar(r.id) and (coalesce(r.active, true) or public.is_dev())
  order by 4, 2
$$;

revoke all on function public.correo_para_entrar_global(text), public.mis_entradas(), public.mis_sedes(text) from public;
grant execute on function public.correo_para_entrar_global(text) to anon, authenticated;
grant execute on function public.mis_entradas(), public.mis_sedes(text) to authenticated;
