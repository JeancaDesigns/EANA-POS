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
