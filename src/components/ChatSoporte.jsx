import { useCallback, useEffect, useRef, useState } from 'react'
import { X, Send, Compass } from 'lucide-react'
import { supabase } from '../supabaseClient'
import { llamarSoporte } from '../utils/soporte'

// Chat de ayuda (se abre con el botón Asistente). Lo atiende EANA Cloud: primero un bot con el manual
// del POS; si no sabe o hay una falla, Jeanca responde aquí mismo. Ver src/utils/soporte.js.

const token = async () => (await supabase.auth.getSession()).data.session?.access_token

function Burbuja({ m }) {
  if (m.autor === 'sistema') {
    return <p className="text-center text-xs text-zinc-500 px-4">{m.texto}</p>
  }
  if (m.autor === 'cliente') {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-2xl rounded-br-md bg-[var(--brand)] text-white px-3 py-2 text-[15px] leading-snug whitespace-pre-wrap break-words">{m.texto}</p>
      </div>
    )
  }
  const jeanca = m.autor === 'jeanca'
  return (
    <div className="flex flex-col items-start gap-0.5">
      <span className={`text-[11px] font-bold uppercase tracking-wider ${jeanca ? 'text-[#ff7a59]' : 'text-[var(--brand-text)]'}`}>
        {jeanca ? 'Jeanca' : 'Asistente'}
      </span>
      <p className="max-w-[85%] rounded-2xl rounded-bl-md bg-zinc-100 text-zinc-800 px-3 py-2 text-[15px] leading-snug whitespace-pre-wrap break-words">{m.texto}</p>
    </div>
  )
}

/**
 * abierto / onCerrar: si se ve el chat.
 * contexto(): { pantalla, rol, version, equipo, errores, restaurante, restaurante_nombre, nombre } al enviar.
 * onRecorrido: abre el recorrido guiado de esta pantalla (null si la pantalla no tiene).
 * onNuevo(bool): hay una respuesta de Jeanca sin ver (para el punto del botón).
 */
export default function ChatSoporte({ abierto, onCerrar, contexto, onRecorrido, onNuevo, origen = 'pos', saludo }) {
  const [caso, setCaso] = useState(null)
  const [mensajes, setMensajes] = useState([])
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const lista = useRef(null)
  // Último mensaje de Jeanca que ya se vio (queda en el equipo, para no avisar dos veces)
  const claveVisto = `soporte-visto-${origen}`
  const visto = useRef(Number((() => { try { return localStorage.getItem(claveVisto) } catch { return 0 } })()) || 0)

  const traer = useCallback(async () => {
    const t = await token()
    if (!t) return
    try {
      const d = await llamarSoporte(t, { query: `?origen=${origen}` })
      setCaso(d.caso)
      setMensajes(d.mensajes)
      setError('')
      const deJeanca = d.mensajes.filter(m => m.autor === 'jeanca').at(-1)?.id || 0
      if (abierto && deJeanca !== visto.current) {
        visto.current = deJeanca
        try { localStorage.setItem(claveVisto, String(deJeanca)) } catch { /* sin storage */ }
      }
      onNuevo?.(deJeanca > visto.current)
    } catch (e) {
      if (abierto) setError(e.message)
    }
  }, [abierto, origen, onNuevo, claveVisto])

  // Al montar y al abrir: traer la conversación (si hay un caso abierto, el punto avisa que Jeanca respondió).
  useEffect(() => {
    const t = setTimeout(traer, 0)
    return () => clearTimeout(t)
  }, [abierto]) // eslint-disable-line react-hooks/exhaustive-deps

  // Abierto: cada 8 s. Cerrado con un caso que atiende Jeanca: cada 60 s.
  const esperando = !!caso && caso.estado !== 'bot' && caso.estado !== 'resuelto'
  useEffect(() => {
    if (!abierto && !esperando) return
    const id = setInterval(() => { if (!document.hidden) traer() }, abierto ? 8000 : 60000)
    return () => clearInterval(id)
  }, [abierto, esperando, traer])

  useEffect(() => {
    if (lista.current) lista.current.scrollTop = lista.current.scrollHeight
  }, [mensajes, abierto, enviando])

  const enviar = async (cuerpo) => {
    const t = await token()
    if (!t) { setError('Tu sesión venció: vuelve a entrar.'); return false }
    setEnviando(true); setError('')
    try {
      const d = await llamarSoporte(t, { metodo: 'POST', cuerpo: { origen, ...contexto(), ...cuerpo } })
      setCaso(d.caso)
      setMensajes(d.mensajes)
      return true
    } catch (e) {
      setError(e.message)
      return false
    } finally {
      setEnviando(false)
    }
  }

  const alEnviar = async (e) => {
    e.preventDefault()
    const t = texto.trim()
    if (!t || enviando) return
    setTexto('')
    // Se muestra de una mientras responde el bot
    setMensajes(ms => [...ms, { id: `local-${Date.now()}`, autor: 'cliente', texto: t }])
    if (!(await enviar({ texto: t }))) setTexto(t)
  }

  if (!abierto) return null
  const ultimo = mensajes.at(-1)
  const preguntarSiSirvio = caso?.estado === 'bot' && ultimo?.autor === 'bot' && !enviando
  const esperaJeanca = caso && (caso.estado === 'nuevo' || caso.estado === 'respondido')
  const cerrado = caso?.estado === 'resuelto'

  return (
    <div data-asistente role="dialog" aria-label="Ayuda"
      className="fixed z-[90] inset-x-0 bottom-0 sm:inset-x-auto sm:right-3 sm:bottom-[140px] lg:bottom-16 sm:w-[380px] h-[min(560px,78dvh)] bg-surface border border-zinc-200 rounded-t-2xl sm:rounded-2xl shadow-pop flex flex-col overflow-hidden">
      <header className="flex items-center gap-2 px-4 py-3 border-b border-zinc-200">
        <div className="flex-1 min-w-0">
          <p className="font-bold text-zinc-900 leading-tight">Ayuda</p>
          <p className="text-xs text-zinc-500 truncate">
            {esperaJeanca ? 'Jeanca revisa tu caso y te responde aquí' : 'Pregunta cómo hacer algo o cuéntanos qué falla'}
          </p>
        </div>
        <button type="button" onClick={onCerrar} aria-label="Cerrar ayuda" className="h-9 w-9 grid place-items-center rounded-xl text-zinc-500 hover:bg-zinc-100">
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <div ref={lista} className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-3">
        {(!mensajes.length || cerrado) && (
          <div className="flex flex-col items-start gap-2">
            <p className="text-[15px] text-zinc-800">{saludo}</p>
            {onRecorrido && (
              <button type="button" onClick={onRecorrido}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-[var(--brand)] text-[var(--brand-text)] text-sm font-bold hover:bg-[var(--brand-soft)]">
                <Compass size={16} aria-hidden="true" /> Muéstrame esta pantalla
              </button>
            )}
          </div>
        )}
        {!cerrado && mensajes.map(m => <Burbuja key={m.id} m={m} />)}
        {enviando && <p className="text-xs text-zinc-500" aria-live="polite">Escribiendo…</p>}
        {preguntarSiSirvio && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => enviar({ accion: 'resuelto' })}
              className="h-9 px-3 rounded-full border border-zinc-300 text-sm font-bold text-zinc-700 hover:bg-zinc-50">Me sirvió</button>
            <button type="button" onClick={() => enviar({ accion: 'humano' })}
              className="h-9 px-3 rounded-full border border-zinc-300 text-sm font-bold text-zinc-700 hover:bg-zinc-50">Hablar con una persona</button>
          </div>
        )}
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      </div>

      <form onSubmit={alEnviar} className="flex gap-2 p-3 border-t border-zinc-200">
        <input value={texto} onChange={e => setTexto(e.target.value)} maxLength={2000}
          placeholder={esperaJeanca ? 'Escríbele a Jeanca…' : 'Escribe tu duda…'} aria-label="Mensaje"
          className="flex-1 min-w-0 h-11 rounded-xl border border-zinc-300 bg-surface px-3 text-base text-zinc-900 outline-none focus:border-[var(--brand)]" />
        <button type="submit" disabled={!texto.trim() || enviando} aria-label="Enviar"
          className="h-11 w-11 grid place-items-center rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white disabled:opacity-40">
          <Send size={18} aria-hidden="true" />
        </button>
      </form>
    </div>
  )
}
