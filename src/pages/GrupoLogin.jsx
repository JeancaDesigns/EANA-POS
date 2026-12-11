import { FirmaJeanca } from '../components/MarcaJeanca'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import { signOutAndClear } from '../store/authStore'
import { entrarEnRestaurante, destinoPorRol } from '../utils/entrar'
import { aplicarMarca, esColor, tonosMarca } from '../utils/marca'

const ROLES = { admin: 'Administración', cajero: 'Caja', mesero: 'Mesero', cocina: 'Cocina', domiciliario: 'Domicilios', dev: 'Soporte' }
const iniciales = t => (t || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()

function Logo({ url, nombre, className }) {
  const [roto, setRoto] = useState(false)
  if (url && !roto) return <img src={url} alt="" onError={() => setRoto(true)} className={className} />
  return (
    <div className="w-16 h-16 rounded-2xl bg-[var(--brand)] text-white flex items-center justify-center text-xl font-extrabold">
      {iniciales(nombre)}
    </div>
  )
}

function LogoSede({ url, nombre }) {
  const [roto, setRoto] = useState(false)
  if (url && !roto) return <img src={url} alt="" onError={() => setRoto(true)} className="w-10 h-10 object-contain" />
  return <span className="text-sm font-extrabold text-zinc-800">{iniciales(nombre)}</span>
}

// Entrada de un grupo (holding): una sola sesión y luego se elige la sede (si hay solo una, entra directo)
export default function GrupoLogin() {
  const { grupo: slugGrupo } = useParams()
  const navigate = useNavigate()
  const [grupo, setGrupo] = useState(undefined)
  const [paso, setPaso] = useState('cargando') // cargando | login | sedes | entrando
  const [sedes, setSedes] = useState([])
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  async function entrar(slug) {
    setPaso('entrando')
    const { perfil, error: e } = await entrarEnRestaurante(slug)
    if (e) { setError(e); setPaso('sedes'); return }
    navigate(destinoPorRol(slug, perfil.roles))
  }

  // Con la sesión ya abierta: las sedes del grupo donde trabaja. Una sola = entra sin preguntar.
  async function cargarSedes() {
    const { data, error: e } = await supabase.rpc('mis_sedes', { p_grupo: slugGrupo })
    if (e) return { error: /fetch|network/i.test(e.message || '') ? 'Sin conexión. Intenta de nuevo.' : 'No se pudieron cargar las sedes.' }
    const lista = data || []
    if (lista.length === 0) return { error: 'Tu usuario no tiene acceso a ninguna sede de este grupo.' }
    setSedes(lista)
    if (lista.length === 1) await entrar(lista[0].slug)
    else setPaso('sedes')
    return {}
  }

  useEffect(() => {
    let vivo = true
    supabase.rpc('grupo_publico', { p_slug: slugGrupo }).then(async ({ data }) => {
      if (!vivo) return
      setGrupo(data || null)
      aplicarMarca(data?.theme)
      if (!data) return
      const { data: s } = await supabase.auth.getSession()
      if (!vivo) return
      if (s?.session) {
        const r = await cargarSedes()
        if (vivo && r.error) setPaso('login')
      } else setPaso('login')
    })
    return () => { vivo = false; aplicarMarca(null) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir el enlace del grupo
  }, [slugGrupo])

  async function iniciarSesion() {
    setOcupado(true)
    setError('')
    let correo = usuario.trim()
    if (correo && !correo.includes('@')) {
      const { data, error: e } = await supabase.rpc('correo_para_entrar_grupo', { p_grupo: slugGrupo, p_usuario: correo })
      if (e && /fetch|network/i.test(e.message || '')) { setError('Sin conexión: no se pudo verificar tu usuario. Intenta de nuevo.'); setOcupado(false); return }
      if (!data) { setError('Usuario o contraseña incorrectos'); setOcupado(false); return }
      correo = data
    }
    const { data: auth, error: e } = await supabase.auth.signInWithPassword({ email: correo, password: clave })
    if (e || !auth.user) { setError('Usuario o contraseña incorrectos'); setOcupado(false); return }
    const r = await cargarSedes()
    if (r.error) { setError(r.error); await supabase.auth.signOut() }
    setOcupado(false)
  }

  async function otraCuenta() {
    await signOutAndClear()
    setSedes([]); setClave(''); setError(''); setPaso('login')
  }

  if (grupo === null) return (
    <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-zinc-900 font-bold text-xl tracking-tight">Grupo no encontrado</h1>
      <p className="text-zinc-400 text-sm">El enlace que usaste no corresponde a ningún grupo registrado.</p>
      <button onClick={() => navigate('/')} className="mt-2 px-6 py-3 rounded-2xl bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white font-semibold text-sm">
        Volver al inicio
      </button>
    </div>
  )

  const input = `w-full h-12 rounded-xl px-4 bg-surface text-zinc-900 placeholder:text-zinc-400 border border-zinc-300 outline-none
    focus:border-[var(--brand)] focus:ring-4 focus:ring-[var(--brand-soft)] transition-[border-color,box-shadow]`

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      <div className="flex-1 flex items-center justify-center px-4 py-10">
        <div className={`w-full ${paso === 'sedes' ? 'max-w-2xl' : 'max-w-[400px]'} flex flex-col gap-8`}>
          <div className="flex flex-col items-center gap-4 text-center">
            {grupo && <Logo url={grupo.logo_url} nombre={grupo.nombre} className="h-20 max-w-[220px] object-contain" />}
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">
                {paso === 'sedes' ? '¿A qué sede vas a entrar?' : 'Iniciar sesión'}
              </h1>
              <p className="text-sm text-zinc-500 mt-1">
                {!grupo ? 'Cargando…' : paso === 'sedes' ? `${sedes.length} sedes de ${grupo.nombre} con tu usuario` : `Personal de ${grupo.nombre}`}
              </p>
            </div>
          </div>

          {(paso === 'cargando' || paso === 'entrando') && (
            <p className="text-center text-sm text-zinc-500">{paso === 'entrando' ? 'Entrando…' : ''}</p>
          )}

          {paso === 'login' && (
            <form onSubmit={e => { e.preventDefault(); iniciarSesion() }}
              className="bg-surface border border-zinc-200 rounded-2xl shadow-card p-6 flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-zinc-700">Usuario</span>
                <input type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                  placeholder="Tu usuario (o tu correo)" value={usuario} onChange={e => setUsuario(e.target.value)} className={input} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-zinc-700">Contraseña</span>
                <input type="password" autoComplete="current-password" placeholder="••••••••"
                  value={clave} onChange={e => setClave(e.target.value)} className={input} />
              </label>
              {error && <p role="alert" className="text-sm font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">{error}</p>}
              <button type="submit" disabled={ocupado}
                className="mt-2 h-12 rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white font-bold transition-colors disabled:opacity-60">
                {ocupado ? 'Verificando…' : 'Entrar'}
              </button>
            </form>
          )}

          {paso === 'sedes' && (
            <div className="flex flex-col gap-4">
              {error && <p role="alert" className="text-sm font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">{error}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {sedes.map(s => {
                  const color = esColor(s.theme) ? tonosMarca(s.theme)['--brand'] : 'var(--brand)'
                  return (
                    <button key={s.id} onClick={() => entrar(s.slug)}
                      className="group text-left p-4 rounded-2xl bg-surface border border-zinc-200 shadow-card flex items-center gap-4 hover:border-zinc-400 transition-colors"
                      style={{ borderTop: `3px solid ${color}` }}>
                      <div className="w-12 h-12 shrink-0 rounded-xl bg-white flex items-center justify-center overflow-hidden">
                        <LogoSede url={s.logo_url} nombre={s.name} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-zinc-900 truncate">{s.name}</p>
                        {s.address && <p className="text-xs text-zinc-500 truncate mt-0.5">{s.address}</p>}
                        <p className="text-[11px] text-zinc-400 mt-1 truncate">{(s.roles || []).map(r => ROLES[r] || r).join(' · ')}</p>
                      </div>
                      <svg className="text-zinc-400 group-hover:text-zinc-700 transition-colors shrink-0" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
                    </button>
                  )
                })}
              </div>
              <button onClick={otraCuenta} className="self-center text-sm font-semibold text-zinc-500 hover:text-zinc-800 py-2">
                Entrar con otra cuenta
              </button>
            </div>
          )}
        </div>
      </div>
      <FirmaJeanca />
    </div>
  )
}
