-- Consulta de lectura (no cambia nada): módulos y valores por defecto para crear Origen y Fire.
begin;
do $$
declare r text;
begin
  select string_agg(slug || ' modules=' || coalesce(modules::text, 'null') || ' theme=' || coalesce(theme, 'null') || ' fee=' || coalesce(delivery_fee::text, 'null') || ' open=' || coalesce(opening_time::text,'') || '-' || coalesce(closing_time::text,''), ' || ') into r from restaurants;
  r := r || ' || DEFAULTS: ' || (select string_agg(column_name || '=' || coalesce(column_default, 'null') || '(' || is_nullable || ')', ', ') from information_schema.columns where table_schema = 'public' and table_name = 'restaurants');
  r := r || ' || CAT: ' || (select string_agg(column_name || '=' || coalesce(column_default, 'null'), ', ') from information_schema.columns where table_schema = 'public' and table_name = 'categories');
  r := r || ' || PROD: ' || (select string_agg(column_name || '=' || coalesce(column_default, 'null') || '(' || is_nullable || ')', ', ') from information_schema.columns where table_schema = 'public' and table_name = 'products');
  r := r || ' || TABLES: ' || (select string_agg(column_name || '=' || coalesce(column_default, 'null') || '(' || is_nullable || ')', ', ') from information_schema.columns where table_schema = 'public' and table_name = 'tables');
  r := r || ' || ZONES: ' || (select string_agg(column_name || '=' || coalesce(column_default, 'null'), ', ') from information_schema.columns where table_schema = 'public' and table_name = 'zones');
  r := r || ' || SOCIAL CATS: ' || (select string_agg(c.name || ' ' || coalesce(c.icon, ''), ', ') from categories c join restaurants x on x.id = c.restaurant_id where x.slug = 'benditas-papas');
  r := r || ' || BP MESAS: ' || (select count(*)::text || ' web=' || count(*) filter (where is_web) || ' domi=' || count(*) filter (where is_delivery) from tables t join restaurants x on x.id = t.restaurant_id where x.slug = 'benditas-papas');
  r := r || ' || BP ZONAS: ' || (select string_agg(z.name, ', ') from zones z join restaurants x on x.id = z.restaurant_id where x.slug = 'benditas-papas');
  raise exception 'RESULTADOS (todo se deshace): %', r;
end $$;
