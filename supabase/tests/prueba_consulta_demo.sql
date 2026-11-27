-- Consulta de lectura (no cambia nada): estructura y datos de Demo QA para generar ventas de ejemplo.
begin;
do $$
declare r text; demo uuid := '9db4e619-5608-4a2e-a77c-2c7de165cf29';
begin
  r := 'CASH_REG: ' || (select string_agg(column_name || ':' || data_type || '=' || coalesce(column_default,'') || '(' || is_nullable || ')', ', ' order by ordinal_position) from information_schema.columns where table_schema='public' and table_name='cash_registers');
  r := r || ' || CASH_MOV: ' || (select string_agg(column_name || ':' || data_type || '=' || coalesce(column_default,'') || '(' || is_nullable || ')', ', ' order by ordinal_position) from information_schema.columns where table_schema='public' and table_name='cash_movements');
  r := r || ' || PAY: ' || (select string_agg(column_name || ':' || data_type || '=' || coalesce(column_default,'') || '(' || is_nullable || ')', ', ' order by ordinal_position) from information_schema.columns where table_schema='public' and table_name='payments');
  r := r || ' || ORD_CHECKS: ' || coalesce((select string_agg(conname || ' ' || pg_get_constraintdef(oid), ' ; ') from pg_constraint where conrelid in ('public.orders'::regclass,'public.order_items'::regclass,'public.payments'::regclass,'public.cash_registers'::regclass,'public.cash_movements'::regclass) and contype='c'),'');
  r := r || ' || TRIGGERS: ' || (select string_agg(event_object_table || '.' || trigger_name || '(' || action_timing || ' ' || event_manipulation || ')', ', ') from information_schema.triggers where event_object_schema='public' and event_object_table in ('orders','order_items','payments','cash_registers','cash_movements'));
  r := r || ' || DEMO PRODS: ' || (select count(*) || ' conCosto=' || count(*) filter (where costo > 0) || ' ej=' || string_agg(name || ' $' || price || '/c' || coalesce(costo::text,'-'), '; ') filter (where rn <= 12) from (select p.*, row_number() over () rn from products p where restaurant_id = demo and active) x);
  r := r || ' || DEMO CATS: ' || (select string_agg(name, ', ') from categories where restaurant_id = demo);
  r := r || ' || DEMO MESAS: ' || (select count(*) || ' domi=' || count(*) filter (where is_delivery) || ' web=' || count(*) filter (where is_web) from tables where restaurant_id = demo);
  r := r || ' || DEMO ORDERS: ' || (select count(*) || ' min=' || min(created_at)::date || ' max=' || max(created_at)::date || ' estados=' || string_agg(distinct status, ',') from orders where restaurant_id = demo);
  r := r || ' || DEMO CAJAS: ' || (select count(*) || ' abiertas=' || count(*) filter (where status='open') from cash_registers where restaurant_id = demo);
  r := r || ' || DEMO USERS: ' || (select string_agg(id || ' ' || name || ' ' || roles::text, '; ') from users where restaurant_id = demo);
  r := r || ' || RECETAS DEMO: ' || (select count(*) from recipes where restaurant_id = demo);
  raise exception 'RESULTADOS (todo se deshace): %', r;
end $$;
