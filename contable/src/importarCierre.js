// Importar el reporte de cierre de caja (PDF de WPOSS u otro POS) a un cierre de EANA Cuentas.
// El PDF se lee aquí mismo en el navegador (pdf.js, se carga solo al usarlo); no se manda a ningún servidor.
// La lectura es por palabras clave: busca la fecha y los valores de efectivo, tarjeta, transferencia, otros,
// propinas y arqueo. Nada se guarda solo: abre el formulario lleno para que la contadora lo revise.
// Cuando haya un PDF real de WPOSS, se afinan las PALABRAS de abajo con su formato exacto.

/** Texto del PDF, una línea por renglón (agrupa los pedazos de texto que están a la misma altura). */
export async function textoDePdf(archivo) {
  const pdfjs = await import('pdfjs-dist')
  const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const doc = await pdfjs.getDocument({ data: await archivo.arrayBuffer() }).promise
  const lineas = []
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n)
    const { items } = await pagina.getTextContent()
    const filas = new Map()
    for (const it of items) {
      if (!it.str?.trim()) continue
      const y = Math.round(it.transform[5] / 3) * 3 // misma altura (con tolerancia)
      if (!filas.has(y)) filas.set(y, [])
      filas.get(y).push({ x: it.transform[4], t: it.str })
    }
    for (const y of [...filas.keys()].sort((a, b) => b - a)) {
      lineas.push(filas.get(y).sort((a, b) => a.x - b.x).map(p => p.t).join(' ').replace(/\s+/g, ' ').trim())
    }
  }
  return lineas.join('\n')
}

/** "$ 1.234.567", "1.234.567,00", "1,234,567.00", "1234567" → 1234567 (null si no es plata). */
export function aPesos(texto) {
  let t = String(texto).replace(/[$\s]|COP/gi, '')
  if (!/\d/.test(t)) return null
  const neg = /^-|^\(.*\)$/.test(t)
  t = t.replace(/[()-]/g, '')
  const ultimo = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','))
  // Separador decimal: el último, si le siguen 1 o 2 dígitos
  if (ultimo >= 0 && /^\d{1,2}$/.test(t.slice(ultimo + 1))) t = t.slice(0, ultimo).replace(/[.,]/g, '') + '.' + t.slice(ultimo + 1)
  else t = t.replace(/[.,]/g, '')
  const n = Number(t)
  return Number.isFinite(n) ? Math.round(neg ? -n : n) : null
}

const sinTildes = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const MONTO = /\(?-?\$?\s?\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?\)?|\(?-?\$?\s?\d{4,}(?:[.,]\d{1,2})?\)?/g

// Palabras clave por campo (en minúscula y sin tildes). La primera línea que coincide gana; "no" descarta.
const PALABRAS = {
  propinas: { si: [/propina/] },
  efectivo: { si: [/efectivo/, /\bcash\b/, /contado/], no: [/esperad|contad[oa] en caja|arqueo|base|devuelt|cambio|entrada|salida|retiro/] },
  tarjeta: { si: [/tarjeta/, /datafono/, /debito/, /credito/, /\bvisa\b/, /mastercard/, /redeban/, /credibanco/], no: [/propina/] },
  transferencia: { si: [/transferencia/, /nequi/, /daviplata/, /bancolombia/, /\bqr\b/, /\bpse\b/, /bre-?b/], no: [/propina/] },
  otros: { si: [/bono/, /cheque/, /credito cliente|cuenta por cobrar|fiado/, /\botros?\b/], no: [/propina|impuesto|iva|inc\b/] },
  caja_esperada: { si: [/efectivo esperado|esperado en caja|debe haber|saldo esperado|total esperado/] },
  caja_contada: { si: [/efectivo contado|contado en caja|arqueo|efectivo real|conteo|total contado/] },
  total: { si: [/total ventas|venta total|ventas totales|total vendido|^total\b/] },
}

function fechaDe(texto) {
  const t = sinTildes(texto)
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
  let m = t.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = t.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` // dd/mm/aaaa (Colombia)
  m = t.match(/(\d{1,2})\s+(?:de\s+)?([a-z]{3})[a-z]*\.?\s+(?:de\s+)?(\d{4})/)
  if (m && MESES.includes(m[2])) return `${m[3]}-${String(MESES.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return null
}

/**
 * Lee el texto del reporte y devuelve los campos del cierre que pudo encontrar, más `encontrados` (qué línea dio
 * cada valor, para mostrarlo) y `total` del reporte (para comparar con la suma de medios de pago).
 */
export function interpretarCierre(texto) {
  const lineas = texto.split('\n').map(l => l.trim()).filter(Boolean)
  const res = { fecha: fechaDe(texto), encontrados: {} }
  for (const [campo, { si, no = [] }] of Object.entries(PALABRAS)) {
    for (const linea of lineas) {
      const l = sinTildes(linea)
      if (!si.some(r => r.test(l)) || no.some(r => r.test(l))) continue
      const montos = (linea.match(MONTO) || []).map(aPesos).filter(v => v !== null && Math.abs(v) >= 100)
      if (!montos.length) continue
      res[campo] = montos[montos.length - 1] // en un reporte, el valor suele ir al final de la línea
      res.encontrados[campo] = linea
      break
    }
  }
  return res
}
