import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import { supabase } from '../../supabaseClient'
import { useAuthStore } from '../../store/authStore'
import { ESTADOS, ESTADO, ABIERTOS, numeroOrden, equipoDe, cuentas, pesos } from '../../utils/taller'

// Tablero del taller: las órdenes abiertas por estado y un buscador por orden, cliente, teléfono o IMEI.
const normal = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

function hace(fecha) {
  const d = Math.floor((Date.now() - new Date(fecha).getTime()) / 86400000)
  return d <= 0 ? 'hoy' : d === 1 ? '1 día' : `${d} días`
}

export default function TallerHome() {
  const { slug } = useParams()
  const { user } = useAuthStore()
  const rid = user?.restaurant_id
  const [ordenes, setOrdenes] = useState(null)
  const [busca, setBusca] = useState('')
  const [verCerradas, setVerCerradas] = useState(false)

  useEffect(() => {
    if (!rid) return
    let vivo = true
    supabase.from('taller_ordenes')
      .select('id, numero, estado, marca, modelo, tipo_equipo, imei, falla, presupuesto, created_at, entregado_at, taller_clientes(nombre, telefono), taller_items(cantidad, precio, costo), taller_pagos(monto)')
      .eq('restaurant_id', rid).order('created_at', { ascending: false }).limit(400)
      .then(({ data }) => { if (vivo) setOrdenes(data || []) })
    return () => { vivo = false }
  }, [rid])

  const filtradas = useMemo(() => {
    const q = normal(busca).replace(/^os-?0*/, '')
    if (!q) return ordenes || []
    return (ordenes || []).filter(o => [o.numero, o.imei, o.marca, o.modelo, o.taller_clientes?.nombre, o.taller_clientes?.telefono]
      .some(v => normal(v).includes(q)))
  }, [ordenes, busca])

  const abiertas = filtradas.filter(o => ABIERTOS.includes(o.estado))
  const cerradas = filtradas.filter(o => !ABIERTOS.includes(o.estado))
  const listos = (ordenes || []).filter(o => o.estado === 'listo').length

  const tarjeta = o => {
    const c = cuentas(o, o.taller_items, o.taller_pagos)
    return (
      <Link key={o.id} to={`/${slug}/taller/${o.id}`}
        className="flex flex-col gap-1.5 p-3 rounded-xl bg-surface border border-zinc-200 hover:border-zinc-300 transition-colors">
        <div className="flex justify-between text-xs text-zinc-500"><span className="font-bold text-zinc-900">{numeroOrden(o.numero)}</span><span>{o.estado === 'listo' ? `listo · ${hace(o.created_at)}` : hace(o.created_at)}</span></div>
        <strong className="text-sm text-zinc-900">{equipoDe(o)}</strong>
        {o.falla && <span className="text-[13px] text-zinc-600 line-clamp-2">{o.falla}</span>}
        <div className="flex justify-between items-center text-xs text-zinc-500 pt-1.5 border-t border-zinc-100">
          <span className="truncate">{o.taller_clientes?.nombre}</span>
          <span className={`font-bold ${c.saldo ? 'text-zinc-900' : 'text-emerald-700'}`}>{c.total ? (c.saldo ? `Saldo ${pesos(c.saldo)}` : 'Pagado') : ''}</span>
        </div>
      </Link>
    )
  }

  return (
    <div className="min-h-screen bg-canvas">
      <div className="max-w-[1400px] mx-auto px-4 lg:px-7 pt-6 pb-28 flex flex-col gap-4">
        <header className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[200px]">
            <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">Reparaciones</h1>
            <p className="text-sm text-zinc-500">{ordenes ? `${(ordenes || []).filter(o => ABIERTOS.includes(o.estado)).length} equipos en el taller${listos ? ` · ${listos} ${listos === 1 ? "listo" : "listos"} para entregar` : ''}` : 'Cargando…'}</p>
          </div>
          <label className="flex-1 sm:flex-none sm:w-[340px] flex items-center gap-2 h-11 px-3.5 rounded-xl border border-zinc-200 bg-surface text-zinc-500">
            <Search size={18} aria-hidden="true" />
            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Orden, cliente, teléfono o IMEI" aria-label="Buscar"
              className="flex-1 min-w-0 bg-transparent outline-none text-sm text-zinc-900" />
          </label>
          <Link to={`/${slug}/taller/nueva`} className="h-11 px-4 rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white font-bold text-sm flex items-center gap-2">
            <Plus size={18} aria-hidden="true" /> Recibir equipo
          </Link>
        </header>

        {ordenes && ordenes.length === 0 ? (
          <div className="bg-surface border border-zinc-200 rounded-2xl p-8 text-center">
            <p className="font-bold text-zinc-900">Todavía no hay equipos</p>
            <p className="text-sm text-zinc-500 mt-1">Toca «Recibir equipo» cuando llegue el primero.</p>
          </div>
        ) : (
          <div className="grid grid-flow-col auto-cols-[minmax(240px,1fr)] lg:grid-flow-row lg:grid-cols-5 gap-3 overflow-x-auto pb-2 items-start">
            {ESTADOS.filter(e => ABIERTOS.includes(e.id)).map(e => {
              const deEste = abiertas.filter(o => o.estado === e.id)
              return (
                <section key={e.id} className="bg-zinc-200/70 rounded-2xl p-2.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between px-1.5 py-1">
                    <span className="flex items-center gap-2 text-[13px] font-bold text-zinc-800"><span className="size-2 rounded-full" style={{ background: e.color }} />{e.corto || e.nombre}</span>
                    <span className="text-xs font-bold text-zinc-600">{deEste.length}</span>
                  </div>
                  {deEste.map(tarjeta)}
                </section>
              )
            })}
          </div>
        )}

        {cerradas.length > 0 && (
          <section className="flex flex-col gap-2">
            <button onClick={() => setVerCerradas(v => !v)} className="self-start text-sm font-bold text-zinc-600 hover:text-zinc-900">
              {verCerradas ? 'Ocultar' : 'Ver'} entregados y devueltos ({cerradas.length})
            </button>
            {verCerradas && (
              <div className="bg-surface border border-zinc-200 rounded-2xl divide-y divide-zinc-100">
                {cerradas.slice(0, 60).map(o => (
                  <Link key={o.id} to={`/${slug}/taller/${o.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-zinc-50">
                    <span className="font-bold w-20">{numeroOrden(o.numero)}</span>
                    <span className="flex-1 min-w-0 truncate">{equipoDe(o)} · {o.taller_clientes?.nombre}</span>
                    <span className="text-xs text-zinc-500">{ESTADO[o.estado]?.corto || ESTADO[o.estado]?.nombre}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  )
}
