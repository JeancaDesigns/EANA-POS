import { FirmaJeanca, LogoEanaPos } from '../components/MarcaJeanca'
import { useEffect, useState } from 'react'
import { LogOut } from 'lucide-react'
import { supabase } from '../supabaseClient'
import { signOutAndClear } from '../store/authStore'
import SelectorNegocio from '../components/SelectorNegocio'

// Inicio: primero se inicia sesión (con el usuario o el correo) y después se elige a qué negocio entrar.
// Ya no se listan los negocios antes de entrar: nadie ve los clientes de EANA.
export default function Inicio() {
  const [fase, setFase] = useState('cargando') // cargando | login | elegir
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  // Con la sesión ya abierta en este equipo: directo a elegir
  useEffect(() => {
    let vivo = true
    supabase.auth.getSession().then(({ data }) => { if (vivo) setFase(data?.session ? 'elegir' : 'login') })
    return () => { vivo = false }
  }, [])

  async function iniciarSesion() {
    setOcupado(true)
    setError('')
    let correo = usuario.trim()
    if (correo && !correo.includes('@')) {
      const { data, error: e } = await supabase.rpc('correo_para_entrar_global', { p_usuario: correo })
      if (e && /fetch|network/i.test(e.message || '')) { setError('Sin conexión: no se pudo verificar tu usuario. Intenta de nuevo.'); setOcupado(false); return }
      if (data?.varios) { setError('Ese usuario existe en varios negocios. Entra con tu correo.'); setOcupado(false); return }
      if (!data?.correo) { setError('Usuario o contraseña incorrectos'); setOcupado(false); return }
      correo = data.correo
    }
    const { data: auth, error: e } = await supabase.auth.signInWithPassword({ email: correo, password: clave })
    setOcupado(false)
    if (e || !auth.user) { setError('Usuario o contraseña incorrectos'); return }
    setClave('')
    setFase('elegir')
  }

  async function salir(mensaje = '') {
    await signOutAndClear()
    setError(mensaje)
    setFase('login')
  }

  const input = `w-full h-12 rounded-xl px-4 bg-surface text-zinc-900 placeholder:text-zinc-400 border border-zinc-300 outline-none
    focus:border-[var(--brand)] focus:ring-4 focus:ring-[var(--brand-soft)] transition-[border-color,box-shadow]`

  return (
    <div className="min-h-screen bg-canvas flex flex-col overflow-x-hidden">
      <main className="flex-1 flex flex-col items-center justify-center py-10">
        {fase === 'login' && (
          <div className="w-full max-w-[400px] px-4 flex flex-col gap-8" style={{ animation: 'in-sube .45s ease-out both' }}>
            <div className="flex flex-col items-center gap-5 text-center">
              <LogoEanaPos className="text-zinc-900 text-3xl" />
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">Iniciar sesión</h1>
                <p className="text-sm text-zinc-500 mt-1">Después eliges a qué negocio entrar</p>
              </div>
            </div>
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
              <button type="submit" disabled={ocupado || !usuario.trim() || !clave}
                className="mt-2 h-12 rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white font-bold transition-colors disabled:opacity-60">
                {ocupado ? 'Verificando…' : 'Entrar'}
              </button>
            </form>
          </div>
        )}

        {fase === 'elegir' && (
          <div className="w-full flex flex-col items-center gap-6">
            <SelectorNegocio onSinNegocios={() => salir('Tu usuario no tiene negocios activos. Pide a un administrador que te dé acceso.')} />
            <button onClick={() => salir()} className="flex items-center gap-1.5 text-sm font-semibold text-zinc-500 hover:text-zinc-900 py-2">
              <LogOut size={15} /> Entrar con otra cuenta
            </button>
          </div>
        )}
      </main>
      <FirmaJeanca />
    </div>
  )
}
