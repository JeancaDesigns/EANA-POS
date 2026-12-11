import { useState } from 'react'
import { iniciales } from '../utils/marca'

// Logo de un negocio en cuadro redondeado, igual en todas las pantallas (restaurants.logo_fondo):
//   'propio'  el logo trae su fondo: se recorta redondeado, sin placa
//   '#rrggbb' placa de ese color · vacío: placa blanca (como antes)
// La línea fina de adentro marca el borde cuando el fondo se parece al del POS. Sin logo: las iniciales.
export default function LogoNegocio({ url, fondo, nombre, size = 44, color = 'var(--brand-text)', className = '', style, ...resto }) {
  const [roto, setRoto] = useState(false)
  const propio = fondo === 'propio'
  const caja = {
    width: size, height: size, borderRadius: '27%', flex: 'none', overflow: 'hidden',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: propio ? 'transparent' : (fondo || '#fff'),
    boxShadow: 'inset 0 0 0 1px rgb(255 255 255 / 0.12)', position: 'relative', ...style,
  }
  if (!url || roto) {
    return (
      <span {...resto} className={className} style={{ ...caja, background: '#fff' }} aria-hidden="true">
        <span style={{ color, fontWeight: 800, fontSize: Math.round(size * 0.34), letterSpacing: '-0.02em' }}>{iniciales(nombre)}</span>
      </span>
    )
  }
  return (
    <span {...resto} className={className} style={caja}>
      <img src={url} alt="" onError={() => setRoto(true)} draggable={false}
        style={propio
          ? { width: '100%', height: '100%', objectFit: 'cover' }
          : { width: '76%', height: '76%', objectFit: 'contain' }} />
      {/* la línea fina va encima de la imagen (en los de fondo propio la imagen la tapaba) */}
      <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', boxShadow: 'inset 0 0 0 1px rgb(255 255 255 / 0.12)', pointerEvents: 'none' }} />
    </span>
  )
}
