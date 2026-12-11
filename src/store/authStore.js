import { create } from 'zustand'
import { supabase, fijarRestaurante } from '../supabaseClient'
import { clearLocalCache } from '../db/cacheHelpers'

// Perfil con el que se trabaja en el restaurante de este equipo (una cuenta puede tener una
// membresía por restaurante: la base de datos elige la del restaurante actual, ver mi_perfil()).
// Los perfiles creados por la primera versión del panel de usuarios quedaron con
// auth_user_id = NULL: para esos se usa el email, pero solo si la fila no está vinculada a otra cuenta.
// Si la consulta falla (sin conexión) lanza el error: "no se pudo saber" no es "no existe".
export async function fetchProfile(authUser) {
  const { data: byId, error } = await supabase.rpc('mi_perfil')
  if (error) throw error
  if (byId) return byId

  const { data: byEmail, error: errorEmail } = await supabase
    .from('users').select('*')
    // ilike = sin distinguir mayúsculas; se escapan % y _ para que sea comparación exacta
    .ilike('email', authUser.email.replace(/[\\%_]/g, '\\$&'))
    .is('auth_user_id', null)
    .limit(1)
    .maybeSingle()
  if (errorEmail) throw errorEmail
  return byEmail || null
}

// Última sesión buena guardada en el equipo: si se recarga sin internet se usa esta
// en vez de cerrar la sesión (antes se cerraba y se borraba la carta guardada).
const KEY_SESION = 'pos-sesion'
function guardarSesion(authId, estado) {
  try { localStorage.setItem(KEY_SESION, JSON.stringify({ authId, estado })) } catch { /* sin storage */ }
}
function leerSesion(authId) {
  try {
    const s = JSON.parse(localStorage.getItem(KEY_SESION) || 'null')
    return s?.authId === authId ? s.estado : null
  } catch { return null }
}

// Cierra sesión y borra los datos cacheados del dispositivo (no la cola pendiente)
export async function signOutAndClear() {
  try { sessionStorage.removeItem('dev-restaurant-id'); localStorage.removeItem(KEY_SESION) } catch { /* sin storage */ }
  fijarRestaurante(null)
  await supabase.auth.signOut()
  await clearLocalCache()
  useAuthStore.getState().clearUser()
}

export const useAuthStore = create((set) => ({
  user: null,
  slug: null,
  modules: [],
  theme: 'purple',
  logoUrl: null,
  restaurantName: '', // encabezado de tickets impresos
  contactoTicket: null, // { whatsapp, instagram, mensaje } para el ticket impreso
  intro: false, // animación de entrada (IntroEana) justo después de iniciar sesión
  loading: true,

  setUser: (user) => set({ user }),
  clearUser: () => set({ user: null, slug: null, modules: [], theme: 'purple', logoUrl: null, logoFondo: null, restaurantName: '', contactoTicket: null, grupoId: null }),
  setSlug: (slug) => set({ slug }),

  init: async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (session) {
      let userData
      try {
        userData = await fetchProfile(session.user)
      } catch {
        // Sin conexión: seguir con la última sesión guardada en este equipo
        const guardada = leerSesion(session.user.id)
        if (guardada) {
          set({ ...guardada, loading: false })
        } else {
          set({ loading: false })
        }
        return
      }

      // El restaurante que la base de datos confirmó (puede no ser el guardado si ya no tiene acceso)
      if (userData?.restaurant_id) fijarRestaurante(userData.restaurant_id)

      let slug = null
      let modules = []
      let theme = 'purple'
      let logoUrl = null
      let logoFondo = null
      let restaurantName = ''
      let contactoTicket = null
      let restaurantActive = true
      let grupoId = null

      if (userData?.restaurant_id) {
        const { data: restaurant, error: restaurantError } = await supabase
          .from('restaurants')
          .select('slug, name, modules, theme, logo_url, logo_fondo, logo_ticket_url, ticket_solo_logo, active, whatsapp, instagram, ticket_message, garantia_dias, grupo_id')
          .eq('id', userData.restaurant_id)
          .maybeSingle()
        // Se cayó la conexión entre las dos consultas: usar lo guardado
        if (restaurantError) {
          const guardada = leerSesion(session.user.id)
          if (guardada) {
            set({ ...guardada, user: userData, loading: false })
            return
          }
        }
        slug = restaurant?.slug || null
        modules = restaurant?.modules || []
        theme = restaurant?.theme || 'purple'
        logoUrl = restaurant?.logo_url || null
        logoFondo = restaurant?.logo_fondo || null
        restaurantName = restaurant?.name || ''
        contactoTicket = {
          whatsapp: restaurant?.whatsapp || null,
          instagram: restaurant?.instagram || null,
          mensaje: restaurant?.ticket_message || null,
          logoTicketUrl: restaurant?.logo_ticket_url || null,
          soloLogo: !!restaurant?.ticket_solo_logo,
          garantiaDias: restaurant?.garantia_dias ?? 30,
        }
        restaurantActive = restaurant?.active !== false
        grupoId = restaurant?.grupo_id || null
      }

      // Usuario o restaurante desactivado: cortar la sesión aunque el token siga vigente
      const isDev = userData?.roles?.includes('dev')
      if (!userData || !userData.active || (!restaurantActive && !isDev)) {
        await signOutAndClear()
        set({ loading: false })
        return
      }

      const estado = { user: userData, slug, modules, theme, logoUrl, logoFondo, restaurantName, contactoTicket, grupoId }
      guardarSesion(session.user.id, estado)
      set({ ...estado, loading: false })
    } else {
      set({ user: null, slug: null, modules: [], theme: 'purple', logoUrl: null, logoFondo: null, restaurantName: '', contactoTicket: null, grupoId: null, loading: false })
    }
  }
}))

// Pasar a otro restaurante donde la cuenta tiene membresía (o cualquiera, si es dev).
// La base de datos valida y devuelve el perfil de allá; luego se recarga la sesión.
export async function cambiarRestaurante(slug) {
  const { data: perfil, error } = await supabase.rpc('elegir_restaurante', { p_slug: slug })
  if (error || !perfil) throw error || new Error('No se pudo entrar a ese restaurante')
  fijarRestaurante(perfil.restaurant_id)
  await useAuthStore.getState().init()
  return perfil
}

// Datos del restaurante para el encabezado y el pie de los tickets impresos
export function restauranteTicket() {
  const { restaurantName, logoUrl, contactoTicket } = useAuthStore.getState()
  return { nombre: restaurantName, logoUrl, ...contactoTicket }
}
