import { useRef, useState } from 'react'
import { X, ScanLine, Minus, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../../supabaseClient'
import { avisar } from '../../utils/dialogo'
import { CATEGORIAS, pesos } from '../../utils/taller'
import LectorCamara from '../../components/LectorCamara'

// Recibir mercancía escaneando (lector USB/Bluetooth o cámara). Cada código suma 1 a su producto;
// un celular (por IMEI) pide después sus IMEI (números de 14 a 17 dígitos); un código que no existe abre «producto nuevo» con el
// código ya puesto. Al final se confirma y taller_recibir lo suma todo de una vez.
const soloNumero = s => Number(String(s).replace(/\D/g, '')) || 0
const campo = 'h-10 px-3 rounded-xl border border-zinc-200 bg-surface text-sm text-zinc-900 outline-none focus:border-[var(--brand)]'

export default function RecibirMercancia({ rid, productos: iniciales, onCerrar, onListo }) {
  const [productos, setProductos] = useState(iniciales)
  const [lineas, setLineas] = useState([]) // { producto, cantidad, costo, imeis }
  const [espera, setEspera] = useState(null) // producto con IMEI al que van los próximos códigos
  const [nuevo, setNuevo] = useState(null) // { codigo, nombre, categoria, costo, precio, con_imei }
  const [texto, setTexto] = useState('')
  const [camara, setCamara] = useState(false)
  const [ultimo, setUltimo] = useState('')
  const [guardando, setGuardando] = useState(false)
  const entrada = useRef(null)

  function sumar(p, cambio) {
    setLineas(ls => ls.some(l => l.producto.id === p.id)
      ? ls.map(l => l.producto.id === p.id ? cambio(l) : l)
      : [...ls, cambio({ producto: p, cantidad: 0, costo: '', imeis: [] })])
  }

  function leer(codigoCrudo) {
    const codigo = String(codigoCrudo).trim()
    if (!codigo) return ''
    const p = productos.find(x => x.codigo && x.codigo === codigo)
    let msg
    if (p && p.con_imei) {
      sumar(p, l => l); setEspera(p)
      msg = `${p.nombre}: ahora escanea el IMEI de cada uno`
    } else if (p) {
      sumar(p, l => ({ ...l, cantidad: l.cantidad + 1 }))
      const n = (lineas.find(l => l.producto.id === p.id)?.cantidad || 0) + 1
      msg = `＋1 ${p.nombre} (${n})`
    } else if (espera && /^\d{14,17}$/.test(codigo)) { // un IMEI son 15 dígitos
      const ya = lineas.find(l => l.producto.id === espera.id)?.imeis.includes(codigo)
      if (!ya) sumar(espera, l => ({ ...l, imeis: [...l.imeis, codigo] }))
      msg = ya ? `Ese IMEI ya está en la lista` : `IMEI ${codigo} · ${espera.nombre}`
    } else {
      setNuevo({ codigo, nombre: '', categoria: 'Accesorios', costo: '', precio: '', con_imei: false })
      setCamara(false)
      msg = `Código nuevo: ${codigo}`
    }
    setUltimo(msg)
    return msg
  }

  async function crearNuevo(e) {
    e.preventDefault()
    if (!nuevo.nombre.trim()) { avisar('Escribe el nombre'); return }
    const conImei = nuevo.con_imei && nuevo.categoria !== 'Servicios'
    const { data, error } = await supabase.from('taller_productos').insert({
      restaurant_id: rid, nombre: nuevo.nombre.trim(), categoria: nuevo.categoria, codigo: nuevo.codigo,
      costo: soloNumero(nuevo.costo), precio: soloNumero(nuevo.precio), stock: 0, con_imei: conImei,
    }).select('*').single()
    if (error) { avisar(error.message); return }
    setProductos(ps => [...ps, data])
    if (conImei) { sumar(data, l => l); setEspera(data); setUltimo(`${data.nombre}: ahora escanea el IMEI de cada uno`) }
    else { sumar(data, l => ({ ...l, cantidad: l.cantidad + 1 })); setUltimo(`＋1 ${data.nombre} (1)`) }
    setNuevo(null)
    entrada.current?.focus()
  }

  async function confirmar() {
    const items = lineas.filter(l => l.producto.con_imei ? l.imeis.length : l.cantidad > 0)
      .map(l => ({ producto_id: l.producto.id, cantidad: l.cantidad, costo: soloNumero(l.costo) || null, imeis: l.imeis }))
    if (!items.length) { avisar('Todavía no has escaneado nada'); return }
    setGuardando(true)
    const { data, error } = await supabase.rpc('taller_recibir', { p: { items } })
    setGuardando(false)
    if (error) { avisar('No se pudo guardar: ' + error.message); return }
    const partes = [data.sumados && `${data.sumados} producto(s)`, data.unidades && `${data.unidades} celular(es) con IMEI`].filter(Boolean)
    avisar(`Entró al inventario: ${partes.join(' y ') || 'nada'}.${data.repetidos?.length ? ` Estos IMEI ya estaban y no se sumaron: ${data.repetidos.join(', ')}.` : ''}`, { titulo: 'Mercancía recibida' })
    onListo()
  }

  const totalUnidades = lineas.reduce((s, l) => s + (l.producto.con_imei ? l.imeis.length : l.cantidad), 0)

  return (
    <div className="fixed inset-0 z-[120] bg-black/40 flex items-stretch sm:items-center justify-center sm:p-4">
      <div role="dialog" aria-label="Recibir mercancía" className="w-full sm:max-w-2xl bg-canvas sm:rounded-2xl border border-zinc-200 flex flex-col max-h-full sm:max-h-[92vh]">
        <header className="flex items-center gap-3 px-4 pt-4 pb-3 border-b border-zinc-200">
          <div className="flex-1"><h2 className="text-lg font-extrabold text-zinc-900">Recibir mercancía</h2>
            <p className="text-xs text-zinc-500">Escanea cada producto que llegó. Con un lector USB o Bluetooth, solo dispara aquí.</p></div>
          <button onClick={onCerrar} aria-label="Cerrar" className="size-10 rounded-xl flex items-center justify-center text-zinc-500"><X size={20} /></button>
        </header>

        <div className="px-4 py-3 flex flex-col gap-2 border-b border-zinc-200">
          <div className="flex gap-2">
            <input ref={entrada} autoFocus value={texto} onChange={e => setTexto(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); leer(texto); setTexto('') } }}
              placeholder={espera ? `Escanea el IMEI (${espera.nombre}) o el siguiente producto` : 'Escanea o escribe el código y Enter'}
              aria-label="Código" className={`${campo} flex-1 h-12 font-mono`} />
            <button onClick={() => setCamara(true)} className="h-12 px-3 rounded-xl bg-[var(--brand)] text-white font-bold text-sm flex items-center gap-1.5"><ScanLine size={18} /> Cámara</button>
          </div>
          {ultimo && <p className="text-sm font-semibold text-zinc-700">{ultimo}</p>}
          {espera && <button onClick={() => { setEspera(null); setUltimo('') }} className="self-start text-xs font-bold text-zinc-500 underline">Ya terminé con los IMEI de {espera.nombre}</button>}
        </div>

        {nuevo && (
          <form onSubmit={crearNuevo} className="mx-4 mt-3 p-3 rounded-2xl border border-[var(--brand)] bg-surface flex flex-col gap-2">
            <p className="text-sm font-bold text-zinc-900">Producto nuevo · código <span className="font-mono">{nuevo.codigo}</span></p>
            <div className="grid grid-cols-2 gap-2">
              <input autoFocus value={nuevo.nombre} onChange={e => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="Nombre" aria-label="Nombre" className={`${campo} col-span-2`} />
              <select value={nuevo.categoria} onChange={e => setNuevo({ ...nuevo, categoria: e.target.value, con_imei: e.target.value === 'Celulares' })} aria-label="Categoría" className={campo}>
                {CATEGORIAS.filter(c => c !== 'Servicios').map(c => <option key={c}>{c}</option>)}
              </select>
              <label className="flex items-center gap-2 text-sm text-zinc-700"><input type="checkbox" checked={nuevo.con_imei} onChange={e => setNuevo({ ...nuevo, con_imei: e.target.checked })} className="size-4 accent-[var(--brand)]" /> Por IMEI</label>
              <input inputMode="numeric" value={nuevo.costo} onChange={e => setNuevo({ ...nuevo, costo: e.target.value })} placeholder="Costo" aria-label="Costo" className={campo} />
              <input inputMode="numeric" value={nuevo.precio} onChange={e => setNuevo({ ...nuevo, precio: e.target.value })} placeholder="Precio de venta" aria-label="Precio de venta" className={campo} />
            </div>
            <div className="flex gap-2"><button type="button" onClick={() => setNuevo(null)} className="h-10 px-3 rounded-xl border border-zinc-200 text-sm">No es nada</button>
              <button type="submit" className="h-10 px-4 rounded-xl bg-[var(--brand)] text-white text-sm font-bold">Crear y sumar</button></div>
          </form>
        )}

        <div className="flex-1 overflow-y-auto px-4 py-2 divide-y divide-zinc-200">
          {lineas.length === 0 && <p className="py-8 text-center text-sm text-zinc-500">Lo que escanees va apareciendo aquí.</p>}
          {lineas.map(l => (
            <div key={l.producto.id} className="py-3 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0"><strong className="text-sm text-zinc-900">{l.producto.nombre}</strong>
                  <div className="text-xs text-zinc-500">hay {Number(l.producto.stock)} · costo {pesos(l.producto.costo)}</div></div>
                {!l.producto.con_imei && (
                  <span className="flex items-center gap-1">
                    <button onClick={() => sumar(l.producto, x => ({ ...x, cantidad: Math.max(0, x.cantidad - 1) }))} aria-label="Menos" className="size-8 rounded-lg border border-zinc-200 flex items-center justify-center"><Minus size={14} /></button>
                    <input inputMode="numeric" value={l.cantidad} onChange={e => sumar(l.producto, x => ({ ...x, cantidad: soloNumero(e.target.value) }))} aria-label={`Cantidad de ${l.producto.nombre}`} className="w-14 h-8 text-center font-bold rounded-lg border border-zinc-200 bg-surface" />
                    <button onClick={() => sumar(l.producto, x => ({ ...x, cantidad: x.cantidad + 1 }))} aria-label="Más" className="size-8 rounded-lg border border-zinc-200 flex items-center justify-center"><Plus size={14} /></button>
                  </span>
                )}
                <input inputMode="numeric" value={l.costo} onChange={e => sumar(l.producto, x => ({ ...x, costo: e.target.value }))} placeholder="Costo nuevo" aria-label={`Costo nuevo de ${l.producto.nombre}`} className={`${campo} w-28 h-9`} />
                <button onClick={() => setLineas(ls => ls.filter(x => x.producto.id !== l.producto.id))} aria-label={`Quitar ${l.producto.nombre}`} className="text-zinc-400 hover:text-red-600"><Trash2 size={16} /></button>
              </div>
              {l.producto.con_imei && (
                <div className="flex flex-wrap gap-1.5">
                  {l.imeis.length === 0 && <span className="text-xs text-orange-600">Escanea el IMEI de cada celular</span>}
                  {l.imeis.map(i => (
                    <button key={i} onClick={() => sumar(l.producto, x => ({ ...x, imeis: x.imeis.filter(y => y !== i) }))} title="Quitar"
                      className="px-2 py-1 rounded-lg bg-surface border border-zinc-200 font-mono text-xs">{i} ×</button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <footer className="px-4 py-3 border-t border-zinc-200 flex items-center gap-3">
          <span className="flex-1 text-sm text-zinc-600">{totalUnidades} unidad(es) por entrar</span>
          <button onClick={confirmar} disabled={guardando || !totalUnidades} className="h-12 px-5 rounded-xl bg-[var(--brand)] text-white font-bold disabled:opacity-50">{guardando ? 'Guardando…' : 'Entrar al inventario'}</button>
        </footer>
      </div>

      {camara && <LectorCamara continuo titulo="Recibir mercancía" onCodigo={leer} onCerrar={() => { setCamara(false); entrada.current?.focus() }} />}
    </div>
  )
}
