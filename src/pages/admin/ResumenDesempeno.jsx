import { CLASES, ORDEN } from '../../utils/desempeno'
import { Flame, Activity, Thermometer, Snowflake, Star, TrendingDown, TrendingUp } from 'lucide-react'

// Lo de arriba de "Desempeño del menú": el podio de cada clase y lo que conviene hacer esta semana.
const ICONO = { fuego: Flame, constante: Activity, tibio: Thermometer, frio: Snowflake }
const COLUMNA = {
  fuego: 'bg-red-50 border-red-200 text-red-700',
  constante: 'bg-green-50 border-green-200 text-green-700',
  tibio: 'bg-amber-50 border-amber-200 text-amber-700',
  frio: 'bg-blue-50 border-blue-200 text-blue-700',
}
const corto = n => {
  const v = Math.round(Number(n) || 0)
  if (v >= 1e6) return `$${(v / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`
  if (v >= 1e3) return `$${Math.round(v / 1e3).toLocaleString('es-CO')} mil`
  return `$${v.toLocaleString('es-CO')}`
}
// +40 %, −30 %; los saltos grandes como ×3 (un +1100 % no se lee)
const pct = c => (c >= 1 ? `×${Math.round((c + 1) * 10) / 10}`.replace('.', ',') : `${c >= 0 ? '+' : '−'}${Math.abs(Math.round(c * 100))}%`)

// ── Podio: cada clase con sus 3 platos que más plata dejan ───────────────────
export function Podio({ filas, filtro, onFiltro, onPlato }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {ORDEN.map(c => {
        const Icon = ICONO[c]
        const de = filas.filter(f => f.clase === c).sort((a, b) => b.ingresos - a.ingresos || b.tasa - a.tasa)
        // En Frío se muestran los que menos dejan: son los que hay que revisar
        const top = c === 'frio' ? [...de].sort((a, b) => a.ingresos - b.ingresos).slice(0, 3) : de.slice(0, 3)
        const activo = filtro === c
        return (
          <section key={c} className={`rounded-2xl border p-3 flex flex-col gap-2 ${COLUMNA[c]} ${activo ? 'ring-2 ring-current' : ''}`}>
            <button onClick={() => onFiltro(activo ? null : c)} aria-pressed={activo} className="text-left flex items-start gap-2"
              title={activo ? 'Ver todas las clases' : `Ver solo ${CLASES[c].nombre}`}>
              <span className="flex-1">
                <span className="flex items-center gap-1.5 text-sm font-bold"><Icon size={15} aria-hidden="true" />{CLASES[c].nombre}</span>
                <span className="block text-3xl font-extrabold leading-tight text-zinc-900 tabular-nums">{de.length}</span>
              </span>
            </button>
            <ul className="flex flex-col gap-1.5">
              {top.map(f => (
                <li key={f.id}>
                  <button onClick={() => onPlato(f.nombre)} className="w-full text-left rounded-lg bg-canvas/50 hover:bg-canvas px-2.5 py-1.5">
                    <span className="block text-[13px] font-semibold text-zinc-900 truncate">{f.nombre}</span>
                    <span className="block text-xs text-zinc-500 tabular-nums">{f.ingresos ? corto(f.ingresos) : 'Sin ventas'}</span>
                  </button>
                </li>
              ))}
              {!top.length && <li className="text-xs text-zinc-500 px-1 py-2">Ninguno</li>}
            </ul>
            {de.length > 3 && (
              <button onClick={() => onFiltro(c)} className="mt-auto text-xs text-zinc-500 hover:text-zinc-900 text-center pt-1">+{de.length - 3} más</button>
            )}
          </section>
        )
      })}
    </div>
  )
}

// ── Para hacer esta semana: los números convertidos en decisiones ─────────────
export function Acciones({ filas, onPlato }) {
  const total = filas.reduce((t, f) => t + f.ingresos, 0)
  const fuego = filas.filter(f => f.clase === 'fuego').sort((a, b) => b.ingresos - a.ingresos)
  const fuegoPlata = fuego.reduce((t, f) => t + f.ingresos, 0)
  // Se enfrían: venden bien (fuego o constante) pero bajaron fuerte; primero los que más plata mueven
  const bajan = filas.filter(f => f.tendencia === 'baja' && (f.clase === 'fuego' || f.clase === 'constante')).sort((a, b) => b.ingresos - a.ingresos)
  // Suben: todavía no están en fuego pero vienen creciendo; primero los que más ventas ganaron (no el mayor %,
  // que siempre es el que pasó de 1 a 3)
  const ganancia = f => f.tasa * f.cambio / (1 + f.cambio)
  const suben = filas.filter(f => f.tendencia === 'sube' && f.clase !== 'fuego').sort((a, b) => ganancia(b) - ganancia(a))
  const frios = filas.filter(f => f.clase === 'frio').sort((a, b) => a.ingresos - b.ingresos)

  const tarjetas = [
    fuego.length > 0 && {
      k: 'nunca', Icon: Star, tono: 'bg-red-50 text-red-700', titulo: 'Que nunca falten',
      texto: `${fuego.length} plato${fuego.length === 1 ? ' deja' : 's dejan'} el ${total ? Math.round((fuegoPlata / total) * 100) : 0}% de la plata. Revisa que siempre haya insumos.`,
      platos: fuego.map(f => [f.nombre, f.nombre]),
    },
    bajan.length > 0 && {
      k: 'bajan', Icon: TrendingDown, tono: 'bg-red-50 text-red-700', titulo: 'Se están enfriando',
      texto: 'Se venden bien, pero bajaron frente a las semanas anteriores. Revisa qué cambió: calidad, tiempos, precio o si faltó.',
      platos: bajan.map(f => [f.nombre, `${f.nombre} ${pct(f.cambio)}`]),
    },
    suben.length > 0 && {
      k: 'suben', Icon: TrendingUp, tono: 'bg-green-50 text-green-700', titulo: 'Van subiendo: empújalos',
      texto: 'Vienen creciendo. Que los meseros los recomienden y que estén a la vista en la carta.',
      platos: suben.map(f => [f.nombre, `${f.nombre} ${pct(f.cambio)}`]),
    },
    frios.length > 0 && {
      k: 'frios', Icon: Snowflake, tono: 'bg-blue-50 text-blue-700', titulo: 'Casi no salen',
      texto: 'Revisa precio, receta o si vale la pena tenerlos en la carta.',
      platos: frios.map(f => [f.nombre, f.nombre]),
    },
  ].filter(Boolean)

  if (!tarjetas.length) return null
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-[15px] font-bold text-zinc-900">Para hacer esta semana</h3>
      <div className="grid lg:grid-cols-2 gap-2">
        {tarjetas.map(({ k, Icon, tono, titulo, texto, platos }) => (
          <article key={k} className="rounded-2xl border border-zinc-200 bg-surface p-3 flex gap-3">
            <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tono}`}><Icon size={19} aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-zinc-900">{titulo}</p>
              <p className="text-xs text-zinc-500 mt-0.5 leading-snug">{texto}</p>
              <div className="flex flex-wrap gap-1 mt-2">
                {platos.slice(0, 4).map(([nombre, etiqueta]) => (
                  <button key={nombre} onClick={() => onPlato(nombre)}
                    className="text-xs rounded-md border border-zinc-200 bg-surface-2 hover:bg-zinc-100 px-2 py-0.5 text-zinc-800 max-w-full truncate">{etiqueta}</button>
                ))}
                {platos.length > 4 && <span className="text-xs rounded-md border border-zinc-200 px-2 py-0.5 text-zinc-500">+{platos.length - 4}</span>}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
