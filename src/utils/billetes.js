// Montos con los que la gente suele pagar en efectivo, para los botones rápidos de "Recibido" (caja) y de
// "¿Con cuánto pagas?" (domicilios en /pedir).
//
// Se arman con los billetes colombianos (2, 5, 10, 20, 50 y 100 mil), de a máximo 4 billetes, y solo las
// combinaciones "sin billete de sobra": si se quita cualquiera de los billetes, ya no alcanza. Así con $23.000
// salen $24.000 (20 + 2 + 2) y $25.000 (20 + 5), pero no $32.000 (20 + 10 + 2: el de 2 sobra).
// Siempre se ofrecen $50.000 y $100.000 si alcanzan: mucha gente paga con billete grande para hacer sencillo.
// Si el total no es un número redondo, también el siguiente múltiplo de mil (se completa con monedas).

const BILLETES = [2000, 5000, 10000, 20000, 50000, 100000]
const MAX_BILLETES = 4

function combinaciones(total) {
  const sumas = new Set()
  const recorrer = (desde, piezas, suma, menor) => {
    if (piezas > 0 && suma >= total) {
      if (suma - menor < total) sumas.add(suma) // sin billete de sobra
      return // agregar más billetes ya sobraría
    }
    if (piezas === MAX_BILLETES) return
    for (let i = desde; i < BILLETES.length; i++) {
      recorrer(i, piezas + 1, suma + BILLETES[i], piezas === 0 ? BILLETES[i] : Math.min(menor, BILLETES[i]))
    }
  }
  recorrer(0, 0, 0, Infinity)
  return sumas
}

/**
 * Montos sugeridos mayores que `total`, de menor a mayor: los `cercanos` más pequeños y, además, $50.000 y $100.000
 * (si son mayores que el total). No incluye el total exacto (cada pantalla lo pone como "Exacto" o como primer botón).
 */
export function montosSugeridos(total, { cercanos = 3 } = {}) {
  const t = Math.round(Number(total) || 0)
  if (t <= 0) return []
  const posibles = combinaciones(t)
  if (t % 1000) posibles.add(Math.ceil(t / 1000) * 1000)
  const mayores = [...posibles].filter(v => v > t).sort((a, b) => a - b)
  const elegidos = new Set(mayores.slice(0, cercanos))
  for (const grande of [50000, 100000]) if (grande > t) elegidos.add(grande)
  return [...elegidos].sort((a, b) => a - b)
}
