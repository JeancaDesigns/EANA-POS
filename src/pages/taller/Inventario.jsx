import { useEffect, useMemo, useState } from 'react'
import { Plus, Search, ChevronDown, ChevronUp, ScanLine, Printer } from 'lucide-react'
import { supabase } from '../../supabaseClient'
import { useAuthStore } from '../../store/authStore'
import { useRecarga } from '../../hooks/useRecarga'
import { avisar } from '../../utils/dialogo'
import { CATEGORIAS, pesos } from '../../utils/taller'
import LectorCamara from '../../components/LectorCamara'
import RecibirMercancia from './RecibirMercancia'
import { codigoInterno, imprimirEtiquetas, FORMATOS_ETIQUETA } from '../../utils/codigoBarras'

// Inventario del taller: celulares (unidad por unidad con su IMEI), accesorios, repuestos y servicios.
const normal = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const soloNumero = s => Number(String(s).replace(/\D/g, '')) || 0
const campo = 'h-10 px-3 rounded-xl border border-zinc-200 bg-surface text-sm text-zinc-900 outline-none focus:border-[var(--brand)]'
function leerFormato() {
  try { return localStorage.getItem('taller.etiqueta') || 'rollo' } catch { return 'rollo' }
}
const VACIO = { nombre: '', categoria: 'Accesorios', codigo: '', costo: '', precio: '', stock: '', minimo: '', con_imei: false }

export default function Inventario() {
  const { user, restaurantName } = useAuthStore()
  const rid = user?.restaurant_id
  const { tick, recargar } = useRecarga()
  const [productos, setProductos] = useState(null)
  const [unidades, setUnidades] = useState({})
  const [busca, setBusca] = useState('')
  const [cat, setCat] = useState('Todo')
  const [nuevo, setNuevo] = useState(null)
  const [abierto, setAbierto] = useState(null) // id del producto con el panel de entrada abierto
  const [entrada, setEntrada] = useState({ cantidad: '', costo: '', imei: '', precio: '' })
  const [recibiendo, setRecibiendo] = useState(false)
  const [camara, setCamara] = useState(null) // 'buscar' | producto (IMEI de una unidad)
  const [etiqueta, setEtiqueta] = useState({ cantidad: '', formato: leerFormato() })

  useEffect(() => {
    if (!rid) return
    let vivo = true
    Promise.all([
      supabase.from('taller_productos').select('*').eq('restaurant_id', rid).eq('activo', true).order('categoria').order('nombre'),
      supabase.from('taller_unidades').select('id, producto_id, imei, estado, costo, created_at').eq('restaurant_id', rid).eq('estado', 'disponible').order('created_at'),
    ]).then(([p, u]) => {
      if (!vivo) return
      setProductos(p.data || [])
      const g = {}
      for (const x of u.data || []) (g[x.producto_id] ||= []).push(x)
      setUnidades(g)
    })
    return () => { vivo = false }
  }, [rid, tick])

  const lista = useMemo(() => {
    const q = normal(busca)
    return (productos || []).filter(p => (cat === 'Todo' || p.categoria === cat) && (!q || normal(p.nombre).includes(q) || normal(p.codigo).includes(q)))
  }, [productos, busca, cat])

  const conStock = (productos || []).filter(p => p.categoria !== 'Servicios')
  const valor = conStock.reduce((s, p) => s + Number(p.stock) * Number(p.costo), 0)
  const porPedir = conStock.filter(p => Number(p.minimo) > 0 && Number(p.stock) <= Number(p.minimo))
  const cuenta = c => conStock.filter(p => p.categoria === c).reduce((s, p) => s + Number(p.stock), 0)

  async function crear(e) {
    e.preventDefault()
    if (!nuevo.nombre.trim()) { avisar('Escribe el nombre'); return }
    const conImei = nuevo.con_imei && nuevo.categoria !== 'Servicios'
    const { error } = await supabase.from('taller_productos').insert({
      restaurant_id: rid, nombre: nuevo.nombre.trim(), categoria: nuevo.categoria, codigo: nuevo.codigo.trim() || null,
      costo: soloNumero(nuevo.costo), precio: soloNumero(nuevo.precio), minimo: soloNumero(nuevo.minimo),
      stock: conImei || nuevo.categoria === 'Servicios' ? 0 : soloNumero(nuevo.stock), con_imei: conImei,
    })
    if (error) { avisar(error.message.includes('taller_productos_codigo') ? 'Ya hay un producto con ese código' : error.message); return }
    setNuevo(null); recargar()
  }

  async function guardarEntrada(p) {
    if (p.con_imei) {
      const imei = entrada.imei.replace(/\s/g, '')
      if (imei.length < 6) { avisar('Escribe o escanea el IMEI'); return }
      const { error } = await supabase.from('taller_unidades').insert({ restaurant_id: rid, producto_id: p.id, imei, costo: soloNumero(entrada.costo) || Number(p.costo) })
      if (error) { avisar(error.message.includes('taller_unidades_restaurant_id_imei') ? 'Ese IMEI ya está registrado' : error.message); return }
      setEntrada({ ...entrada, imei: '' })
    } else {
      const cantidad = soloNumero(entrada.cantidad)
      if (!cantidad) { avisar('¿Cuántas llegaron?'); return }
      const cambios = { stock: Number(p.stock) + cantidad }
      if (soloNumero(entrada.costo)) cambios.costo = soloNumero(entrada.costo)
      const { error } = await supabase.from('taller_productos').update(cambios).eq('id', p.id)
      if (error) { avisar(error.message); return }
      setEntrada({ cantidad: '', costo: '', imei: '', precio: '' }); setAbierto(null)
    }
    recargar()
  }

  async function guardarPrecio(p) {
    const precio = soloNumero(entrada.precio)
    if (!precio) return
    const { error } = await supabase.from('taller_productos').update({ precio }).eq('id', p.id)
    if (error) avisar(error.message); else { setEntrada({ ...entrada, precio: '' }); recargar() }
  }

  // Etiquetas con código de barras. Si el producto no trae código (genéricos), se le inventa uno y se guarda.
  async function etiquetas(p) {
    let codigo = p.codigo
    if (!codigo) {
      for (let intento = 0; intento < 3 && !codigo; intento++) {
        const nuevoCodigo = codigoInterno()
        const { error } = await supabase.from('taller_productos').update({ codigo: nuevoCodigo }).eq('id', p.id)
        if (!error) codigo = nuevoCodigo
        else if (!error.message.includes('taller_productos_codigo')) { avisar(error.message); return }
      }
      if (!codigo) { avisar('No se pudo crear el código. Intenta de nuevo.'); return }
      setProductos(ps => ps.map(x => (x.id === p.id ? { ...x, codigo } : x)))
    }
    const cantidad = soloNumero(etiqueta.cantidad) || Math.max(1, Number(p.stock) || 1)
    try { localStorage.setItem('taller.etiqueta', etiqueta.formato) } catch { /* sin almacenamiento */ }
    try { imprimirEtiquetas({ nombre: p.nombre, codigo, precio: p.precio, negocio: restaurantName, cantidad, formato: etiqueta.formato }) }
    catch (e) { avisar(e.message) }
  }

  return (
    <div className="min-h-screen bg-canvas">
      <div className="max-w-[1300px] mx-auto px-4 lg:px-7 pt-6 pb-28 flex flex-col gap-4">
        <header className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[200px]">
            <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">Inventario</h1>
            <p className="text-sm text-zinc-500">{productos ? `Valor a costo: ${pesos(valor)}${porPedir.length ? ` · ${porPedir.length} por pedir` : ''}` : 'Cargando…'}</p>
          </div>
          <button onClick={() => setRecibiendo(true)} disabled={!productos} className="h-11 px-4 rounded-xl border border-zinc-300 bg-surface text-zinc-800 font-bold text-sm flex items-center gap-2"><ScanLine size={18} aria-hidden="true" /> Recibir mercancía</button>
          <button onClick={() => setNuevo(nuevo ? null : { ...VACIO })} className="h-11 px-4 rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white font-bold text-sm flex items-center gap-2"><Plus size={18} aria-hidden="true" /> Producto</button>
        </header>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {['Celulares', 'Accesorios', 'Repuestos'].map(c => (
            <div key={c} className="rounded-2xl border border-zinc-200 bg-surface p-3.5"><p className="text-xs text-zinc-500">{c}</p><p className="text-xl font-bold text-zinc-900">{cuenta(c)}</p></div>
          ))}
          <div className={`rounded-2xl border p-3.5 ${porPedir.length ? 'border-orange-200 bg-orange-50' : 'border-zinc-200 bg-surface'}`}><p className={`text-xs ${porPedir.length ? 'text-orange-800' : 'text-zinc-500'}`}>Por pedir</p><p className={`text-xl font-bold ${porPedir.length ? 'text-orange-800' : 'text-zinc-900'}`}>{porPedir.length}</p></div>
        </div>

        {nuevo && (
          <form onSubmit={crear} className="bg-surface border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3">
            <h2 className="text-[15px] font-bold text-zinc-900">Producto nuevo</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input value={nuevo.nombre} onChange={e => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="Nombre (ej. Samsung Galaxy A15 128 GB)" aria-label="Nombre" className={`${campo} sm:col-span-2`} />
              <select value={nuevo.categoria} onChange={e => setNuevo({ ...nuevo, categoria: e.target.value, con_imei: e.target.value === 'Celulares' })} aria-label="Categoría" className={campo}>
                {CATEGORIAS.map(c => <option key={c}>{c}</option>)}
              </select>
              <div className="flex gap-2">
                <input value={nuevo.codigo} onChange={e => setNuevo({ ...nuevo, codigo: e.target.value })} placeholder="Código de barras (opcional)" aria-label="Código de barras" className={`${campo} font-mono flex-1 min-w-0`} />
                <button type="button" onClick={() => setNuevo({ ...nuevo, codigo: codigoInterno() })} title="Para productos que no traen código: se inventa uno y luego imprimes la etiqueta" className="h-10 px-3 rounded-xl border border-zinc-300 bg-surface text-xs font-semibold text-zinc-700 whitespace-nowrap">Crear código</button>
              </div>
              <input inputMode="numeric" value={nuevo.costo} onChange={e => setNuevo({ ...nuevo, costo: e.target.value })} placeholder="Costo (lo que te cuesta)" aria-label="Costo" className={campo} />
              <input inputMode="numeric" value={nuevo.precio} onChange={e => setNuevo({ ...nuevo, precio: e.target.value })} placeholder="Precio de venta" aria-label="Precio de venta" className={campo} />
              {nuevo.categoria !== 'Servicios' && !nuevo.con_imei && <input inputMode="numeric" value={nuevo.stock} onChange={e => setNuevo({ ...nuevo, stock: e.target.value })} placeholder="Cuántos hay" aria-label="Cuántos hay" className={campo} />}
              {nuevo.categoria !== 'Servicios' && <input inputMode="numeric" value={nuevo.minimo} onChange={e => setNuevo({ ...nuevo, minimo: e.target.value })} placeholder="Avisar cuando queden (mínimo)" aria-label="Mínimo" className={campo} />}
            </div>
            {nuevo.categoria !== 'Servicios' && (
              <label className="flex items-start gap-2.5 text-sm text-zinc-800">
                <input type="checkbox" checked={nuevo.con_imei} onChange={e => setNuevo({ ...nuevo, con_imei: e.target.checked })} className="size-4 mt-0.5 accent-[var(--brand)]" />
                <span>Se controla por IMEI<span className="block text-xs text-zinc-500">Cada unidad se registra con su IMEI y al venderla se elige cuál se lleva el cliente.</span></span>
              </label>
            )}
            <div className="flex gap-2"><button type="button" onClick={() => setNuevo(null)} className="h-10 px-4 rounded-xl border border-zinc-200 text-sm font-semibold">Cancelar</button>
              <button type="submit" className="h-10 px-4 rounded-xl bg-[var(--brand)] text-white text-sm font-bold">Guardar</button></div>
          </form>
        )}

        <div className="flex flex-wrap gap-2 items-center">
          {['Todo', ...CATEGORIAS].map(c => (
            <button key={c} onClick={() => setCat(c)} aria-pressed={cat === c}
              className={`h-9 px-3.5 rounded-full text-sm ${cat === c ? 'bg-[var(--brand)] text-white font-semibold' : 'bg-surface border border-zinc-200 text-zinc-700'}`}>{c}</button>
          ))}
          <label className="ml-auto flex items-center gap-2 h-10 px-3 rounded-xl border border-zinc-200 bg-surface text-zinc-500 w-full sm:w-72">
            <Search size={16} aria-hidden="true" /><input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar o escanear" aria-label="Buscar producto" className="flex-1 min-w-0 bg-transparent outline-none text-sm text-zinc-900" />
            <button onClick={() => setCamara('buscar')} aria-label="Buscar con la cámara" className="text-zinc-500 hover:text-zinc-900"><ScanLine size={18} /></button>
          </label>
        </div>

        <section className="bg-surface border border-zinc-200 rounded-2xl divide-y divide-zinc-100">
          {productos && lista.length === 0 && <p className="p-6 text-center text-sm text-zinc-500">{productos.length ? 'Nada con ese filtro.' : 'Todavía no hay productos. Toca «Producto» para agregar el primero.'}</p>}
          {lista.map(p => {
            const bajo = p.categoria !== 'Servicios' && Number(p.minimo) > 0 && Number(p.stock) <= Number(p.minimo)
            const abiertoAqui = abierto === p.id
            return (
              <div key={p.id} className="px-4 py-3 flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <div className="flex-1 min-w-[200px]">
                    <strong className="text-sm text-zinc-900">{p.nombre}</strong>
                    <div className="text-xs text-zinc-500">{p.categoria}{p.con_imei ? ' · por IMEI' : ''}{p.codigo ? ` · ${p.codigo}` : ''}</div>
                  </div>
                  {p.categoria !== 'Servicios' && <div className="text-right"><div className={`text-sm font-bold ${bajo ? 'text-orange-600' : 'text-zinc-900'}`}>{Number(p.stock)} und.</div>{Number(p.minimo) > 0 && <div className="text-[11px] text-zinc-500">mín. {Number(p.minimo)}</div>}</div>}
                  <div className="text-right text-xs text-zinc-500 w-24">costo<br /><span className="text-sm text-zinc-700">{pesos(p.costo)}</span></div>
                  <button onClick={() => { setAbierto(abiertoAqui ? null : p.id); setEntrada({ cantidad: '', costo: '', imei: '', precio: '' }) }} className="text-right w-24" title="Cambiar precio"><span className="text-xs text-zinc-500">precio</span><br /><strong className="text-sm">{pesos(p.precio)}</strong></button>
                  {(
                    <button onClick={() => { setAbierto(abiertoAqui ? null : p.id); setEntrada({ cantidad: '', costo: '', imei: '', precio: '' }) }}
                      className="h-9 px-3 rounded-xl border border-zinc-200 text-sm font-semibold flex items-center gap-1">{p.categoria === 'Servicios' ? 'Precio' : p.con_imei ? 'IMEI' : 'Entrada'} {abiertoAqui ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
                  )}
                </div>
                {abiertoAqui && (
                  <div className="rounded-xl bg-zinc-100 p-3 flex flex-col gap-2">
                    {p.con_imei && (unidades[p.id] || []).length > 0 && (
                      <div className="flex flex-wrap gap-2">{unidades[p.id].map(u => <span key={u.id} className="px-2.5 py-1.5 rounded-lg bg-surface border border-zinc-200 font-mono text-xs">{u.imei}</span>)}</div>
                    )}
                    {p.categoria !== 'Servicios' && <div className="flex flex-wrap gap-2">
                      {p.con_imei
                        ? <input autoFocus value={entrada.imei} onChange={e => setEntrada({ ...entrada, imei: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); guardarEntrada(p) } }} placeholder="Escanea o escribe el IMEI" aria-label="IMEI" className={`${campo} flex-1 min-w-[180px] font-mono`} />
                        : <input autoFocus inputMode="numeric" value={entrada.cantidad} onChange={e => setEntrada({ ...entrada, cantidad: e.target.value })} placeholder="¿Cuántas llegaron?" aria-label="Cantidad que llegó" className={`${campo} w-40`} />}
                      {p.con_imei && <button onClick={() => setCamara(p)} aria-label="Leer el IMEI con la cámara" className="h-10 px-3 rounded-xl border border-zinc-300 bg-surface text-zinc-700"><ScanLine size={18} /></button>}
                      <input inputMode="numeric" value={entrada.costo} onChange={e => setEntrada({ ...entrada, costo: e.target.value })} placeholder={`Costo (${pesos(p.costo)})`} aria-label="Costo" className={`${campo} w-36`} />
                      <button onClick={() => guardarEntrada(p)} className="h-10 px-4 rounded-xl bg-[var(--brand)] text-white text-sm font-bold">{p.con_imei ? 'Agregar unidad' : 'Sumar'}</button>
                    </div>}
                    {p.categoria !== 'Servicios' && <div className="flex flex-wrap gap-2 items-center">
                      <input inputMode="numeric" value={etiqueta.cantidad} onChange={e => setEtiqueta({ ...etiqueta, cantidad: e.target.value })} placeholder={`Etiquetas (${Math.max(1, Number(p.stock) || 1)})`} aria-label="Cuántas etiquetas" className={`${campo} w-36`} />
                      <select value={etiqueta.formato} onChange={e => setEtiqueta({ ...etiqueta, formato: e.target.value })} aria-label="Tipo de papel" className={`${campo} w-56`}>
                        {FORMATOS_ETIQUETA.map(f => <option key={f.id} value={f.id}>{f.nombre}</option>)}
                      </select>
                      <button onClick={() => etiquetas(p)} className="h-10 px-4 rounded-xl border border-zinc-300 bg-surface text-sm font-semibold flex items-center gap-1.5"><Printer size={16} aria-hidden="true" /> {p.codigo ? 'Imprimir etiquetas' : 'Crear código e imprimir'}</button>
                    </div>}
                    <div className="flex flex-wrap gap-2 items-center">
                      <input inputMode="numeric" value={entrada.precio || ''} onChange={e => setEntrada({ ...entrada, precio: e.target.value })} placeholder={`Precio de venta (${pesos(p.precio)})`} aria-label="Nuevo precio de venta" className={`${campo} w-48`} />
                      <button onClick={() => guardarPrecio(p)} disabled={!soloNumero(entrada.precio)} className="h-10 px-4 rounded-xl border border-zinc-300 text-sm font-semibold disabled:opacity-50">Cambiar precio</button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </section>
      </div>

      {camara && <LectorCamara titulo={camara === 'buscar' ? 'Buscar producto' : `IMEI · ${camara.nombre}`}
        onCodigo={codigo => { if (camara === 'buscar') setBusca(codigo); else setEntrada(e => ({ ...e, imei: codigo })) }}
        onCerrar={() => setCamara(null)} />}
      {recibiendo && <RecibirMercancia rid={rid} productos={productos || []} onCerrar={() => { setRecibiendo(false); recargar() }} onListo={() => { setRecibiendo(false); recargar() }} />}
    </div>
  )
}
