// Precio unitario de una línea de pedido: el guardado al momento de la venta
// (order_items.unit_price, lo llena un trigger en BD) o, si aún no existe, el precio actual.
// Así cambiar un precio del menú no altera pedidos abiertos ni reportes pasados.
export function precioUnitario(item, product = item.product ?? item.products) {
  return Number(item.unit_price ?? precioBase(product, item.variant))
}

// Opción con precio extra: el texto de la opción lleva "(+$3.000)", p. ej. "Michelada (+$3.000)".
// El trigger set_order_item_unit_price de la BD suma lo mismo al guardar la línea.
export function extraVariante(variant) {
  const m = /\(\+\s*\$?\s*([\d.,]+)\)/.exec(String(variant || ''))
  return m ? Number(m[1].replace(/[.,]/g, '')) || 0 : 0
}

// Precio del producto con la opción elegida (antes de guardar el pedido)
export function precioBase(product, variant) {
  return Number(product?.price ?? 0) + extraVariante(variant)
}

// Cómo se muestra la opción en pantalla y tickets: sin el "(+$3.000)", y "Normal" no se muestra
export function nombreVariante(variant) {
  const t = String(variant || '').replace(/\s*\(\+\s*\$?\s*[\d.,]+\)\s*$/, '').trim()
  return /^normal$/i.test(t) ? '' : t
}

// Junta las líneas iguales de un pedido (mismo producto, opción, nota, precio y estado) para
// mostrarlas como una sola: "2 Águila + 2 Águila + 2 Águila" → "6 Águila". En la base de datos
// siguen siendo líneas separadas (cada adición es una línea); esto es solo para leerlas.
export function agruparLineas(items, { conEstado = true } = {}) {
  const grupos = new Map()
  for (const i of items) {
    const clave = [i.product_id ?? i.product?.id, i.variant || '', (i.note || '').trim(), precioUnitario(i), conEstado ? i.status : '', i.discount_type || '', Number(i.discount_value || 0)].join('|')
    const g = grupos.get(clave)
    if (g) g.items.push(i)
    else grupos.set(clave, { clave, items: [i] })
  }
  return [...grupos.values()].map(g => ({
    ...g.items[0],
    clave: g.clave,
    items: g.items,
    quantity: g.items.reduce((s, i) => s + Number(i.quantity || 0), 0),
    paid_qty: g.items.reduce((s, i) => s + Number(i.paid_qty || 0), 0),
  }))
}
