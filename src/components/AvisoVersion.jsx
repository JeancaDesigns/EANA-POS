import { useEffect, useState } from 'react'
import { X } from 'lucide-react'

// Aviso pequeño, abajo al centro, cuando se publicó una versión nueva del POS. Nunca recarga solo
// (no se corta a nadie en medio de un cobro): "Actualizar" aplica la versión y sigue la misma sesión;
// la ✕ lo esconde 30 min.
// Cómo se entera: el service worker (main.jsx, registerType 'prompt') descarga la versión nueva y avisa
// con 'pos-version-nueva'. Respaldo para equipos sin service worker: /version.json (vite.config.js),
// cada 5 min y al volver a la pestaña.
const CADA = 5 * 60 * 1000
const POSPONER = 30 * 60 * 1000
const ESTA = __APP_VERSION__.build

function actualizar() {
  // Con service worker: activa la versión que espera y recarga. Si no había nada esperando, recarga igual.
  try { window.actualizarPOS?.() } catch { /* se recarga abajo */ }
  setTimeout(() => window.location.reload(), 2500)
}

export default function AvisoVersion() {
  const [nueva, setNueva] = useState(() => !!window.posVersionNueva)
  const [hasta, setHasta] = useState(0)   // pospuesto hasta (ms)
  const [ahora, setAhora] = useState(() => Date.now())

  useEffect(() => {
    const avisar = () => { setNueva(true); setAhora(Date.now()) }
    window.addEventListener('pos-version-nueva', avisar)
    if (import.meta.env.DEV || !ESTA) return () => window.removeEventListener('pos-version-nueva', avisar)

    let vivo = true
    async function revisar() {
      if (vivo) setAhora(Date.now())
      // Con service worker activo, él trae la versión: aquí no se adelanta (recargar antes serviría la vieja)
      if (navigator.serviceWorker?.controller) return
      try {
        const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
        const v = await r.json()
        if (vivo && v?.build && v.build !== ESTA) setNueva(true)
      } catch { /* sin internet o sin archivo: se revisa la próxima vez */ }
    }
    const alVolver = () => { if (document.visibilityState === 'visible') revisar() }
    const t = setInterval(revisar, CADA)
    document.addEventListener('visibilitychange', alVolver)
    revisar()
    return () => {
      vivo = false; clearInterval(t)
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener('pos-version-nueva', avisar)
    }
  }, [])

  if (!nueva || ahora < hasta) return null
  return (
    <div role="status" className="fixed z-[160] left-1/2 -translate-x-1/2 bottom-[calc(16px+env(safe-area-inset-bottom,0px))] max-w-[calc(100vw-24px)]
      flex items-center gap-3 pl-3.5 pr-1.5 py-1.5 rounded-2xl bg-[#1c1c22] border border-white/10 text-white shadow-lg text-sm font-semibold">
      <span className="size-2 rounded-full bg-[#8b7bff] shrink-0" aria-hidden="true" />
      <span className="truncate">
        <span className="sm:hidden">Versión nueva</span>
        <span className="hidden sm:inline">Hay una versión nueva del POS · tus pedidos no se pierden</span>
      </span>
      <button onClick={actualizar} className="h-9 px-3 rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-hover)] font-extrabold shrink-0">
        Actualizar
      </button>
      <button onClick={() => { const n = Date.now(); setAhora(n); setHasta(n + POSPONER) }} aria-label="Más tarde"
        className="size-9 rounded-xl flex items-center justify-center text-white/60 hover:text-white shrink-0">
        <X size={16} />
      </button>
    </div>
  )
}
