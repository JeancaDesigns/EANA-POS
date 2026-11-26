-- Benditas Papas: el logo del ticket va sin el ángel (en la térmica salía como una mancha de puntos
-- y le quitaba espacio al nombre). Archivo: public/logos/benditas-papas/ticket-texto.png.
-- Deshacer: logo_ticket_url = 'https://pos-restaurante-jc.vercel.app/logos/benditas-papas/ticket-lineas.png'
update public.restaurants set logo_ticket_url = '/logos/benditas-papas/ticket-texto.png' where slug = 'benditas-papas';
