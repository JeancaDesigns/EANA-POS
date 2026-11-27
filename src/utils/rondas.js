import { precioUnitario, agruparLineas } from './precio'
import { calcDiscount } from './totales'

// Rondas de un pedido: cada vez que se envían productos (el pedido inicial y cada adición) las
// líneas se guardan juntas, con la misma hora. Lo que se agregó con menos de un minuto de diferencia
// cuenta como la misma ronda.
const MISMA_RONDA_MS = 60 * 1000

// Quién pidió cada ronda, desde los comentarios del pedido: una línea por ronda, "1 Jaime",
// "2. Daniela", "3) Samuel" o "3 - Samuel".
export function quienesPorRonda(comentario) {
  const quien = {}
  for (const linea of String(comentario || '').split('\n')) {
    const m = linea.match(/^\s*(\d{1,2})\s*[.):\-–]?\s+(.+?)\s*$/)
    if (m) quien[Number(m[1])] = m[2]
  }
  return quien
}

export function rondasDe(items, comentario) {
  const quien = quienesPorRonda(comentario)
  const vivos = (items || []).filter(i => i.status !== 'cancelled' && Number(i.quantity) > 0)
    .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0))
  const rondas = []
  for (const i of vivos) {
    const t = new Date(i.created_at || 0).getTime()
    const ultima = rondas[rondas.length - 1]
    if (ultima && t - ultima.inicio <= MISMA_RONDA_MS) ultima.items.push(i)
    else rondas.push({ inicio: t, items: [i] })
  }
  return rondas.map((r, k) => {
    const total = r.items.reduce((s, i) => {
      const bruto = precioUnitario(i) * Number(i.quantity)
      return s + bruto - calcDiscount(bruto, i.discount_type, i.discount_value)
    }, 0)
    return {
      numero: k + 1,
      hora: r.inicio ? new Date(r.inicio) : null,
      quien: quien[k + 1] || null,
      lineas: agruparLineas(r.items, { conEstado: false }),
      total,
    }
  })
}
