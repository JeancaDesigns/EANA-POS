import { useEffect, useRef, useState } from 'react'
import { CLASES, ORDEN } from '../../utils/desempeno'

// Vistas visuales del desempeño del menú: el mapa de burbujas, la tabla por categoría y la plata por clase.
const COLOR = { fuego: '#F97066', constante: '#4ADE80', tibio: '#F5B544', frio: '#84ADFF' }
const pesos = n => `$${Math.round(Number(n) || 0).toLocaleString('es-CO')}`
const corto = n => {
  const v = Math.round(Number(n) || 0)
  if (v >= 1e6) return `$${(v / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`
  if (v >= 1e3) return `$${Math.round(v / 1e3).toLocaleString('es-CO')} mil`
  return pesos(v)
}

// ── Cuánta plata deja cada clase ─────────────────────────────────────────────
export function PlataPorClase({ filas }) {
  const total = filas.reduce((t, f) => t + f.ingresos, 0)
  if (!total) return null
  const por = ORDEN.map(c => ({ c, v: filas.filter(f => f.clase === c).reduce((t, f) => t + f.ingresos, 0), n: filas.filter(f => f.clase === c).length }))
  const fuego = por[0], productos = filas.length
  return (
    <section className="rounded-2xl border border-zinc-200 bg-surface p-4">
      <p className="text-sm text-zinc-600">
        <strong className="text-zinc-900">{fuego.n} de {productos}</strong> productos están en fuego y dejan el{' '}
        <strong style={{ color: COLOR.fuego }}>{Math.round((fuego.v / total) * 100)}%</strong> de la plata.
      </p>
      <div className="flex h-7 mt-3 rounded-lg overflow-hidden gap-[2px]" role="img"
        aria-label={por.map(x => `${CLASES[x.c].nombre} ${Math.round((x.v / total) * 100)}%`).join(', ')}>
        {por.filter(x => x.v > 0).map(x => (
          <span key={x.c} className="h-full flex items-center justify-center text-[11px] font-bold text-[#0B0D12] overflow-hidden"
            style={{ width: `${(x.v / total) * 100}%`, background: COLOR[x.c] }}>
            {x.v / total >= 0.08 && `${Math.round((x.v / total) * 100)}%`}
          </span>
        ))}
      </div>
      <ul className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 text-xs text-zinc-600">
        {por.map(x => (
          <li key={x.c} className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: COLOR[x.c] }} />
            {CLASES[x.c].nombre} <strong className="text-zinc-900 tabular-nums">{corto(x.v)}</strong>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ── Mapa: arriba lo que más vende, a la derecha lo que va subiendo; tamaño = plata ────────────────────
const M = { l: 40, r: 14, t: 16, b: 40 }

// Etiquetas sin pisarse: se ponen de la más importante a la menos y se salta la que choca
function sinChoques(lista) {
  const puestas = []
  return lista.filter(({ x, y, ancho }) => {
    const caja = { a: x - ancho / 2 - 2, b: x + ancho / 2 + 2, c: y - 13, d: y + 2 }
    if (puestas.some(o => caja.a < o.b && caja.b > o.a && caja.c < o.d && caja.d > o.c)) return false
    puestas.push(caja)
    return true
  })
}

export function MapaMenu({ filas }) {
  const [sel, setSel] = useState(null)
  // El dibujo usa el ancho real de la pantalla, así la letra se ve del mismo tamaño en el celular
  const caja = useRef(null)
  const [W, setW] = useState(760)
  useEffect(() => {
    const el = caja.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const chico = W < 560
  const H = chico ? 360 : 420
  const X = c => M.l + ((Math.max(-1, Math.min(1, c)) + 1) / 2) * (W - M.l - M.r)
  const Y = i => H - M.b - Math.min(1.1, i) / 1.1 * (H - M.t - M.b)
  const max = Math.max(1, ...filas.map(f => f.ingresos))
  const puntos = filas.map(f => ({
    f, x: X(f.cambio ?? 0), y: Y(f.indice), r: (chico ? 4 : 5) + Math.sqrt(f.ingresos / max) * (chico ? 14 : 22),
  })).sort((a, b) => b.r - a.r)
  const nombre = t => (t.length > 20 ? `${t.slice(0, 19)}…` : t)
  const etiquetas = sinChoques([...puntos]
    .sort((a, b) => (b.f.id === sel) - (a.f.id === sel) || b.f.ingresos - a.f.ingresos)
    .slice(0, chico ? 6 : 12)
    .map(p => ({ ...p, ty: p.y - p.r - 4, ancho: nombre(p.f.nombre).length * 6.3 }))
    .map(p => ({ ...p, x: Math.min(W - M.r - p.ancho / 2, Math.max(M.l + p.ancho / 2, p.x)), y: Math.max(M.t + 12, p.ty) })))
  const elegido = puntos.find(p => p.f.id === sel)?.f

  return (
    <section className="rounded-2xl border border-zinc-200 bg-surface p-3 sm:p-4">
      <div className="flex flex-wrap items-baseline gap-x-3 mb-2">
        <h3 className="text-[15px] font-bold text-zinc-900">Mapa del menú</h3>
        <p className="text-xs text-zinc-500">Arriba lo que más vende · a la derecha lo que va subiendo · burbuja más grande = más plata. Toca una.</p>
      </div>
      <div ref={caja}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-full h-auto select-none" role="img" aria-label="Mapa de productos por ventas y tendencia">
        {/* Franjas de temperatura según cuánto vende frente a su referente */}
        {[[1.1, 0.7, 'fuego'], [0.7, 0.35, 'constante'], [0.35, 0.15, 'tibio'], [0.15, 0, 'frio']].map(([a, b, c]) => (
          <g key={c}>
            <rect x={M.l} y={Y(a)} width={W - M.l - M.r} height={Y(b) - Y(a)} fill={COLOR[c]} opacity="0.07" />
            <text x={M.l + 6} y={Y(a) + 14} fill={COLOR[c]} fontSize="11" fontWeight="700" opacity="0.9">{CLASES[c].nombre.toUpperCase()}</text>
          </g>
        ))}
        <line x1={X(0)} x2={X(0)} y1={M.t} y2={H - M.b} stroke="currentColor" className="text-zinc-300" strokeDasharray="3 4" />
        {[0, 0.35, 0.7, 1].map(v => (
          <text key={v} x={M.l - 6} y={Y(v) + 4} textAnchor="end" fontSize="10" className="fill-zinc-500">{Math.round(v * 100)}%</text>
        ))}
        <text x={M.l} y={H - 12} fontSize="11" className="fill-zinc-500">← va bajando</text>
        {!chico && <text x={X(0)} y={H - 12} fontSize="11" textAnchor="middle" className="fill-zinc-500">igual</text>}
        <text x={W - M.r} y={H - 12} fontSize="11" textAnchor="end" className="fill-zinc-500">va subiendo →</text>
        {puntos.map(({ f, x, y, r }) => (
          <g key={f.id} onClick={() => setSel(f.id === sel ? null : f.id)} className="cursor-pointer">
            <circle cx={x} cy={y} r={r} fill={COLOR[f.clase]} fillOpacity={sel && sel !== f.id ? 0.18 : 0.55}
              stroke={COLOR[f.clase]} strokeWidth={sel === f.id ? 3 : 1.2} />
            <title>{`${f.nombre} · ${CLASES[f.clase].nombre} · ${pesos(f.ingresos)}`}</title>
          </g>
        ))}
        {etiquetas.map(({ f, x, y }) => (
          <text key={`t-${f.id}`} x={x} y={y} textAnchor="middle" fontSize="11" fontWeight="600" className="fill-zinc-900 pointer-events-none"
            style={{ paintOrder: 'stroke', stroke: 'var(--surface)', strokeWidth: 3 }}>{nombre(f.nombre)}</text>
        ))}
      </svg>
      </div>
      {elegido ? (
        <div className="mt-2 rounded-xl border border-zinc-200 p-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="w-3 h-3 rounded-full" style={{ background: COLOR[elegido.clase] }} />
          <strong className="text-zinc-900">{elegido.nombre}</strong>
          <span className="text-zinc-500">{elegido.categoria}</span>
          <span className="text-zinc-600 tabular-nums">{pesos(elegido.ingresos)} · {elegido.unidades} vendidos</span>
          <span className="text-zinc-600 tabular-nums">{Math.round(elegido.indice * 100)}% de lo mejor de su categoría</span>
          {elegido.cambio != null && <span className="tabular-nums" style={{ color: elegido.cambio >= 0 ? COLOR.constante : COLOR.fuego }}>{elegido.cambio >= 0 ? '+' : ''}{Math.round(elegido.cambio * 100)}% vs antes</span>}
          <p className="basis-full text-xs text-zinc-500">{CLASES[elegido.clase].consejo}</p>
        </div>
      ) : null}
    </section>
  )
}

// ── Tabla: categorías en filas, de Frío a En fuego en columnas ───────────────
export function TablaCategorias({ filas }) {
  const cats = [...new Set(filas.map(f => f.categoria))]
  const max = Math.max(1, ...filas.map(f => f.ingresos))
  const cols = [...ORDEN].reverse()
  return (
    <section className="rounded-2xl border border-zinc-200 bg-surface overflow-x-auto">
      <div className="min-w-[680px]">
        <div className="grid grid-cols-[140px_repeat(4,1fr)] sticky top-0">
          <span />
          {cols.map(c => (
            <span key={c} className="px-2 py-2 text-xs font-bold text-center" style={{ color: COLOR[c], background: `${COLOR[c]}14` }}>{CLASES[c].nombre}</span>
          ))}
        </div>
        {cats.map(cat => (
          <div key={cat} className="grid grid-cols-[140px_repeat(4,1fr)] border-t border-zinc-100">
            <span className="px-3 py-2 text-sm font-semibold text-zinc-900">{cat}</span>
            {cols.map(c => (
              <div key={c} className="p-1.5 flex flex-wrap gap-1 content-start" style={{ background: `${COLOR[c]}0D` }}>
                {filas.filter(f => f.categoria === cat && f.clase === c).sort((a, b) => b.ingresos - a.ingresos).map(f => (
                  <span key={f.id} title={`${f.nombre} · ${pesos(f.ingresos)}`}
                    className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[#0B0D12] max-w-full truncate"
                    style={{ background: `${COLOR[c]}${Math.round(140 + 115 * (f.ingresos / max)).toString(16)}` }}>
                    {f.nombre}
                  </span>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}
