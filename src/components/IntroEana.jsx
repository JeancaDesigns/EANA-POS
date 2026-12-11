import { useEffect } from 'react'
import { entradaEana } from '../marca/eana-entrada.js'

// Animación de entrada de EANA POS (src/marca/eana-entrada.*, copia de eana-cloud/marca/entrada):
// el ticket se imprime, se escribe EANA y aparece POS. Solo al abrir la app: la capa ya viene en index.html (se pinta
// antes que todo). Al entrar a un negocio sale la de su logo (IntroNegocio). Va encima de la app, que por debajo ya carga.
// Tocarla la salta. Una sola a la vez (en desarrollo React monta los efectos dos veces).
let activa = false

export default function IntroEana({ onFin }) {
  useEffect(() => {
    let t
    if (!activa) {
      activa = true
      entradaEana('pos')()
      t = setTimeout(() => { activa = false; onFin?.() }, 3000)
    }
    return () => clearTimeout(t)
  }, [onFin])
  return null
}
