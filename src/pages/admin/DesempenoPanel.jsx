import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../supabaseClient'
import { useAuthStore } from '../../store/authStore'
import { clasificar, CLASES, ORDEN, REGLAS } from '../../utils/desempeno'
import { Flame, Activity, Thermometer, Snowflake, TrendingUp, TrendingDown, Search, ChevronDown, CircleDot, LayoutGrid, List } from 'lucide-react'
import { MapaMenu, TablaCategorias, PlataPorClase } from './MapaMenu'

// Desempeño del menú: cada producto comparado con lo mejor de su categoría en las últimas semanas.
const ICONO = { fuego: Flame, constante: Activity, tibio: Thermometer, frio: Snowflake }
const TONO = {
  fuego: 'bg-red-50 text-red-700 border-red-200',
  constante: 'bg-green-50 text-green-700 border-green-200',
  tibio: 'bg-amber-50 text-amber-700 border-amber-200',
  frio: 'bg-blue-50 text-blue-700 border-blue-200',
}
const BARRA = { fuego: 'bg-red-600', constante: 'bg-green-600', tibio: 'bg-amber-600', frio: 'bg-blue-600' }
const num = n => (Math.round(n * 10) / 10).toLocaleString('es-CO')

export function ChipClase({ clase, chico }) {
  const Icon = ICONO[clase]
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap ${TONO[clase]} ${chico ? 'text-[11px] px-1.5 py-0.5' : 'text-xs px-2 py-1'}`}>
      <Icon size={chico ? 11 : 13} aria-hidden="true" />{CLASES[clase].nombre}
    </span>
  )
}

export default function DesempenoPanel() {
  const { user } = useAuthStore()
  const rid = user?.restaurant_id
  const [semanas, setSemanas] = useState(4)
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [filtro, setFiltro] = useState(null)
  const [buscar, setBuscar] = useState('')
  const [ayuda, setAyuda] = useState(false)
  const [vista, setVista] = useState('mapa')

  useEffect(() => {
    if (!rid) return
    let vivo = true
    supabase.rpc('menu_desempeno', { p_restaurante: rid, p_semanas: semanas }).then(({ data, error }) => {
      if (!vivo) return
      setError(error ? error.message : '')
      if (!error) setDatos(data)
    })
    return () => { vivo = false }
  }, [rid, semanas])

  const filas = useMemo(() => (datos ? clasificar(datos) : []), [datos])
  const cuenta = useMemo(() => Object.fromEntries(ORDEN.map(c => [c, filas.filter(f => f.clase === c).length])), [filas])
  const semanasReales = filas[0]?.cuentan.length ?? 0

  const visibles = filas
    .filter(f => !filtro || f.clase === filtro)
    .filter(f => !buscar || f.nombre.toLowerCase().includes(buscar.toLowerCase()))
  const categorias = [...new Set(visibles.map(f => f.categoria))]

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end gap-3">
        <p className="flex-1 min-w-[220px] text-sm text-zinc-500">Cada producto comparado con lo que más se vende de su categoría.</p>
        <div className="flex gap-1 p-1 rounded-xl bg-zinc-200/70">
          {[[4, '4 semanas'], [8, '8 semanas'], [12, '12 semanas']].map(([v, t]) => (
            <button key={v} onClick={() => setSemanas(v)} aria-pressed={semanas === v}
              className={`h-9 px-3 rounded-lg text-sm ${semanas === v ? 'bg-surface font-bold text-zinc-900 shadow-sm' : 'text-zinc-600'}`}>{t}</button>
          ))}
        </div>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 text-red-700 px-4 py-3 text-sm">{error}</p>}
      {datos && semanasReales < semanas && (
        <p className="text-xs text-zinc-500">Hay ventas de {semanasReales} semana{semanasReales === 1 ? '' : 's'}: la clasificación se afina con más semanas.</p>
      )}

      {/* Las cuatro categorías: tocar una filtra la lista */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {ORDEN.map(c => {
          const Icon = ICONO[c]
          const activo = filtro === c
          return (
            <button key={c} onClick={() => setFiltro(activo ? null : c)} aria-pressed={activo}
              className={`text-left rounded-2xl border p-4 flex flex-col items-start justify-start transition-colors ${activo ? TONO[c] : 'border-zinc-200 bg-surface hover:bg-zinc-50'}`}>
              <span className={`inline-flex w-8 h-8 rounded-lg items-center justify-center border ${TONO[c]}`}><Icon size={17} aria-hidden="true" /></span>
              <p className="mt-2 text-sm font-bold text-zinc-900">{CLASES[c].nombre}</p>
              <p className="text-2xl font-extrabold text-zinc-900 tabular-nums">{datos ? cuenta[c] : '…'}</p>
              <p className="text-xs text-zinc-500 leading-snug mt-1">{CLASES[c].consejo}</p>
            </button>
          )
        })}
      </div>

      {datos && <PlataPorClase filas={filas} />}

      <div className="flex flex-wrap gap-2 items-center">
        <div className="flex gap-1 p-1 rounded-xl bg-zinc-200/70">
          {[['mapa', 'Mapa', CircleDot], ['tabla', 'Por categoría', LayoutGrid], ['lista', 'Lista', List]].map(([v, t, Icon]) => (
            <button key={v} onClick={() => setVista(v)} aria-pressed={vista === v}
              className={`h-9 px-3 rounded-lg text-sm flex items-center gap-1.5 ${vista === v ? 'bg-surface font-bold text-zinc-900 shadow-sm' : 'text-zinc-600'}`}>
              <Icon size={15} aria-hidden="true" />{t}
            </button>
          ))}
        </div>
        <div className="flex-1 min-w-[200px]">
      <label className="relative block">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
        <input value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Buscar producto"
          className="w-full h-11 pl-9 pr-3 rounded-xl border border-zinc-200 bg-surface text-sm text-zinc-900 placeholder:text-zinc-400" />
      </label>
        </div>
      </div>

      {vista === 'mapa' && datos && visibles.length > 0 && <MapaMenu filas={visibles} />}
      {vista === 'tabla' && datos && visibles.length > 0 && <TablaCategorias filas={visibles} />}

      {vista === 'lista' && categorias.map(cat => (
        <section key={cat} className="rounded-2xl border border-zinc-200 bg-surface">
          <h3 className="px-4 pt-3 pb-1 text-sm font-bold text-zinc-900">{cat}</h3>
          <ul className="divide-y divide-zinc-100">
            {visibles.filter(f => f.categoria === cat).sort((a, b) => b.tasa - a.tasa).map(f => (
              <li key={f.id} className="px-4 py-2.5 flex items-center gap-3 flex-wrap sm:flex-nowrap">
                <div className="min-w-0 flex-1 basis-40">
                  <p className="text-sm text-zinc-900 truncate">{f.nombre}{f.nuevo && <span className="ml-1.5 text-[11px] text-blue-700">nuevo</span>}</p>
                  <p className="text-xs text-zinc-500 tabular-nums">{num(f.tasa)} por semana · {f.unidades} en total</p>
                </div>
                {/* Semanas (de la más antigua a la reciente): llena = hubo ventas */}
                <div className="flex items-end gap-[3px] h-6" title="Ventas por semana (la última a la derecha)" aria-hidden="true">
                  {[...f.porSemana].reverse().map((u, i) => {
                    const s = f.porSemana.length - 1 - i
                    const max = Math.max(1, ...f.porSemana)
                    return <span key={i} className={`w-2 rounded-sm ${f.cuentan.includes(s) ? (u > 0 ? BARRA[f.clase] : 'bg-zinc-200') : 'bg-transparent border border-dashed border-zinc-200'}`}
                      style={{ height: `${u > 0 ? Math.max(18, (u / max) * 100) : 18}%` }} />
                  })}
                </div>
                <div className="w-20 hidden sm:block" title={`${Math.round(f.indice * 100)}% de su referente`}>
                  <div className="h-1.5 rounded-full bg-zinc-100 overflow-hidden"><div className={`h-full ${BARRA[f.clase]}`} style={{ width: `${Math.min(100, f.indice * 100)}%` }} /></div>
                  <p className="text-[11px] text-zinc-500 tabular-nums mt-0.5">{Math.round(f.indice * 100)}%</p>
                </div>
                <span className="w-5 flex justify-center" title={f.tendencia === 'sube' ? 'Va subiendo' : f.tendencia === 'baja' ? 'Va bajando' : ''}>
                  {f.tendencia === 'sube' && <TrendingUp size={16} className="text-green-600" aria-label="Va subiendo" />}
                  {f.tendencia === 'baja' && <TrendingDown size={16} className="text-red-600" aria-label="Va bajando" />}
                </span>
                <ChipClase clase={f.clase} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {datos && !visibles.length && <p className="text-sm text-zinc-500">No hay productos con ese filtro.</p>}

      <section className="rounded-2xl border border-zinc-200 bg-surface">
        <button onClick={() => setAyuda(!ayuda)} aria-expanded={ayuda} className="w-full px-4 py-3 flex items-center gap-2 text-sm font-semibold text-zinc-700">
          <span className="flex-1 text-left">¿Cómo se clasifica?</span>
          <ChevronDown size={16} className={`transition-transform ${ayuda ? 'rotate-180' : ''}`} />
        </button>
        {ayuda && (
          <div className="px-4 pb-4 text-sm text-zinc-600 flex flex-col gap-2 leading-relaxed">
            <p>No hay una cifra fija: 5 helados a la semana es poco si el mejor helado vende 30, y es bastante si el mejor vende 8. Por eso cada producto se mide contra el <strong className="text-zinc-900">más vendido de su categoría</strong> (su <em>referente</em>). En categorías de uno o dos productos, el referente es la venta típica del restaurante, para que no salgan en fuego por defecto.</p>
            <ul className="flex flex-col gap-1">
              <li><ChipClase clase="fuego" chico /> vende al menos el {REGLAS.fuego.indice * 100}% de su referente, salió <strong>todas</strong> las semanas y vende por lo menos lo típico del restaurante.</li>
              <li><ChipClase clase="constante" chico /> vende al menos el {REGLAS.constante.indice * 100}% y salió en {REGLAS.constante.regularidad * 100}% o más de las semanas.</li>
              <li><ChipClase clase="tibio" chico /> se vende, pero no llega a lo anterior.</li>
              <li><ChipClase clase="frio" chico /> no se vendió, vende menos del {REGLAS.frio.indice * 100}% de su referente, o salió en menos de la mitad de las semanas.</li>
            </ul>
            <p>Las semanas en que el local no abrió no cuentan, y un producto nuevo se mide solo desde que existe. La flecha compara la mitad más reciente del periodo con la anterior (sube o baja 30% o más).</p>
          </div>
        )}
      </section>
    </div>
  )
}
