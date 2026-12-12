import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { HelpCircle } from 'lucide-react'
import ChatSoporte from './ChatSoporte'
import { useAuthStore } from '../store/authStore'
import { equipo, erroresRecientes } from '../utils/soporte'

// Asistente: el botón abre el chat de ayuda (ChatSoporte: bot con el manual y, si hace falta, Jeanca).
// Desde el chat, "Muéstrame esta pantalla" hace el recorrido guiado. Oscurece todo menos el elemento
// que explica, con su texto y los botones Anterior / Siguiente / Omitir.
// Los pasos ubican cada cosa por lo que ya tiene en pantalla (nombre accesible, texto del botón),
// así no hay que marcar el código de cada pantalla. Un paso cuyo elemento no está (por rol, módulo
// o tamaño de pantalla) se salta solo; sin elemento, el texto sale en el centro.

const visible = el => {
  if (!el) return false
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
}

// { sel: 'css' } o { texto: 'Cobrar', sel: 'button', ultimo: true }
function buscar(objetivo) {
  if (!objetivo) return null
  const candidatos = [...document.querySelectorAll(objetivo.sel || 'button')]
    .filter(visible)
    .filter(el => !el.closest('[data-asistente]'))
    .filter(el => !objetivo.texto || el.textContent.replace(/\s+/g, ' ').trim().startsWith(objetivo.texto))
  return objetivo.ultimo ? candidatos[candidatos.length - 1] || null : candidatos[0] || null
}

const hay = sel => [...document.querySelectorAll(sel)].some(visible)
const hayTexto = (...textos) => [...document.querySelectorAll('button')].some(b => visible(b) && textos.some(t => b.textContent.trim().startsWith(t)))

// Recorridos. El primero cuya condición se cumpla es el de la pantalla actual (las ventanas que se
// abren encima van primero).
const RECORRIDOS = [
  {
    id: 'cobro', titulo: 'Cobrar un pedido',
    cuando: () => hay('[aria-label="Método de pago"]'),
    pasos: [
      { texto: 'Aquí se cobra la cuenta. Te muestro cada parte.' },
      { objetivo: { texto: 'Ver por rondas' }, titulo: 'Por rondas', texto: 'Muestra la cuenta ronda por ronda, con la hora y quién la pidió (según los comentarios). Sirve para aclarar dudas con la mesa.' },
      { objetivo: { texto: 'Pagar por producto' }, titulo: 'Dividir la cuenta', texto: 'Si cada quien paga lo suyo, escoge los productos de esa persona y cobra solo eso. El resto queda abierto.' },
      { objetivo: { sel: '[aria-label="Imprimir pre-cuenta"]' }, titulo: 'Pre-cuenta', texto: 'Imprime la cuenta para llevarla a la mesa antes de cobrar, con la propina sugerida.' },
      { objetivo: { sel: '[aria-label="Tipo de descuento"]' }, titulo: 'Descuento', texto: 'En porcentaje o en pesos. Queda registrado en el pedido.' },
      { objetivo: { sel: '[aria-label="Método de pago"]' }, titulo: 'Cómo paga', texto: 'Efectivo, transferencia o mixto. En efectivo, escribe o toca con cuánto paga y el sistema calcula la devuelta.' },
      { objetivo: { sel: '[aria-label="Valor de la propina"]' }, titulo: 'Propina', texto: 'Si dejan propina, va aparte de la venta y sale para repartir en el cierre de caja.' },
      { objetivo: { texto: 'Abonar' }, titulo: 'Abonar', texto: 'Para pagar solo una parte por monto y dejar la cuenta abierta (mesas grandes, crédito).' },
      { objetivo: { texto: 'Cobrar', ultimo: true }, titulo: 'Cobrar', texto: 'Registra el pago, libera la mesa e imprime el comprobante si está activado. Con efectivo abre el cajón.' },
    ],
  },
  {
    id: 'toma', titulo: 'Tomar un pedido',
    cuando: () => hayTexto('Enviar a cocina', 'Enviar pedido', 'Guardar sin conexión') || (hay('[aria-label="Buscar producto"]') && !hay('section[aria-label="En el pedido"]')),
    pasos: [
      { texto: 'Así se toma un pedido nuevo.' },
      { objetivo: { sel: '[aria-label="Categorías"]' }, titulo: 'Categorías', texto: 'Filtra la carta por categoría. Toca un producto para agregarlo; si tiene opciones (por ejemplo, michelada o acompañamiento) te pregunta cuál.' },
      { objetivo: { sel: '[aria-label="Buscar producto"]' }, titulo: 'Buscar', texto: 'Escribe parte del nombre para encontrarlo rápido.' },
      { objetivo: { sel: 'aside[aria-label="Pedido"]' }, titulo: 'El pedido', texto: 'Lo que vas agregando. Cambia cantidades con + y −, y ponle una nota a cada producto (sin cebolla, salsa aparte…).' },
      { objetivo: { texto: 'Enviar' }, titulo: 'Enviar', texto: 'Manda el pedido a cocina o barra y se imprime la comanda. Sin internet se guarda y se envía solo cuando vuelva.' },
    ],
  },
  {
    id: 'pedido', titulo: 'Pedido de una mesa',
    cuando: () => hay('section[aria-label="En el pedido"]'),
    pasos: [
      { texto: 'Este es el pedido abierto de la mesa.' },
      { objetivo: { sel: 'section[aria-label="En el pedido"]' }, titulo: 'Lo que ya pidieron', texto: 'Con + y − cambias cantidades. Los cambios quedan pendientes hasta que toques Confirmar cambios; lo ya pagado no se puede quitar.' },
      { objetivo: { texto: 'Agregar productos' }, titulo: 'Otra ronda', texto: 'Agrega más productos. Cada envío queda como una ronda con su hora.' },
      { objetivo: { sel: 'section[aria-label="Comentarios"]' }, titulo: 'Comentarios', texto: 'Anota quién pidió cada ronda, una por línea: 1 Jaime, 2 Daniela… En caja aparece junto a cada ronda.' },
      { objetivo: { texto: 'Mover' }, titulo: 'Cambiar de mesa', texto: 'Si el cliente se cambia, pasa el pedido completo a otra mesa.' },
      { objetivo: { sel: '[aria-label="Imprimir"]' }, titulo: 'Imprimir', texto: 'Pre-cuenta para la mesa o la comanda otra vez.' },
      { objetivo: { texto: 'Cobrar' }, titulo: 'Cobrar', texto: 'Lleva este pedido directo a caja para cobrarlo.' },
    ],
  },
  {
    id: 'mesas', titulo: 'Mesas',
    cuando: path => /\/mesero$/.test(path),
    pasos: [
      { texto: 'Te muestro cómo se usa la pantalla de mesas.' },
      { objetivo: { sel: '[aria-label="Zonas"]' }, titulo: 'Zonas', texto: 'Cambia entre las zonas del local: salón, domicilios, para llevar…' },
      { objetivo: { sel: 'main .flex-wrap' }, titulo: 'Cómo van las mesas', texto: 'Cuántas mesas hay libres, ocupadas o listas. Los colores de las mesas significan lo mismo.' },
      { objetivo: { sel: 'main .grid > button' }, titulo: 'Una mesa', texto: 'Toca una mesa libre para tomar un pedido. Si está ocupada, abres su pedido para ver, agregar o cobrar.' },
      { objetivo: { sel: '[aria-label="Navegación principal"]' }, titulo: 'Menú', texto: 'Pasa a Caja, Cocina, Turno o Admin, según tu rol.' },
      { objetivo: { sel: '[aria-label="Menú y estado"]' }, titulo: 'Estado y opciones', texto: 'Conexión, impresora, cambiar de restaurante y cerrar sesión.' },
    ],
  },
  {
    id: 'caja', titulo: 'Caja',
    cuando: path => /\/caja$/.test(path),
    pasos: [
      { texto: 'Desde caja se ven y se cobran todos los pedidos abiertos.' },
      { objetivo: { sel: '[aria-label="Vistas de caja"]' }, titulo: 'Vistas', texto: 'Cambia entre los pedidos por cobrar y las demás vistas de caja.' },
      { objetivo: { sel: '[aria-label="Buscar"]' }, titulo: 'Buscar', texto: 'Encuentra un pedido por mesa, número o nombre del cliente.' },
      { texto: 'Toca un pedido para abrirlo y cobrarlo. Cuando estés en el cobro, vuelve a tocar el Asistente y te explico cada opción.' },
      { objetivo: { sel: '[aria-label="QR de turnos"]' }, titulo: 'QR de turnos', texto: 'El personal lo escanea para marcar entrada y salida.' },
      { objetivo: { sel: '[aria-label="Navegación principal"]' }, titulo: 'Menú', texto: 'En Admin › Caja se abre y se cierra la caja del día.' },
    ],
  },
  {
    id: 'cocina', titulo: 'Cocina',
    cuando: path => /\/cocina$/.test(path),
    pasos: [
      { texto: 'Aquí llegan los pedidos para preparar, en orden de llegada.' },
      { objetivo: { sel: '[aria-label="Tipo de pedido"]' }, titulo: 'Filtrar', texto: 'Ver solo mesas, domicilios o pedidos de la página web.' },
      { texto: 'Toca un pedido para ver el detalle y marcar los productos como listos. La mesera ve el cambio al instante.' },
      { objetivo: { sel: '[aria-label="Entregados"]' }, titulo: 'Entregados', texto: 'Los pedidos que ya salieron, por si hay que revisar algo.' },
    ],
  },
  {
    id: 'admin', titulo: 'Administración',
    cuando: path => /\/admin$/.test(path),
    pasos: [
      { texto: 'Aquí está la configuración del restaurante: menú, mesas, usuarios, caja, inventario y reportes.' },
      { objetivo: { sel: '[aria-label="Navegación principal"]' }, titulo: 'Menú', texto: 'Vuelve a Mesas, Caja o Cocina cuando quieras.' },
      { texto: 'Abre cada sección y toca el Asistente ahí si necesitas ayuda con una pantalla en particular.' },
    ],
  },
]

function recorridoActual(path) {
  return RECORRIDOS.find(r => r.cuando(path)) || null
}

export default function Asistente() {
  const location = useLocation()
  const [activo, setActivo] = useState(null) // { recorrido, pasos, i }
  const [caja, setCaja] = useState(null)
  const [chat, setChat] = useState(false)
  const [nuevo, setNuevo] = useState(false) // Jeanca respondió y no se ha visto
  const { user, slug, restaurantName } = useAuthStore()

  // Solo los pasos que se pueden mostrar ahora (el elemento está en pantalla, o no tiene)
  const recorridoDisponible = () => {
    const r = recorridoActual(location.pathname)
    const pasos = r ? r.pasos.filter(p => !p.objetivo || buscar(p.objetivo)) : []
    return pasos.length ? { recorrido: r, pasos, i: 0 } : null
  }
  const [hayRecorrido, setHayRecorrido] = useState(false)

  const abrirChat = () => { setHayRecorrido(!!recorridoDisponible()); setChat(true); setNuevo(false) }
  const empezar = () => {
    const r = recorridoDisponible()
    setChat(false)
    if (r) setActivo(r)
  }
  const onNuevo = useCallback(n => setNuevo(n), [])

  // Lo que va con cada mensaje: dónde está y qué falló hace poco (para que Jeanca entienda el caso)
  const contexto = () => {
    const r = recorridoActual(location.pathname)
    return {
      restaurante: slug || undefined,
      restaurante_nombre: restaurantName || undefined,
      nombre: user?.name || undefined,
      contexto: {
        pantalla: r?.titulo || location.pathname.split('/').filter(Boolean).slice(1).join(' › ') || 'Inicio',
        rol: user?.roles?.join(', '),
        version: `${__APP_VERSION__.commit} · ${__APP_VERSION__.fecha}`,
        equipo: equipo(),
        errores: erroresRecientes(),
      },
    }
  }
  const nombre = (user?.name || '').split(' ')[0]

  const paso = activo?.pasos[activo.i]

  // Ubicar el elemento del paso (y seguirlo si cambia el tamaño o hay scroll)
  useEffect(() => {
    if (!paso) return
    let cuadro = 0
    const medir = () => {
      cancelAnimationFrame(cuadro)
      cuadro = requestAnimationFrame(() => {
        const el = buscar(paso.objetivo)
        setCaja(el ? el.getBoundingClientRect() : null)
      })
    }
    const el = buscar(paso.objetivo)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    medir()
    const t = setTimeout(medir, 350)
    window.addEventListener('resize', medir)
    window.addEventListener('scroll', medir, true)
    return () => { cancelAnimationFrame(cuadro); clearTimeout(t); window.removeEventListener('resize', medir); window.removeEventListener('scroll', medir, true) }
  }, [paso])

  useEffect(() => {
    if (!activo) return
    const tecla = e => {
      if (e.key === 'Escape') setActivo(null)
      if (e.key === 'ArrowRight') setActivo(a => a && a.i < a.pasos.length - 1 ? { ...a, i: a.i + 1 } : a)
      if (e.key === 'ArrowLeft') setActivo(a => a && a.i > 0 ? { ...a, i: a.i - 1 } : a)
    }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [activo])

  const total = activo?.pasos.length || 0
  const ultimo = activo && activo.i === total - 1
  const margen = 6
  const hueco = caja && paso?.objetivo ? {
    left: Math.max(4, caja.left - margen), top: Math.max(4, caja.top - margen),
    width: Math.min(window.innerWidth - 8, caja.width + margen * 2), height: Math.min(window.innerHeight - 8, caja.height + margen * 2),
  } : null
  // La tarjeta va debajo del elemento si cabe; si no, encima; sin elemento, al centro
  const ancho = Math.min(340, window.innerWidth - 24)
  let tarjeta = { left: (window.innerWidth - ancho) / 2, top: window.innerHeight / 2 - 90 }
  if (hueco) {
    const abajo = hueco.top + hueco.height + 12
    const arriba = hueco.top - 12
    const left = Math.min(Math.max(12, hueco.left + hueco.width / 2 - ancho / 2), window.innerWidth - ancho - 12)
    tarjeta = abajo + 190 < window.innerHeight ? { left, top: abajo } : arriba > 200 ? { left, bottom: window.innerHeight - arriba } : { left, top: Math.max(12, window.innerHeight - 220) }
  }

  return (
    <>
      <button
        type="button"
        data-asistente
        onClick={() => (chat ? setChat(false) : abrirChat())}
        aria-label={nuevo ? 'Asistente: Jeanca te respondió' : 'Asistente: ayuda'}
        aria-expanded={chat}
        title="Asistente"
        className="fixed z-[80] right-3 bottom-[92px] lg:bottom-4 h-10 pl-2.5 pr-3 rounded-full bg-zinc-900/85 text-white text-sm font-bold shadow-pop flex items-center gap-1.5 hover:bg-zinc-900 backdrop-blur"
      >
        <HelpCircle size={18} aria-hidden="true" />
        <span className="hidden sm:inline">Asistente</span>
        {nuevo && <span className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full bg-[#ff7a59] ring-2 ring-white" aria-hidden="true" />}
      </button>

      <ChatSoporte abierto={chat} onCerrar={() => setChat(false)} contexto={contexto} onNuevo={onNuevo}
        onRecorrido={hayRecorrido ? empezar : null}
        saludo={`Hola${nombre ? `, ${nombre}` : ''}. ¿En qué te ayudo? Pregúntame cómo hacer algo en el POS o cuéntame qué está fallando.`} />

      {activo && (
        <div data-asistente className="fixed inset-0 z-[300]" role="dialog" aria-modal="true" aria-label={`Asistente: ${activo.recorrido.titulo}`}>
          {/* Fondo oscuro con el hueco sobre el elemento (o todo oscuro si no hay elemento) */}
          {hueco ? (
            <div className="absolute rounded-xl transition-all duration-300 ring-2 ring-[var(--brand)] pointer-events-none"
              style={{ ...hueco, boxShadow: '0 0 0 9999px rgba(10,10,14,.68)' }} />
          ) : (
            <div className="absolute inset-0" style={{ background: 'rgba(10,10,14,.68)' }} />
          )}
          {/* Bloquea los toques al resto de la pantalla mientras dura el recorrido */}
          <div className="absolute inset-0" onClick={e => e.stopPropagation()} />

          <div className="absolute bg-surface border border-zinc-200 rounded-2xl shadow-pop p-4 flex flex-col gap-3 transition-all duration-300"
            style={{ width: ancho, ...tarjeta }}>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-[var(--brand-text)] uppercase tracking-wider">{paso.titulo || activo.recorrido.titulo}</span>
              <span className="text-xs font-mono text-zinc-400">{activo.i + 1} de {total}</span>
            </div>
            <p className="text-[15px] leading-snug text-zinc-800">{paso.texto}</p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setActivo(null)} className="h-10 px-3 rounded-xl text-sm font-semibold text-zinc-500 hover:bg-zinc-100">
                Omitir
              </button>
              <span className="flex-1" />
              {activo.i > 0 && (
                <button type="button" onClick={() => setActivo(a => ({ ...a, i: a.i - 1 }))} className="h-10 px-3 rounded-xl border border-zinc-300 text-sm font-bold text-zinc-700 hover:bg-zinc-50">
                  Anterior
                </button>
              )}
              <button type="button" autoFocus onClick={() => (ultimo ? setActivo(null) : setActivo(a => ({ ...a, i: a.i + 1 })))}
                className="h-10 px-4 rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white text-sm font-bold">
                {ultimo ? 'Listo' : 'Siguiente'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
