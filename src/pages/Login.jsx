import { FirmaJeanca } from '../components/MarcaJeanca'
import { useState, useEffect } from 'react'
import { supabase, fijarRestaurante } from '../supabaseClient'
import { useAuthStore, signOutAndClear } from '../store/authStore'
import { useNavigate } from 'react-router-dom'
import { useParams } from 'react-router-dom'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [visible, setVisible] = useState(false)
  const [restaurantInfo, setRestaurantInfo] = useState(null)
  const { slug } = useParams()
  const init = useAuthStore((s) => s.init)
  const navigate = useNavigate()

  useEffect(() => {
    setTimeout(() => setVisible(true), 100)
  }, [])

  // Cargar info del restaurante (logo + tema) para mostrar en la pantalla,
  // sin esperar al login
  useEffect(() => {
    async function loadRestaurantInfo() {
      const { data } = await supabase.rpc('restaurante_publico', { p_slug: slug })

      if (data) {
        setRestaurantInfo(data)
      }
    }
    if (slug) loadRestaurantInfo()
  }, [slug])

  async function handleLogin() {
    setLoading(true)
    setError('')

    // Se puede entrar con el usuario (sin @) o con el correo completo
    let correo = email.trim()
    if (correo && !correo.includes('@')) {
      const { data: encontrado, error: errorUsuario } = await supabase.rpc('correo_para_entrar', { p_slug: slug, p_usuario: correo })
      if (errorUsuario && /fetch|network/i.test(errorUsuario.message || '')) {
        setError('Sin conexión: no se pudo verificar tu usuario. Intenta de nuevo.')
        setLoading(false)
        return
      }
      if (!encontrado) {
        setError('Usuario o contraseña incorrectos')
        setLoading(false)
        return
      }
      correo = encontrado
    }

    const { data: authData, error: authError } =
      await supabase.auth.signInWithPassword({ email: correo, password })

    if (authError || !authData.user) {
      setError('Usuario o contraseña incorrectos')
      setLoading(false)
      return
    }

    // Entrar a ESTE restaurante: la base de datos revisa la membresía (o si es dev) y
    // devuelve el perfil con el que va a trabajar aquí
    const { data: profile, error: errorEntrada } = await supabase.rpc('elegir_restaurante', { p_slug: slug })
    if (errorEntrada || !profile) {
      const sinRed = !errorEntrada?.code && /fetch|network/i.test(errorEntrada?.message || '')
      setError(sinRed ? 'Sin conexión: no se pudo verificar tu usuario. Intenta de nuevo.'
        : errorEntrada?.code === '42501' ? errorEntrada.message : 'Perfil no encontrado')
      await supabase.auth.signOut()
      setLoading(false)
      return
    }
    fijarRestaurante(profile.restaurant_id)

    // Carga completa de la sesión (perfil, restaurante, datos del ticket) y la deja guardada
    // en el equipo para poder recargar sin internet. Antes se cargaba a medias aquí y el
    // ticket salía sin WhatsApp ni Instagram hasta recargar la página.
    await init()
    // Animación de marca encima de la app mientras la pantalla de destino carga sus datos
    useAuthStore.setState({ intro: true })

    // Venía de un enlace que pedía sesión (p. ej. el QR de turnos): volver allí
    let volver = null
    try { volver = sessionStorage.getItem('volver-a'); sessionStorage.removeItem('volver-a') } catch { /* sin storage */ }
    if (volver && volver.startsWith(`/${slug}/`) && profile.roles.length > 0) navigate(volver)
    else if (useAuthStore.getState().modules?.includes('taller') && profile.roles.some(r => ['admin', 'dev', 'cajero'].includes(r))) navigate(`/${slug}/taller`)
    else if (profile.roles.includes('cocina')) navigate(`/${slug}/cocina`)
    else if (profile.roles.includes('cajero')) navigate(`/${slug}/caja`)
    else if (profile.roles.includes('mesero')) navigate(`/${slug}/mesero`)
    else if (profile.roles.includes('admin') && useAuthStore.getState().grupoId) navigate(`/${slug}/grupo`)
    else if (profile.roles.includes('admin')) navigate(`/${slug}/admin`)
    else if (profile.roles.includes('domiciliario')) navigate(`/${slug}/domiciliario`)
    else if (profile.roles.includes('dev')) navigate(`/${slug}/admin`)
    else {
      // Sin ningún rol válido la pantalla se quedaba quieta, sin mensaje
      setError('Este usuario no tiene un rol asignado. Pide a un administrador que te asigne uno.')
      await signOutAndClear()
    }

    setLoading(false)
  }

  const inputClass = `
    w-full h-12 rounded-xl px-4
    bg-surface text-zinc-900 placeholder:text-zinc-400
    border border-zinc-300 outline-none
    focus:border-[var(--brand)] focus:ring-4 focus:ring-[var(--brand-soft)]
    transition-[border-color,box-shadow]
  `

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      <div className="flex-1 flex items-center justify-center px-4 py-10">
        <div className={`
          w-full max-w-[400px] flex flex-col gap-8
          transition-all duration-500
          ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'}
        `}>

          {/* Marca del restaurante */}
          <div className="flex flex-col items-center gap-4 text-center">
            {restaurantInfo?.logo_url ? (
              <img
                src={restaurantInfo.logo_url}
                alt=""
                onError={e => { e.currentTarget.style.display = 'none' }}
                className="h-20 max-w-[220px] object-contain"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[var(--brand)] text-white flex items-center justify-center text-xl font-extrabold">
                {(restaurantInfo?.name || slug || '?').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">
                Iniciar sesión
              </h1>
              <p className="text-sm text-zinc-500 mt-1">
                {restaurantInfo?.name ? `Personal de ${restaurantInfo.name}` : 'Cargando…'}
              </p>
            </div>
          </div>

          {/* Formulario */}
          <form
            onSubmit={e => { e.preventDefault(); handleLogin() }}
            className="bg-surface border border-zinc-200 rounded-2xl shadow-card p-6 flex flex-col gap-4"
          >
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-zinc-700">Usuario</span>
              <input
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="Tu usuario (o tu correo)"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className={inputClass}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-zinc-700">Contraseña</span>
              <input
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className={inputClass}
              />
            </label>

            {error && (
              <p role="alert" className="text-sm font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="
                mt-2 h-12 rounded-xl
                bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white
                font-bold
                transition-colors disabled:opacity-60
              "
            >
              {loading ? 'Verificando…' : 'Entrar'}
            </button>
          </form>
        </div>
      </div>

      <FirmaJeanca />
    </div>
  )
}
