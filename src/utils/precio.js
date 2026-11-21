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
