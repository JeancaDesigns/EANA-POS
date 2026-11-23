-- ============================================================================
-- PRUEBA DE "PERMISOS POR ROL" SIN GUARDAR NADA.
-- También la corre sola la acción "Probar SQL" de GitHub al subirla a una rama (siempre se deshace).
-- Pegar completo en Supabase → SQL Editor → Run.
-- Aplica supabase/migrations/20261123002900_permisos_por_rol.sql y prueba como la mesera
-- y el admin de Social, la cocina de Benditas, alguien sin perfil y la mesera desactivada.
-- Termina con un ERROR A PROPÓSITO: el mensaje trae los resultados y Postgres deshace
-- todo (la migración y la mesera desactivada). Nada queda guardado.
-- ============================================================================
begin;
-- ============================================================================
-- Permisos por rol (2026-11-23).
--
-- Antes: casi todas las tablas tenían una política "ALL" para cualquier usuario del
-- restaurante, buscando su restaurant_id en users SIN mirar `active`. Así:
--   • un usuario desactivado seguía pudiendo leer y cambiar todo por la API;
--   • una mesera podía, desde la API, cambiar precios, abrir/cerrar caja o registrar pagos.
-- Ahora todo pasa por current_restaurant_id() (solo perfiles activos) y lo delicado
-- queda por rol. Lo que hace cada pantalla hoy sigue permitido:
--   • pedidos y líneas: todo el personal (mesero, cocina, caja, domiciliario, admin);
--   • mesas: todos cambian el estado; crear/borrar solo admin;
--   • inventario: todos descuentan al marcar listo/cobrar; crear/borrar solo admin;
--   • menú, zonas y recetas: leer todos; cambiar solo admin;
--   • caja, movimientos de caja, pagos y fiados: solo admin y cajero.
-- El dev (is_dev) sigue viendo y cambiando todo. Las políticas públicas (anon) del
-- pedido web no se tocan.
--
-- Deshacer: volver a crear las políticas "Restaurant users can access …" de
-- 20261016000400_rls_por_restaurante.sql (y las de zones, recipes, debtors… de su migración).
-- ============================================================================

-- ── Ayudantes ────────────────────────────────────────────────────────────────
-- ¿Es del restaurante (perfil activo) o dev?
create or replace function public.es_del_restaurante(rid uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$ select public.is_dev() or (rid is not null and rid = public.current_restaurant_id()) $$;

-- ¿Es del restaurante y tiene alguno de estos roles (o es dev)?
create or replace function public.puede(rid uuid, variadic r text[])
returns boolean
language sql stable security definer
set search_path = public
as $$
  select public.is_dev() or coalesce(
    rid is not null and rid = public.current_restaurant_id()
    and (public.current_profile()).roles && r, false)
$$;

revoke all on function public.es_del_restaurante(uuid), public.puede(uuid, text[]) from public, anon;
grant execute on function public.es_del_restaurante(uuid), public.puede(uuid, text[]) to authenticated;

-- ── Pedidos y líneas: todo el personal activo ───────────────────────────────
drop policy if exists "Restaurant users can access orders" on public.orders;
drop policy if exists orders_personal on public.orders;
create policy orders_personal on public.orders for all to authenticated
  using ((select public.es_del_restaurante(restaurant_id)))
  with check ((select public.es_del_restaurante(restaurant_id)));

drop policy if exists "Restaurant users can access order items" on public.order_items;
drop policy if exists order_items_personal on public.order_items;
create policy order_items_personal on public.order_items for all to authenticated
  using (exists (select 1 from public.orders o where o.id = order_items.order_id and public.es_del_restaurante(o.restaurant_id)))
  with check (exists (select 1 from public.orders o where o.id = order_items.order_id and public.es_del_restaurante(o.restaurant_id)));

-- ── Mesas: todos cambian el estado; crear/borrar solo admin ─────────────────
drop policy if exists "Restaurant users can access tables" on public.tables;
drop policy if exists tables_ver on public.tables;
drop policy if exists tables_estado on public.tables;
drop policy if exists tables_crear on public.tables;
drop policy if exists tables_borrar on public.tables;
create policy tables_ver on public.tables for select to authenticated using ((select public.es_del_restaurante(restaurant_id)));
create policy tables_estado on public.tables for update to authenticated
  using ((select public.es_del_restaurante(restaurant_id))) with check ((select public.es_del_restaurante(restaurant_id)));
create policy tables_crear on public.tables for insert to authenticated with check ((select public.puede(restaurant_id, 'admin')));
create policy tables_borrar on public.tables for delete to authenticated using ((select public.puede(restaurant_id, 'admin')));

-- ── Menú, zonas y recetas: leer todos; cambiar solo admin ───────────────────
do $$
declare
  t text;
  viejas text[];
begin
  foreach t in array array['products', 'categories', 'zones', 'recipes'] loop
    viejas := case t
      when 'products' then array['Restaurant users can access products']
      when 'categories' then array['Restaurant users can access categories']
      when 'zones' then array['zonas de su restaurante']
      when 'recipes' then array['restaurant access recipes']
    end;
    execute format('drop policy if exists %I on public.%I', viejas[1], t);
    execute format('drop policy if exists %I on public.%I', t || '_ver', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.es_del_restaurante(restaurant_id)))', t || '_ver', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select public.puede(restaurant_id, ''admin''))) with check ((select public.puede(restaurant_id, ''admin'')))', t || '_admin', t);
  end loop;
end $$;

drop policy if exists "restaurant access recipe_items" on public.recipe_items;
drop policy if exists recipe_items_ver on public.recipe_items;
drop policy if exists recipe_items_admin on public.recipe_items;
create policy recipe_items_ver on public.recipe_items for select to authenticated
  using (exists (select 1 from public.recipes r where r.id = recipe_items.recipe_id and public.es_del_restaurante(r.restaurant_id)));
create policy recipe_items_admin on public.recipe_items for all to authenticated
  using (exists (select 1 from public.recipes r where r.id = recipe_items.recipe_id and public.puede(r.restaurant_id, 'admin')))
  with check (exists (select 1 from public.recipes r where r.id = recipe_items.recipe_id and public.puede(r.restaurant_id, 'admin')));

-- ── Inventario: todos descuentan; crear/borrar/corregir solo admin ──────────
drop policy if exists "Restaurant users can access inventory items" on public.inventory_items;
drop policy if exists inventory_items_ver on public.inventory_items;
drop policy if exists inventory_items_descontar on public.inventory_items;
drop policy if exists inventory_items_crear on public.inventory_items;
drop policy if exists inventory_items_borrar on public.inventory_items;
create policy inventory_items_ver on public.inventory_items for select to authenticated using ((select public.es_del_restaurante(restaurant_id)));
create policy inventory_items_descontar on public.inventory_items for update to authenticated
  using ((select public.es_del_restaurante(restaurant_id))) with check ((select public.es_del_restaurante(restaurant_id)));
create policy inventory_items_crear on public.inventory_items for insert to authenticated with check ((select public.puede(restaurant_id, 'admin')));
create policy inventory_items_borrar on public.inventory_items for delete to authenticated using ((select public.puede(restaurant_id, 'admin')));

drop policy if exists "Restaurant users can access inventory movements" on public.inventory_movements;
drop policy if exists inventory_movements_ver on public.inventory_movements;
drop policy if exists inventory_movements_registrar on public.inventory_movements;
drop policy if exists inventory_movements_admin_editar on public.inventory_movements;
drop policy if exists inventory_movements_admin_borrar on public.inventory_movements;
create policy inventory_movements_ver on public.inventory_movements for select to authenticated
  using (exists (select 1 from public.inventory_items i where i.id = inventory_movements.item_id and public.es_del_restaurante(i.restaurant_id)));
create policy inventory_movements_registrar on public.inventory_movements for insert to authenticated
  with check (exists (select 1 from public.inventory_items i where i.id = inventory_movements.item_id and public.es_del_restaurante(i.restaurant_id)));
create policy inventory_movements_admin_editar on public.inventory_movements for update to authenticated
  using (exists (select 1 from public.inventory_items i where i.id = inventory_movements.item_id and public.puede(i.restaurant_id, 'admin')))
  with check (exists (select 1 from public.inventory_items i where i.id = inventory_movements.item_id and public.puede(i.restaurant_id, 'admin')));
create policy inventory_movements_admin_borrar on public.inventory_movements for delete to authenticated
  using (exists (select 1 from public.inventory_items i where i.id = inventory_movements.item_id and public.puede(i.restaurant_id, 'admin')));

-- ── Caja, pagos y fiados: leer todos (el mesero ve si hay caja abierta); escribir admin y cajero ──
drop policy if exists "Restaurant users can access cash registers" on public.cash_registers;
drop policy if exists cash_registers_ver on public.cash_registers;
drop policy if exists cash_registers_caja on public.cash_registers;
create policy cash_registers_ver on public.cash_registers for select to authenticated using ((select public.es_del_restaurante(restaurant_id)));
create policy cash_registers_caja on public.cash_registers for all to authenticated
  using ((select public.puede(restaurant_id, 'admin', 'cajero'))) with check ((select public.puede(restaurant_id, 'admin', 'cajero')));

drop policy if exists "Restaurant users can access cash movements" on public.cash_movements;
drop policy if exists cash_movements_ver on public.cash_movements;
drop policy if exists cash_movements_caja on public.cash_movements;
create policy cash_movements_ver on public.cash_movements for select to authenticated
  using (exists (select 1 from public.cash_registers c where c.id = cash_movements.register_id and public.es_del_restaurante(c.restaurant_id)));
create policy cash_movements_caja on public.cash_movements for all to authenticated
  using (exists (select 1 from public.cash_registers c where c.id = cash_movements.register_id and public.puede(c.restaurant_id, 'admin', 'cajero')))
  with check (exists (select 1 from public.cash_registers c where c.id = cash_movements.register_id and public.puede(c.restaurant_id, 'admin', 'cajero')));

drop policy if exists payments_select on public.payments;
drop policy if exists payments_insert on public.payments;
drop policy if exists payments_update on public.payments;
create policy payments_select on public.payments for select to authenticated using ((select public.es_del_restaurante(restaurant_id)));
create policy payments_insert on public.payments for insert to authenticated with check ((select public.puede(restaurant_id, 'admin', 'cajero')));
create policy payments_update on public.payments for update to authenticated
  using ((select public.puede(restaurant_id, 'admin', 'cajero'))) with check ((select public.puede(restaurant_id, 'admin', 'cajero')));

drop policy if exists "debtors por restaurante" on public.debtors;
drop policy if exists debtors_ver on public.debtors;
drop policy if exists debtors_caja on public.debtors;
create policy debtors_ver on public.debtors for select to authenticated using ((select public.es_del_restaurante(restaurant_id)));
create policy debtors_caja on public.debtors for all to authenticated
  using ((select public.puede(restaurant_id, 'admin', 'cajero'))) with check ((select public.puede(restaurant_id, 'admin', 'cajero')));

drop policy if exists "debt_movements por restaurante" on public.debt_movements;
drop policy if exists debt_movements_ver on public.debt_movements;
drop policy if exists debt_movements_caja on public.debt_movements;
create policy debt_movements_ver on public.debt_movements for select to authenticated
  using (exists (select 1 from public.debtors d where d.id = debt_movements.debtor_id and public.es_del_restaurante(d.restaurant_id)));
create policy debt_movements_caja on public.debt_movements for all to authenticated
  using (exists (select 1 from public.debtors d where d.id = debt_movements.debtor_id and public.puede(d.restaurant_id, 'admin', 'cajero')))
  with check (exists (select 1 from public.debtors d where d.id = debt_movements.debtor_id and public.puede(d.restaurant_id, 'admin', 'cajero')));

-- ── Funciones de trigger: nadie las llama directo (los triggers igual se disparan) ──
revoke execute on function public.no_cerrar_caja_con_pedidos() from public, anon, authenticated;
revoke execute on function public.validar_un_pedido_por_mesa() from public, anon, authenticated;

set local role authenticated;
do $$
declare
  social uuid := '632a5e30-0e2b-4def-924b-340ec2eef1c3';
  benditas uuid := '94393adb-b409-42f5-bf8d-6650e0e2d6d6';
  u record; n int; r text := ''; caja uuid; ord uuid;
begin
  for u in select * from (values
      ('MESERA', '8f4f69da-bd6f-4903-8a2b-1cced5e46445'),
      ('ADMIN_SOCIAL', '8ae1c4e6-3409-46ad-90a4-19869080f050'),
      ('COCINA_BENDITAS', '6498e9aa-8a9b-421e-86a4-380ea6569158'),
      ('NADIE', '00000000-0000-0000-0000-000000000000')) v(nombre, uid) loop
    perform set_config('request.jwt.claims', json_build_object('sub', u.uid, 'role', 'authenticated')::text, true);
    r := r || ' || ' || u.nombre || ':';
    select count(*) into n from orders where restaurant_id = social; r := r || ' verPedidosSocial=' || n;
    select count(*) into n from products where restaurant_id = social; r := r || ' verProductos=' || n;
    select count(*) into n from payments where restaurant_id = social; r := r || ' verPagos=' || n;
    update orders set comentario = comentario where restaurant_id = social; get diagnostics n = row_count; r := r || ' editarPedidos=' || n;
    update order_items set note = note where order_id in (select id from orders where restaurant_id = social); get diagnostics n = row_count; r := r || ' editarLineas=' || n;
    update tables set status = status where restaurant_id = social; get diagnostics n = row_count; r := r || ' estadoMesas=' || n;
    update products set price = price where restaurant_id = social; get diagnostics n = row_count; r := r || ' editarPrecios=' || n;
    update cash_registers set notes = notes where restaurant_id = social; get diagnostics n = row_count; r := r || ' editarCaja=' || n;
    update payments set total = total where restaurant_id = social; get diagnostics n = row_count; r := r || ' editarPagos=' || n;
    update inventory_items set stock = stock where restaurant_id = social; get diagnostics n = row_count; r := r || ' descontarInv=' || n;
    begin
      insert into payments (restaurant_id, cash, transfer, total) values (social, 1, 0, 1);
      r := r || ' crearPago=SI';
    exception when others then r := r || ' crearPago=NO(' || left(sqlerrm, 40) || ')';
    end;
    begin
      insert into products (restaurant_id, name, price) values (social, 'x', 1);
      r := r || ' crearProducto=SI';
    exception when others then r := r || ' crearProducto=NO(' || left(sqlerrm, 40) || ')';
    end;
  end loop;
  -- Mesera desactivada
  execute 'reset role';
  update users set active = false where auth_user_id = '8f4f69da-bd6f-4903-8a2b-1cced5e46445';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', '8f4f69da-bd6f-4903-8a2b-1cced5e46445', 'role', 'authenticated')::text, true);
  select count(*) into n from orders where restaurant_id = social; r := r || ' || MESERA_DESACTIVADA: verPedidos=' || n;
  raise exception 'RESULTADOS (todo se deshace):%', r;
end $$;
