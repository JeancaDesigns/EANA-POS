-- PRUEBA de 20261127000100_demo_qa_dos_semanas.sql (Probar SQL; se deshace sola).
begin;
-- ============================================================================
-- Demo QA: dos semanas de ventas de ejemplo (2026-11-27). SOLO toca el restaurante Demo QA.
-- Para ver el Dashboard, los reportes y EANA Cuentas (cierres, ventas, ganancia) con datos reales de forma.
--
-- Del 13 al 26 de noviembre de 2026 (14 días; los lunes, cerrado como en Social), de 4:00 p. m. a 1:30 a. m.:
--   • pedidos cobrados (más los viernes y sábados), con 1 a 5 productos, a veces una segunda ronda;
--     algunos a domicilio y unos pocos cancelados;
--   • pagos en efectivo, transferencia o mixtos, con propina en parte de las mesas;
--   • una caja por día: base $100.000, un gasto (hielo, limones…), cierre con el contado y, a veces,
--     una diferencia pequeña con su justificación.
--   • costo estimado (33 % del precio) a los productos de Demo QA que no tenían costo, para calcular ganancia.
-- Los números salen de un generador con semilla fija: siempre da lo mismo. No se repite si ya hay ventas
-- en esas fechas.
--
-- Deshacer: borrar de Demo QA los pagos, líneas, pedidos, movimientos y cajas entre el 13 y el 27 de nov.
-- ============================================================================
do $$
declare
  demo uuid := (select id from public.restaurants where slug = 'demo-qa');
  dia date;
  abre timestamptz; cierra timestamptz;
  n_pedidos int; k int; j int; lineas int;
  t timestamptz; pagado timestamptz;
  mesa record; prod record;
  oid uuid; caja uuid;
  total int; propina int; efectivo int; transf int; metodo float;
  ef_dia int; tr_dia int; prop_ef_dia int; prop_tr_dia int; gasto int; esperado int; dif int; cobros int;
  es_domi boolean;
begin
  if demo is null then return; end if;
  if exists (select 1 from public.payments where restaurant_id = demo
             and created_at >= timestamptz '2026-11-13 00:00-05' and created_at < timestamptz '2026-11-28 00:00-05') then
    return;
  end if;
  perform setseed(0.27);

  -- Costo estimado a lo que no tenía (para que la ganancia cubra toda la carta)
  update public.products set costo = round(price * 0.33 / 100) * 100
  where restaurant_id = demo and coalesce(costo, 0) = 0 and price > 0;

  for dia in select generate_series(date '2026-11-13', date '2026-11-26', interval '1 day')::date loop
    continue when extract(isodow from dia) = 1;  -- lunes cerrado
    abre := (dia + time '16:00') at time zone 'America/Bogota';
    cierra := (dia + 1 + time '01:30') at time zone 'America/Bogota';
    n_pedidos := case extract(isodow from dia)
      when 5 then 30 when 6 then 34 when 7 then 22 else 16 end + floor(random() * 7)::int;
    ef_dia := 0; tr_dia := 0; prop_ef_dia := 0; prop_tr_dia := 0; cobros := 0;

    for k in 1..n_pedidos loop
      -- La hora: más pedidos entre 8 p. m. y 11 p. m.
      t := abre + interval '30 minutes' + (power(random(), 0.8) * extract(epoch from (cierra - abre - interval '1 hour'))) * interval '1 second';
      es_domi := random() < 0.12;
      select * into mesa from public.tables
      where restaurant_id = demo and not coalesce(is_web, false) and coalesce(is_delivery, false) = es_domi
      order by random() limit 1;

      insert into public.orders (restaurant_id, table_id, status, started_at, confirmed_at, delivered_at, paid_at, created_at,
                                 delivery_type, customer_name)
      values (demo, mesa.id, 'paid', t, t + interval '1 minute', t + interval '20 minutes', t, t,
              case when es_domi then 'delivery' else null end,
              case when es_domi then (array['Andrea', 'Carlos', 'Laura', 'Felipe', 'Diana', 'Mateo'])[1 + floor(random() * 6)::int] end)
      returning id into oid;

      -- Ronda 1 y, a veces, ronda 2
      for j in 1..(case when random() < 0.35 then 2 else 1 end) loop
        lineas := 1 + floor(random() * (case when j = 1 then 4 else 2 end))::int;
        for prod in select id, price from public.products
                    where restaurant_id = demo and active and coalesce(available, true) and price > 0
                    order by random() limit lineas loop
          insert into public.order_items (order_id, product_id, quantity, unit_price, status, kitchen_only, created_at)
          values (oid, prod.id, 1 + floor(power(random(), 2) * 3)::int, prod.price, 'done', false,
                  t + (j - 1) * interval '25 minutes');
        end loop;
      end loop;

      select coalesce(sum(quantity * unit_price), 0) into total from public.order_items where order_id = oid;
      if es_domi then total := total + 3000; end if;
      pagado := t + interval '40 minutes' + (random() * 50) * interval '1 minute';

      -- Unos pocos se cancelan (sin pago)
      if random() < 0.03 then
        update public.orders set status = 'cancelled', paid_at = null where id = oid;
        update public.order_items set status = 'cancelled' where order_id = oid;
        continue;
      end if;
      update public.orders set paid_at = pagado where id = oid;

      metodo := random();
      propina := case when not es_domi and random() < 0.45 then round(total * 0.10 / 1000) * 1000 else 0 end;
      if metodo < 0.55 then efectivo := total; transf := 0;
      elsif metodo < 0.90 then efectivo := 0; transf := total;
      else efectivo := round(total * 0.5 / 1000) * 1000; transf := total - efectivo; end if;

      insert into public.payments (restaurant_id, order_id, table_id, cash, transfer, total, created_at, is_delivery, tip_cash, tip_transfer)
      values (demo, oid, mesa.id, efectivo, transf, total, pagado, es_domi,
              case when efectivo > 0 then propina else 0 end, case when efectivo = 0 then propina else 0 end);

      ef_dia := ef_dia + efectivo; tr_dia := tr_dia + transf; cobros := cobros + 1;
      if efectivo > 0 then prop_ef_dia := prop_ef_dia + propina; else prop_tr_dia := prop_tr_dia + propina; end if;
    end loop;

    -- La caja del día: base, un gasto, y el cierre
    gasto := (array[15000, 18000, 22000, 25000, 30000])[1 + floor(random() * 5)::int];
    esperado := 100000 + ef_dia + prop_ef_dia - gasto;
    dif := case when random() < 0.7 then 0 else (array[-5000, -2000, -1000, 1000, 2000])[1 + floor(random() * 5)::int] end;
    insert into public.cash_registers (restaurant_id, opening_amount, closing_amount, expected_amount, difference_amount,
                                       status, notes, opened_at, created_at, closed_at)
    values (demo, 100000, esperado + dif, esperado, dif, 'closed',
            case when dif < 0 then 'Faltó un cambio de un pago en efectivo'
                 when dif > 0 then 'Un cliente dejó de más y no quiso la devuelta' end,
            abre - interval '15 minutes', abre - interval '15 minutes', cierra + interval '20 minutes')
    returning id into caja;
    insert into public.cash_movements (register_id, type, amount, description, created_at)
    values (caja, 'expense', gasto,
            (array['Hielo', 'Limones y hierbabuena', 'Servilletas', 'Hielo y limones', 'Gas'])[1 + floor(random() * 5)::int],
            abre + interval '2 hours');
  end loop;
end $$;

do $$
declare r text; demo uuid := (select id from restaurants where slug = 'demo-qa');
begin
  select string_agg(to_char(d, 'Dy DD') || ': ' || n || ' cobros $' || v || ' (ef ' || e || ' / tr ' || tr || ', prop ' || pr || ')', ' | ' order by d) into r
  from (select (p.created_at at time zone 'America/Bogota' - interval '4 hours')::date d, count(*) n, sum(total) v, sum(cash) e, sum(transfer) tr, sum(tip_cash + tip_transfer) pr
        from payments p where restaurant_id = demo and created_at >= timestamptz '2026-11-13 00:00-05' group by 1) x;
  r := r || ' || TOTAL: ' || (select count(*) || ' cobros, ventas $' || sum(total) || ', propinas $' || sum(tip_cash + tip_transfer) from payments where restaurant_id = demo and created_at >= timestamptz '2026-11-13 00:00-05');
  r := r || ' || COSTO lineas: $' || (select sum(oi.quantity * coalesce(pr.costo, 0)) || ' de ventas lineas $' || sum(oi.quantity * oi.unit_price) from order_items oi join orders o on o.id = oi.order_id join products pr on pr.id = oi.product_id
       where o.restaurant_id = demo and o.status = 'paid' and o.paid_at >= timestamptz '2026-11-13 00:00-05');
  r := r || ' || CAJAS: ' || (select count(*) || ' cerradas, con diferencia ' || count(*) filter (where difference_amount <> 0) || ', esperado total $' || sum(expected_amount) from cash_registers where restaurant_id = demo and created_at >= timestamptz '2026-11-13 00:00-05');
  r := r || ' || CANCELADOS: ' || (select count(*) from orders where restaurant_id = demo and status = 'cancelled' and created_at >= timestamptz '2026-11-13 00:00-05');
  r := r || ' || RONDAS2: ' || (select count(*) from (select order_id from order_items oi join orders o on o.id = oi.order_id where o.restaurant_id = demo and o.created_at >= timestamptz '2026-11-13 00:00-05' group by order_id having count(distinct oi.created_at) > 1) z);
  raise exception 'RESULTADOS (todo se deshace): %', r;
end $$;
