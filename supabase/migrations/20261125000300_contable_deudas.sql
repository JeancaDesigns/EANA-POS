-- ============================================================================
-- EANA Cuentas: deudas (fiados) de cada restaurante (2026-11-25).
--
-- Son LAS MISMAS deudas del POS (debtors + debt_movements): un abono hecho en Cuentas aparece en la caja del
-- POS y al revés. Igual que el POS: debtors.total_debt es el saldo y cada fiado/abono es un movimiento
-- ('debt' suma, 'payment' resta). Aquí todo pasa por funciones que hacen el movimiento y el saldo en una
-- sola operación (con bloqueo de la fila), y solo para restaurantes a los que la persona tiene acceso
-- (contable_ve). Los abonos hechos desde Cuentas no tocan la caja del POS (no entran al cajón).
--
-- Deshacer: drop function if exists public.contable_deudores(uuid), public.contable_deuda_historial(uuid),
--   public.contable_deudor_guardar(uuid, uuid, text, text, numeric, text), public.contable_deuda_mover(uuid, text, numeric, text),
--   public.contable_deuda_anular(uuid), public.contable_deudor_borrar(uuid);
-- ============================================================================

-- Quién hizo el movimiento desde Cuentas (para la nota)
create or replace function public.contable_quien()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select nombre from public.contable_perfiles where auth_user_id = auth.uid()), 'Cuentas')
$$;
revoke all on function public.contable_quien() from public, anon, authenticated;

-- Deudores del restaurante, con su último movimiento
create or replace function public.contable_deudores(p_restaurante uuid)
returns table (id uuid, nombre text, telefono text, saldo numeric, creado timestamptz,
  ultimo timestamptz, ultimo_abono timestamptz, movimientos bigint, fiado_total numeric, abonado_total numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.contable_ve(p_restaurante) then raise exception 'No tiene acceso a ese restaurante'; end if;
  return query
  select d.id, d.name, d.phone, coalesce(d.total_debt, 0), d.created_at,
    max(m.created_at), max(m.created_at) filter (where m.type = 'payment'), count(m.id),
    coalesce(sum(m.amount) filter (where m.type = 'debt'), 0), coalesce(sum(m.amount) filter (where m.type = 'payment'), 0)
  from public.debtors d
  left join public.debt_movements m on m.debtor_id = d.id
  where d.restaurant_id = p_restaurante
  group by d.id
  order by coalesce(d.total_debt, 0) desc, d.name;
end;
$$;

-- Historial de un deudor
create or replace function public.contable_deuda_historial(p_deudor uuid)
returns table (id uuid, tipo text, monto numeric, nota text, fecha timestamptz, pedido uuid)
language plpgsql stable security definer set search_path = public as $$
declare r uuid := (select restaurant_id from public.debtors where debtors.id = p_deudor);
begin
  if r is null or not public.contable_ve(r) then raise exception 'No tiene acceso a esa deuda'; end if;
  return query select m.id, m.type, m.amount, m.note, m.created_at, m.order_id
    from public.debt_movements m where m.debtor_id = p_deudor order by m.created_at desc;
end;
$$;

-- Crear deudor (con deuda inicial opcional) o editar nombre/teléfono. Devuelve el id.
create or replace function public.contable_deudor_guardar(p_id uuid, p_restaurante uuid, p_nombre text, p_telefono text,
  p_monto numeric, p_nota text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  nombre text := trim(coalesce(p_nombre, ''));
  nuevo uuid;
  r uuid;
begin
  if length(nombre) < 2 then raise exception 'Escriba el nombre'; end if;
  if p_id is not null then
    select restaurant_id into r from public.debtors where id = p_id;
    if r is null or not public.contable_ve(r) then raise exception 'No tiene acceso a esa deuda'; end if;
    if exists (select 1 from public.debtors where restaurant_id = r and lower(name) = lower(nombre) and id <> p_id) then
      raise exception 'Ya hay otro deudor con ese nombre';
    end if;
    update public.debtors set name = nombre, phone = nullif(trim(coalesce(p_telefono, '')), '') where id = p_id;
    return p_id;
  end if;
  if not public.contable_ve(p_restaurante) then raise exception 'No tiene acceso a ese restaurante'; end if;
  if exists (select 1 from public.debtors where restaurant_id = p_restaurante and lower(name) = lower(nombre)) then
    raise exception 'Ya hay un deudor con ese nombre: agréguele la deuda a él';
  end if;
  insert into public.debtors (restaurant_id, name, phone, total_debt)
  values (p_restaurante, nombre, nullif(trim(coalesce(p_telefono, '')), ''), 0) returning id into nuevo;
  if coalesce(p_monto, 0) > 0 then
    perform public.contable_deuda_mover(nuevo, 'debt', p_monto, p_nota);
  end if;
  return nuevo;
end;
$$;

-- Agregar deuda ('debt') o abonar ('payment'). El abono no puede pasar del saldo. Devuelve el saldo nuevo.
create or replace function public.contable_deuda_mover(p_deudor uuid, p_tipo text, p_monto numeric, p_nota text)
returns numeric language plpgsql security definer set search_path = public as $$
declare
  d public.debtors;
  monto numeric := round(coalesce(p_monto, 0));
  saldo numeric;
begin
  select * into d from public.debtors where id = p_deudor for update;
  if d.id is null or not public.contable_ve(d.restaurant_id) then raise exception 'No tiene acceso a esa deuda'; end if;
  if p_tipo not in ('debt', 'payment') then raise exception 'Tipo no válido'; end if;
  if monto <= 0 then raise exception 'El valor debe ser mayor que cero'; end if;
  if p_tipo = 'payment' then
    if coalesce(d.total_debt, 0) <= 0 then raise exception 'Esa persona no debe nada'; end if;
    monto := least(monto, d.total_debt);
  end if;
  saldo := coalesce(d.total_debt, 0) + case when p_tipo = 'debt' then monto else -monto end;
  insert into public.debt_movements (debtor_id, type, amount, note)
  values (p_deudor, p_tipo, monto,
    concat_ws(' · ', nullif(trim(coalesce(p_nota, '')), ''), 'Cuentas: ' || public.contable_quien()));
  update public.debtors set total_debt = saldo where id = p_deudor;
  return saldo;
end;
$$;

-- Anular un movimiento hecho por error (solo los que no vienen de un pedido del POS): revierte el saldo.
create or replace function public.contable_deuda_anular(p_movimiento uuid)
returns numeric language plpgsql security definer set search_path = public as $$
declare
  m public.debt_movements;
  d public.debtors;
  saldo numeric;
begin
  select * into m from public.debt_movements where id = p_movimiento;
  if m.id is null then raise exception 'Ese movimiento no existe'; end if;
  select * into d from public.debtors where id = m.debtor_id for update;
  if not public.contable_ve(d.restaurant_id) then raise exception 'No tiene acceso a esa deuda'; end if;
  if m.order_id is not null then raise exception 'Ese fiado viene de un pedido del POS: corríjalo con un abono o un ajuste'; end if;
  saldo := coalesce(d.total_debt, 0) - case when m.type = 'debt' then m.amount else -m.amount end;
  if saldo < 0 then raise exception 'Anularlo dejaría la deuda en negativo'; end if;
  delete from public.debt_movements where id = p_movimiento;
  update public.debtors set total_debt = saldo where id = d.id;
  return saldo;
end;
$$;

-- Borrar un deudor sin saldo ni historial de pedidos (p. ej. creado por error)
create or replace function public.contable_deudor_borrar(p_deudor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare d public.debtors;
begin
  select * into d from public.debtors where id = p_deudor for update;
  if d.id is null or not public.contable_ve(d.restaurant_id) then raise exception 'No tiene acceso a esa deuda'; end if;
  if coalesce(d.total_debt, 0) <> 0 then raise exception 'Solo se puede borrar a quien no debe nada'; end if;
  if exists (select 1 from public.debt_movements where debtor_id = p_deudor and order_id is not null) then
    raise exception 'Tiene fiados de pedidos del POS: se conserva para el historial';
  end if;
  delete from public.debt_movements where debtor_id = p_deudor;
  delete from public.debtors where id = p_deudor;
end;
$$;

revoke all on function public.contable_deudores(uuid), public.contable_deuda_historial(uuid),
  public.contable_deudor_guardar(uuid, uuid, text, text, numeric, text), public.contable_deuda_mover(uuid, text, numeric, text),
  public.contable_deuda_anular(uuid), public.contable_deudor_borrar(uuid) from public, anon;
grant execute on function public.contable_deudores(uuid), public.contable_deuda_historial(uuid),
  public.contable_deudor_guardar(uuid, uuid, text, text, numeric, text), public.contable_deuda_mover(uuid, text, numeric, text),
  public.contable_deuda_anular(uuid), public.contable_deudor_borrar(uuid) to authenticated;
