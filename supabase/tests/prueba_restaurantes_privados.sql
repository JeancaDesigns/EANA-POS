-- PRUEBA de 20261126000200_restaurantes_privados.sql (la corre "Probar SQL"; se deshace sola).
begin;
-- ============================================================================
-- Restaurantes privados entre sí (2026-11-26). Punto 3 de docs/seguridad-2026-11-25.md.
--
-- Antes: la política "public can view restaurants" (using true, para todos los roles) dejaba que
-- CUALQUIER usuario con sesión (de cualquier restaurante, o de EANA Cuentas) leyera toda la tabla:
-- correo de reportes, ubicación y reglas de asistencia, configuración de caja…
-- Ahora:
--   • sin sesión (anon): igual que antes, solo las columnas públicas (grant por columnas de 20261125000500);
--   • con sesión: el dev ve todos; los demás, solo los restaurantes donde tienen membresía activa;
--   • las páginas públicas (/pedir, inicio de sesión, selector) usan restaurante_publico() y
--     restaurantes_publicos(), que dan solo lo público aunque haya sesión de otro restaurante.
--
-- Deshacer: drop policy restaurants_anon / restaurants_ver on public.restaurants;
--           create policy "public can view restaurants" on public.restaurants for select using (true);
-- ============================================================================
drop policy if exists "public can view restaurants" on public.restaurants;
drop policy if exists restaurants_anon on public.restaurants;
drop policy if exists restaurants_ver on public.restaurants;

create policy restaurants_anon on public.restaurants for select to anon using (true);
create policy restaurants_ver on public.restaurants for select to authenticated
  using ((select public.is_dev()) or id in (
    select u.restaurant_id from public.users u
    where u.auth_user_id = (select auth.uid()) and u.active = true));

-- Datos públicos de un restaurante (carta web, pantalla de inicio de sesión)
create or replace function public.restaurante_publico(p_slug text)
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object('id', r.id, 'name', r.name, 'slug', r.slug, 'logo_url', r.logo_url, 'theme', r.theme,
    'currency', r.currency, 'opening_time', r.opening_time, 'closing_time', r.closing_time,
    'delivery_fee', r.delivery_fee, 'nequi_number', r.nequi_number, 'bre_b_key', r.bre_b_key,
    'whatsapp', r.whatsapp, 'address', r.address, 'instagram', r.instagram, 'active', r.active)
  from public.restaurants r where r.slug = p_slug
$$;

-- Lista para el selector de la página de inicio
create or replace function public.restaurantes_publicos()
returns table (id uuid, name text, slug text)
language sql stable security definer
set search_path = public
as $$ select r.id, r.name, r.slug from public.restaurants r order by r.name $$;

revoke all on function public.restaurante_publico(text), public.restaurantes_publicos() from public;
grant execute on function public.restaurante_publico(text), public.restaurantes_publicos() to anon, authenticated;

do $$
declare n int; r text := ''; j jsonb;
begin
  -- anon
  execute 'set local role anon';
  select count(*) into n from restaurants; r := r || ' ANON ve=' || n;
  begin perform reporte_correo from restaurants limit 1; r := r || ' correo=SI';
  exception when others then r := r || ' correo=NO'; end;
  j := public.restaurante_publico('benditas-papas'); r := r || ' publico=' || coalesce(j ->> 'name', 'null') || ' tieneCorreo=' || (j ? 'reporte_correo');
  select count(*) into n from public.restaurantes_publicos(); r := r || ' selector=' || n;
  execute 'reset role';
  execute 'set local role authenticated';
  -- mesera de Social
  perform set_config('request.jwt.claims', json_build_object('sub', '8f4f69da-bd6f-4903-8a2b-1cced5e46445', 'role', 'authenticated')::text, true);
  select count(*) into n from restaurants; r := r || ' || MESERA ve=' || n;
  select count(*) into n from restaurants where slug = 'benditas-papas'; r := r || ' benditas=' || n;
  select count(*) into n from restaurants where slug = 'social' and reporte_correo is not distinct from reporte_correo; r := r || ' social(todas las columnas)=' || n;
  j := public.restaurante_publico('benditas-papas'); r := r || ' publicoBenditas=' || coalesce(j ->> 'name', 'null');
  select count(*) into n from public.restaurantes_publicos(); r := r || ' selector=' || n;
  -- Juanse admin
  perform set_config('request.jwt.claims', json_build_object('sub', '8ae1c4e6-3409-46ad-90a4-19869080f050', 'role', 'authenticated')::text, true);
  select count(*) into n from restaurants; r := r || ' || ADMIN_SOCIAL ve=' || n;
  -- dev
  perform set_config('request.jwt.claims', json_build_object('sub', 'd2834fcc-95d8-49a5-8fca-fd39ce17634d', 'role', 'authenticated')::text, true);
  select count(*) into n from restaurants; r := r || ' || DEV ve=' || n;
  -- alguien sin perfil en el POS (p. ej. solo de Cuentas)
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated')::text, true);
  select count(*) into n from restaurants; r := r || ' || SIN_PERFIL ve=' || n;
  raise exception 'RESULTADOS (todo se deshace): %', r;
end $$;
