import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { X, Check } from 'lucide-react'
import { useMisRestaurantes } from '../hooks/useMisRestaurantes'
import { useAuthStore, cambiarRestaurante } from '../store/authStore'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { avisar } from '../utils/dialogo'

function Logo({ r }) {
  const [falla, setFalla] = useState(false)
  if (r.logo_url && !falla) {
    return <img src={r.logo_url} alt="" onError={() => setFalla(true)} className="w-12 h-12 rounded-xl object-contain bg-zinc-50 border border-zinc-200 shrink-0" />
  }
  const ini = (r.name || r.slug || '').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
  return <div className="w-12 h-12 rounded-xl bg-zinc-800 text-white flex items-center justify-center text-sm font-extrabold shrink-0">{ini}</div>
}

// Ventanita para cambiar de restaurante (se abre tocando el logo de la barra)
export default function CambiarRestaurante({ onClose }) {
  const lista = useMisRestaurantes()
  const { slug: actual } = useAuthStore()
  const isOnline = useOnlineStatus()
  const navigate = useNavigate()
  const [cambiando, setCambiando] = useState(null)

  useEffect(() => {
    const tecla = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [onClose])

  async function ir(r) {
    if (r.slug === actual) { onClose(); return }
    setCambiando(r.slug)
    try {
      await cambiarRestaurante(r.slug)
      onClose()
      navigate(`/${r.slug}`)
    } catch (e) {
      avisar('No se pudo entrar a ' + r.name + (e?.message ? `: ${e.message}` : ''))
      setCambiando(null)
    }
  }

  return (
    <div className="fixed inset-0 z-[120] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4" onClick={onClose}>
      <div role="dialog" aria-label="Cambiar de restaurante" onClick={e => e.stopPropagation()}
        className="w-full max-w-sm bg-surface rounded-2xl shadow-pop border border-zinc-200 p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-zinc-900 tracking-tight">Cambiar de restaurante</h2>
          <button onClick={onClose} aria-label="Cerrar" className="w-10 h-10 rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100">
            <X size={18} />
          </button>
        </div>
        {!isOnline && <p className="text-xs text-red-600">Sin conexión: para cambiar hace falta internet.</p>}
        <div className="flex flex-col gap-2 max-h-[60vh] overflow-y-auto">
          {lista.map(r => {
            const esActual = r.slug === actual
            return (
              <button key={r.slug} onClick={() => ir(r)} disabled={!!cambiando || (!isOnline && !esActual)}
                className={`w-full p-3 rounded-xl border flex items-center gap-3 text-left transition-colors disabled:opacity-50
                  ${esActual ? 'border-[var(--brand-border)] bg-[var(--brand-light)]' : 'border-zinc-200 hover:bg-zinc-50'}`}>
                <Logo r={r} />
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-zinc-900 truncate">{r.name}</p>
                  {r.roles && <p className="text-xs text-zinc-500 capitalize truncate">{r.roles.join(' · ')}</p>}
                </div>
                {esActual ? <Check size={18} className="text-[var(--brand-text)]" />
                  : cambiando === r.slug ? <span className="text-xs text-zinc-500">Entrando…</span> : null}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
