import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'
import { llamarSoporte, equipo, erroresRecientes } from './soporte.js'
import Icono from './iconos.jsx'

// Botón "Ayuda" y su chat. Lo atiende EANA Cloud: primero un bot con el manual de Cuentas; si no sabe o hay una
// falla, Jeanca responde aquí mismo (ver soporte.js). Misma lógica que src/components/ChatSoporte.jsx del POS.

const ORIGEN = 'cuentas'
const CLAVE_VISTO = 'soporte-visto-cuentas'
const token = async () => (await supabase.auth.getSession()).data.session?.access_token
const leerVisto = () => { try { return Number(localStorage.getItem(CLAVE_VISTO)) || 0 } catch { return 0 } }

function Burbuja({ m }) {
  if (m.autor === 'sistema') return <p className="ayuda-sistema">{m.texto}</p>
  if (m.autor === 'cliente') return <div className="ayuda-fila yo"><p className="ayuda-burbuja yo">{m.texto}</p></div>
  const jeanca = m.autor === 'jeanca'
  return (
    <div className="ayuda-fila">
      <span className={`ayuda-quien ${jeanca ? 'jeanca' : ''}`}>{jeanca ? 'Jeanca' : 'Asistente'}</span>
      <p className="ayuda-burbuja">{m.texto}</p>
    </div>
  )
}

/** perfil: { nombre, rol } · restaurante: { id, nombre } · pantalla: nombre de la sección actual */
export default function Ayuda({ perfil, restaurante, pantalla }) {
  const [abierto, setAbierto] = useState(false)
  const [caso, setCaso] = useState(null)
  const [mensajes, setMensajes] = useState([])
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [nuevo, setNuevo] = useState(false)
  const lista = useRef(null)
  const visto = useRef(leerVisto())

  const traer = useCallback(async () => {
    const t = await token()
    if (!t) return
    try {
      const d = await llamarSoporte(t, { query: `?origen=${ORIGEN}` })
      setCaso(d.caso); setMensajes(d.mensajes); setError('')
      const deJeanca = d.mensajes.filter(m => m.autor === 'jeanca').at(-1)?.id || 0
      if (abierto && deJeanca !== visto.current) {
        visto.current = deJeanca
        try { localStorage.setItem(CLAVE_VISTO, String(deJeanca)) } catch { /* sin almacenamiento */ }
      }
      setNuevo(deJeanca > visto.current)
    } catch (e) {
      if (abierto) setError(e.message)
    }
  }, [abierto])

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
    if (!t) { setError('La sesión venció: vuelva a entrar.'); return false }
    setEnviando(true); setError('')
    try {
      const d = await llamarSoporte(t, {
        metodo: 'POST',
        cuerpo: {
          origen: ORIGEN, nombre: perfil.nombre, restaurante: restaurante?.id, restaurante_nombre: restaurante?.nombre,
          contexto: { pantalla, rol: perfil.rol, equipo: equipo(), errores: erroresRecientes() },
          ...cuerpo,
        },
      })
      setCaso(d.caso); setMensajes(d.mensajes)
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
    setMensajes(ms => [...ms, { id: `local-${Date.now()}`, autor: 'cliente', texto: t }])
    if (!(await enviar({ texto: t }))) setTexto(t)
  }

  const ultimo = mensajes.at(-1)
  const preguntarSiSirvio = caso?.estado === 'bot' && ultimo?.autor === 'bot' && !enviando
  const esperaJeanca = caso && (caso.estado === 'nuevo' || caso.estado === 'respondido')
  const cerrado = caso?.estado === 'resuelto'
  const nombre = (perfil.nombre || '').split(' ')[0]

  return (
    <>
      <button type="button" className="ayuda-boton" aria-expanded={abierto}
        aria-label={nuevo ? 'Ayuda: Jeanca le respondió' : 'Ayuda'} onClick={() => setAbierto(a => !a)}>
        <Icono n="info" tam={18} /><span>Ayuda</span>
        {nuevo && <i className="ayuda-punto" aria-hidden="true" />}
      </button>

      {abierto && (
        <div className="ayuda-panel" role="dialog" aria-label="Ayuda">
          <header>
            <div>
              <b>Ayuda</b>
              <small>{esperaJeanca ? 'Jeanca revisa su caso y le responde aquí' : 'Pregunte cómo hacer algo o cuéntenos qué falla'}</small>
            </div>
            <button type="button" className="btn-icono" onClick={() => setAbierto(false)} aria-label="Cerrar ayuda"><Icono n="cerrar" tam={18} /></button>
          </header>
          <div className="ayuda-lista" ref={lista}>
            {(!mensajes.length || cerrado) && (
              <p className="ayuda-saludo">Hola{nombre ? `, ${nombre}` : ''}. ¿En qué le ayudo? Pregunte cómo hacer algo en EANA Cuentas o cuéntenos qué está fallando.</p>
            )}
            {!cerrado && mensajes.map(m => <Burbuja key={m.id} m={m} />)}
            {enviando && <p className="ayuda-sistema" aria-live="polite">Escribiendo…</p>}
            {preguntarSiSirvio && (
              <div className="ayuda-opciones">
                <button type="button" className="btn" onClick={() => enviar({ accion: 'resuelto' })}>Me sirvió</button>
                <button type="button" className="btn" onClick={() => enviar({ accion: 'humano' })}>Hablar con una persona</button>
              </div>
            )}
            {error && <p className="ayuda-error" role="alert">{error}</p>}
          </div>
          <form className="ayuda-escribir" onSubmit={alEnviar}>
            <input value={texto} onChange={e => setTexto(e.target.value)} maxLength={2000} aria-label="Mensaje"
              placeholder={esperaJeanca ? 'Escríbale a Jeanca…' : 'Escriba su duda…'} />
            <button type="submit" className="btn primario" disabled={!texto.trim() || enviando}>Enviar</button>
          </form>
        </div>
      )}
    </>
  )
}
