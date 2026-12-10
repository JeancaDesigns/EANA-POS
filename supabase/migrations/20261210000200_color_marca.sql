-- ============================================================================
-- Color de marca por restaurante (2026-12-10): restaurants.theme acepta, además de los temas con nombre
-- ('purple' = morado de EANA, 'orange', 'blue', 'coffee'), un color '#RRGGBB'. El POS saca de ese color
-- todos sus tonos (src/utils/marca.js). Se pensó para los grupos con varias marcas (p. ej. G3: cada
-- restaurante con la paleta de su logo).
--
-- Deshacer: update public.restaurants set theme = 'purple' where theme like '#%';
--   alter table public.restaurants drop constraint restaurants_theme_check;
--   alter table public.restaurants add constraint restaurants_theme_check
--     check (theme = any (array['purple', 'orange', 'blue', 'coffee']));
-- ============================================================================
alter table public.restaurants drop constraint if exists restaurants_theme_check;
alter table public.restaurants add constraint restaurants_theme_check
  check (theme = any (array['purple', 'orange', 'blue', 'coffee']) or theme ~ '^#[0-9A-Fa-f]{6}$');
