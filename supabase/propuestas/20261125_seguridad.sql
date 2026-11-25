-- ============================================================================
-- PROPUESTA de seguridad (revisión del 2026-11-25). NO está aplicada: aplícala cuando Jeanca lo decida,
-- de preferencia en un momento sin servicio (fuera del horario del bar), y prueba el POS y /pedir enseguida.
-- Ver docs/seguridad-2026-11-25.md.
-- ============================================================================

-- 1) La tabla restaurants la puede leer cualquiera sin sesión (política "public can view restaurants" = true),
--    con TODAS las columnas: correo de reportes, configuración de asistencia, etc. Se deja a los visitantes
--    solo lo que necesitan la página de pedidos (/pedir), el inicio de sesión y el selector.
--    (Requiere el cambio de src/pages/pedir/PedidoPublico.jsx de este mismo PR: ya no pide select('*').)
revoke select on public.restaurants from anon;
grant select (id, name, slug, logo_url, theme, currency, opening_time, closing_time, delivery_fee,
  nequi_number, bre_b_key, whatsapp, address, instagram, active) on public.restaurants to anon;

-- 1b) products: la política anon deja leer TODAS las columnas, incluido el costo de cada producto
--     (costo, costo_extra_pct: 59 productos con costo al 2026-11-25). El visitante solo necesita lo de la carta.
revoke select on public.products from anon;
grant select (id, restaurant_id, category_id, name, price, available, active, variants, local_only, description, created_at)
  on public.products to anon;

-- 2) Defensa en profundidad: el rol anónimo tiene permisos de tabla (select/insert/update/delete) en todas las
--    tablas y solo la RLS lo frena. Las únicas que debe poder leer sin sesión son categories, products y
--    restaurants (sus políticas anon); el resto va por funciones (crear_pedido_publico, etc.).
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r'
             and c.relname not in ('categories', 'products', 'restaurants') loop
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
revoke insert, update, delete, truncate on public.categories, public.products, public.restaurants from anon;

-- 3) active_shifts: la política "modificar propio turno" deja ver/cambiar filas con user_id = auth.uid()
--    (id de Auth en vez del id de users). Sobra: el chequeo bueno es el de users.id.
drop policy if exists "modificar propio turno" on public.active_shifts;
create policy "modificar propio turno" on public.active_shifts for all to authenticated
  using ((user_id in (select u.id from public.users u where u.auth_user_id = (select auth.uid()))) or public.is_dev())
  with check (((user_id in (select u.id from public.users u where u.auth_user_id = (select auth.uid()))) or public.is_dev())
    and (public.is_dev() or restaurant_id = public.current_restaurant_id()));

-- 4) Bucket público de logos sin límite de tamaño ni de tipo (solo dev sube, pero mejor acotarlo).
update storage.buckets set file_size_limit = 2097152,
  allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
where id = 'restaurant-logos';
