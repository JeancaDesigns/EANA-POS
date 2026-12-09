// Taller (servicio técnico): estados, totales y mensajes de WhatsApp. Tablas en la migración
// 20261203000100_taller.sql. El cliente ve su orden en /:slug/estado/:codigo (taller_estado).
import { supabase } from '../supabaseClient'
import { useAuthStore } from '../store/authStore'

export const ESTADOS = [
  { id: 'recibido', nombre: 'Recibido', color: '#71717a' },
  { id: 'diagnostico', nombre: 'En diagnóstico', color: '#2563eb' },
  { id: 'espera', nombre: 'Espera repuesto o aprobación', corto: 'En espera', color: '#ea580c' },
  { id: 'reparacion', nombre: 'En reparación', color: '#7c3aed' },
  { id: 'listo', nombre: 'Listo para entregar', corto: 'Listo', color: '#15803d' },
  { id: 'entregado', nombre: 'Entregado', color: '#18181b' },
  { id: 'devuelto', nombre: 'Devuelto sin arreglar', corto: 'Devuelto', color: '#b91c1c' },
]
export const ESTADO = Object.fromEntries(ESTADOS.map(e => [e.id, e]))
export const ABIERTOS = ['recibido', 'diagnostico', 'espera', 'reparacion', 'listo']

export const TIPOS_EQUIPO = ['Celular', 'Tablet', 'Portátil / PC', 'Consola', 'Reloj', 'Otro']
export const ESTADO_FISICO = ['Pantalla rota', 'Rayones', 'Tapa rota', 'Golpe en el marco', 'Mojado', 'No enciende']
export const ACCESORIOS = ['Cargador', 'Cable', 'Forro', 'SIM', 'Memoria', 'Caja']
// Inventario y venta de mostrador (taller_productos.categoria). Servicios = sin stock.
export const CATEGORIAS = ['Celulares', 'Accesorios', 'Repuestos', 'Servicios']

export const numeroOrden = n => `OS-${String(n || 0).padStart(4, '0')}`
export const equipoDe = o => [o.marca, o.modelo].filter(Boolean).join(' ') || o.tipo_equipo || 'Equipo'

// Total: lo cobrado en repuestos y servicios; mientras no haya, el presupuesto.
export function cuentas(orden, items = [], pagos = []) {
  const cobro = items.reduce((s, i) => s + Number(i.cantidad || 0) * Number(i.precio || 0), 0)
  const costo = items.reduce((s, i) => s + Number(i.cantidad || 0) * Number(i.costo || 0), 0)
  const total = cobro || Number(orden.presupuesto || 0)
  const abonado = pagos.reduce((s, p) => s + Number(p.monto || 0), 0)
  return { total, abonado, saldo: Math.max(0, total - abonado), ganancia: cobro ? cobro - costo : null }
}

export const pesos = n => `$${Math.round(Number(n) || 0).toLocaleString('es-CO')}`
const fechaCorta = d => d ? new Date(`${d}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' }) : ''

export const enlaceEstado = (slug, codigo) => `${window.location.origin}/${slug}/estado/${codigo}`

// wa.me con el número del cliente (10 dígitos de Colombia → 57…)
export function whatsapp(telefono, texto) {
  let tel = String(telefono || '').replace(/\D/g, '')
  if (tel.length === 10) tel = `57${tel}`
  return `https://wa.me/${tel}?text=${encodeURIComponent(texto)}`
}

// El mensaje según el estado: al recibir es el "recibo" (no hay impresora)
export function mensaje({ orden, cliente, local, slug, items, pagos, garantiaDias = 30 }) {
  const c = cuentas(orden, items, pagos)
  const hola = `Hola ${cliente?.nombre?.split(' ')[0] || ''}`.trim()
  const eq = `${equipoDe(orden)} (orden ${numeroOrden(orden.numero)})`
  const enlace = `Mira cómo va aquí: ${enlaceEstado(slug, orden.codigo)}`
  if (orden.estado === 'listo') return `${hola}, tu ${eq} ya está listo para recoger en ${local}.${c.saldo ? ` Saldo a pagar: ${pesos(c.saldo)}.` : ''}\n${enlace}`
  if (orden.estado === 'entregado') return `${hola}, gracias por confiar en ${local}. Entregamos tu ${eq}. ${garantiaDias > 0 ? `Garantía de ${garantiaDias} días sobre la reparación.` : ''}`.trim()
  if (orden.estado === 'recibido') {
    return [
      `${hola}, recibimos tu ${eq} en ${local}.`,
      orden.falla && `Falla: ${orden.falla}`,
      Number(orden.presupuesto) > 0 && `Presupuesto: ${pesos(orden.presupuesto)}`,
      c.abonado > 0 && `Abono: ${pesos(c.abonado)} · Saldo: ${pesos(c.saldo)}`,
      orden.entrega_estimada && `Entrega estimada: ${fechaCorta(orden.entrega_estimada)}`,
      enlace,
    ].filter(Boolean).join('\n')
  }
  return `${hola}, tu ${eq} está: ${ESTADO[orden.estado]?.nombre || orden.estado}.\n${enlace}`
}

// Abono o pago: queda en la orden. Si el negocio usa Caja (módulo 'caja') y es en efectivo, entra a la
// caja abierta (como el abono de un fiado). Sin Caja (p. ej. OMEGA) los pagos se ven en Resumen.
export async function registrarPago({ orden, monto, metodo, user }) {
  const { error } = await supabase.from('taller_pagos').insert({
    orden_id: orden.id, restaurant_id: orden.restaurant_id, monto, metodo, created_by: user?.id ?? null,
  })
  if (error) throw error
  let sinCaja = false
  if (metodo === 'efectivo' && useAuthStore.getState().modules?.includes('caja')) {
    const { data: caja } = await supabase.from('cash_registers').select('id')
      .eq('restaurant_id', orden.restaurant_id).eq('status', 'open')
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (caja) {
      await supabase.from('cash_movements').insert({
        register_id: caja.id, type: 'income', amount: monto,
        description: `Taller ${numeroOrden(orden.numero)}: ${equipoDe(orden)}`,
      })
    } else sinCaja = true
  }
  await evento(orden, `${metodo === 'efectivo' ? 'Pagó' : 'Transfirió'} ${pesos(monto)}`, user)
  return { sinCaja }
}

export async function evento(orden, texto, user) {
  await supabase.from('taller_eventos').insert({ orden_id: orden.id, restaurant_id: orden.restaurant_id, texto, created_by: user?.id ?? null })
}
