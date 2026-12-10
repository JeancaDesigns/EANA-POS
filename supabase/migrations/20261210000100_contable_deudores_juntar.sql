-- ============================================================================
-- EANA Cuentas: juntar deudores repetidos (2026-12-10).
--
-- En el afán, la misma persona queda con varios nombres ("Yoba" y "Yova", "Jeanca" y "Jeanca Manosalva").
-- Cuentas avisa cuáles podrían ser la misma persona y deja juntarlas o marcarlas como distintas:
--   · contable_deudores_juntar: pasa todo el historial (fiados y abonos, también los de pedidos del POS) al
--     deudor que queda, suma los saldos y borra los otros. No se pierde ningún movimiento.
--   · contable_deudores_distintos (tabla) + contable_deudores_separar: "son personas distintas", para no
--     volver a preguntar por ese par. Se borra solo si se borra alguno de los dos.
--
-- Deshacer: drop function if exists public.contable_deudores_juntar(uuid, uuid[], text),
--   public.contable_deudores_separar(uuid[]), public.contable_deudores_distintos_lista(uuid);
--   drop table if exists public.contable_deudores_distintos;
-- ============================================================================

create table if not exists public.contable_deudores_distintos (
  deudor_a uuid not null references public.debtors(id) on delete cascade,
  deudor_b uuid not null references public.debtors(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  creado timestamptz not null default now(),
  primary key (deudor_a, deudor_b),
  check (deudor_a < deudor_b)
);
create index if not exists contable_deudores_distintos_rest on public.contable_deudores_distintos (restaurant_id);
create index if not exists contable_deudores_distintos_b on public.contable_deudores_distintos (deudor_b);
-- Solo se usa por las funciones de abajo (security definer): sin políticas, nadie la lee directo.
alter table public.contable_deudores_distintos enable row level security;
revoke all on public.contable_deudores_distintos from public, anon, authenticated;

-- Pares ya marcados como personas distintas
create or replace function public.contable_deudores_distintos_lista(p_restaurante uuid)
returns table (a uuid, b uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.contable_ve(p_restaurante) then raise exception 'No tiene acceso a ese restaurante'; end if;
  return query select x.deudor_a, x.deudor_b from public.contable_deudores_distintos x where x.restaurant_id = p_restaurante;
end;
$$;

-- Marcar un grupo como personas distintas (todos los pares entre ellos)
create or replace function public.contable_deudores_separar(p_deudores uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare
  r uuid;
  n int;
begin
  select min(restaurant_id::text)::uuid, count(distinct restaurant_id) into r, n from public.debtors where id = any(p_deudores);
  if r is null or n <> 1 or not public.contable_ve(r) then raise exception 'No tiene acceso a esas deudas'; end if;
  insert into public.contable_deudores_distintos (deudor_a, deudor_b, restaurant_id)
  select least(x.id, y.id), greatest(x.id, y.id), r
  from public.debtors x join public.debtors y on x.id < y.id
  where x.id = any(p_deudores) and y.id = any(p_deudores)
  on conflict do nothing;
end;
$$;

-- Juntar: todo pasa a p_destino (con el nombre p_nombre si se da) y los demás se borran. Devuelve el saldo.
create or replace function public.contable_deudores_juntar(p_destino uuid, p_otros uuid[], p_nombre text)
returns numeric language plpgsql security definer set search_path = public as $$
declare
  d public.debtors;
  otros uuid[] := array(select distinct x from unnest(coalesce(p_otros, '{}')) x where x <> p_destino);
  nombre text := trim(coalesce(p_nombre, ''));
  saldo numeric;
  tel text;
begin
  select * into d from public.debtors where id = p_destino for update;
  if d.id is null or not public.contable_ve(d.restaurant_id) then raise exception 'No tiene acceso a esa deuda'; end if;
  if cardinality(otros) = 0 then raise exception 'Elija al menos otro nombre para juntar'; end if;
  perform 1 from public.debtors where id = any(otros) for update;
  if (select count(*) from public.debtors where id = any(otros) and restaurant_id = d.restaurant_id) <> cardinality(otros) then
    raise exception 'Esas deudas no son del mismo restaurante';
  end if;
  if nombre = '' then nombre := d.name; end if;
  if length(nombre) < 2 then raise exception 'Escriba el nombre'; end if;
  if exists (select 1 from public.debtors where restaurant_id = d.restaurant_id and lower(name) = lower(nombre)
             and id <> p_destino and not (id = any(otros))) then
    raise exception 'Ya hay otro deudor con ese nombre';
  end if;

  saldo := coalesce(d.total_debt, 0) + coalesce((select sum(coalesce(total_debt, 0)) from public.debtors where id = any(otros)), 0);
  tel := coalesce(d.phone, (select phone from public.debtors where id = any(otros) and phone is not null
                            order by total_debt desc nulls last limit 1));

  update public.debt_movements set debtor_id = p_destino where debtor_id = any(otros);
  delete from public.debtors where id = any(otros);
  update public.debtors set name = nombre, phone = tel, total_debt = saldo,
    created_at = least(d.created_at, coalesce((select min(created_at) from public.debt_movements where debtor_id = p_destino), d.created_at))
  where id = p_destino;
  return saldo;
end;
$$;

revoke all on function public.contable_deudores_juntar(uuid, uuid[], text), public.contable_deudores_separar(uuid[]),
  public.contable_deudores_distintos_lista(uuid) from public, anon;
grant execute on function public.contable_deudores_juntar(uuid, uuid[], text), public.contable_deudores_separar(uuid[]),
  public.contable_deudores_distintos_lista(uuid) to authenticated;
