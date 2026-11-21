-- ============================================================================
-- Opciones con precio extra (2026-11-21). Una opción de un producto puede llevar en su texto
-- "(+$3.000)", p. ej. "Michelada (+$3.000)": al guardar la línea, unit_price = precio del producto
-- + ese valor. El POS calcula lo mismo en el carrito (src/utils/precio.js → precioBase).
--
-- Deshacer: volver a la versión de 20261016000200_order_items_unit_price.sql.
-- ============================================================================
create or replace function public.set_order_item_unit_price()
returns trigger
language plpgsql
set search_path = public
as $$
declare extra numeric := 0;
begin
  if new.unit_price is null then
    select p.price into new.unit_price from public.products p where p.id = new.product_id;
    extra := coalesce(nullif(regexp_replace(
      coalesce(substring(coalesce(new.variant, '') from '\(\+\s*\$?\s*([0-9.,]+)\)'), ''), '[.,]', '', 'g'), '')::numeric, 0);
    new.unit_price := coalesce(new.unit_price, 0) + extra;
  end if;
  return new;
end;
$$;
revoke execute on function public.set_order_item_unit_price() from public, anon, authenticated;
