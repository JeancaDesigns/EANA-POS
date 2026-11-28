-- ============================================================================
-- Origen y Fire Grill sin cocina (2026-11-28): lo enviado se cobra de una, sin que cocina lo
-- confirme (igual que Social). Es lo mismo que desmarcar "Los pedidos pasan por cocina" en Dev › Datos.
--
-- Deshacer: update public.restaurants set modules = array_append(modules, 'cocina') where slug in ('origen', 'fire');
-- ============================================================================
update public.restaurants
set modules = array_remove(modules, 'cocina')
where slug in ('origen', 'fire') and 'cocina' = any(coalesce(modules, '{}'));
