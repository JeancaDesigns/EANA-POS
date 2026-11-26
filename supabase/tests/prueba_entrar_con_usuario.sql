-- PRUEBA de 20261126000500_entrar_con_usuario.sql (Probar SQL; se deshace sola).
begin;
-- ============================================================================
-- Iniciar sesión con el usuario (2026-11-26): en vez del correo, el personal escribe su usuario
-- (users.username, el que se pone en Admin › Usuarios). Supabase Auth necesita el correo, así que la
-- pantalla de inicio de sesión lo pide a esta función y entra con él.
-- Solo responde si ese usuario trabaja (membresía activa) en el restaurante del enlace: no sirve para
-- averiguar correos de otros restaurantes. Escribir el correo completo sigue funcionando igual.
--
-- Deshacer: drop function public.correo_para_entrar(text, text);
-- ============================================================================
create or replace function public.correo_para_entrar(p_slug text, p_usuario text)
returns text
language sql stable security definer
set search_path = public
as $$
  select a.email::text
  from public.users u
  join auth.users a on a.id = u.auth_user_id
  where lower(u.username) = lower(trim(p_usuario)) and u.active = true
    and exists (
      select 1 from public.users m join public.restaurants r on r.id = m.restaurant_id
      where m.auth_user_id = u.auth_user_id and m.active = true and r.slug = p_slug)
  limit 1
$$;
revoke all on function public.correo_para_entrar(text, text) from public;
grant execute on function public.correo_para_entrar(text, text) to anon, authenticated;

do $$
declare r text := ''; u record; lista jsonb;
begin
  select jsonb_agg(jsonb_build_object('username', x.username, 'slug', rs.slug)) into lista
  from public.users x join public.restaurants rs on rs.id = x.restaurant_id where x.username is not null;
  execute 'set local role anon';
  for u in select e ->> 'username' as username, e ->> 'slug' as slug from jsonb_array_elements(lista) e loop
    r := r || ' || ' || u.username || '@' || u.slug || ' → propio=' || (public.correo_para_entrar(u.slug, upper(u.username)) is not null)
      || ' otro=' || (public.correo_para_entrar(case when u.slug = 'social' then 'benditas-papas' else 'social' end, u.username) is not null);
  end loop;
  r := r || ' || inexistente=' || coalesce(public.correo_para_entrar('social', 'nadie-xyz'), 'null');
  raise exception 'RESULTADOS (todo se deshace): %', r;
end $$;
