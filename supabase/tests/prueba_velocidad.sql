-- Mide cuánto tardan las consultas con los permisos ACTUALES de producción (sin migración nueva).
-- La corre la acción "Probar SQL"; termina con error a propósito y no guarda nada.
begin;
set local role authenticated;
do $$
declare n int; r text := ''; t0 timestamptz;
  benditas uuid := '94393adb-b409-42f5-bf8d-6650e0e2d6d6';
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '6498e9aa-8a9b-421e-86a4-380ea6569158', 'role', 'authenticated')::text, true);
  t0 := clock_timestamp(); select count(*) into n from order_items;
  r := r || ' LAURA lineas=' || n || ' en ' || round(extract(epoch from clock_timestamp() - t0) * 1000) || 'ms';
  t0 := clock_timestamp(); select count(*) into n from orders;
  r := r || ' pedidos=' || n || ' en ' || round(extract(epoch from clock_timestamp() - t0) * 1000) || 'ms';
  t0 := clock_timestamp(); select count(*) into n from orders where restaurant_id = benditas and created_at > now() - interval '1 day';
  r := r || ' pedidosHoy=' || n || ' en ' || round(extract(epoch from clock_timestamp() - t0) * 1000) || 'ms';
  t0 := clock_timestamp(); select count(*) into n from payments;
  r := r || ' pagos=' || n || ' en ' || round(extract(epoch from clock_timestamp() - t0) * 1000) || 'ms';
  raise exception 'RESULTADOS (todo se deshace): %', r;
end $$;
