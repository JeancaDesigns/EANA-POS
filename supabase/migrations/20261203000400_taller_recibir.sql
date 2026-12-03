-- ============================================================================
-- Taller: recibir mercancía escaneando (2026-12-03).
-- taller_recibir(p) suma de una vez lo que se escaneó en Inventario › Recibir mercancía:
--   p = {"items": [{"producto_id", "cantidad"?, "costo"?, "imeis"?: [..]}]}
-- Sin IMEI: stock + cantidad (y el costo nuevo, si viene). Con IMEI: una unidad por IMEI.
-- Corre con los permisos de quien recibe (RLS): solo en su propio negocio.
--
-- Deshacer: drop function public.taller_recibir(jsonb);
-- ============================================================================
create or replace function public.taller_recibir(p jsonb)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  rid uuid := public.current_restaurant_id();
  it jsonb; prod record; v_imei text; unidades int := 0; sumados numeric := 0; repetidos text[] := '{}';
begin
  if rid is null then raise exception 'No hay un negocio elegido'; end if;
  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]')) loop
    select * into prod from public.taller_productos where id = (it->>'producto_id')::uuid and restaurant_id = rid for update;
    if not found then raise exception 'Producto no encontrado'; end if;
    if prod.con_imei then
      for v_imei in select regexp_replace(x, '\s', '', 'g') from jsonb_array_elements_text(coalesce(it->'imeis', '[]')) x loop
        if exists (select 1 from public.taller_unidades where restaurant_id = rid and taller_unidades.imei = v_imei) then
          repetidos := repetidos || v_imei;
        else
          insert into public.taller_unidades (restaurant_id, producto_id, imei, costo)
          values (rid, prod.id, v_imei, coalesce(nullif((it->>'costo')::numeric, 0), prod.costo));
          unidades := unidades + 1;
        end if;
      end loop;
    elsif prod.categoria <> 'Servicios' then
      update public.taller_productos
        set stock = stock + greatest(0, coalesce((it->>'cantidad')::numeric, 0)),
            costo = coalesce(nullif((it->>'costo')::numeric, 0), costo)
        where id = prod.id;
      sumados := sumados + greatest(0, coalesce((it->>'cantidad')::numeric, 0));
    end if;
  end loop;
  return jsonb_build_object('unidades', unidades, 'sumados', sumados, 'repetidos', to_jsonb(repetidos));
end $$;
revoke all on function public.taller_recibir(jsonb) from public, anon;
grant execute on function public.taller_recibir(jsonb) to authenticated;
