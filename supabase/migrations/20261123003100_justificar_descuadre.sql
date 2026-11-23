-- ============================================================================
-- Justificación del descuadre al cerrar caja, opcional por restaurante (2026-11-23).
-- true (por defecto) = el POS exige escribir por qué no cuadra la caja; false = se puede
-- escribir, pero no es obligatorio. La cambia el admin en Configuración › Caja.
-- Benditas Papas la pidió apagada (su jefa no quiere escribir justificaciones).
--
-- Deshacer: alter table public.restaurants drop column justificar_descuadre;
-- ============================================================================
alter table public.restaurants add column if not exists justificar_descuadre boolean not null default true;
update public.restaurants set justificar_descuadre = false where slug = 'benditas-papas';
