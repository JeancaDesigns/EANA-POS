-- ============================================================================
-- Comentarios internos del pedido (2026-11-23): lo que el equipo quiera dejar registrado,
-- p. ej. "1 ronda de 6 cervezas por Juan". No es lo mismo que customer_note (indicaciones
-- que escribe el cliente en el pedido web). Se ven en el pedido, en caja y en Tickets.
--
-- Deshacer: alter table public.orders drop column comentario;
-- ============================================================================
alter table public.orders add column if not exists comentario text;
alter table public.orders drop constraint if exists orders_comentario_largo;
alter table public.orders add constraint orders_comentario_largo check (char_length(comentario) <= 2000);
