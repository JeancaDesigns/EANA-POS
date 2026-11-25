-- ============================================================================
-- Seguridad (2026-11-25, aplicada ese día a las 12:30 p. m. Colombia, antes de abrir el bar).
-- Revisión: docs/seguridad-2026-11-25.md. Los visitantes sin sesión (rol anon) solo ven lo que necesitan
-- /pedir, el inicio de sesión y el selector: ya no el costo de los productos ni el correo de reportes ni la
-- configuración de los restaurantes. El resto de tablas, sin permisos para anon (todo va por funciones).
-- Deshacer 1 y 2: grant select on public.restaurants, public.products to anon;
-- ============================================================================
-- 1) restaurants: solo columnas públicas
revoke select on public.restaurants from anon;
grant select (id, name, slug, logo_url, theme, currency, opening_time, closing_time, delivery_fee,
  nequi_number, bre_b_key, whatsapp, address, instagram, active) on public.restaurants to anon;

-- 2) products: sin costo (costo, costo_extra_pct)
revoke select on public.products from anon;
grant select (id, restaurant_id, category_id, name, price, available, active, variants, local_only, description, created_at)
  on public.products to anon;

-- 3) anon sin permisos de tabla salvo leer categories, products y restaurants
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

-- 4) bucket de logos: 2 MB, solo imágenes
update storage.buckets set file_size_limit = 2097152,
  allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
where id = 'restaurant-logos';

-- Nota: si se crea una tabla nueva que deba leerse sin sesión, hay que darle el grant a anon a mano.
