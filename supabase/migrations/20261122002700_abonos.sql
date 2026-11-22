-- ============================================================================
-- Abonos (2026-11-22): pagar una parte de un pedido por monto ("yo doy 20k, el resto lo dan
-- ellos más tarde"). El abono es un pago normal (cuenta en caja y en ventas) marcado abono = true;
-- el pedido sigue abierto y la caja cobra lo que falta (total − abonos).
-- Deshacer: alter table public.payments drop column if exists abono;
-- ============================================================================
alter table public.payments add column if not exists abono boolean not null default false;
