// Soporte de EANA: el chat del botón Asistente habla con EANA Cloud (eana-cloud, api/_soporte.js).
// Primero responde un bot con el manual del POS; si no sabe o hay una falla, el caso pasa a Jeanca y su
// respuesta llega a este mismo chat. Cloud solo verifica la sesión: no lee ni escribe datos del POS.
// La misma copia vive en contable/src/soporte.js (Cuentas): si cambias una, cambia la otra.

const CLOUD = (import.meta.env.VITE_EANA_CLOUD || 'https://eana-cloud.vercel.app').replace(/\/$/, '')

// ---- Últimos errores de la app (van como contexto del caso, para que Jeanca vea qué pasó) ----
const errores = []
function anotar(texto) {
  const t = String(texto || '').replace(/\s+/g, ' ').trim().slice(0, 240)
  if (!t || errores.at(-1)?.texto === t) return
  errores.push({ texto: t, hora: Date.now() })
  if (errores.length > 8) errores.shift()
}
let escuchando = false
export function escucharErrores() {
  if (escuchando || typeof window === 'undefined') return
  escuchando = true
  window.addEventListener('error', e => anotar(e.message || e.error?.message))
  window.addEventListener('unhandledrejection', e => anotar(e.reason?.message || e.reason))
}
/** Errores de los últimos 30 minutos, con su hora. */
export function erroresRecientes() {
  const limite = Date.now() - 30 * 60e3
  return errores.filter(e => e.hora > limite).map(e =>
    `${new Date(e.hora).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' })} ${e.texto}`)
}

export function equipo() {
  try { if (window.SunmiNativo?.disponible()) return 'Sunmi T2' } catch { /* sin puente */ }
  const ua = navigator.userAgent
  if (/iPhone|iPad/.test(ua)) return 'iPhone/iPad'
  if (/Android/.test(ua)) return 'Android'
  return 'Computador'
}

/**
 * Llama a Cloud con el token de la sesión. Devuelve { caso, mensajes }.
 * Lanza un Error con mensaje para mostrar si algo falla.
 */
export async function llamarSoporte(token, { metodo = 'GET', query = '', cuerpo } = {}) {
  let r
  try {
    r = await fetch(`${CLOUD}/api/v1/soporte${query}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${token}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    })
  } catch {
    throw new Error('Sin conexión con soporte. Revisa el internet e intenta otra vez.')
  }
  const datos = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(datos.error || 'Soporte no respondió. Intenta otra vez.')
  return datos
}
