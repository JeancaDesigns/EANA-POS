-- ============================================================================
-- Entrar por el grupo (holding) (2026-12-11).
--
-- La página de inicio ya no lista cada sede de un grupo: sale una sola tarjeta con el grupo (p. ej.
-- "G3 Holding"). Al entrar ahí (/g/<grupo>) se inicia sesión una vez y se eligen las sedes del grupo
-- donde la persona trabaja; si solo tiene una, entra directo.
--
--   inicio_publico()                  restaurantes sueltos + grupos, para la página de inicio
--   grupo_publico(slug)               nombre, logo y color del grupo (pantalla de inicio de sesión)
--   correo_para_entrar_grupo(g, u)    como correo_para_entrar, pero vale cualquier sede del grupo
--   mis_sedes(g)                      sedes del grupo con membresía activa (el dev ve todas)
--
-- restaurantes_publicos() queda igual (la versión publicada de la app aún la usa).
--
-- Deshacer: drop function if exists public.inicio_publico(), public.grupo_publico(text),
--   public.correo_para_entrar_grupo(text, text), public.mis_sedes(text);
-- ============================================================================

create or replace function public.inicio_publico()
returns table (tipo text, id uuid, name text, slug text, logo_url text, theme text, sedes bigint)
language sql stable security definer set search_path = public as $$
  select * from (
    select 'restaurante'::text, r.id, r.name, r.slug, r.logo_url, r.theme, null::bigint
    from public.restaurants r where r.grupo_id is null
    union all
    select 'grupo', g.id, g.nombre, g.slug, g.logo_url, g.theme, count(r.id)
    from public.grupos g join public.restaurants r on r.grupo_id = g.id and r.active
    group by g.id
  ) t order by 3
$$;

create or replace function public.grupo_publico(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', g.id, 'nombre', g.nombre, 'slug', g.slug, 'logo_url', g.logo_url, 'theme', g.theme)
  from public.grupos g where g.slug = p_slug
$$;

create or replace function public.correo_para_entrar_grupo(p_grupo text, p_usuario text)
returns text language sql stable security definer set search_path = public as $$
  select a.email::text
  from public.users u
  join auth.users a on a.id = u.auth_user_id
  where lower(u.username) = lower(trim(p_usuario)) and u.active = true
    and exists (
      select 1 from public.users m
      join public.restaurants r on r.id = m.restaurant_id
      join public.grupos g on g.id = r.grupo_id
      where m.auth_user_id = u.auth_user_id and m.active = true and g.slug = p_grupo)
  limit 1
$$;

create or replace function public.mis_sedes(p_grupo text)
returns table (id uuid, name text, slug text, marca text, logo_url text, theme text, address text, roles text[])
language sql stable security definer set search_path = public as $$
  select r.id, r.name, r.slug, coalesce(nullif(trim(r.marca), ''), r.name), r.logo_url, r.theme, r.address,
    coalesce(u.roles, case when public.is_dev() then array['dev'] end)
  from public.restaurants r
  join public.grupos g on g.id = r.grupo_id and g.slug = p_grupo
  left join public.users u on u.restaurant_id = r.id and u.auth_user_id = auth.uid() and u.active
  where r.active and (u.id is not null or public.is_dev())
  order by 4, 2
$$;

revoke all on function public.inicio_publico(), public.grupo_publico(text),
  public.correo_para_entrar_grupo(text, text), public.mis_sedes(text) from public;
grant execute on function public.inicio_publico(), public.grupo_publico(text),
  public.correo_para_entrar_grupo(text, text) to anon, authenticated;
grant execute on function public.mis_sedes(text) to authenticated;
