-- ============================================================================
-- Origen y Fire Grill (2026-11-26): logos y más mesas.
-- • Logos servidos desde public/logos/<slug>/ (logo.png transparente para pantalla, ticket.png en blanco y
--   negro para la impresora de 58 mm), igual que Social y Benditas Papas.
-- • 20 mesas en Salón y 20 slots de Domicilios en cada uno (se agregan las que falten, sin duplicar).
-- ============================================================================
update public.restaurants set logo_url = '/logos/' || slug || '/logo.png', logo_ticket_url = '/logos/' || slug || '/ticket.png'
where slug in ('origen', 'fire');

do $$
declare
  r record;
  zona uuid;
  i int;
begin
  for r in select id from public.restaurants where slug in ('origen', 'fire') loop
    select id into zona from public.zones where restaurant_id = r.id and name = 'Salón';
    if zona is not null then
      for i in 1..20 loop
        if not exists (select 1 from public.tables where zone_id = zona and number = i) then
          insert into public.tables (restaurant_id, zone_id, number, capacity) values (r.id, zona, i, 4);
        end if;
      end loop;
    end if;
    select id into zona from public.zones where restaurant_id = r.id and name = 'Domicilios';
    if zona is not null then
      for i in 1..20 loop
        if not exists (select 1 from public.tables where zone_id = zona and number = i) then
          insert into public.tables (restaurant_id, zone_id, number, is_delivery) values (r.id, zona, i, true);
        end if;
      end loop;
    end if;
  end loop;
end $$;
