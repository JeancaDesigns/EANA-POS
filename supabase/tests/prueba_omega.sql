-- PRUEBA de 20261203000200_omega.sql (la corre "Probar SQL"; se deshace sola).
begin;
-- ============================================================================
-- Local OMEGA (2026-12-03): servicio técnico de prueba para ir viendo el Taller.
-- Solo módulos Taller, Caja y Admin (como deja la casilla «Servicio técnico» de Dev › Datos).
-- Sin usuarios: el dev entra desde /omega; la cuenta del dueño se crea luego en Admin › Usuarios.
--
-- Deshacer (si no tiene órdenes): select public.delete_restaurant_cascade(id) from public.restaurants where slug = 'omega';
-- ============================================================================
insert into public.restaurants (name, slug, modules, justificar_descuadre)
select 'OMEGA', 'omega', array['taller', 'caja', 'admin'], false
where not exists (select 1 from public.restaurants where slug = 'omega');
do $$ declare r record; begin
  select name, slug, modules, active, theme into r from public.restaurants where slug = 'omega';
  raise exception 'RESULTADOS omega: % | % | modulos % | activo % | tema % | publico %', r.name, r.slug, r.modules, r.active, r.theme,
    (public.restaurante_publico('omega')->>'name');
end $$;
