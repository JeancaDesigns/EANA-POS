import { useEffect } from 'react'
import { entradaEana } from '../marca/eana-entrada.js'
import '../marca/eana-entrada.css'

// Animación de entrada de EANA POS (src/marca/eana-entrada.*, copia de eana-cloud/marca/entrada):
// el ticket se imprime, se escribe EANA y aparece POS. Va encima de la app, que por debajo ya carga.
// Tocarla la salta. Una sola a la vez (en desarrollo React monta los efectos dos veces).
let activa = false

export default function IntroEana({ onFin }) {
  useEffect(() => {
    let t
    if (!activa) {
      activa = true
      entradaEana('pos', { fuentes: '/marca/fuentes' })()
      t = setTimeout(() => { activa = false; onFin?.() }, 2100)
    }
    return () => clearTimeout(t)
  }, [onFin])
  return null
}
