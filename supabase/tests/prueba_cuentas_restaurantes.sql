-- PRUEBA de 20261126000600 (Probar SQL; se deshace sola).
begin;
-- ============================================================================
-- EANA Cuentas: los administradores de Cuentas ven todos los restaurantes del POS (2026-11-26).
-- Antes cada admin solo tenía Social y Benditas Papas (accesos iniciales de 20261125000100), así que
-- Origen y Fire Grill no le salían. Ahora:
--   1. Los admin de Cuentas reciben acceso a todos los restaurantes que ya existen.
--   2. Cada restaurante nuevo del POS se les da solo (trigger), sin tocar migraciones.
-- Las demás personas (jefe, contadora) siguen viendo solo lo que el admin les asigne.
--
-- Deshacer: drop trigger restaurants_cuentas_admin on public.restaurants;
--           drop function public.contable_restaurante_nuevo();
-- ============================================================================
insert into public.contable_accesos (perfil_id, restaurant_id)
select p.id, r.id from public.contable_perfiles p cross join public.restaurants r
where p.rol = 'admin' and p.activo
on conflict do nothing;

create or replace function public.contable_restaurante_nuevo()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.contable_accesos (perfil_id, restaurant_id)
  select p.id, new.id from public.contable_perfiles p where p.rol = 'admin' and p.activo
  on conflict do nothing;
  return new;
end;
$$;
revoke execute on function public.contable_restaurante_nuevo() from public, anon, authenticated;

drop trigger if exists restaurants_cuentas_admin on public.restaurants;
create trigger restaurants_cuentas_admin after insert on public.restaurants
  for each row execute function public.contable_restaurante_nuevo();

insert into public.restaurants (name, slug) values ('Prueba trigger', 'prueba-trigger-cuentas');
do $$
declare r text;
begin
  select string_agg(p.nombre || ' (' || p.rol || ', activo=' || p.activo || '): ' ||
    coalesce((select string_agg(x.slug, ',' order by x.slug) from contable_accesos a join restaurants x on x.id = a.restaurant_id where a.perfil_id = p.id), '-'), ' || ')
  into r from contable_perfiles p;
  raise exception 'RESULTADOS (todo se deshace): %', r;
end $$;
