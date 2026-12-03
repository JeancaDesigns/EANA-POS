-- PRUEBA de 20261203000300_taller_ventas_inventario.sql (la corre "Probar SQL"; se deshace sola).
begin;
-- ============================================================================
-- Taller, segunda parte (2026-12-03): inventario con IMEI, venta de mostrador y repuestos
-- que salen del inventario. Además OMEGA (servicio técnico) deja de usar la Caja con cierre
-- diario: cada pago queda en su orden o su venta, y la pantalla Resumen los suma.
--
-- • taller_productos: celulares, accesorios, repuestos y servicios (código de barras, costo,
--   precio, stock, mínimo). con_imei = se controla unidad por unidad (taller_unidades) y su stock
--   es el número de unidades disponibles. Los de categoría 'Servicios' no llevan stock.
-- • taller_ventas + taller_venta_items: venta de mostrador; la hace taller_vender(jsonb) de una
--   sola vez (descuenta stock, marca vendido cada IMEI, número consecutivo).
-- • taller_items.producto_id: un repuesto de una orden que sale del inventario (−stock al
--   agregarlo, +stock al quitarlo).
--
-- Deshacer: drop function public.taller_vender(jsonb); drop table taller_venta_items, taller_ventas,
--   taller_unidades (después de quitar los triggers), taller_productos; alter table taller_items drop column producto_id;
--   update restaurants set modules = array['taller','caja','admin'] where slug = 'omega';
-- ============================================================================

create table if not exists public.taller_productos (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  nombre text not null,
  categoria text not null default 'Accesorios',
  codigo text,
  costo numeric not null default 0,
  precio numeric not null default 0,
  stock numeric not null default 0,
  minimo numeric not null default 0,
  con_imei boolean not null default false,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists taller_productos_rest on public.taller_productos (restaurant_id, categoria, nombre);
create unique index if not exists taller_productos_codigo on public.taller_productos (restaurant_id, codigo) where coalesce(codigo, '') <> '';

create table if not exists public.taller_unidades (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  producto_id uuid not null references public.taller_productos(id) on delete cascade,
  imei text not null,
  costo numeric,
  estado text not null default 'disponible' check (estado in ('disponible', 'vendido')),
  venta_id uuid,
  created_at timestamptz not null default now(),
  vendido_at timestamptz,
  unique (restaurant_id, imei)
);
create index if not exists taller_unidades_producto on public.taller_unidades (producto_id, estado);

create table if not exists public.taller_ventas (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  numero int not null,
  cliente_id uuid references public.taller_clientes(id) on delete set null,
  total numeric not null default 0,
  efectivo numeric not null default 0,
  transferencia numeric not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references public.users(id) on delete set null,
  unique (restaurant_id, numero)
);
create index if not exists taller_ventas_rest on public.taller_ventas (restaurant_id, created_at desc);

create table if not exists public.taller_venta_items (
  id uuid primary key default gen_random_uuid(),
  venta_id uuid not null references public.taller_ventas(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  producto_id uuid references public.taller_productos(id) on delete set null,
  unidad_id uuid references public.taller_unidades(id) on delete set null,
  descripcion text not null,
  cantidad numeric not null default 1,
  precio numeric not null default 0,
  costo numeric not null default 0
);
create index if not exists taller_venta_items_venta on public.taller_venta_items (venta_id);

alter table public.taller_items add column if not exists producto_id uuid references public.taller_productos(id) on delete set null;

-- Cada local solo ve lo suyo (el dev, todo)
do $pol$
declare t text;
begin
  foreach t in array array['taller_productos', 'taller_unidades', 'taller_ventas', 'taller_venta_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_local', t);
    execute format('create policy %I on public.%I for all to authenticated
      using ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()))
      with check ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()))', t || '_local', t);
  end loop;
end $pol$;

-- Stock de los productos con IMEI = unidades disponibles
create or replace function public.taller_stock_unidades()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare p uuid := coalesce(new.producto_id, old.producto_id);
begin
  update public.taller_productos set stock = (select count(*) from public.taller_unidades where producto_id = p and estado = 'disponible') where id = p;
  if tg_op = 'UPDATE' and old.producto_id is distinct from new.producto_id then
    update public.taller_productos set stock = (select count(*) from public.taller_unidades where producto_id = old.producto_id and estado = 'disponible') where id = old.producto_id;
  end if;
  return null;
end $$;
drop trigger if exists taller_unidades_stock on public.taller_unidades;
create trigger taller_unidades_stock after insert or update or delete on public.taller_unidades
  for each row execute function public.taller_stock_unidades();

-- Un repuesto de una orden sale del inventario (y vuelve si se quita)
create or replace function public.taller_items_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' and new.producto_id is not null then
    update public.taller_productos set stock = stock - new.cantidad where id = new.producto_id and not con_imei and categoria <> 'Servicios';
  elsif tg_op = 'DELETE' and old.producto_id is not null then
    update public.taller_productos set stock = stock + old.cantidad where id = old.producto_id and not con_imei and categoria <> 'Servicios';
  end if;
  return null;
end $$;
drop trigger if exists taller_items_inventario on public.taller_items;
create trigger taller_items_inventario after insert or delete on public.taller_items
  for each row execute function public.taller_items_stock();

-- Venta de mostrador de una sola vez:
-- p = {"cliente": {"telefono","nombre"} | null, "efectivo": n, "transferencia": n,
--      "items": [{"producto_id", "unidad_id"?, "cantidad", "precio"}]}
-- Corre con los permisos de quien vende (RLS): solo puede vender en su propio local.
create or replace function public.taller_vender(p jsonb)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  rid uuid := public.current_restaurant_id();
  v_id uuid; v_num int; cli uuid; it jsonb; prod record; uni record;
  v_total numeric := 0; cant numeric; v_precio numeric;
begin
  if rid is null then raise exception 'No hay un negocio elegido'; end if;
  if jsonb_array_length(coalesce(p->'items', '[]')) = 0 then raise exception 'La venta no tiene productos'; end if;

  if coalesce(trim(p->'cliente'->>'telefono'), '') <> '' then
    insert into public.taller_clientes (restaurant_id, telefono, nombre)
    values (rid, regexp_replace(p->'cliente'->>'telefono', '\D', '', 'g'), coalesce(nullif(trim(p->'cliente'->>'nombre'), ''), 'Cliente'))
    on conflict (restaurant_id, telefono) do update set nombre = coalesce(nullif(trim(excluded.nombre), 'Cliente'), taller_clientes.nombre)
    returning id into cli;
  end if;

  perform pg_advisory_xact_lock(hashtext('taller-venta:' || rid::text));
  select coalesce(max(numero), 0) + 1 into v_num from public.taller_ventas where restaurant_id = rid;
  insert into public.taller_ventas (restaurant_id, numero, cliente_id, efectivo, transferencia, created_by)
  values (rid, v_num, cli, coalesce((p->>'efectivo')::numeric, 0), coalesce((p->>'transferencia')::numeric, 0),
          (select u.id from public.users u where u.auth_user_id = auth.uid() and u.restaurant_id = rid limit 1))
  returning id into v_id;

  for it in select * from jsonb_array_elements(p->'items') loop
    select * into prod from public.taller_productos where id = (it->>'producto_id')::uuid and restaurant_id = rid for update;
    if not found then raise exception 'Producto no encontrado'; end if;
    cant := greatest(1, coalesce((it->>'cantidad')::numeric, 1));
    v_precio := coalesce((it->>'precio')::numeric, prod.precio);
    if prod.con_imei then
      select * into uni from public.taller_unidades
        where id = (it->>'unidad_id')::uuid and producto_id = prod.id and estado = 'disponible' for update;
      if not found then raise exception 'Elige el IMEI de % (o ya se vendió)', prod.nombre; end if;
      update public.taller_unidades set estado = 'vendido', venta_id = v_id, vendido_at = now() where id = uni.id;
      insert into public.taller_venta_items (venta_id, restaurant_id, producto_id, unidad_id, descripcion, cantidad, precio, costo)
      values (v_id, rid, prod.id, uni.id, prod.nombre || ' · IMEI ' || uni.imei, 1, v_precio, coalesce(uni.costo, prod.costo));
      v_total := v_total + v_precio;
    else
      if prod.categoria <> 'Servicios' then
        if prod.stock < cant then raise exception 'Solo hay % de %', prod.stock, prod.nombre; end if;
        update public.taller_productos set stock = stock - cant where id = prod.id;
      end if;
      insert into public.taller_venta_items (venta_id, restaurant_id, producto_id, descripcion, cantidad, precio, costo)
      values (v_id, rid, prod.id, prod.nombre, cant, v_precio, prod.costo);
      v_total := v_total + cant * v_precio;
    end if;
  end loop;

  if coalesce((p->>'efectivo')::numeric, 0) + coalesce((p->>'transferencia')::numeric, 0) <> v_total then
    raise exception 'El pago (% + %) no suma el total %', coalesce((p->>'efectivo')::numeric, 0), coalesce((p->>'transferencia')::numeric, 0), v_total;
  end if;
  update public.taller_ventas set total = v_total where id = v_id;
  return jsonb_build_object('id', v_id, 'numero', v_num, 'total', v_total);
end $$;
revoke all on function public.taller_vender(jsonb) from public, anon;
grant execute on function public.taller_vender(jsonb) to authenticated;

-- OMEGA: sin Caja con cierre diario (los pagos quedan en cada orden o venta; ver Resumen)
update public.restaurants set modules = array_remove(modules, 'caja') where slug = 'omega';

do $$
declare demo uuid := (select id from public.restaurants where slug = 'demo-qa');
  uid uuid; cel uuid; acc uuid; srv uuid; u1 uuid; u2 uuid; cli uuid; ord uuid; it uuid; r jsonb; res text := ''; n numeric;
begin
  select auth_user_id into uid from public.users where restaurant_id = demo and active and auth_user_id is not null limit 1;
  insert into public.restaurante_actual (auth_user_id, restaurant_id) values (uid, demo)
    on conflict (auth_user_id) do update set restaurant_id = excluded.restaurant_id;
  insert into public.taller_productos (restaurant_id, nombre, categoria, costo, precio, con_imei) values (demo, 'Galaxy A15', 'Celulares', 520000, 649000, true) returning id into cel;
  insert into public.taller_productos (restaurant_id, nombre, categoria, costo, precio, stock) values (demo, 'Vidrio 9D', 'Accesorios', 2500, 15000, 5) returning id into acc;
  insert into public.taller_productos (restaurant_id, nombre, categoria, precio) values (demo, 'Instalación', 'Servicios', 5000) returning id into srv;
  insert into public.taller_unidades (restaurant_id, producto_id, imei) values (demo, cel, '111') returning id into u1;
  insert into public.taller_unidades (restaurant_id, producto_id, imei) values (demo, cel, '222') returning id into u2;
  res := res || E'\n1 stock celular por IMEI: ' || (select stock from public.taller_productos where id = cel) || ' (2)';
  insert into public.taller_clientes (restaurant_id, nombre, telefono) values (demo, 'P', '3009990000') returning id into cli;
  insert into public.taller_ordenes (restaurant_id, cliente_id) values (demo, cli) returning id into ord;
  insert into public.taller_items (orden_id, restaurant_id, tipo, descripcion, producto_id, cantidad, precio) values (ord, demo, 'repuesto', 'Vidrio', acc, 1, 15000) returning id into it;
  res := res || E'\n2 repuesto en orden descuenta: ' || (select stock from public.taller_productos where id = acc) || ' (4)';
  delete from public.taller_items where id = it;
  res := res || E'\n3 al quitarlo vuelve: ' || (select stock from public.taller_productos where id = acc) || ' (5)';

  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.taller_vender(jsonb_build_object('cliente', jsonb_build_object('telefono', '300 111 2233', 'nombre', 'Mauricio'), 'efectivo', 684000, 'transferencia', 0,
    'items', jsonb_build_array(jsonb_build_object('producto_id', cel, 'unidad_id', u1), jsonb_build_object('producto_id', acc, 'cantidad', 2), jsonb_build_object('producto_id', srv))));
  res := res || E'\n4 venta: numero ' || (r->>'numero') || ' total ' || (r->>'total') || ' (684000)';
  begin
    perform public.taller_vender(jsonb_build_object('efectivo', 649000, 'items', jsonb_build_array(jsonb_build_object('producto_id', cel, 'unidad_id', u1))));
    res := res || E'\n5 IMEI ya vendido: FALLA (dejó)';
  exception when others then res := res || E'\n5 IMEI ya vendido: OK bloquea (' || sqlerrm || ')'; end;
  begin
    perform public.taller_vender(jsonb_build_object('efectivo', 1, 'items', jsonb_build_array(jsonb_build_object('producto_id', acc))));
    res := res || E'\n6 pago no cuadra: FALLA (dejó)';
  exception when others then res := res || E'\n6 pago no cuadra: OK bloquea (' || sqlerrm || ')'; end;
  begin
    perform public.taller_vender(jsonb_build_object('efectivo', 150000, 'items', jsonb_build_array(jsonb_build_object('producto_id', acc, 'cantidad', 10))));
    res := res || E'\n7 sin stock: FALLA (dejó)';
  exception when others then res := res || E'\n7 sin stock: OK bloquea (' || sqlerrm || ')'; end;
  reset role;
  res := res || E'\n8 despues: celular ' || (select stock from public.taller_productos where id = cel) || ' (1), vidrio ' || (select stock from public.taller_productos where id = acc) || ' (3), unidad 111 ' || (select estado from public.taller_unidades where id = u1);
  res := res || E'\n9 items de la venta: ' || (select string_agg(descripcion || ' x' || cantidad || ' $' || precio, '; ') from public.taller_venta_items where venta_id = (r->>'id')::uuid);
  res := res || E'\n10 omega modulos: ' || (select modules::text from public.restaurants where slug = 'omega');
  raise exception 'RESULTADOS%', res;
end $$;
