-- ============================================================================
-- PRUEBA DE "VARIOS RESTAURANTES" SIN GUARDAR NADA (la corre la acción "Probar SQL").
-- Aplica 20261123003000_varios_restaurantes.sql, le da a la mesera de Social una segunda
-- membresía (cajera en Demo QA) y prueba cabecera, elección guardada, dev y velocidad.
-- Termina con un ERROR A PROPÓSITO que trae los resultados; Postgres deshace todo.
-- ============================================================================
begin;
-- ============================================================================
-- Una cuenta, varios restaurantes (2026-11-23).
--
-- Cada fila de public.users es una MEMBRESÍA: la misma cuenta (auth_user_id) puede tener
-- una fila por restaurante, cada una con sus roles (p. ej. mesera en A y cajera en B).
--
-- ¿En cuál restaurante está trabajando? En este orden:
--   1. La cabecera HTTP "x-restaurante" (id) que manda la app en cada consulta: cada
--      equipo trabaja en el suyo aunque la misma cuenta esté abierta en otro.
--   2. La última elección guardada en restaurante_actual (la usa el tiempo real, que no
--      manda cabeceras).
--   3. Su primera membresía activa (cuentas de un solo restaurante: igual que antes).
-- Solo cuenta si tiene una membresía activa allí; el dev puede elegir cualquiera.
--
-- current_profile() devuelve la membresía de ese restaurante, así que has_role, puede(),
-- es_del_restaurante() y todas las políticas siguen igual. is_dev() mira todas las filas.
--
-- Deshacer: volver a current_profile/current_restaurant_id/is_dev de
-- 20261016000300_rls_helpers_y_users.sql y borrar restaurante_actual y las RPC nuevas.
-- ============================================================================

-- Una membresía por cuenta y restaurante
create unique index if not exists users_cuenta_restaurante_unico
  on public.users (auth_user_id, restaurant_id) where auth_user_id is not null;

-- Última elección de cada cuenta (respaldo para el tiempo real)
create table if not exists public.restaurante_actual (
  auth_user_id uuid primary key references auth.users (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  cambiado timestamptz not null default now()
);
alter table public.restaurante_actual enable row level security;
revoke all on public.restaurante_actual from anon, authenticated;
-- Se escribe solo con elegir_restaurante(); leerla no hace falta desde la app.

-- ── Ayudantes ────────────────────────────────────────────────────────────────
-- El dev es dev en cualquier restaurante
create or replace function public.is_dev()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.users u
    where u.auth_user_id = auth.uid() and u.active = true and 'dev' = any(u.roles))
$$;

-- Restaurante pedido en la cabecera x-restaurante (null si no viene o no es un uuid)
create or replace function public._restaurante_cabecera()
returns uuid
language plpgsql stable
set search_path = public
as $$
declare v text;
begin
  v := nullif(current_setting('request.headers', true), '')::json ->> 'x-restaurante';
  if v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return v::uuid; end if;
  return null;
exception when others then return null;
end;
$$;

-- ¿Puede trabajar en ese restaurante? (membresía activa o dev)
create or replace function public._puede_entrar(rid uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select rid is not null and (
    exists (select 1 from public.users u where u.auth_user_id = auth.uid() and u.active = true and u.restaurant_id = rid)
    or (public.is_dev() and exists (select 1 from public.restaurants r where r.id = rid)))
$$;

create or replace function public.current_restaurant_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select coalesce(
    (select h from (select public._restaurante_cabecera() h) c where public._puede_entrar(h)),
    (select a.restaurant_id from public.restaurante_actual a
      where a.auth_user_id = auth.uid() and public._puede_entrar(a.restaurant_id)),
    (select u.restaurant_id from public.users u
      where u.auth_user_id = auth.uid() and u.active = true and u.restaurant_id is not null
      order by u.created_at limit 1))
$$;

-- La membresía del restaurante actual. El dev que entra a uno donde no tiene membresía
-- usa su fila de dev, con restaurant_id = ese restaurante.
create or replace function public.current_profile()
returns public.users
language plpgsql stable security definer
set search_path = public
as $$
declare
  rid uuid := public.current_restaurant_id();
  p public.users;
begin
  select u.* into p from public.users u
  where u.auth_user_id = auth.uid() and u.active = true and u.restaurant_id = rid
  limit 1;
  if found then return p; end if;
  select u.* into p from public.users u
  where u.auth_user_id = auth.uid() and u.active = true
  order by ('dev' = any(u.roles)) desc, u.created_at
  limit 1;
  if not found then return null; end if;
  if 'dev' = any(p.roles) and rid is not null then p.restaurant_id := rid; end if;
  return p;
end;
$$;

-- Roles en el restaurante actual
create or replace function public.mis_roles()
returns text[]
language sql stable security definer
set search_path = public
as $$ select coalesce((public.current_profile()).roles, '{}') $$;

revoke all on function public.current_profile(), public._puede_entrar(uuid), public._restaurante_cabecera() from public, anon, authenticated;
revoke all on function public.current_restaurant_id(), public.is_dev(), public.mis_roles() from public, anon;
grant execute on function public.current_restaurant_id(), public.is_dev(), public.mis_roles() to authenticated;

-- ── Políticas de 20261123002900 reescritas para que sean rápidas ─────────────
-- Mismas reglas, pero sin pasar la columna por una función: con "(select f())" Postgres
-- calcula el restaurante, is_dev() y los roles UNA vez por consulta. Antes se calculaban por
-- fila (contar las líneas de Benditas tardaba ~1,8 s).
drop policy if exists orders_personal on public.orders;
create policy orders_personal on public.orders for all to authenticated
  using ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()))
  with check ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()));
drop policy if exists order_items_personal on public.order_items;
create policy order_items_personal on public.order_items for all to authenticated
  using (order_id in (select x.id from public.orders x where ((select public.is_dev()) or x.restaurant_id = (select public.current_restaurant_id()))))
  with check (order_id in (select x.id from public.orders x where ((select public.is_dev()) or x.restaurant_id = (select public.current_restaurant_id()))));
drop policy if exists tables_ver on public.tables;
create policy tables_ver on public.tables for select to authenticated
  using ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()));
drop policy if exists tables_estado on public.tables;
create policy tables_estado on public.tables for update to authenticated
  using ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()))
  with check ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()));
drop policy if exists tables_crear on public.tables;
create policy tables_crear on public.tables for insert to authenticated
  with check ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]));
drop policy if exists tables_borrar on public.tables;
create policy tables_borrar on public.tables for delete to authenticated
  using ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]));
drop policy if exists products_ver on public.products;
create policy products_ver on public.products for select to authenticated
  using ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()));
drop policy if exists products_admin on public.products;
create policy products_admin on public.products for all to authenticated
  using ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]))
  with check ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]));
drop policy if exists categories_ver on public.categories;
create policy categories_ver on public.categories for select to authenticated
  using ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()));
drop policy if exists categories_admin on public.categories;
create policy categories_admin on public.categories for all to authenticated
  using ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]))
  with check ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]));
drop policy if exists zones_ver on public.zones;
create policy zones_ver on public.zones for select to authenticated
  using ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()));
drop policy if exists zones_admin on public.zones;
create policy zones_admin on public.zones for all to authenticated
  using ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]))
  with check ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]));
drop policy if exists recipes_ver on public.recipes;
create policy recipes_ver on public.recipes for select to authenticated
  using ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()));
drop policy if exists recipes_admin on public.recipes;
create policy recipes_admin on public.recipes for all to authenticated
  using ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]))
  with check ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]));
drop policy if exists recipe_items_ver on public.recipe_items;
create policy recipe_items_ver on public.recipe_items for select to authenticated
  using (recipe_id in (select x.id from public.recipes x where ((select public.is_dev()) or x.restaurant_id = (select public.current_restaurant_id()))));
drop policy if exists recipe_items_admin on public.recipe_items;
create policy recipe_items_admin on public.recipe_items for all to authenticated
  using (recipe_id in (select x.id from public.recipes x where ((select public.is_dev()) or (x.restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]))))
  with check (recipe_id in (select x.id from public.recipes x where ((select public.is_dev()) or (x.restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]))));
drop policy if exists inventory_items_ver on public.inventory_items;
create policy inventory_items_ver on public.inventory_items for select to authenticated
  using ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()));
drop policy if exists inventory_items_descontar on public.inventory_items;
create policy inventory_items_descontar on public.inventory_items for update to authenticated
  using ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()))
  with check ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()));
drop policy if exists inventory_items_crear on public.inventory_items;
create policy inventory_items_crear on public.inventory_items for insert to authenticated
  with check ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]));
drop policy if exists inventory_items_borrar on public.inventory_items;
create policy inventory_items_borrar on public.inventory_items for delete to authenticated
  using ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]));
drop policy if exists inventory_movements_ver on public.inventory_movements;
create policy inventory_movements_ver on public.inventory_movements for select to authenticated
  using (item_id in (select x.id from public.inventory_items x where ((select public.is_dev()) or x.restaurant_id = (select public.current_restaurant_id()))));
drop policy if exists inventory_movements_registrar on public.inventory_movements;
create policy inventory_movements_registrar on public.inventory_movements for insert to authenticated
  with check (item_id in (select x.id from public.inventory_items x where ((select public.is_dev()) or x.restaurant_id = (select public.current_restaurant_id()))));
drop policy if exists inventory_movements_admin_editar on public.inventory_movements;
create policy inventory_movements_admin_editar on public.inventory_movements for update to authenticated
  using (item_id in (select x.id from public.inventory_items x where ((select public.is_dev()) or (x.restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]))))
  with check (item_id in (select x.id from public.inventory_items x where ((select public.is_dev()) or (x.restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]))));
drop policy if exists inventory_movements_admin_borrar on public.inventory_movements;
create policy inventory_movements_admin_borrar on public.inventory_movements for delete to authenticated
  using (item_id in (select x.id from public.inventory_items x where ((select public.is_dev()) or (x.restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin']::text[]))));
drop policy if exists cash_registers_ver on public.cash_registers;
create policy cash_registers_ver on public.cash_registers for select to authenticated
  using ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()));
drop policy if exists cash_registers_caja on public.cash_registers;
create policy cash_registers_caja on public.cash_registers for all to authenticated
  using ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin', 'cajero']::text[]))
  with check ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin', 'cajero']::text[]));
drop policy if exists cash_movements_ver on public.cash_movements;
create policy cash_movements_ver on public.cash_movements for select to authenticated
  using (register_id in (select x.id from public.cash_registers x where ((select public.is_dev()) or x.restaurant_id = (select public.current_restaurant_id()))));
drop policy if exists cash_movements_caja on public.cash_movements;
create policy cash_movements_caja on public.cash_movements for all to authenticated
  using (register_id in (select x.id from public.cash_registers x where ((select public.is_dev()) or (x.restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin', 'cajero']::text[]))))
  with check (register_id in (select x.id from public.cash_registers x where ((select public.is_dev()) or (x.restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin', 'cajero']::text[]))));
drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments for select to authenticated
  using ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()));
drop policy if exists payments_insert on public.payments;
create policy payments_insert on public.payments for insert to authenticated
  with check ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin', 'cajero']::text[]));
drop policy if exists payments_update on public.payments;
create policy payments_update on public.payments for update to authenticated
  using ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin', 'cajero']::text[]))
  with check ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin', 'cajero']::text[]));
drop policy if exists debtors_ver on public.debtors;
create policy debtors_ver on public.debtors for select to authenticated
  using ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()));
drop policy if exists debtors_caja on public.debtors;
create policy debtors_caja on public.debtors for all to authenticated
  using ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin', 'cajero']::text[]))
  with check ((select public.is_dev()) or (restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin', 'cajero']::text[]));
drop policy if exists debt_movements_ver on public.debt_movements;
create policy debt_movements_ver on public.debt_movements for select to authenticated
  using (debtor_id in (select x.id from public.debtors x where ((select public.is_dev()) or x.restaurant_id = (select public.current_restaurant_id()))));
drop policy if exists debt_movements_caja on public.debt_movements;
create policy debt_movements_caja on public.debt_movements for all to authenticated
  using (debtor_id in (select x.id from public.debtors x where ((select public.is_dev()) or (x.restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin', 'cajero']::text[]))))
  with check (debtor_id in (select x.id from public.debtors x where ((select public.is_dev()) or (x.restaurant_id = (select public.current_restaurant_id()) and (select public.mis_roles()) && array['admin', 'cajero']::text[]))));

-- ── RPC para la app ──────────────────────────────────────────────────────────
-- Perfil con el que trabaja ahora (la app lo usa en vez de leer users directo)
create or replace function public.mi_perfil()
returns jsonb
language sql stable security definer
set search_path = public
as $$ select to_jsonb(public.current_profile()) $$;

-- Restaurantes donde puede entrar (para "Cambiar de restaurante")
create or replace function public.mis_restaurantes()
returns table (id uuid, name text, slug text, roles text[])
language sql stable security definer
set search_path = public
as $$
  select r.id, r.name, r.slug, u.roles
  from public.users u join public.restaurants r on r.id = u.restaurant_id
  where u.auth_user_id = auth.uid() and u.active = true and coalesce(r.active, true)
  order by r.name
$$;

-- Entrar a un restaurante por su slug: valida la membresía, la guarda como actual
-- y devuelve el perfil con el que va a trabajar allí.
create or replace function public.elegir_restaurante(p_slug text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  rid uuid;
  activo boolean;
  p public.users;
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  select r.id, coalesce(r.active, true) into rid, activo from public.restaurants r where r.slug = p_slug;
  if rid is null or not public._puede_entrar(rid) then
    raise exception 'Este usuario no existe en este restaurante' using errcode = '42501';
  end if;
  if not activo and not public.is_dev() then
    raise exception 'Este restaurante está desactivado. Contacta al soporte.' using errcode = '42501';
  end if;
  insert into public.restaurante_actual (auth_user_id, restaurant_id, cambiado)
  values (auth.uid(), rid, now())
  on conflict (auth_user_id) do update set restaurant_id = excluded.restaurant_id, cambiado = now();

  select u.* into p from public.users u
  where u.auth_user_id = auth.uid() and u.active = true and u.restaurant_id = rid limit 1;
  if not found then
    select u.* into p from public.users u
    where u.auth_user_id = auth.uid() and u.active = true and 'dev' = any(u.roles) limit 1;
    p.restaurant_id := rid;
  end if;
  return to_jsonb(p);
end;
$$;

revoke all on function public.mi_perfil(), public.mis_restaurantes(), public.elegir_restaurante(text) from public, anon;
grant execute on function public.mi_perfil(), public.mis_restaurantes(), public.elegir_restaurante(text) to authenticated;

-- ── Descuentos: admin DEL restaurante del pedido (antes bastaba ser admin en cualquiera) ──
create or replace function public.enforce_discount_role()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (new.discount_type is distinct from old.discount_type
      or new.discount_value is distinct from old.discount_value) then
    if not (public.is_dev() or public.has_role('admin')) then
      raise exception 'Solo admin o dev pueden aplicar descuentos';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.enforce_discount_role() from public, anon, authenticated;

-- Segunda membresía de prueba: la mesera de Social es cajera en Demo QA
insert into public.users (restaurant_id, name, roles, active, auth_user_id, email)
values ('9db4e619-5608-4a2e-a77c-2c7de165cf29', 'Mesera (prueba)', array['cajero'], true, '8f4f69da-bd6f-4903-8a2b-1cced5e46445', null);

set local role authenticated;
do $$
declare
  social uuid := '632a5e30-0e2b-4def-924b-340ec2eef1c3';
  demo uuid := '9db4e619-5608-4a2e-a77c-2c7de165cf29';
  benditas uuid := '94393adb-b409-42f5-bf8d-6650e0e2d6d6';
  mesera text := '8f4f69da-bd6f-4903-8a2b-1cced5e46445';
  jeanca text := 'd2834fcc-95d8-49a5-8fca-fd39ce17634d';
  laura text := '6498e9aa-8a9b-421e-86a4-380ea6569158';
  n int; m int; r text := ''; t0 timestamptz; j jsonb;
begin
  -- MESERA sin cabecera: su primera membresía (Social)
  perform set_config('request.jwt.claims', json_build_object('sub', mesera, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', '{}', true);
  select count(*) into n from orders where restaurant_id = social;
  select count(*) into m from orders where restaurant_id = demo;
  r := r || ' || MESERA sin cabecera: social=' || n || ' demo=' || m || ' roles=' || public.mis_roles()::text;

  -- Cabecera Demo QA: trabaja allá como cajera
  perform set_config('request.headers', json_build_object('x-restaurante', demo)::text, true);
  select count(*) into n from orders where restaurant_id = social;
  select count(*) into m from orders where restaurant_id = demo;
  r := r || ' || MESERA cabecera demo: social=' || n || ' demo=' || m || ' roles=' || public.mis_roles()::text;
  begin insert into payments (restaurant_id, cash, transfer, total) values (demo, 1, 0, 1); r := r || ' pagoDemo=SI';
  exception when others then r := r || ' pagoDemo=NO(' || left(sqlerrm, 30) || ')'; end;
  begin insert into payments (restaurant_id, cash, transfer, total) values (social, 1, 0, 1); r := r || ' pagoSocial=SI';
  exception when others then r := r || ' pagoSocial=NO'; end;

  -- Cabecera de un restaurante ajeno (Benditas): se ignora, vuelve a Social
  perform set_config('request.headers', json_build_object('x-restaurante', benditas)::text, true);
  select count(*) into n from orders where restaurant_id = benditas;
  r := r || ' || MESERA cabecera benditas: benditas=' || n || ' actual=' || coalesce(public.current_restaurant_id()::text, 'null');

  -- Cabecera basura
  perform set_config('request.headers', '{"x-restaurante":"x'' or 1=1"}', true);
  r := r || ' basura->' || coalesce(public.current_restaurant_id()::text, 'null');

  -- elegir_restaurante guarda la elección (para el tiempo real, sin cabecera)
  perform set_config('request.headers', '{}', true);
  j := public.elegir_restaurante('demo-qa');
  r := r || ' || MESERA elegir demo-qa: perfil=' || (j ->> 'restaurant_id') || ' roles=' || (j ->> 'roles')
        || ' luego sin cabecera actual=' || public.current_restaurant_id()::text
        || ' misRestaurantes=' || (select count(*) from public.mis_restaurantes());
  begin j := public.elegir_restaurante('benditas-papas'); r := r || ' elegirBenditas=SI';
  exception when others then r := r || ' elegirBenditas=NO(' || left(sqlerrm, 45) || ')'; end;

  -- DEV (Jeanca) con cabecera Social: trabaja en Social sin membresía allí
  perform set_config('request.jwt.claims', json_build_object('sub', jeanca, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-restaurante', social)::text, true);
  j := public.mi_perfil();
  r := r || ' || DEV cabecera social: actual=' || public.current_restaurant_id()::text || ' perfil.rest=' || (j ->> 'restaurant_id')
        || ' dev=' || public.is_dev()::text || ' roles=' || public.mis_roles()::text;

  -- COCINA BENDITAS (una sola membresía): igual que antes. Velocidad con 2870 pedidos.
  perform set_config('request.jwt.claims', json_build_object('sub', laura, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-restaurante', benditas)::text, true);
  t0 := clock_timestamp();
  select count(*) into n from order_items;
  r := r || ' || LAURA: lineasBenditas=' || n || ' en ' || round(extract(epoch from clock_timestamp() - t0) * 1000) || 'ms';
  t0 := clock_timestamp();
  select count(*) into n from orders;
  r := r || ' pedidos=' || n || ' en ' || round(extract(epoch from clock_timestamp() - t0) * 1000) || 'ms';
  t0 := clock_timestamp(); select count(*) into n from payments;
  r := r || ' pagos=' || n || ' en ' || round(extract(epoch from clock_timestamp() - t0) * 1000) || 'ms';
  t0 := clock_timestamp(); select count(*) into n from inventory_movements;
  r := r || ' movInv=' || n || ' en ' || round(extract(epoch from clock_timestamp() - t0) * 1000) || 'ms';
  select count(*) into n from orders where restaurant_id = social;
  r := r || ' social=' || n;

  raise exception 'RESULTADOS (todo se deshace): %', r;
end $$;
