import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../supabaseClient'
import { useAuthStore, cambiarRestaurante } from '../../store/authStore'
import { tonosMarca, esColor } from '../../utils/marca'
import { Store, Bike, Receipt, Coins, ArrowRight, AlertTriangle, RefreshCw } from 'lucide-react'

// Panel del grupo (holding): todas las sedes de todas las marcas en una sola pantalla.
// Cada sede lleva su color; las cifras salen de grupo_resumen (solo sedes donde la cuenta es admin).
const pesos = n => { const v = Math.round(Number(n) || 0); return `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('es-CO')}` }
const corto = n => {
  const v = Math.round(Number(n) || 0)
  if (v >= 1e6) return `$${(v / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`
  if (v >= 1e3) return `$${Math.round(v / 1e3).toLocaleString('es-CO')} mil`
  return pesos(v)
}

const RANGOS = [['hoy', 'Hoy'], ['ayer', 'Ayer'], ['7', '7 días'], ['mes', 'Este mes'], ['mesant', 'Mes pasado']]
const hoyCol = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Bogota' }))
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function fechas(r) {
  const h = hoyCol(), y = h.getFullYear(), m = h.getMonth(), d = h.getDate()
  if (r === 'hoy') return [iso(h), iso(h)]
  if (r === 'ayer') { const a = new Date(y, m, d - 1); return [iso(a), iso(a)] }
  if (r === '7') return [iso(new Date(y, m, d - 6)), iso(h)]
  if (r === 'mes') return [iso(new Date(y, m, 1)), iso(h)]
  return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))]
}
const diaCorto = f => new Date(`${f}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric' })

const color = theme => (esColor(theme) ? tonosMarca(theme)['--brand'] : 'var(--brand)')
const textoMarca = theme => (esColor(theme) ? tonosMarca(theme)['--brand-text'] : 'var(--brand-text)')

export default function HoldingPanel() {
  const { grupoId } = useAuthStore()
  const navigate = useNavigate()
  const [rango, setRango] = useState('hoy')
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  const [vuelta, setVuelta] = useState(0)
  const [entrando, setEntrando] = useState(null)

  useEffect(() => {
    if (!grupoId) return
    let vivo = true
    const [desde, hasta] = fechas(rango)
    supabase.rpc('grupo_resumen', { p_grupo: grupoId, p_desde: desde, p_hasta: hasta }).then(({ data, error }) => {
      if (!vivo) return
      setError(error ? error.message : '')
      if (!error) setD(data)
    })
    return () => { vivo = false }
  }, [grupoId, rango, vuelta])

  // Se refresca solo cada minuto mientras se mira "Hoy"
  useEffect(() => {
    if (rango !== 'hoy') return
    const t = setInterval(() => setVuelta(v => v + 1), 60000)
    return () => clearInterval(t)
  }, [rango])

  const sedes = useMemo(() => d?.sedes || [], [d])
  const tot = useMemo(() => sedes.reduce((a, s) => ({
    ventas: a.ventas + Number(s.ventas), pagos: a.pagos + Number(s.pagos), efectivo: a.efectivo + Number(s.efectivo),
    transferencia: a.transferencia + Number(s.transferencia), propinas: a.propinas + Number(s.propinas),
    domicilios: a.domicilios + Number(s.domicilios), activos: a.activos + Number(s.activos), abiertas: a.abiertas + (s.caja_abierta ? 1 : 0),
  }), { ventas: 0, pagos: 0, efectivo: 0, transferencia: 0, propinas: 0, domicilios: 0, activos: 0, abiertas: 0 }), [sedes])

  // Por marca: suma de sus sedes (Amasa tiene tres)
  const marcas = useMemo(() => {
    const m = new Map()
    for (const s of sedes) {
      const x = m.get(s.marca) || { marca: s.marca, theme: s.theme, logo: s.logo_url, ventas: 0, pagos: 0, sedes: 0 }
      x.ventas += Number(s.ventas); x.pagos += Number(s.pagos); x.sedes += 1
      m.set(s.marca, x)
    }
    return [...m.values()].sort((a, b) => b.ventas - a.ventas)
  }, [sedes])
  const maxMarca = Math.max(1, ...marcas.map(m => m.ventas))

  // Por día (todo el grupo) y por hora
  const dias = useMemo(() => {
    const m = new Map()
    for (const x of d?.por_dia || []) m.set(x.fecha, (m.get(x.fecha) || 0) + Number(x.ventas))
    return [...m.entries()].map(([fecha, ventas]) => ({ fecha, ventas }))
  }, [d])
  const horas = d?.por_hora || []

  async function entrar(s) {
    setEntrando(s.slug)
    try {
      await cambiarRestaurante(s.slug)
      navigate(`/${s.slug}/caja`)
    } catch (e) {
      setError(e.message || 'No se pudo entrar a esa sede')
      setEntrando(null)
    }
  }

  const tarjeta = (t, v, sub, Icon) => (
    <div className="rounded-2xl border border-zinc-200 bg-surface p-4">
      <p className="text-xs text-zinc-500 flex items-center gap-1.5">{Icon && <Icon size={14} aria-hidden="true" />}{t}</p>
      <p className="text-xl font-bold text-zinc-900 mt-0.5 tabular-nums">{v}</p>
      {sub && <p className="text-xs text-zinc-500 mt-0.5">{sub}</p>}
    </div>
  )

  if (!grupoId) return <div className="min-h-screen bg-canvas p-8 text-zinc-500">Este negocio no pertenece a un grupo.</div>

  return (
    <div className="min-h-screen bg-canvas">
      <div className="max-w-[1200px] mx-auto px-4 lg:px-7 pt-6 pb-28 flex flex-col gap-4">
        <header className="flex flex-wrap items-center gap-3">
          {d?.grupo?.logo_url && (
            <img src={d.grupo.logo_url} alt="" className="w-11 h-11 rounded-xl object-contain bg-white p-1" onError={e => { e.currentTarget.style.display = 'none' }} />
          )}
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 truncate">{d?.grupo?.nombre || 'Holding'}</h1>
            <p className="text-sm text-zinc-500">{marcas.length} marcas · {sedes.length} sedes</p>
          </div>
          <div className="flex gap-1 p-1 rounded-xl bg-zinc-200/70 overflow-x-auto max-w-full">
            {RANGOS.map(([v, t]) => (
              <button key={v} onClick={() => setRango(v)} aria-pressed={rango === v}
                className={`h-9 px-3 rounded-lg text-sm whitespace-nowrap ${rango === v ? 'bg-surface font-bold text-zinc-900 shadow-sm' : 'text-zinc-600'}`}>{t}</button>
            ))}
          </div>
          <button onClick={() => setVuelta(v => v + 1)} aria-label="Actualizar" title="Actualizar"
            className="h-11 w-11 rounded-xl border border-zinc-200 bg-surface text-zinc-600 hover:text-zinc-900 flex items-center justify-center">
            <RefreshCw size={18} />
          </button>
        </header>

        {error && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 text-red-700 px-4 py-3 text-sm">{error}</p>}

        <section className="rounded-2xl border border-zinc-200 bg-surface p-5 flex flex-wrap items-end gap-x-10 gap-y-3">
          <div>
            <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Ventas del grupo</p>
            <p className="text-4xl font-extrabold tracking-tight text-zinc-900 mt-1 tabular-nums">{d ? pesos(tot.ventas) : '…'}</p>
            <p className="text-sm text-zinc-500 mt-1">Efectivo {pesos(tot.efectivo)} · Transferencia {pesos(tot.transferencia)}</p>
          </div>
          {/* Participación de cada marca en una sola barra */}
          {tot.ventas > 0 && (
            <div className="flex-1 min-w-[240px]">
              <div className="flex h-3 rounded-full overflow-hidden gap-[2px]" aria-hidden="true">
                {marcas.filter(m => m.ventas > 0).map(m => (
                  <span key={m.marca} style={{ width: `${(m.ventas / tot.ventas) * 100}%`, background: color(m.theme) }} />
                ))}
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600">
                {marcas.filter(m => m.ventas > 0).map(m => (
                  <li key={m.marca} className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ background: color(m.theme) }} />
                    {m.marca} <strong className="text-zinc-900 tabular-nums">{Math.round((m.ventas / tot.ventas) * 100)}%</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {tarjeta('Cuentas cobradas', tot.pagos.toLocaleString('es-CO'), `Ticket promedio ${pesos(tot.pagos ? tot.ventas / tot.pagos : 0)}`, Receipt)}
          {tarjeta('Propinas', pesos(tot.propinas), 'Aparte de las ventas', Coins)}
          {tarjeta('Domicilios', tot.domicilios.toLocaleString('es-CO'), 'Pagos de domicilio', Bike)}
          {tarjeta('Ahora mismo', `${tot.activos} pedidos`, `${tot.abiertas} de ${sedes.length} cajas abiertas`, Store)}
        </div>

        {/* Sedes */}
        <section>
          <h2 className="text-[15px] font-bold text-zinc-900 mb-2">Sedes</h2>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {sedes.map(s => {
              const c = color(s.theme)
              return (
                <article key={s.id} className="rounded-2xl border border-zinc-200 bg-surface overflow-hidden flex flex-col">
                  <div className="h-1.5" style={{ background: c }} />
                  <div className="p-4 flex flex-col gap-3 flex-1">
                    <div className="flex items-center gap-3">
                      {s.logo_url
                        ? <img src={s.logo_url} alt="" className="w-11 h-11 rounded-xl object-contain bg-white p-1 shrink-0" onError={e => { e.currentTarget.style.visibility = 'hidden' }} />
                        : <span className="w-11 h-11 rounded-xl shrink-0" style={{ background: c }} />}
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-zinc-900 truncate">{s.nombre}</p>
                        <p className="text-xs text-zinc-500 truncate">{s.direccion || s.marca}</p>
                      </div>
                      <span className={`text-[11px] font-semibold px-2 py-1 rounded-full ${s.caja_abierta ? 'bg-green-50 text-green-700' : 'bg-zinc-100 text-zinc-500'}`}>
                        {s.caja_abierta ? 'Caja abierta' : 'Caja cerrada'}
                      </span>
                    </div>
                    <div>
                      <p className="text-2xl font-extrabold tracking-tight tabular-nums" style={{ color: textoMarca(s.theme) }}>{pesos(s.ventas)}</p>
                      <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
                        {s.pagos} cuentas · ticket {pesos(s.ticket)}{Number(s.propinas) > 0 && ` · propinas ${corto(s.propinas)}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-zinc-600 flex-wrap">
                      <span>{s.activos} pedidos en curso</span>
                      {Number(s.domicilios) > 0 && <span>· {s.domicilios} domicilios</span>}
                      {Number(s.descuadre) !== 0 && (
                        <span className="flex items-center gap-1 text-amber-700"><AlertTriangle size={13} /> Descuadre {pesos(s.descuadre)}</span>
                      )}
                    </div>
                    <button onClick={() => entrar(s)} disabled={!!entrando}
                      className="mt-auto h-10 rounded-xl border border-zinc-200 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 flex items-center justify-center gap-1.5 disabled:opacity-60">
                      {entrando === s.slug ? 'Entrando…' : <>Entrar a la sede <ArrowRight size={15} /></>}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        </section>

        <div className="grid lg:grid-cols-2 gap-3">
          {/* Por marca */}
          <section className="rounded-2xl border border-zinc-200 bg-surface p-4">
            <h2 className="text-[15px] font-bold text-zinc-900 mb-3">Por marca</h2>
            <ul className="flex flex-col gap-3">
              {marcas.map(m => (
                <li key={m.marca}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-semibold text-zinc-900">{m.marca}{m.sedes > 1 && <span className="text-zinc-500 font-normal"> · {m.sedes} sedes</span>}</span>
                    <span className="tabular-nums text-zinc-900 font-bold">{pesos(m.ventas)}</span>
                  </div>
                  <div className="h-2 mt-1 rounded-full bg-zinc-100 overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${(m.ventas / maxMarca) * 100}%`, background: color(m.theme) }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* Horas pico */}
          <section className="rounded-2xl border border-zinc-200 bg-surface p-4">
            <h2 className="text-[15px] font-bold text-zinc-900">Horas pico</h2>
            <p className="text-xs text-zinc-500 mb-3">Ventas por hora, todas las sedes</p>
            <Barras datos={horas.map(h => ({ etiqueta: `${h.hora}h`, valor: Number(h.ventas), titulo: `${h.hora}:00 · ${pesos(h.ventas)} · ${h.pagos} cuentas` }))} />
          </section>
        </div>

        {dias.length > 1 && (
          <section className="rounded-2xl border border-zinc-200 bg-surface p-4">
            <h2 className="text-[15px] font-bold text-zinc-900">Ventas por día</h2>
            <p className="text-xs text-zinc-500 mb-3">Todo el grupo</p>
            <Barras datos={dias.map(x => ({ etiqueta: diaCorto(x.fecha), valor: x.ventas, titulo: `${diaCorto(x.fecha)} · ${pesos(x.ventas)}` }))} />
          </section>
        )}

        <section className="rounded-2xl border border-zinc-200 bg-surface">
          <h2 className="px-4 pt-4 pb-2 text-[15px] font-bold text-zinc-900">Lo más vendido</h2>
          {d && !(d.productos || []).length && <p className="px-4 pb-4 text-sm text-zinc-500">Nada vendido en este periodo.</p>}
          <ol className="divide-y divide-zinc-100">
            {(d?.productos || []).map((p, i) => {
              const s = sedes.find(x => x.marca === p.marca)
              return (
                <li key={`${p.marca}-${p.nombre}`} className="px-4 py-2.5 flex items-center gap-3 text-sm">
                  <span className="w-5 text-xs text-zinc-500 tabular-nums">{i + 1}</span>
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ background: color(s?.theme) }} aria-hidden="true" />
                  <span className="flex-1 min-w-0 truncate"><span className="text-zinc-900">{p.nombre}</span> <span className="text-zinc-500">· {p.marca}</span></span>
                  <span className="text-xs text-zinc-500 tabular-nums">{Number(p.cantidad)} und</span>
                  <strong className="w-24 text-right tabular-nums">{pesos(p.total)}</strong>
                </li>
              )
            })}
          </ol>
        </section>
      </div>
    </div>
  )
}

// Barras verticales simples (sin librerías), en el color de la marca del grupo
function Barras({ datos }) {
  if (!datos.length) return <p className="text-sm text-zinc-500">Sin ventas en este periodo.</p>
  const max = Math.max(1, ...datos.map(d => d.valor))
  return (
    <div className="flex items-end gap-1 h-36" role="img" aria-label={datos.map(d => d.titulo).join('; ')}>
      {datos.map(d => (
        <div key={d.etiqueta} className="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-1" title={d.titulo}>
          <div className="w-full max-w-[28px] rounded-t-[4px] bg-[var(--brand)]" style={{ height: `${Math.max(2, (d.valor / max) * 100)}%` }} />
          <span className="text-[10px] text-zinc-500 truncate max-w-full">{d.etiqueta}</span>
        </div>
      ))}
    </div>
  )
}
