-- PRUEBA de 20261128000200_origen_fire_sin_cocina.sql (la corre "Probar SQL"; se deshace sola).
begin;
do $$ declare antes text; begin select string_agg(slug || ': ' || coalesce(array_to_string(modules, ','), '(nulo)'), ' | ' order by slug) into antes from public.restaurants where slug in ('origen','fire','social'); create temp table _a as select antes as t;
end $$;
-- ============================================================================
-- Origen y Fire Grill sin cocina (2026-11-28): lo enviado se cobra de una, sin que cocina lo
-- confirme (igual que Social). Es lo mismo que desmarcar "Los pedidos pasan por cocina" en Dev › Datos.
--
-- Deshacer: update public.restaurants set modules = array_append(modules, 'cocina') where slug in ('origen', 'fire');
-- ============================================================================
update public.restaurants
set modules = array_remove(modules, 'cocina')
where slug in ('origen', 'fire') and 'cocina' = any(coalesce(modules, '{}'));
do $$ begin raise exception 'RESULTADOS antes: % || despues: %', (select t from _a), (select string_agg(slug || ': ' || coalesce(array_to_string(modules, ','), '(nulo)'), ' | ' order by slug) from public.restaurants where slug in ('origen','fire','social')); end $$;
