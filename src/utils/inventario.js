import { supabase } from '../supabaseClient'

// Marca como listas las líneas pendientes (de un ítem o de todo un pedido) y descuenta el inventario solo de las que
// realmente cambiaron. Todo en el servidor en una sola llamada (marcar_listo_y_descontar): antes eran 2 consultas por
// producto y 3 por ingrediente, una tras otra. Devuelve { error }.
export async function marcarListoYDescontar({ itemId, orderId }) {
  const { error } = await supabase.rpc('marcar_listo_y_descontar', { p_order: orderId || null, p_item: itemId || null })
  return { error }
}
