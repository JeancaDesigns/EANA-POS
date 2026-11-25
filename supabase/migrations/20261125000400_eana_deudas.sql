-- ============================================================================
-- EANA Cloud: resumen de deudas (fiados) para los avisos (2026-11-25). SOLO LECTURA, con la llave del puente
-- (eana_puente, ver 20261125000200_eana_metricas.sql). Devuelve cada deudor con saldo y su último abono.
-- Deshacer: drop function if exists public.eana_deudas(text, text);
-- ============================================================================
create or replace function public.eana_deudas(p_llave text, p_restaurante text)
returns table (nombre text, saldo numeric, desde timestamptz, ultimo_abono timestamptz)
language plpgsql stable security definer set search_path = public, extensions as $$
declare r uuid;
begin
  if p_llave is null or not exists (select 1 from public.eana_puente
      where huella = encode(extensions.digest(p_llave, 'sha256'), 'hex')) then
    raise exception 'Llave no válida' using errcode = '28000';
  end if;
  select id into r from public.restaurants where slug = p_restaurante;
  if r is null then raise exception 'Restaurante no encontrado' using errcode = 'P0002'; end if;
  return query
  select d.name, d.total_debt, d.created_at, max(m.created_at) filter (where m.type = 'payment')
  from public.debtors d left join public.debt_movements m on m.debtor_id = d.id
  where d.restaurant_id = r and d.total_debt > 0
  group by d.id order by d.total_debt desc;
end;
$$;
revoke all on function public.eana_deudas(text, text) from public;
grant execute on function public.eana_deudas(text, text) to anon, authenticated;
