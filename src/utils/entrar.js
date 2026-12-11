import { supabase, fijarRestaurante } from '../supabaseClient'
import { useAuthStore, signOutAndClear } from '../store/authStore'

// Pantalla de inicio según los roles de la persona en ese restaurante (null = sin rol válido)
export function destinoPorRol(slug, roles) {
  const { modules, grupoId } = useAuthStore.getState()
  if (modules?.includes('taller') && roles.some(r => ['admin', 'dev', 'cajero'].includes(r))) return `/${slug}/taller`
  if (roles.includes('cocina')) return `/${slug}/cocina`
  if (roles.includes('cajero')) return `/${slug}/caja`
  if (roles.includes('mesero')) return `/${slug}/mesero`
  if (roles.includes('admin') && grupoId) return `/${slug}/grupo`
  if (roles.includes('admin')) return `/${slug}/admin`
  if (roles.includes('domiciliario')) return `/${slug}/domiciliario`
  if (roles.includes('dev')) return `/${slug}/admin`
  return null
}

// Con la sesión ya iniciada, entra a un restaurante: la base de datos revisa la membresía (o si es dev),
// carga la sesión completa y lanza la animación de marca. Devuelve { perfil } o { error }.
export async function entrarEnRestaurante(slug) {
  const { data: perfil, error } = await supabase.rpc('elegir_restaurante', { p_slug: slug })
  if (error || !perfil) {
    const sinRed = !error?.code && /fetch|network/i.test(error?.message || '')
    return {
      error: sinRed ? 'Sin conexión: no se pudo verificar tu usuario. Intenta de nuevo.'
        : error?.code === '42501' ? error.message : 'Perfil no encontrado',
    }
  }
  fijarRestaurante(perfil.restaurant_id)
  await useAuthStore.getState().init()
  useAuthStore.setState({ intro: true })
  if (!destinoPorRol(slug, perfil.roles)) {
    await signOutAndClear()
    return { error: 'Este usuario no tiene un rol asignado. Pide a un administrador que te asigne uno.' }
  }
  return { perfil }
}
