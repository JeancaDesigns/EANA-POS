import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { colorMarca } from '../utils/marca'
import LogoNegocio from './LogoNegocio'

// Animación al entrar a un negocio ("ola de color", la elegida): desde donde se tocó sale una ola con el color de
// la marca que cubre la pantalla, el logo rebota al centro y tres puntos esperan mientras carga la sesión. Al
// estar lista, la ola se recoge dentro del logo de la barra lateral (data-logo-negocio) y el logo grande aterriza
// ahí; en el celular (sin logo en la barra) la ola se recoge en el propio logo. Tocarla la salta (si ya cargó).
// Respeta "reducir movimiento" (solo aparece y se va).
const MINIMO = 1700
const LOGO = 128
const fin = { fill: 'forwards' }

const radio = (x, y) => Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 4

// El logo del negocio en la barra, si está a la vista
function destino() {
  const el = [...document.querySelectorAll('[data-logo-negocio]')].find(e => e.getBoundingClientRect().width > 0)
  return el ? { el, r: el.getBoundingClientRect() } : null
}

export default function IntroNegocio({ datos, onFin }) {
  const { nombre, logo, fondo, theme, toque, listo } = datos
  const color = colorMarca(theme)
  const raiz = useRef(null)
  const ola = useRef(null)
  const caja = useRef(null)
  const textos = useRef(null)
  const [inicio] = useState(() => Date.now())
  const [saliendo, setSaliendo] = useState(false)
  const quieto = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  // De dónde sale la ola: el toque, o el centro si se entró sin tocar una tarjeta
  const [origen] = useState(() => toque || (typeof window !== 'undefined' ? { x: innerWidth / 2, y: innerHeight * 0.44 } : { x: 0, y: 0 }))

  // Entrada: la ola se abre y el logo rebota al centro
  useLayoutEffect(() => {
    if (quieto) {
      raiz.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, ...fin })
      return
    }
    const { x, y } = origen
    ola.current.animate(
      [{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${radio(x, y)}px at ${x}px ${y}px)` }],
      { duration: 620, easing: 'cubic-bezier(.5, 0, .3, 1)', ...fin })
    caja.current.animate(
      [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1.1)', offset: 0.6 }, { opacity: 1, transform: 'scale(1)' }],
      { duration: 620, delay: 330, easing: 'cubic-bezier(.3, .7, .4, 1)', fill: 'both' })
  }, [quieto, origen])

  // Cierra cuando pasó el mínimo y la sesión ya cargó (máximo 10 s por si algo se queda colgado)
  useEffect(() => {
    if (saliendo) return
    const falta = Math.max(0, (quieto ? 500 : MINIMO) - (Date.now() - inicio))
    const t = setTimeout(() => { if (listo) setSaliendo(true) }, falta)
    const tope = setTimeout(() => setSaliendo(true), 10000)
    return () => { clearTimeout(t); clearTimeout(tope) }
  }, [listo, saliendo, inicio, quieto])

  // Salida: la ola se recoge en el logo de la barra y el logo grande aterriza ahí
  useEffect(() => {
    if (!saliendo) return
    let vivo = true
    let oculto = null
    const terminar = () => { if (oculto) oculto.style.visibility = ''; if (vivo) onFin() }
    if (quieto) {
      raiz.current.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, ...fin }).finished.then(terminar, terminar)
      return () => { vivo = false }
    }
    // un cuadro de espera para que la app (y su barra) ya estén dibujadas debajo
    const id = requestAnimationFrame(() => {
      const yo = caja.current.getBoundingClientRect()
      const meta = destino()
      const cx = yo.x + yo.width / 2, cy = yo.y + yo.height / 2
      let fx = cx, fy = cy, vuelo
      if (meta) {
        oculto = meta.el
        oculto.style.visibility = 'hidden'
        fx = meta.r.x + meta.r.width / 2
        fy = meta.r.y + meta.r.height / 2
        vuelo = [{ transform: 'none' }, { transform: `translate(${fx - cx}px, ${fy - cy}px) scale(${meta.r.width / LOGO})` }]
      } else {
        vuelo = [{ transform: 'none', opacity: 1 }, { transform: 'scale(.4)', opacity: 0 }]
      }
      textos.current.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, ...fin })
      ola.current.animate(
        [{ clipPath: `circle(${radio(fx, fy)}px at ${fx}px ${fy}px)` }, { clipPath: `circle(0px at ${fx}px ${fy}px)` }],
        { duration: 560, easing: 'cubic-bezier(.6, 0, .2, 1)', ...fin })
      caja.current.animate(vuelo, { duration: 560, easing: 'cubic-bezier(.6, 0, .2, 1)', ...fin })
        .finished.then(terminar, terminar)
    })
    return () => { vivo = false; cancelAnimationFrame(id) }
  }, [saliendo, onFin, quieto])

  return (
    <div
      ref={raiz}
      className="intro-negocio"
      style={{ '--c': color }}
      onClick={() => { if (listo) setSaliendo(true) }}
      role="status"
      aria-label={`Entrando a ${nombre || 'tu negocio'}`}
    >
      <div ref={ola} className="in-ola" style={quieto ? undefined : { clipPath: `circle(0px at ${origen.x}px ${origen.y}px)` }} />
      <div className="in-centro">
        <div ref={caja} className="in-logo">
          <LogoNegocio size={LOGO} url={logo} fondo={fondo} nombre={nombre} color={color} />
        </div>
        <div ref={textos} className="in-textos">
          <p className="in-nombre">{nombre}</p>
          <p className="in-puntos" aria-hidden="true"><i /><i /><i /></p>
          <span className="sr-only">{listo ? 'Listo' : 'Entrando…'}</span>
        </div>
      </div>
    </div>
  )
}
