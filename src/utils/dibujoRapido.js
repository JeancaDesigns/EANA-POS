// Dibuja #zona-impresion en un canvas leyendo lo que el navegador ya acomodó (posición de cada
// palabra, bordes e imágenes) y pintándolo directo. Es mucho más rápido que html2canvas, que copia
// la página entera antes de dibujar: en la Sunmi T2 eso era la mayor parte de la espera.
// Los tickets son texto negro sobre blanco, separadores y algún logo: es todo lo que hace falta.

const LADOS = [['Top', 'top'], ['Right', 'right'], ['Bottom', 'bottom'], ['Left', 'left']]

export function dibujarZona(zona, anchoPx) {
  const base = zona.getBoundingClientRect()
  if (!base.width) throw new Error('La zona de impresión no tiene ancho')
  const k = anchoPx / base.width
  const lienzo = document.createElement('canvas')
  lienzo.width = Math.round(anchoPx)
  lienzo.height = Math.ceil(Math.max(zona.scrollHeight, base.height) * k) + 2
  const ctx = lienzo.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, lienzo.width, lienzo.height)
  ctx.fillStyle = '#000'
  ctx.strokeStyle = '#000'
  const X = v => (v - base.left) * k
  const Y = v => (v - base.top) * k

  const estilos = new Map()
  const estilo = el => {
    let cs = estilos.get(el)
    if (!cs) { cs = getComputedStyle(el); estilos.set(el, cs) }
    return cs
  }

  // Bordes (separadores, recuadros) e imágenes
  for (const el of zona.querySelectorAll('*')) {
    if (el.tagName === 'STYLE') continue
    const cs = estilo(el)
    if (cs.display === 'none' || cs.visibility === 'hidden') continue
    const r = el.getBoundingClientRect()
    if (!r.width && !r.height) continue
    for (const [lado] of LADOS) {
      const grosor = parseFloat(cs[`border${lado}Width`]) || 0
      const tipo = cs[`border${lado}Style`]
      if (!grosor || tipo === 'none' || tipo === 'hidden') continue
      const g = Math.max(1, Math.round(grosor * k))
      ctx.lineWidth = g
      ctx.setLineDash(tipo === 'dashed' ? [4 * g * 1.5, 3 * g * 1.5] : tipo === 'dotted' ? [g, g * 2] : [])
      ctx.beginPath()
      const x0 = X(r.left), x1 = X(r.right), y0 = Y(r.top), y1 = Y(r.bottom)
      if (lado === 'Top') { ctx.moveTo(x0, y0 + g / 2); ctx.lineTo(x1, y0 + g / 2) }
      if (lado === 'Bottom') { ctx.moveTo(x0, y1 - g / 2); ctx.lineTo(x1, y1 - g / 2) }
      if (lado === 'Left') { ctx.moveTo(x0 + g / 2, y0); ctx.lineTo(x0 + g / 2, y1) }
      if (lado === 'Right') { ctx.moveTo(x1 - g / 2, y0); ctx.lineTo(x1 - g / 2, y1) }
      ctx.stroke()
    }
    if (el.tagName === 'IMG' && el.complete && el.naturalWidth) {
      // object-fit: contain dentro de la caja de la imagen
      const esc = Math.min(r.width / el.naturalWidth, r.height / el.naturalHeight)
      const w = el.naturalWidth * esc, h = el.naturalHeight * esc
      ctx.drawImage(el, X(r.left + (r.width - w) / 2), Y(r.top + (r.height - h) / 2), w * k, h * k)
    }
  }
  ctx.setLineDash([])

  // Texto: palabra por palabra, en la posición exacta donde el navegador la puso
  const rango = document.createRange()
  const recorrido = document.createTreeWalker(zona, NodeFilter.SHOW_TEXT)
  const conEspaciado = 'letterSpacing' in ctx
  let nodo
  while ((nodo = recorrido.nextNode())) {
    const texto = nodo.nodeValue
    const padre = nodo.parentElement
    if (!texto || !texto.trim() || !padre || padre.tagName === 'STYLE') continue
    const cs = estilo(padre)
    if (cs.display === 'none' || cs.visibility === 'hidden') continue
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize) * k}px ${cs.fontFamily}`
    if (conEspaciado) ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : `${parseFloat(cs.letterSpacing) * k}px`
    const palabras = /\S+/g
    let m
    while ((m = palabras.exec(texto))) {
      rango.setStart(nodo, m.index)
      rango.setEnd(nodo, m.index + m[0].length)
      const cajas = rango.getClientRects()
      if (!cajas.length) continue
      // Una palabra cortada en dos renglones (muy larga): cada pedazo en su renglón
      if (cajas.length > 1) {
        let desde = m.index
        for (const caja of cajas) {
          let hasta = desde + 1
          while (hasta < m.index + m[0].length) {
            rango.setStart(nodo, desde); rango.setEnd(nodo, hasta + 1)
            if (rango.getBoundingClientRect().right > caja.right + 0.5) break
            hasta++
          }
          pintar(ctx, texto.slice(desde, hasta), caja, X, Y)
          desde = hasta
        }
        continue
      }
      pintar(ctx, m[0], cajas[0], X, Y)
    }
  }
  return lienzo
}

function pintar(ctx, palabra, caja, X, Y) {
  const medida = ctx.measureText(palabra)
  // La caja del texto va del tope de la fuente al fondo: la línea base queda a "ascent" del tope
  const ascenso = medida.fontBoundingBoxAscent ?? medida.actualBoundingBoxAscent ?? 0
  const alto = (medida.fontBoundingBoxAscent ?? 0) + (medida.fontBoundingBoxDescent ?? 0)
  const y = Y(caja.top) + ascenso + Math.max(0, (Y(caja.bottom) - Y(caja.top) - alto) / 2)
  ctx.fillText(palabra, X(caja.left), y)
}
