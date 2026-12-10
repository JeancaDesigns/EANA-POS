import { CLASES, ORDEN } from '../../utils/desempeno'

// Cuánta plata deja cada clase del desempeño del menú (En fuego, Constante, Tibio, Frío).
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
