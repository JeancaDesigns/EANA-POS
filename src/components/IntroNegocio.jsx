import { useEffect, useRef, useState } from 'react'
import { colorMarca, iniciales } from '../utils/marca'

// Animación al entrar a un negocio (reemplaza la de EANA POS después de iniciar sesión): el logo del negocio
// sale volando desde la tarjeta que se tocó hasta el centro, un aro con su color lo rodea y gira mientras la
// sesión carga, y al estar lista se abre hacia la app. Tocarla la salta (si ya cargó). Respeta "reducir movimiento".
const MINIMO = 1700

export default function IntroNegocio({ datos, onFin }) {
  const { nombre, logo, theme, desde, listo } = datos
  const color = colorMarca(theme)
  const caja = useRef(null)
  const [inicio] = useState(() => Date.now())
  const [saliendo, setSaliendo] = useState(false)
  const [roto, setRoto] = useState(false)
  const quieto = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  // Punto de partida: el logo de la tarjeta (FLIP); sin él, aparece desde el centro
  const [salida] = useState(() => {
    if (!desde || typeof window === 'undefined') return null
    const T = 128
    return {
      '--dx': `${desde.x + desde.w / 2 - window.innerWidth / 2}px`,
      '--dy': `${desde.y + desde.h / 2 - window.innerHeight * 0.44}px`,
      '--s': Math.max(0.2, desde.w / T),
    }
  })

  // Cierra cuando pasó el mínimo y la sesión ya cargó (máximo 10 s por si algo se queda colgado)
  useEffect(() => {
    if (saliendo) return
    const falta = Math.max(0, (quieto ? 500 : MINIMO) - (Date.now() - inicio))
    const t = setTimeout(() => { if (listo) setSaliendo(true) }, falta)
    const tope = setTimeout(() => setSaliendo(true), 10000)
    return () => { clearTimeout(t); clearTimeout(tope) }
  }, [listo, saliendo, inicio, quieto])

  useEffect(() => {
    if (!saliendo) return
    const t = setTimeout(onFin, quieto ? 150 : 520)
    return () => clearTimeout(t)
  }, [saliendo, onFin, quieto])

  return (
    <div
      className={`intro-negocio ${saliendo ? 'sale' : ''} ${quieto ? 'quieto' : ''}`}
      style={{ '--c': color }}
      onClick={() => { if (listo) setSaliendo(true) }}
      role="status"
      aria-label={`Entrando a ${nombre || 'tu negocio'}`}
    >
      <div className="in-centro">
        <div className="in-logo-wrap">
          <svg className="in-aro" viewBox="0 0 200 200" aria-hidden="true">
            <circle cx="100" cy="100" r="92" className="in-aro-fondo" />
            <circle cx="100" cy="100" r="92" className={`in-aro-trazo ${listo ? 'lleno' : ''}`} />
          </svg>
          <div ref={caja} className={`in-logo ${desde ? 'vuela' : ''}`} style={salida || undefined}>
            {logo && !roto
              ? <img src={logo} alt="" onError={() => setRoto(true)} />
              : <span style={{ color }}>{iniciales(nombre)}</span>}
          </div>
        </div>
        <p className="in-nombre">{nombre}</p>
        <p className="in-estado">{listo ? 'Listo' : 'Entrando…'}</p>
      </div>
    </div>
  )
}
