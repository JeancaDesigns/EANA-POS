// Código de barras Code 128 en SVG (sin librerías) y hoja de etiquetas para imprimir.
// Sirve para productos genéricos que no traen código: el sistema les inventa uno y se imprime la etiqueta.
// Lo leen el lector de la cámara (LectorCamara: code_128) y cualquier pistola lectora.

const PATRONES = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212','112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131','311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321','112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121','313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111','314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114','122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212','124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113','114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112',
]
const INICIO_B = 104, INICIO_C = 105, FIN = 106

// Valores Code 128 del texto: solo números y largo par → juego C (más corto); si no, juego B
function valores(texto) {
  const s = String(texto)
  if (/^\d+$/.test(s) && s.length % 2 === 0) {
    const v = [INICIO_C]
    for (let i = 0; i < s.length; i += 2) v.push(Number(s.slice(i, i + 2)))
    return v
  }
  const v = [INICIO_B]
  for (const ch of s) {
    const c = ch.charCodeAt(0)
    if (c < 32 || c > 126) throw new Error('El código solo puede tener letras sin tilde, números y símbolos básicos')
    v.push(c - 32)
  }
  return v
}

// Barras como lista de anchos (empieza en barra negra), con dígito de control y fin
export function barras(texto) {
  const v = valores(texto)
  const control = v.reduce((s, x, i) => s + x * (i || 1), 0) % 103
  return [...v, control, FIN].map(x => PATRONES[x]).join('').split('').map(Number)
}

// SVG del código (alto en módulos). Deja margen blanco a los lados, que el lector necesita.
export function svgCodigo(texto, { alto = 40 } = {}) {
  const anchos = barras(texto), margen = 10
  const total = anchos.reduce((a, b) => a + b, 0) + margen * 2
  let x = margen, rects = ''
  anchos.forEach((w, i) => { if (i % 2 === 0) rects += `<rect x="${x}" y="0" width="${w}" height="${alto}"/>`; x += w })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${alto}" preserveAspectRatio="none" shape-rendering="crispEdges">${rects}</svg>`
}

// Código interno para un producto sin código: 12 dígitos que empiezan por 29 (rango de uso interno, no choca con
// los códigos de fábrica). Cuántos dígitos: 12 → juego C, barras cortas y fáciles de leer en etiquetas pequeñas.
export function codigoInterno() {
  let s = '29'
  for (let i = 0; i < 10; i++) s += Math.floor(Math.random() * 10)
  return s
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export const FORMATOS_ETIQUETA = [
  { id: 'rollo', nombre: 'Rollo de etiquetas 50 × 25 mm', ayuda: 'Para impresora de etiquetas (una por etiqueta)' },
  { id: 'hoja', nombre: 'Hoja carta para recortar', ayuda: 'Cualquier impresora: 3 columnas × 10 filas' },
]

// Abre la ventana de impresión con `cantidad` etiquetas del producto (nombre, código de barras, código y precio)
export function imprimirEtiquetas({ nombre, codigo, precio, negocio, cantidad = 1, formato = 'rollo' }) {
  const svg = svgCodigo(codigo)
  const precioTxt = Number(precio) > 0 ? `$${Math.round(Number(precio)).toLocaleString('es-CO')}` : ''
  const una = `<div class="et"><div class="top"><span class="nom">${esc(nombre)}</span>${precioTxt ? `<b>${precioTxt}</b>` : ''}</div>
    <div class="cb">${svg}</div><div class="cod">${esc(codigo)}${negocio ? ` · ${esc(negocio)}` : ''}</div></div>`
  const n = Math.max(1, Math.min(300, Math.round(Number(cantidad) || 1)))
  const rollo = formato === 'rollo'
  const css = `
    *{box-sizing:border-box;margin:0;padding:0} body{font-family:Arial,Helvetica,sans-serif;color:#000}
    .et{display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;padding:1.2mm 2mm}
    .top{flex-shrink:0;display:flex;justify-content:space-between;gap:1.5mm;font-size:7.5pt;line-height:1.1}
    .nom{overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
    .top b{font-size:8.5pt;white-space:nowrap} .cb{flex:1 1 auto;min-height:0;display:flex;margin:0.8mm 0} .cb svg{width:100%;height:100%}
    .cod{flex-shrink:0;font-size:7pt;text-align:center;letter-spacing:.3px;white-space:nowrap;overflow:hidden}
    ${rollo
      ? '@page{size:50mm 25mm;margin:0} .et{width:50mm;height:25mm;page-break-after:always} .et:last-child{page-break-after:auto}'
      : '@page{size:letter;margin:10mm 6mm} .hoja{display:grid;grid-template-columns:repeat(3,1fr);grid-auto-rows:25.4mm} .et{border:0.2mm dashed #bbb;height:25.4mm}'}
    @media screen{body{background:#eee;padding:12px} .et{background:#fff;margin:0 auto 8px}}`
  const cuerpo = rollo ? una.repeat(n) : `<div class="hoja">${una.repeat(n)}</div>`
  const w = window.open('', '_blank')
  if (!w) throw new Error('El navegador bloqueó la ventana de impresión: permite ventanas emergentes para este sitio')
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Etiquetas · ${esc(nombre)}</title><style>${css}</style></head><body>${cuerpo}</body></html>`)
  w.document.close()
  // Una sola vez: según el navegador llega primero onload o el temporizador
  let impreso = false
  const imprimir = () => { if (impreso) return; impreso = true; try { w.focus(); w.print() } catch { /* ventana cerrada */ } }
  w.onload = imprimir
  setTimeout(imprimir, 600)
}
