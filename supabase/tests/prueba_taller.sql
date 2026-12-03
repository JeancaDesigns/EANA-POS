-- PRUEBA de 20261203000100_taller.sql (la corre "Probar SQL"; se deshace sola).
begin;
-- ============================================================================
-- Taller: servicio técnico (2026-12-03). Primera parte.
-- Para locales que reciben equipos para arreglar (celulares, tablets, PC…): se registra el
-- cliente, el equipo (marca, modelo, IMEI/serie, cómo llega, qué deja), la falla, el presupuesto
-- y los abonos; la orden pasa por estados hasta que se entrega. El cliente ve cómo va su equipo
-- con el enlace que se le manda por WhatsApp (no hay impresora): taller_estado(codigo).
-- Se activa con el módulo 'taller' en restaurants.modules (Dev › Datos › Tipo de negocio).
--
-- Abonos y cobros: en efectivo entran a la caja abierta como movimiento 'income' (igual que el
-- abono de un fiado); por transferencia solo quedan en la orden.
--
-- Deshacer (si no hay datos que conservar):
--   drop function if exists public.taller_estado(text), public.taller_numero();
--   drop table if exists public.taller_eventos, public.taller_pagos, public.taller_items,
--     public.taller_ordenes, public.taller_clientes;
-- ============================================================================

create table if not exists public.taller_clientes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  nombre text not null,
  telefono text not null,
  cedula text,
  created_at timestamptz not null default now(),
  unique (restaurant_id, telefono)
);

create table if not exists public.taller_ordenes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  numero int not null,
  codigo text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  cliente_id uuid not null references public.taller_clientes(id) on delete restrict,
  tipo_equipo text not null default 'Celular',
  marca text,
  modelo text,
  imei text,
  color text,
  clave text,                       -- clave o patrón para probar; se borra al entregar
  estado_fisico text[] not null default '{}',
  accesorios text[] not null default '{}',
  falla text,
  diagnostico text,
  presupuesto numeric not null default 0,
  estado text not null default 'recibido'
    check (estado in ('recibido', 'diagnostico', 'espera', 'reparacion', 'listo', 'entregado', 'devuelto')),
  tecnico text,
  entrega_estimada date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  entregado_at timestamptz,
  unique (restaurant_id, numero)
);
create index if not exists taller_ordenes_rest on public.taller_ordenes (restaurant_id, estado, created_at desc);
create index if not exists taller_ordenes_imei on public.taller_ordenes (restaurant_id, imei);

create table if not exists public.taller_items (
  id uuid primary key default gen_random_uuid(),
  orden_id uuid not null references public.taller_ordenes(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  tipo text not null default 'servicio' check (tipo in ('repuesto', 'servicio')),
  descripcion text not null,
  cantidad numeric not null default 1,
  costo numeric not null default 0,
  precio numeric not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists taller_items_orden on public.taller_items (orden_id);

create table if not exists public.taller_pagos (
  id uuid primary key default gen_random_uuid(),
  orden_id uuid not null references public.taller_ordenes(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  monto numeric not null check (monto > 0),
  metodo text not null check (metodo in ('efectivo', 'transferencia')),
  created_at timestamptz not null default now(),
  created_by uuid references public.users(id) on delete set null
);
create index if not exists taller_pagos_orden on public.taller_pagos (orden_id);

create table if not exists public.taller_eventos (
  id uuid primary key default gen_random_uuid(),
  orden_id uuid not null references public.taller_ordenes(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  texto text not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.users(id) on delete set null
);
create index if not exists taller_eventos_orden on public.taller_eventos (orden_id, created_at desc);

-- Número de orden consecutivo por local (OS-0001, OS-0002…)
create or replace function public.taller_numero()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtext('taller:' || new.restaurant_id::text));
  select coalesce(max(numero), 0) + 1 into new.numero from public.taller_ordenes where restaurant_id = new.restaurant_id;
  return new;
end $$;
drop trigger if exists taller_ordenes_numero on public.taller_ordenes;
create trigger taller_ordenes_numero before insert on public.taller_ordenes
  for each row execute function public.taller_numero();

-- Cada local solo ve lo suyo (el dev, todo)
do $pol$
declare t text;
begin
  foreach t in array array['taller_clientes', 'taller_ordenes', 'taller_items', 'taller_pagos', 'taller_eventos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_local', t);
    execute format('create policy %I on public.%I for all to authenticated
      using ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()))
      with check ((select public.is_dev()) or restaurant_id = (select public.current_restaurant_id()))', t || '_local', t);
  end loop;
end $pol$;

-- Lo que ve el cliente con el enlace de WhatsApp: solo esa orden, sin cédula, clave ni costos.
create or replace function public.taller_estado(p_codigo text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'local', r.name, 'slug', r.slug, 'logo_url', r.logo_url, 'whatsapp', r.whatsapp,
    'numero', o.numero, 'equipo', trim(concat_ws(' ', o.marca, o.modelo)), 'tipo_equipo', o.tipo_equipo,
    'estado', o.estado, 'entrega_estimada', o.entrega_estimada, 'recibido', o.created_at, 'entregado', o.entregado_at,
    'total', coalesce(nullif((select sum(i.cantidad * i.precio) from public.taller_items i where i.orden_id = o.id), 0), o.presupuesto),
    'abonado', coalesce((select sum(p.monto) from public.taller_pagos p where p.orden_id = o.id), 0))
  from public.taller_ordenes o join public.restaurants r on r.id = o.restaurant_id
  where o.codigo = upper(trim(p_codigo))
$$;
revoke all on function public.taller_estado(text) from public;
grant execute on function public.taller_estado(text) to anon, authenticated;

do $$
declare demo uuid := (select id from public.restaurants where slug = 'demo-qa');
  cli uuid; o1 uuid; o2 uuid; n1 int; n2 int; cod text; est jsonb; res text := '';
begin
  insert into public.taller_clientes (restaurant_id, nombre, telefono) values (demo, 'Prueba', '3000000000') returning id into cli;
  insert into public.taller_ordenes (restaurant_id, cliente_id, marca, modelo, imei, presupuesto, clave)
    values (demo, cli, 'Samsung', 'A15', '356789104523871', 180000, '1234') returning id, numero, codigo into o1, n1, cod;
  insert into public.taller_ordenes (restaurant_id, cliente_id, marca, modelo) values (demo, cli, 'iPhone', '11') returning id, numero into o2, n2;
  res := res || E'\n1 numeros: ' || n1 || ', ' || n2;
  est := public.taller_estado(lower(cod));
  res := res || E'\n2 estado sin items: total ' || (est->>'total') || ' abonado ' || (est->>'abonado') || ' equipo ' || (est->>'equipo');
  insert into public.taller_items (orden_id, restaurant_id, tipo, descripcion, costo, precio) values (o1, demo, 'repuesto', 'Pantalla', 95000, 140000), (o1, demo, 'servicio', 'Mano de obra', 0, 40000);
  insert into public.taller_pagos (orden_id, restaurant_id, monto, metodo) values (o1, demo, 70000, 'efectivo');
  est := public.taller_estado(cod);
  res := res || E'\n3 estado con items: total ' || (est->>'total') || ' abonado ' || (est->>'abonado');
  res := res || E'\n4 no expone clave/cedula: ' || case when est ? 'clave' or est ? 'cedula' or est ? 'imei' then 'FALLA' else 'OK' end;
  res := res || E'\n5 codigo inexistente: ' || coalesce(public.taller_estado('NOEXISTE')::text, 'null OK');
  set local role anon;
  res := res || E'\n6 anon ve ordenes: ' || (select count(*) from public.taller_ordenes) || ' (debe ser 0)';
  res := res || E'\n7 anon usa taller_estado: ' || case when public.taller_estado(cod) is not null then 'OK' else 'FALLA' end;
  reset role;
  begin
    insert into public.taller_ordenes (restaurant_id, cliente_id, estado) values (demo, cli, 'otro');
    res := res || E'\n8 estado invalido: FALLA (dejó)';
  exception when others then res := res || E'\n8 estado invalido: OK bloquea'; end;
  raise exception 'RESULTADOS%', res;
end $$;
