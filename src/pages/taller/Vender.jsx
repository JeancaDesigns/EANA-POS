import { useEffect, useMemo, useState } from 'react'
import { Minus, Plus, Search, Trash2, X, MessageCircle, ScanLine } from 'lucide-react'
import { supabase } from '../../supabaseClient'
import { useAuthStore } from '../../store/authStore'
import { useRecarga } from '../../hooks/useRecarga'
import { avisar } from '../../utils/dialogo'
import { CATEGORIAS, pesos, whatsapp } from '../../utils/taller'
import LectorCamara from '../../components/LectorCamara'

// Venta de mostrador del taller: se escanea o busca el producto; los celulares piden el IMEI de
// la unidad que se lleva. Se cobra de una con taller_vender (descuenta stock y marca el IMEI vendido).
const normal = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const soloNumero = s => Number(String(s).replace(/\D/g, '')) || 0

export default function Vender() {
  const { user, restaurantName } = useAuthStore()
  const rid = user?.restaurant_id
  const { tick, recargar } = useRecarga()
  const [productos, setProductos] = useState([])
  const [busca, setBusca] = useState('')
  const [cat, setCat] = useState('Todo')
  const [carrito, setCarrito] = useState([]) // { key, producto, unidad?, cantidad, precio }
  const [eligiendo, setEligiendo] = useState(null) // producto con IMEI al que se le elige la unidad
  const [unidades, setUnidades] = useState([])
  const [cliente, setCliente] = useState({ telefono: '', nombre: '' })
  const [metodo, setMetodo] = useState('efectivo')
  const [efectivoMixto, setEfectivoMixto] = useState('')
  const [cobrando, setCobrando] = useState(false)
  const [hecha, setHecha] = useState(null)
  const [camara, setCamara] = useState(false)
  const [msgCamara, setMsgCamara] = useState('')

  useEffect(() => {
    if (!rid) return
    let vivo = true
    supabase.from('taller_productos').select('*').eq('restaurant_id', rid).eq('activo', true).order('nombre')
      .then(({ data }) => { if (vivo) setProductos(data || []) })
    return () => { vivo = false }
  }, [rid, tick])

  const visibles = useMemo(() => {
    const q = normal(busca)
    return productos.filter(p => (cat === 'Todo' || p.categoria === cat) && (!q || normal(p.nombre).includes(q) || normal(p.codigo).includes(q)))
  }, [productos, busca, cat])

  const total = carrito.reduce((s, l) => s + l.cantidad * l.precio, 0)

  async function agregar(p) {
    if (p.con_imei) {
      const { data } = await supabase.from('taller_unidades').select('id, imei').eq('producto_id', p.id).eq('estado', 'disponible').order('created_at')
      const libres = (data || []).filter(u => !carrito.some(l => l.unidad?.id === u.id))
      if (!libres.length) { avisar(`No hay unidades disponibles de ${p.nombre}`); return }
      setUnidades(libres); setEligiendo(p); return
    }
    const sinStock = p.categoria !== 'Servicios' && Number(p.stock) <= carrito.filter(l => l.producto.id === p.id).reduce((s, l) => s + l.cantidad, 0)
    if (sinStock) { avisar(`No hay más ${p.nombre} en el inventario`); return }
    setCarrito(c => {
      const i = c.findIndex(l => l.producto.id === p.id)
      if (i >= 0) return c.map((l, j) => j === i ? { ...l, cantidad: l.cantidad + 1 } : l)
      return [...c, { key: p.id, producto: p, cantidad: 1, precio: Number(p.precio) }]
    })
  }

  // Un código leído (lector o cámara): el código de barras de un producto, o el IMEI de un celular
  // que está en el inventario (entonces entra esa misma unidad, sin preguntar cuál).
  async function porCodigo(codigo) {
    const p = productos.find(x => x.codigo && x.codigo === codigo)
    if (p) {
      if (p.con_imei) setCamara(false) // se abre la ventanita para escoger el IMEI
      agregar(p)
      return `＋ ${p.nombre}`
    }
    const { data: u } = await supabase.from('taller_unidades').select('id, imei, producto_id')
      .eq('restaurant_id', rid).eq('imei', codigo).eq('estado', 'disponible').maybeSingle()
    const prod = u && productos.find(x => x.id === u.producto_id)
    if (prod) {
      setCarrito(c => c.some(l => l.unidad?.id === u.id) ? c : [...c, { key: u.id, producto: prod, unidad: u, cantidad: 1, precio: Number(prod.precio) }])
      return `＋ ${prod.nombre} (IMEI ${u.imei})`
    }
    return null
  }

  async function escanear(e) {
    if (e.key !== 'Enter' || !busca.trim()) return
    const codigo = busca.trim()
    if (await porCodigo(codigo)) { setBusca(''); return }
    if (visibles.length === 1) { agregar(visibles[0]); setBusca('') }
    else if (/^\d{6,}$/.test(codigo)) avisar(`No hay ningún producto ni IMEI con el código ${codigo}. Créalo en Inventario.`)
  }

  function leidoConCamara(codigo) {
    setMsgCamara('')
    porCodigo(codigo).then(r => setMsgCamara(r || `No hay ningún producto con el código ${codigo}`))
  }

  const cambiarCant = (key, d) => setCarrito(c => c.map(l => l.key === key ? { ...l, cantidad: Math.max(1, l.cantidad + d) } : l))

  async function cobrar() {
    if (!carrito.length) return
    const efectivo = metodo === 'efectivo' ? total : metodo === 'transferencia' ? 0 : Math.min(total, soloNumero(efectivoMixto))
    setCobrando(true)
    const { data, error } = await supabase.rpc('taller_vender', { p: {
      cliente: cliente.telefono.trim() ? cliente : null,
      efectivo, transferencia: total - efectivo,
      items: carrito.map(l => ({ producto_id: l.producto.id, unidad_id: l.unidad?.id ?? null, cantidad: l.cantidad, precio: l.precio })),
    } })
    setCobrando(false)
    if (error) { avisar('No se pudo cobrar: ' + error.message); return }
    setHecha({ numero: data.numero, total, lineas: carrito, cliente: { ...cliente } })
    setCarrito([]); setCliente({ telefono: '', nombre: '' }); setEfectivoMixto(''); recargar()
  }

  const reciboWa = h => [
    `Hola${h.cliente.nombre ? ` ${h.cliente.nombre.split(' ')[0]}` : ''}, gracias por tu compra en ${restaurantName || 'el local'} (venta #${h.numero}).`,
    ...h.lineas.map(l => `• ${l.producto.nombre}${l.unidad ? ` (IMEI ${l.unidad.imei})` : ''}${l.cantidad > 1 ? ` x${l.cantidad}` : ''}: ${pesos(l.cantidad * l.precio)}`),
    `Total: ${pesos(h.total)}`,
  ].join('\n')

  return (
    <div className="min-h-screen bg-canvas">
      <div className="max-w-[1400px] mx-auto px-4 lg:px-7 pt-6 pb-28 flex flex-wrap gap-4 items-start">
        <main className="flex-[999_1_560px] min-w-0 flex flex-col gap-3">
          <header className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 flex-1 min-w-[140px]">Vender</h1>
            <label className="flex-[1_1_360px] flex items-center gap-2 h-12 px-3.5 rounded-xl border-2 border-[var(--brand)] bg-surface text-zinc-500">
              <Search size={18} aria-hidden="true" />
              <input autoFocus value={busca} onChange={e => setBusca(e.target.value)} onKeyDown={escanear} placeholder="Escanea el código o busca el producto" aria-label="Buscar producto"
                className="flex-1 min-w-0 bg-transparent outline-none text-sm text-zinc-900" />
              <button onClick={() => { setMsgCamara(''); setCamara(true) }} aria-label="Escanear con la cámara" title="Escanear con la cámara"
                className="size-9 -mr-1.5 rounded-lg bg-[var(--brand)] text-white flex items-center justify-center"><ScanLine size={18} /></button>
            </label>
          </header>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {['Todo', ...CATEGORIAS].map(c => (
              <button key={c} onClick={() => setCat(c)} aria-pressed={cat === c}
                className={`h-9 px-3.5 rounded-full text-sm whitespace-nowrap ${cat === c ? 'bg-[var(--brand)] text-white font-semibold' : 'bg-surface border border-zinc-200 text-zinc-700'}`}>{c}</button>
            ))}
          </div>
          {productos.length === 0 ? (
            <div className="bg-surface border border-zinc-200 rounded-2xl p-8 text-center text-sm text-zinc-500">Todavía no hay productos. Agrégalos en <strong>Inventario</strong>.</div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
              {visibles.map(p => {
                const agotado = p.categoria !== 'Servicios' && Number(p.stock) <= 0
                return (
                  <button key={p.id} onClick={() => agregar(p)} disabled={agotado}
                    className="text-left p-3.5 rounded-2xl border border-zinc-200 bg-surface hover:border-zinc-300 flex flex-col gap-1.5 min-h-[112px] disabled:opacity-50">
                    <span className={`text-[11px] font-bold uppercase tracking-wide ${p.con_imei ? 'text-blue-600' : 'text-zinc-500'}`}>{p.categoria}{p.con_imei ? ' · IMEI' : ''}</span>
                    <strong className="text-sm text-zinc-900 leading-snug">{p.nombre}</strong>
                    <span className="mt-auto flex justify-between items-baseline gap-2"><strong className="text-[15px]">{pesos(p.precio)}</strong>
                      <span className={`text-xs ${agotado || (p.minimo > 0 && p.stock <= p.minimo) ? 'text-orange-600' : 'text-zinc-500'}`}>{p.categoria === 'Servicios' ? 'servicio' : `${Number(p.stock)} und.`}</span></span>
                  </button>
                )
              })}
            </div>
          )}
        </main>

        <aside className="flex-[1_1_320px] bg-surface border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3 lg:sticky lg:top-4">
          <h2 className="text-[15px] font-bold text-zinc-900">Venta actual</h2>
          <div className="grid grid-cols-2 gap-2">
            <input type="tel" value={cliente.telefono} onChange={e => setCliente({ ...cliente, telefono: e.target.value })} placeholder="Teléfono (opcional)" aria-label="Teléfono del cliente" className="h-10 px-3 rounded-xl border border-zinc-200 bg-surface text-sm" />
            <input value={cliente.nombre} onChange={e => setCliente({ ...cliente, nombre: e.target.value })} placeholder="Nombre" aria-label="Nombre del cliente" className="h-10 px-3 rounded-xl border border-zinc-200 bg-surface text-sm" />
          </div>
          {carrito.length === 0 && <p className="text-sm text-zinc-500 py-4 text-center">Toca un producto o escanea su código.</p>}
          <div className="flex flex-col divide-y divide-zinc-100">
            {carrito.map(l => (
              <div key={l.key} className="py-2.5 flex flex-col gap-1.5">
                <div className="flex justify-between gap-2 text-sm"><strong className="text-zinc-900">{l.producto.nombre}</strong><strong>{pesos(l.cantidad * l.precio)}</strong></div>
                <div className="flex items-center gap-2 text-xs">
                  {l.unidad ? <span className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 font-semibold">IMEI {l.unidad.imei}</span> : (
                    <span className="flex items-center gap-1">
                      <button onClick={() => cambiarCant(l.key, -1)} aria-label="Menos" className="size-7 rounded-lg border border-zinc-200 flex items-center justify-center"><Minus size={14} /></button>
                      <span className="w-6 text-center font-bold">{l.cantidad}</span>
                      <button onClick={() => agregar(l.producto)} aria-label="Más" className="size-7 rounded-lg border border-zinc-200 flex items-center justify-center"><Plus size={14} /></button>
                    </span>
                  )}
                  <span className="text-zinc-500">{pesos(l.precio)} c/u</span>
                  <button onClick={() => setCarrito(c => c.filter(x => x.key !== l.key))} aria-label={`Quitar ${l.producto.nombre}`} className="ml-auto text-zinc-400 hover:text-red-600"><Trash2 size={15} /></button>
                </div>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-zinc-200 flex justify-between items-baseline"><span className="text-zinc-500">Total</span><strong className="text-2xl tracking-tight">{pesos(total)}</strong></div>
          <div className="grid grid-cols-3 gap-2">
            {[['efectivo', 'Efectivo'], ['transferencia', 'Transferencia'], ['mixto', 'Mixto']].map(([v, t]) => (
              <button key={v} onClick={() => setMetodo(v)} aria-pressed={metodo === v}
                className={`h-10 rounded-xl text-sm ${metodo === v ? 'bg-[var(--brand)] text-white font-semibold' : 'border border-zinc-200 text-zinc-700'}`}>{t}</button>
            ))}
          </div>
          {metodo === 'mixto' && (
            <label className="flex items-center gap-2 text-sm text-zinc-600">En efectivo
              <input inputMode="numeric" value={efectivoMixto} onChange={e => setEfectivoMixto(e.target.value)} className="flex-1 h-10 px-3 rounded-xl border border-zinc-200 bg-surface text-sm" />
              <span className="text-xs">transfiere {pesos(Math.max(0, total - soloNumero(efectivoMixto)))}</span>
            </label>
          )}
          <button onClick={cobrar} disabled={!carrito.length || cobrando} className="h-12 rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white font-bold disabled:opacity-50">
            {cobrando ? 'Cobrando…' : `Cobrar ${pesos(total)}`}
          </button>
        </aside>
      </div>

      {eligiendo && (
        <div className="fixed inset-0 z-[120] bg-black/40 flex items-center justify-center p-4" onClick={() => setEligiendo(null)}>
          <div role="dialog" aria-label={`IMEI de ${eligiendo.nombre}`} onClick={e => e.stopPropagation()} className="w-full max-w-sm bg-surface rounded-2xl border border-zinc-200 p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between"><h2 className="text-lg font-extrabold text-zinc-900">¿Cuál se lleva?</h2>
              <button onClick={() => setEligiendo(null)} aria-label="Cerrar" className="size-9 rounded-xl flex items-center justify-center text-zinc-500"><X size={18} /></button></div>
            <p className="text-sm text-zinc-500">{eligiendo.nombre}: escoge el IMEI de la caja que le entregas.</p>
            {unidades.map(u => (
              <button key={u.id} onClick={() => { setCarrito(c => [...c, { key: u.id, producto: eligiendo, unidad: u, cantidad: 1, precio: Number(eligiendo.precio) }]); setEligiendo(null) }}
                className="h-12 px-3 rounded-xl border border-zinc-200 text-left font-mono text-sm hover:border-[var(--brand)]">{u.imei}</button>
            ))}
          </div>
        </div>
      )}

      {camara && <LectorCamara continuo titulo="Vender: escanea los productos" mensaje={msgCamara} onCodigo={leidoConCamara} onCerrar={() => setCamara(false)} />}

      {hecha && (
        <div className="fixed inset-0 z-[120] bg-black/40 flex items-center justify-center p-4" onClick={() => setHecha(null)}>
          <div role="dialog" aria-label="Venta hecha" onClick={e => e.stopPropagation()} className="w-full max-w-sm bg-surface rounded-2xl border border-zinc-200 p-5 flex flex-col gap-3 text-center">
            <p className="text-sm text-zinc-500">Venta #{hecha.numero}</p>
            <strong className="text-3xl tracking-tight text-zinc-900">{pesos(hecha.total)}</strong>
            {hecha.cliente.telefono && (
              <a href={whatsapp(hecha.cliente.telefono, reciboWa(hecha))} target="_blank" rel="noopener noreferrer"
                className="h-12 rounded-xl bg-emerald-600 text-white font-bold flex items-center justify-center gap-2"><MessageCircle size={18} /> Enviar recibo por WhatsApp</a>
            )}
            <button onClick={() => setHecha(null)} className="h-11 rounded-xl border border-zinc-200 font-semibold">Nueva venta</button>
          </div>
        </div>
      )}
    </div>
  )
}
