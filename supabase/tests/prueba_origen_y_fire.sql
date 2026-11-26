-- PRUEBA de 20261126000300_origen_y_fire.sql (Probar SQL; se deshace sola).
begin;
-- ============================================================================
-- Restaurantes Origen (comidas rápidas) y Fire Grill (almuerzos), del hermano de Jeanca (2026-11-26).
-- Crea cada restaurante con su carta (de las fotos de las cartas), zonas y mesas, y la mesa web
-- para los pedidos por internet. Solo si el restaurante aún no existe (se puede volver a correr).
--
-- NO crea usuarios ni logos: las cuentas (admin@… y mesera@…) se crean desde el POS con la
-- contraseña que escoja Jeanca, y los logos se suben en el panel dev.
-- Todo se puede editar después en Admin › Menú y Admin › Mesas.
--
-- Deshacer (si aún no tienen pedidos): select public.delete_restaurant_cascade(id) para cada uno.
-- ============================================================================
do $$
declare
  rid uuid;
  cat uuid;
  zona uuid;
  i int;
begin
  -- ── ORIGEN ────────────────────────────────────────────────────────────────
  if not exists (select 1 from public.restaurants where slug = 'origen') then
    insert into public.restaurants (name, slug, delivery_fee, whatsapp, justificar_descuadre)
    values ('Origen', 'origen', 1000, '3044810116', false)
    returning id into rid;

    insert into public.categories (restaurant_id, name, icon) values (rid, 'Burguers', '🍔') returning id into cat;
    insert into public.products (restaurant_id, category_id, name, price, description) values
      (rid, cat, 'Boston', 18000, 'Pan brioche, carne 150 g, tocineta, quesos cheddar y mozzarella, vegetales, salsa de mayo pimentón.'),
      (rid, cat, 'Praga', 21000, 'Pan brioche, vegetales, doble carne, queso mozzarella, mermelada de cebolla agridulce y tocineta.'),
      (rid, cat, 'Copenhague', 23000, 'Pan brioche, 2 carnes tipo smash, queso mozzarella, salsa de tocineta.'),
      (rid, cat, 'Kentucky Smash', 23000, 'Pan brioche, 3 carnes tipo smash con cebolla, queso cheddar, mayo jalapeño y tocineta.'),
      (rid, cat, 'Jalisco', 24000, 'Pan brioche, carne 150 g, tocineta, carne en birria acompañada de cebolla y cilantro.'),
      (rid, cat, 'Barranquilla', 25000, 'Pan brioche, vegetales, carne 150 g, queso mozzarella, carne desmechada, tajadas de maduro, queso costeño rallado.'),
      (rid, cat, 'Río de Janeiro', 25000, 'Pan brioche, carne 150 g, queso crema, mermelada de tocineta y vegetales.'),
      (rid, cat, 'Girona', 25000, 'Pan brioche, carne 150 g, queso mozzarella, chorizo artesanal al carbón, sweet relish de pepinillos y vegetales.'),
      (rid, cat, 'Amsterdam', 26000, 'Pan brioche, 2 carnes, queso mozzarella, mayo jalapeño y vegetales.'),
      (rid, cat, 'Nairobi', 26000, 'Pan brioche, carne 150 g, queso mozzarella, mayo-chorizo y vegetales.');

    insert into public.categories (restaurant_id, name, icon) values (rid, 'Perros', '🌭') returning id into cat;
    insert into public.products (restaurant_id, category_id, name, price, description) values
      (rid, cat, 'Buenos Aires', 13000, 'Pan de perro brioche, chorizo artesanal y chimichurri argentino.'),
      (rid, cat, 'Bangkok', 16000, 'Pan brioche, salchicha premium, mayo-chorizo, queso costeño rallado y salsa tártara.'),
      (rid, cat, 'Madagascar', 16000, 'Pan de perro brioche, salchicha premium, salsa de tocineta y queso costeño rallado.'),
      (rid, cat, 'Budapest', 16000, 'Pan de perro brioche, salchicha premium, mayo-jalapeño, queso costeño rallado, tocineta y salsa tártara.');

    insert into public.categories (restaurant_id, name, icon) values (rid, 'Picadas', '🍟') returning id into cat;
    insert into public.products (restaurant_id, category_id, name, price, description) values
      (rid, cat, 'Mónaco (x2)', 25000, 'Papas a la francesa, papa criolla, maduritos fritos, salchicha premium, cerdo a la plancha, carne molida, queso costeño rallado y salsas.'),
      (rid, cat, 'Hiroshima (x4)', 40000, 'Papas a la francesa, papa criolla, maduritos fritos, salchicha premium, cerdo a la plancha, carne molida, queso costeño rallado, salsas y chorizo al carbón.');

    insert into public.categories (restaurant_id, name, icon) values (rid, 'Bebidas', '🥤') returning id into cat;
    insert into public.products (restaurant_id, category_id, name, price) values
      (rid, cat, 'Agua', 2000),
      (rid, cat, 'Coca-Cola Pet 400', 4000),
      (rid, cat, 'Jugo Hit personal', 4000),
      (rid, cat, 'Coca-Cola 1,5 L', 8000);

    insert into public.zones (restaurant_id, name, orden) values (rid, 'Salón', 1) returning id into zona;
    for i in 1..8 loop
      insert into public.tables (restaurant_id, zone_id, number, capacity) values (rid, zona, i, 4);
    end loop;
    insert into public.zones (restaurant_id, name, orden) values (rid, 'Domicilios', 2) returning id into zona;
    for i in 1..5 loop
      insert into public.tables (restaurant_id, zone_id, number, is_delivery) values (rid, zona, i, true);
    end loop;
    insert into public.zones (restaurant_id, name, orden) values (rid, 'Para llevar', 3) returning id into zona;
    for i in 1..3 loop
      insert into public.tables (restaurant_id, zone_id, number, is_delivery, tipo) values (rid, zona, i, true, 'llevar');
    end loop;
    insert into public.tables (restaurant_id, number, is_delivery, is_web, status) values (rid, 0, true, true, 'free');
  end if;

  -- ── FIRE GRILL ────────────────────────────────────────────────────────────
  if not exists (select 1 from public.restaurants where slug = 'fire') then
    insert into public.restaurants (name, slug, delivery_fee, justificar_descuadre)
    values ('Fire Grill', 'fire', 1000, false)
    returning id into rid;

    insert into public.categories (restaurant_id, name, icon) values (rid, 'Picadas al barril', '🔥') returning id into cat;
    insert into public.products (restaurant_id, category_id, name, price) values
      (rid, cat, 'Picada personal', 25000),
      (rid, cat, 'Picada para dos personas', 38000),
      (rid, cat, 'Picada familiar', 58000),
      (rid, cat, 'Picada jumbo', 85000),
      (rid, cat, 'Picada suprema', 120000);

    -- El acompañamiento (papa, yuca o bollo) se escoge como opción del asado
    insert into public.categories (restaurant_id, name, icon) values (rid, 'Asados a la parrilla', '🥩') returning id into cat;
    insert into public.products (restaurant_id, category_id, name, price, variants) values
      (rid, cat, 'Carne de res', 15000, array['Papa', 'Yuca', 'Bollo']),
      (rid, cat, 'Pechuga de pollo', 15000, array['Papa', 'Yuca', 'Bollo']),
      (rid, cat, 'Lomo de cerdo', 20000, array['Papa', 'Yuca', 'Bollo']),
      (rid, cat, 'Chuleta de cerdo', 22000, array['Papa', 'Yuca', 'Bollo']);
    insert into public.products (restaurant_id, category_id, name, price, description) values
      (rid, cat, 'Pechuga gratinada', 25000, 'Con papas a la francesa.');

    insert into public.zones (restaurant_id, name, orden) values (rid, 'Salón', 1) returning id into zona;
    for i in 1..8 loop
      insert into public.tables (restaurant_id, zone_id, number, capacity) values (rid, zona, i, 4);
    end loop;
    insert into public.zones (restaurant_id, name, orden) values (rid, 'Domicilios', 2) returning id into zona;
    for i in 1..5 loop
      insert into public.tables (restaurant_id, zone_id, number, is_delivery) values (rid, zona, i, true);
    end loop;
    insert into public.zones (restaurant_id, name, orden) values (rid, 'Para llevar', 3) returning id into zona;
    for i in 1..3 loop
      insert into public.tables (restaurant_id, zone_id, number, is_delivery, tipo) values (rid, zona, i, true, 'llevar');
    end loop;
    insert into public.tables (restaurant_id, number, is_delivery, is_web, status) values (rid, 0, true, true, 'free');
  end if;
end $$;

do $$
declare r text;
begin
  select string_agg(x.slug || ': cats=' || (select count(*) from categories c where c.restaurant_id = x.id)
    || ' prods=' || (select count(*) from products p where p.restaurant_id = x.id)
    || ' total=$' || (select sum(price) from products p where p.restaurant_id = x.id)
    || ' zonas=' || (select count(*) from zones z where z.restaurant_id = x.id)
    || ' mesas=' || (select count(*) from tables t where t.restaurant_id = x.id and not t.is_web)
    || ' web=' || (select count(*) from tables t where t.restaurant_id = x.id and t.is_web)
    || ' modulos=' || x.modules::text, ' || ') into r
  from restaurants x where x.slug in ('origen', 'fire');
  raise exception 'RESULTADOS (todo se deshace): %', r;
end $$;
