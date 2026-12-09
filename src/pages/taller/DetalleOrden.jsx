import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ChevronLeft, MessageCircle, Copy, Trash2, Eye, EyeOff } from 'lucide-react'
import { supabase } from '../../supabaseClient'
import { useAuthStore } from '../../store/authStore'
import { useRecarga } from '../../hooks/useRecarga'
import { avisar, confirmar } from '../../utils/dialogo'
import { ESTADOS, ESTADO, ABIERTOS, numeroOrden, equipoDe, cuentas, pesos, whatsapp, mensaje, enlaceEstado, registrarPago, evento } from '../../utils/taller'

// Una orden del taller: estado, diagnóstico, repuestos y servicios, abonos, entrega e historial.
const campo = 'h-10 px-3 rounded-xl border border-zinc-200 bg-surface text-sm text-zinc-900 outline-none focus:border-[var(--brand)]'
const soloNumero = s => Number(String(s).replace(/\D/g, '')) || 0
const cuando = d => new Date(d).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export default function DetalleOrden() {
  const { slug, id } = useParams()
  const [params] = useSearchParams()
  const { user, restaurantName, contactoTicket } = useAuthStore()
  const { tick, recargar } = useRecarga()
  const [d, setD] = useState(null)
  const [diag, setDiag] = useState('')
  const [verClave, setVerClave] = useState(false)
  const [item, setItem] = useState({ tipo: 'repuesto', descripcion: '', costo: '', precio: '', producto_id: null })
  const [inventario, setInventario] = useState([])
  const [pago, setPago] = useState({ monto: '', metodo: 'efectivo' })
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    let vivo = true
    Promise.all([
      supabase.from('taller_ordenes').select('*, taller_clientes(nombre, telefono, cedula)').eq('id', id).maybeSingle(),
      supabase.from('taller_items').select('*').eq('orden_id', id).order('created_at'),
      supabase.from('taller_pagos').select('*').eq('orden_id', id).order('created_at'),
      supabase.from('taller_eventos').select('*').eq('orden_id', id).order('created_at', { ascending: false }),
      supabase.from('taller_productos').select('id, nombre, categoria, costo, precio, stock').eq('activo', true).eq('con_imei', false).neq('categoria', 'Celulares').order('nombre'),
    ]).then(([o, i, p, e, inv]) => {
      if (!vivo) return
      setInventario(inv.data || [])
      setD({ orden: o.data, items: i.data || [], pagos: p.data || [], eventos: e.data || [] })
      setDiag(o.data?.diagnostico || '')
    })
    return () => { vivo = false }
  }, [id, tick])

  if (!d) return <div className="min-h-screen bg-canvas" />
  if (!d.orden) return <div className="min-h-screen bg-canvas p-8 text-center text-zinc-600">No se encontró la orden. <Link className="underline" to={`/${slug}/taller`}>Volver</Link></div>

  const { orden, items, pagos, eventos } = d
  const cliente = orden.taller_clientes
  const c = cuentas(orden, items, pagos)
  const abierta = ABIERTOS.includes(orden.estado)
  const textoWa = mensaje({ orden, cliente, local: restaurantName || 'el local', slug, items, pagos, garantiaDias: contactoTicket?.garantiaDias ?? 30 })

  async function hacer(fn) {
    if (ocupado) return
    setOcupado(true)
    try { await fn() } catch (e) { avisar(e?.message || String(e)) }
    setOcupado(false)
    recargar()
  }

  const cambiarEstado = estado => hacer(async () => {
    const { error } = await supabase.from('taller_ordenes').update({ estado, updated_at: new Date().toISOString() }).eq('id', orden.id)
    if (error) throw error
    await evento(orden, ESTADO[estado].nombre, user)
  })

  const guardarDiag = () => hacer(async () => {
    const { error } = await supabase.from('taller_ordenes').update({ diagnostico: diag.trim() || null, updated_at: new Date().toISOString() }).eq('id', orden.id)
    if (error) throw error
    await evento(orden, 'Diagnóstico actualizado', user)
  })

  const agregarItem = e => {
    e.preventDefault()
    if (!item.descripcion.trim()) return
    hacer(async () => {
      const { error } = await supabase.from('taller_items').insert({
        orden_id: orden.id, restaurant_id: orden.restaurant_id, tipo: item.tipo, descripcion: item.descripcion.trim(),
        costo: soloNumero(item.costo), precio: soloNumero(item.precio), producto_id: item.producto_id,
      })
      if (error) throw error
      setItem({ tipo: item.tipo, descripcion: '', costo: '', precio: '', producto_id: null })
    })
  }

  const quitarItem = async it => {
    if (!(await confirmar(`¿Quitar «${it.descripcion}»?`, { titulo: 'Quitar', aceptar: 'Quitar' }))) return
    hacer(async () => { const { error } = await supabase.from('taller_items').delete().eq('id', it.id); if (error) throw error })
  }

  const abonar = e => {
    e.preventDefault()
    const monto = soloNumero(pago.monto)
    if (!monto) return
    hacer(async () => {
      const { sinCaja } = await registrarPago({ orden, monto, metodo: pago.metodo, user })
      if (sinCaja) avisar('No hay caja abierta: el pago quedó en la orden, pero súmalo a mano en la caja.')
      setPago({ monto: '', metodo: pago.metodo })
    })
  }

  const entregar = async () => {
    const msg = c.saldo ? `Se cobra el saldo de ${pesos(c.saldo)} en ${pago.metodo} y la orden queda entregada. La clave del equipo se borra.` : 'La orden queda entregada y se borra la clave del equipo.'
    if (!(await confirmar(msg, { titulo: '¿Entregar el equipo?', aceptar: 'Entregar', peligro: false }))) return
    hacer(async () => {
      if (c.saldo) {
        const { sinCaja } = await registrarPago({ orden, monto: c.saldo, metodo: pago.metodo, user })
        if (sinCaja) avisar('No hay caja abierta: el pago quedó en la orden, pero súmalo a mano en la caja.')
      }
      const ahora = new Date().toISOString()
      const { error } = await supabase.from('taller_ordenes').update({ estado: 'entregado', entregado_at: ahora, clave: null, updated_at: ahora }).eq('id', orden.id)
      if (error) throw error
      await evento(orden, 'Entregado al cliente', user)
    })
  }

  const devolver = async () => {
    if (!(await confirmar('El equipo se devuelve sin arreglar. Los abonos quedan registrados; si hay que devolver plata, hazlo aparte.', { titulo: '¿Devolver sin arreglar?', aceptar: 'Devolver' }))) return
    hacer(async () => {
      const ahora = new Date().toISOString()
      const { error } = await supabase.from('taller_ordenes').update({ estado: 'devuelto', entregado_at: ahora, clave: null, updated_at: ahora }).eq('id', orden.id)
      if (error) throw error
      await evento(orden, 'Devuelto sin arreglar', user)
    })
  }

  const copiarEnlace = async () => {
    try { await navigator.clipboard.writeText(enlaceEstado(slug, orden.codigo)); avisar('Enlace copiado') } catch { avisar(enlaceEstado(slug, orden.codigo)) }
  }

  const fila = (k, v) => v ? <div className="flex justify-between gap-3"><span className="text-zinc-500">{k}</span><span className="text-right">{v}</span></div> : null

  return (
    <div className="min-h-screen bg-canvas">
      <div className="max-w-[1300px] mx-auto px-4 lg:px-7 pt-6 pb-28 flex flex-col gap-4">
        <header className="flex flex-wrap items-center gap-3">
          <Link to={`/${slug}/taller`} aria-label="Volver al tablero" className="size-10 rounded-xl border border-zinc-200 bg-surface flex items-center justify-center"><ChevronLeft size={18} /></Link>
          <div className="flex-1 min-w-[220px]">
            <h1 className="text-xl font-extrabold tracking-tight text-zinc-900">{numeroOrden(orden.numero)} · {equipoDe(orden)}</h1>
            <p className="text-sm text-zinc-500">Recibido {cuando(orden.created_at)}{orden.entrega_estimada ? ` · entrega ${new Date(`${orden.entrega_estimada}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}` : ''}{orden.tecnico ? ` · ${orden.tecnico}` : ''}</p>
          </div>
          <a href={whatsapp(cliente?.telefono, textoWa)} target="_blank" rel="noopener noreferrer"
            className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center gap-2">
            <MessageCircle size={18} aria-hidden="true" /> {orden.estado === 'recibido' ? 'Enviar recibo por WhatsApp' : 'Avisar por WhatsApp'}
          </a>
          <button onClick={copiarEnlace} className="h-11 px-3 rounded-xl border border-zinc-200 bg-surface text-sm font-bold text-zinc-700 flex items-center gap-2"><Copy size={16} aria-hidden="true" /> Enlace</button>
        </header>

        {params.get('nueva') && orden.estado === 'recibido' && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            Orden creada. Como no hay impresora, mándale el recibo al cliente con <strong>Enviar recibo por WhatsApp</strong>: lleva el número de orden y el enlace para ver cómo va su equipo.
          </div>
        )}

        <section className="bg-surface border border-zinc-200 rounded-2xl p-3 flex flex-col gap-2">
          <span className="text-xs font-bold text-zinc-500 uppercase tracking-wider px-1">Estado</span>
          <div className="flex flex-wrap gap-2">
            {ESTADOS.filter(e => ABIERTOS.includes(e.id)).map(e => (
              <button key={e.id} disabled={!abierta || ocupado} onClick={() => cambiarEstado(e.id)} aria-pressed={orden.estado === e.id}
                className={`h-10 px-3.5 rounded-xl text-sm font-semibold flex items-center gap-2 disabled:opacity-60 ${orden.estado === e.id ? 'text-white' : 'border border-zinc-200 text-zinc-700 hover:border-zinc-300'}`}
                style={orden.estado === e.id ? { background: e.color } : undefined}>
                {orden.estado !== e.id && <span className="size-2 rounded-full" style={{ background: e.color }} />}{e.corto || e.nombre}
              </button>
            ))}
            {!abierta && <span className="h-10 px-3.5 rounded-xl text-sm font-semibold text-white flex items-center" style={{ background: ESTADO[orden.estado]?.color }}>{ESTADO[orden.estado]?.nombre}</span>}
          </div>
        </section>

        <div className="flex flex-wrap gap-4 items-start">
          <aside className="flex-[1_1_260px] flex flex-col gap-4">
            <section className="bg-surface border border-zinc-200 rounded-2xl p-4 flex flex-col gap-1.5 text-sm">
              <h2 className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-1">Cliente</h2>
              <strong className="text-zinc-900">{cliente?.nombre}</strong>
              <span className="font-mono">{cliente?.telefono}</span>
              {cliente?.cedula && <span className="text-zinc-500">C.C. {cliente.cedula}</span>}
            </section>
            <section className="bg-surface border border-zinc-200 rounded-2xl p-4 flex flex-col gap-1.5 text-[13px]">
              <h2 className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-1">Equipo</h2>
              {fila('Tipo', orden.tipo_equipo)}
              {fila('IMEI / serie', orden.imei && <span className="font-mono">{orden.imei}</span>)}
              {fila('Color', orden.color)}
              {fila('Llega con', orden.estado_fisico?.join(', '))}
              {fila('Dejó', orden.accesorios?.join(', '))}
              {orden.clave && (
                <div className="flex justify-between items-center gap-3"><span className="text-zinc-500">Clave</span>
                  <button onClick={() => setVerClave(v => !v)} className="flex items-center gap-1.5 font-mono">{verClave ? orden.clave : '••••'} {verClave ? <EyeOff size={14} /> : <Eye size={14} />}</button></div>
              )}
              {orden.falla && <p className="mt-1.5 p-2.5 rounded-xl bg-zinc-100 text-zinc-700">“{orden.falla}”</p>}
            </section>
          </aside>

          <section className="flex-[999_1_460px] min-w-0 bg-surface border border-zinc-200 rounded-2xl p-4 flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <h2 className="text-[15px] font-bold text-zinc-900">Diagnóstico</h2>
              <textarea rows={2} value={diag} onChange={e => setDiag(e.target.value)} disabled={!abierta} placeholder="Qué tiene y qué hay que hacer"
                className="px-3 py-2.5 rounded-xl border border-zinc-200 text-sm outline-none focus:border-[var(--brand)] resize-none" />
              {abierta && diag !== (orden.diagnostico || '') && <button onClick={guardarDiag} className="self-start h-9 px-3 rounded-lg bg-[var(--brand)] text-white text-sm font-semibold">Guardar diagnóstico</button>}
            </div>

            <div className="flex flex-col gap-2">
              <h2 className="text-[15px] font-bold text-zinc-900">Repuestos y servicios</h2>
              {items.length === 0 && <p className="text-sm text-zinc-500">Todavía nada. Mientras tanto, el total es el presupuesto ({pesos(orden.presupuesto)}).</p>}
              {items.length > 0 && (
                <div className="divide-y divide-zinc-100 text-sm">
                  {items.map(it => (
                    <div key={it.id} className="flex items-center gap-3 py-2">
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${it.tipo === 'repuesto' ? 'bg-blue-50 text-blue-700' : 'bg-zinc-100 text-zinc-600'}`}>{it.tipo === 'repuesto' ? 'Repuesto' : 'Servicio'}</span>
                      <span className="flex-1 min-w-0">{it.descripcion}{it.producto_id && <span className="ml-1.5 text-[11px] text-zinc-500">(del inventario)</span>}</span>
                      {Number(it.costo) > 0 && <span className="text-xs text-zinc-500">costo {pesos(it.costo)}</span>}
                      <strong>{pesos(Number(it.precio) * Number(it.cantidad))}</strong>
                      {abierta && <button onClick={() => quitarItem(it)} aria-label={`Quitar ${it.descripcion}`} className="text-zinc-400 hover:text-red-600"><Trash2 size={16} /></button>}
                    </div>
                  ))}
                </div>
              )}
              {abierta && (
                <form onSubmit={agregarItem} className="flex flex-wrap gap-2 items-center">
                  {inventario.length > 0 && (
                    <select value={item.producto_id || ''} aria-label="Elegir del inventario" className={`${campo} w-full`}
                      onChange={e => {
                        const p = inventario.find(x => x.id === e.target.value)
                        setItem(p ? { tipo: p.categoria === 'Servicios' ? 'servicio' : 'repuesto', descripcion: p.nombre, costo: String(Math.round(p.costo)), precio: String(Math.round(p.precio)), producto_id: p.id }
                          : { ...item, producto_id: null })
                      }}>
                      <option value="">Escribirlo a mano, o elegir del inventario…</option>
                      {inventario.map(p => <option key={p.id} value={p.id} disabled={p.categoria !== 'Servicios' && Number(p.stock) <= 0}>{p.nombre} · {pesos(p.precio)}{p.categoria !== 'Servicios' ? ` · quedan ${Number(p.stock)}` : ''}</option>)}
                    </select>
                  )}
                  <select value={item.tipo} onChange={e => setItem({ ...item, tipo: e.target.value, producto_id: null })} className={campo} aria-label="Tipo"><option value="repuesto">Repuesto</option><option value="servicio">Servicio</option></select>
                  <input value={item.descripcion} onChange={e => setItem({ ...item, descripcion: e.target.value, producto_id: null })} placeholder={item.tipo === 'repuesto' ? 'Pantalla A15 con marco' : 'Mano de obra'} aria-label="Descripción" className={`${campo} flex-1 min-w-[160px]`} />
                  {item.tipo === 'repuesto' && <input inputMode="numeric" value={item.costo} onChange={e => setItem({ ...item, costo: e.target.value })} placeholder="Costo" aria-label="Lo que te costó" className={`${campo} w-28`} />}
                  <input inputMode="numeric" value={item.precio} onChange={e => setItem({ ...item, precio: e.target.value })} placeholder="Cobro" aria-label="Lo que cobras" className={`${campo} w-28`} />
                  <button type="submit" disabled={ocupado} className="h-10 px-3 rounded-xl bg-[var(--brand)] text-white text-sm font-semibold">Agregar</button>
                </form>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-100 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div><div className="text-xs text-zinc-500">Total</div><strong className="text-lg">{pesos(c.total)}</strong></div>
              <div><div className="text-xs text-zinc-500">Abonado</div><strong className="text-lg text-emerald-700">{pesos(c.abonado)}</strong></div>
              <div><div className="text-xs text-zinc-500">Saldo</div><strong className="text-lg">{pesos(c.saldo)}</strong></div>
              <div><div className="text-xs text-zinc-500">Ganancia</div><strong className="text-lg">{c.ganancia == null ? '—' : pesos(c.ganancia)}</strong></div>
            </div>

            {abierta && (
              <>
                <form onSubmit={abonar} className="flex flex-wrap gap-2 items-center">
                  <input inputMode="numeric" value={pago.monto} onChange={e => setPago({ ...pago, monto: e.target.value })} placeholder="Abono" aria-label="Valor del abono" className={`${campo} w-32`} />
                  {['efectivo', 'transferencia'].map(m => (
                    <button key={m} type="button" onClick={() => setPago({ ...pago, metodo: m })} aria-pressed={pago.metodo === m}
                      className={`h-10 px-3 rounded-xl text-sm capitalize ${pago.metodo === m ? 'bg-[var(--brand)] text-white font-semibold' : 'border border-zinc-200 text-zinc-700'}`}>{m}</button>
                  ))}
                  <button type="submit" disabled={ocupado || !soloNumero(pago.monto)} className="h-10 px-3 rounded-xl border border-zinc-300 text-sm font-semibold disabled:opacity-50">Registrar abono</button>
                </form>
                <div className="flex flex-wrap gap-2">
                  <button onClick={devolver} disabled={ocupado} className="h-12 px-4 rounded-xl border border-zinc-200 text-sm font-semibold text-zinc-700">Devolver sin arreglar</button>
                  <button onClick={entregar} disabled={ocupado} className="flex-1 min-w-[200px] h-12 rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white font-bold">
                    {c.saldo ? `Cobrar ${pesos(c.saldo)} y entregar` : 'Entregar'}
                  </button>
                </div>
              </>
            )}
          </section>

          <aside className="flex-[1_1_260px] bg-surface border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3">
            <h2 className="text-[15px] font-bold text-zinc-900">Historial</h2>
            {eventos.map(e => (
              <div key={e.id} className="flex gap-2.5 text-[13px]"><span className="size-2 mt-1.5 shrink-0 rounded-full bg-zinc-400" /><div><div className="font-semibold text-zinc-800">{e.texto}</div><div className="text-xs text-zinc-500">{cuando(e.created_at)}</div></div></div>
            ))}
            <p className="text-xs text-zinc-500 mt-1">Garantía de la reparación: 30 días desde la entrega.</p>
          </aside>
        </div>
      </div>
    </div>
  )
}
