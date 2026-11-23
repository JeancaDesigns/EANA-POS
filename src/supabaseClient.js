import { createClient } from "@supabase/supabase-js";
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// Restaurante en el que trabaja este equipo. Viaja en la cabecera "x-restaurante" de cada
// consulta: así una cuenta con varios restaurantes trabaja en uno aquí y en otro en otro
// equipo sin que se crucen (la base de datos la valida contra sus membresías).
let restauranteActual = null
try { restauranteActual = localStorage.getItem('pos-restaurante') } catch { /* sin storage */ }

export function fijarRestaurante(id) {
  restauranteActual = id || null
  try {
    if (id) localStorage.setItem('pos-restaurante', id)
    else localStorage.removeItem('pos-restaurante')
  } catch { /* sin storage */ }
}

// Solo a la base de datos (/rest/v1): las Edge Functions tienen su propia lista de cabeceras
// permitidas (CORS) y una cabecera extra las rompería.
function fetchConRestaurante(input, init = {}) {
  const url = typeof input === 'string' ? input : input.url
  if (!restauranteActual || !url.includes('/rest/v1/')) return fetch(input, init)
  const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined))
  headers.set('x-restaurante', restauranteActual)
  return fetch(input, { ...init, headers })
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: fetchConRestaurante },
})
