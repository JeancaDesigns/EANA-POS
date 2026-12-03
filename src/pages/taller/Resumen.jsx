import { useEffect, useState } from 'react'
import { supabase } from '../../supabaseClient'
import { useAuthStore } from '../../store/authStore'
import { pesos, numeroOrden, equipoDe } from '../../utils/taller'

// Resumen del taller (en vez de la Caja con cierre diario): lo que entró por reparaciones y ventas,
// en efectivo y transferencia, y la ganancia. Horas de Colombia.
const RANGOS = [['hoy', 'Hoy'], ['7', '7 días'], ['mes', 'Este mes'], ['mesant', 'Mes pasado']]

function desdeHasta(r) {
  const ahora = new Date()
  const col = new Date(ahora.toLocaleString('en-US', { timeZone: 'America/Bogota' }))
  const inicio = (y, m, d) => new Date(`${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}T00:00:00-05:00`)
  const y = col.getFullYear(), m = col.getMonth(), d = col.getDate()
  if (r === 'hoy') return [inicio(y, m, d), ahora]
  if (r === '7') return [new Date(inicio(y, m, d).getTime() - 6 * 86400000), ahora]
  if (r === 'mes') return [inicio(y, m, 1), ahora]
  const ant = new Date(y, m - 1, 1)
  return [inicio(ant.getFullYear(), ant.getMonth(), 1), inicio(y, m, 1)]
}
const dia = d => new Date(d).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', weekday: 'short', day: 'numeric', month: 'short' })

export default function Resumen() {
  const { user } = useAuthStore()
  const rid = user?.restaurant_id
  const [rango, setRango] = useState('hoy')
  const [d, setD] = useState(null)

  useEffect(() => {
    if (!rid) return
    let vivo = true
    const [a, b] = desdeHasta(rango)
    const desde = a.toISOString(), hasta = b.toISOString()
    Promise.all([
      supabase.from('taller_pagos').select('monto, metodo, created_at, taller_ordenes(numero, marca, modelo, tipo_equipo)').eq('restaurant_id', rid).gte('created_at', desde).lt('created_at', hasta).order('created_at', { ascending: false }),
      supabase.from('taller_ventas').select('numero, total, efectivo, transferencia, created_at, taller_venta_items(cantidad, precio, costo)').eq('restaurant_id', rid).gte('created_at', desde).lt('created_at', hasta).order('created_at', { ascending: false }),
      supabase.from('taller_ordenes').select('id, taller_items(cantidad, precio, costo)').eq('restaurant_id', rid).eq('estado', 'entregado').gte('entregado_at', desde).lt('entregado_at', hasta),
    ]).then(([p, v, o]) => { if (vivo) setD({ pagos: p.data || [], ventas: v.data || [], entregadas: o.data || [] }) })
    return () => { vivo = false }
  }, [rid, rango])

  const pagos = d?.pagos || [], ventas = d?.ventas || [], entregadas = d?.entregadas || []
  const repEf = pagos.filter(p => p.metodo === 'efectivo').reduce((s, p) => s + Number(p.monto), 0)
  const repTr = pagos.filter(p => p.metodo !== 'efectivo').reduce((s, p) => s + Number(p.monto), 0)
  const venEf = ventas.reduce((s, v) => s + Number(v.efectivo), 0)
  const venTr = ventas.reduce((s, v) => s + Number(v.transferencia), 0)
  const total = repEf + repTr + venEf + venTr
  const ganVentas = ventas.reduce((s, v) => s + v.taller_venta_items.reduce((t, i) => t + Number(i.cantidad) * (Number(i.precio) - Number(i.costo)), 0), 0)
  const ganRep = entregadas.reduce((s, o) => s + o.taller_items.reduce((t, i) => t + Number(i.cantidad) * (Number(i.precio) - Number(i.costo)), 0), 0)

  const movimientos = [
    ...pagos.map(p => ({ cuando: p.created_at, texto: `Reparación ${numeroOrden(p.taller_ordenes?.numero)} · ${equipoDe(p.taller_ordenes || {})}`, monto: Number(p.monto), metodo: p.metodo })),
    ...ventas.map(v => ({ cuando: v.created_at, texto: `Venta #${v.numero}`, monto: Number(v.total), metodo: Number(v.efectivo) && Number(v.transferencia) ? 'mixto' : Number(v.efectivo) ? 'efectivo' : 'transferencia' })),
  ].sort((a, b) => b.cuando.localeCompare(a.cuando))

  const caja = (t, v, sub) => <div className="rounded-2xl border border-zinc-200 bg-surface p-4"><p className="text-xs text-zinc-500">{t}</p><p className="text-xl font-bold text-zinc-900">{pesos(v)}</p>{sub && <p className="text-xs text-zinc-500 mt-0.5">{sub}</p>}</div>

  return (
    <div className="min-h-screen bg-canvas">
      <div className="max-w-[1100px] mx-auto px-4 lg:px-7 pt-6 pb-28 flex flex-col gap-4">
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="flex-1 text-2xl font-extrabold tracking-tight text-zinc-900">Resumen</h1>
          <div className="flex gap-1 p-1 rounded-xl bg-zinc-200/70">
            {RANGOS.map(([v, t]) => <button key={v} onClick={() => setRango(v)} aria-pressed={rango === v} className={`h-9 px-3 rounded-lg text-sm ${rango === v ? 'bg-surface font-bold text-zinc-900 shadow-sm' : 'text-zinc-600'}`}>{t}</button>)}
          </div>
        </header>

        <section className="rounded-2xl border border-zinc-200 bg-surface p-5">
          <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Entró</p>
          <p className="text-4xl font-extrabold tracking-tight text-zinc-900 mt-1">{d ? pesos(total) : '…'}</p>
          <p className="text-sm text-zinc-500 mt-1">Efectivo {pesos(repEf + venEf)} · Transferencia {pesos(repTr + venTr)}</p>
        </section>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {caja('Reparaciones', repEf + repTr, `${pagos.length} pago(s)`)}
          {caja('Ventas', venEf + venTr, `${ventas.length} venta(s)`)}
          {caja('Ganancia en ventas', ganVentas, 'precio − costo')}
          {caja('Ganancia en reparaciones', ganRep, `${entregadas.length} entregada(s)`)}
        </div>

        <section className="rounded-2xl border border-zinc-200 bg-surface">
          <h2 className="px-4 pt-4 pb-2 text-[15px] font-bold text-zinc-900">Movimientos</h2>
          {d && movimientos.length === 0 && <p className="px-4 pb-4 text-sm text-zinc-500">Nada en este periodo.</p>}
          <div className="divide-y divide-zinc-100">
            {movimientos.map((m, i) => (
              <div key={i} className="px-4 py-2.5 flex items-center gap-3 text-sm">
                <span className="w-24 text-xs text-zinc-500">{dia(m.cuando)}</span>
                <span className="flex-1 min-w-0 truncate">{m.texto}</span>
                <span className="text-xs text-zinc-500 capitalize">{m.metodo}</span>
                <strong className="w-24 text-right">{pesos(m.monto)}</strong>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
