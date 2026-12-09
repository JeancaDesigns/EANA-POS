-- Días de garantía que da el negocio (servicio técnico): salen en el mensaje de WhatsApp al entregar.
-- Se cambia en Dev › Datos. Deshacer: alter table public.restaurants drop column if exists garantia_dias;
alter table public.restaurants add column if not exists garantia_dias int not null default 30
  check (garantia_dias between 0 and 3650);
