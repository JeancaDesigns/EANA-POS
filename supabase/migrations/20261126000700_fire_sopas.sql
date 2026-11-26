-- ============================================================================
-- Fire Grill: sopas a $8.000 (2026-11-26, precio confirmado por el dueño).
-- ============================================================================
do $$
declare rid uuid; cat uuid;
begin
  select id into rid from public.restaurants where slug = 'fire';
  if rid is null then return; end if;
  select id into cat from public.categories where restaurant_id = rid and name = 'Sopas';
  if cat is null then
    insert into public.categories (restaurant_id, name, icon) values (rid, 'Sopas', '🍲') returning id into cat;
  end if;
  insert into public.products (restaurant_id, category_id, name, price)
  select rid, cat, s.nombre, 8000 from (values ('Sancocho de gallina'), ('Sopa de frijol')) s(nombre)
  where not exists (select 1 from public.products p where p.restaurant_id = rid and p.name = s.nombre);
end $$;
