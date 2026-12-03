import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, ScanLine } from 'lucide-react'
import { supabase } from '../../supabaseClient'
import { useAuthStore } from '../../store/authStore'
import { avisar } from '../../utils/dialogo'
import LectorCamara from '../../components/LectorCamara'
import { TIPOS_EQUIPO, ESTADO_FISICO, ACCESORIOS, registrarPago, evento, pesos } from '../../utils/taller'

// Recibir un equipo: cliente (se busca por teléfono), equipo, cómo llega, presupuesto y abono.
// Al guardar abre la orden, desde donde se le manda el "recibo" por WhatsApp.
const campo = 'h-11 px-3 rounded-xl border border-zinc-200 bg-surface text-sm text-zinc-900 outline-none focus:border-[var(--brand)] w-full'
const soloNumero = s => Number(String(s).replace(/\D/g, '')) || 0

function Campo({ etiqueta, children, className = '' }) {
  return <label className={`flex flex-col gap-1 text-xs font-medium text-zinc-600 ${className}`}>{etiqueta}{children}</label>
}

function Chips({ opciones, valor, multiple, onCambio }) {
  return (
    <div className="flex flex-wrap gap-2">
      {opciones.map(o => {
        const activo = multiple ? valor.includes(o) : valor === o
        return (
          <button key={o} type="button" aria-pressed={activo}
            onClick={() => onCambio(multiple ? (activo ? valor.filter(x => x !== o) : [...valor, o]) : o)}
            className={`h-9 px-3.5 rounded-full text-sm transition-colors ${activo ? 'bg-[var(--brand)] text-white font-semibold' : 'bg-surface border border-zinc-200 text-zinc-700 hover:border-zinc-300'}`}>
            {multiple && activo ? '✓ ' : ''}{o}
          </button>
        )
      })}
    </div>
  )
}

export default function NuevaOrden() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const rid = user?.restaurant_id
  const [f, setF] = useState({
    telefono: '', nombre: '', cedula: '', tipo_equipo: 'Celular', marca: '', modelo: '', imei: '', color: '', clave: '',
    estado_fisico: [], accesorios: [], falla: '', presupuesto: '', abono: '', metodo: 'efectivo', entrega_estimada: '', tecnico: '',
  })
  const [conocido, setConocido] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [camara, setCamara] = useState(false)
  const set = k => e => setF(p => ({ ...p, [k]: e?.target ? e.target.value : e }))

  async function buscarCliente() {
    const tel = f.telefono.replace(/\D/g, '')
    if (tel.length < 7) { setConocido(null); return }
    const { data } = await supabase.from('taller_clientes').select('id, nombre, cedula, taller_ordenes(count)')
      .eq('restaurant_id', rid).eq('telefono', tel).maybeSingle()
    setConocido(data || null)
    if (data) setF(p => ({ ...p, nombre: p.nombre || data.nombre, cedula: p.cedula || data.cedula || '' }))
  }

  const presupuesto = soloNumero(f.presupuesto), abono = soloNumero(f.abono)

  async function guardar(e) {
    e.preventDefault()
    const tel = f.telefono.replace(/\D/g, '')
    if (tel.length < 7) { avisar('Escribe el teléfono del cliente'); return }
    if (!f.nombre.trim()) { avisar('Escribe el nombre del cliente'); return }
    if (!f.marca.trim() && !f.modelo.trim()) { avisar('Escribe la marca o el modelo del equipo'); return }
    if (abono > presupuesto && presupuesto > 0) { avisar('El abono no puede ser mayor que el presupuesto'); return }
    setGuardando(true)
    try {
      const { data: cli, error: e1 } = await supabase.from('taller_clientes')
        .upsert({ restaurant_id: rid, telefono: tel, nombre: f.nombre.trim(), cedula: f.cedula.trim() || null }, { onConflict: 'restaurant_id,telefono' })
        .select('id').single()
      if (e1) throw e1
      const { data: orden, error: e2 } = await supabase.from('taller_ordenes').insert({
        restaurant_id: rid, cliente_id: cli.id, tipo_equipo: f.tipo_equipo,
        marca: f.marca.trim() || null, modelo: f.modelo.trim() || null, imei: f.imei.replace(/\s/g, '') || null,
        color: f.color.trim() || null, clave: f.clave.trim() || null,
        estado_fisico: f.estado_fisico, accesorios: f.accesorios, falla: f.falla.trim() || null,
        presupuesto, entrega_estimada: f.entrega_estimada || null, tecnico: f.tecnico.trim() || null,
      }).select('*').single()
      if (e2) throw e2
      await evento(orden, 'Recibido', user)
      let sinCaja = false
      if (abono > 0) ({ sinCaja } = await registrarPago({ orden, monto: abono, metodo: f.metodo, user }))
      if (sinCaja) avisar('No hay caja abierta: el abono quedó en la orden, pero súmalo a mano en la caja.')
      navigate(`/${slug}/taller/${orden.id}?nueva=1`, { replace: true })
    } catch (err) {
      avisar('No se pudo guardar: ' + (err?.message || err))
      setGuardando(false)
    }
  }

  return (
    <div className="min-h-screen bg-canvas">
      <form onSubmit={guardar} className="max-w-[1200px] mx-auto px-4 lg:px-7 pt-6 pb-28 flex flex-col gap-4">
        <header className="flex items-center gap-3">
          <Link to={`/${slug}/taller`} aria-label="Volver al tablero" className="size-10 rounded-xl border border-zinc-200 bg-surface flex items-center justify-center"><ChevronLeft size={18} /></Link>
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">Recibir equipo</h1>
        </header>

        <div className="flex flex-wrap gap-4 items-start">
          <div className="flex-[999_1_560px] min-w-0 flex flex-col gap-4">
            <section className="bg-surface border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3">
              <h2 className="text-[15px] font-bold text-zinc-900">1. Cliente</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Campo etiqueta="Teléfono / WhatsApp"><input type="tel" inputMode="tel" value={f.telefono} onChange={set('telefono')} onBlur={buscarCliente} className={`${campo} font-mono`} placeholder="300 123 4567" /></Campo>
                <Campo etiqueta="Nombre"><input value={f.nombre} onChange={set('nombre')} className={campo} /></Campo>
                <Campo etiqueta="Cédula (opcional)"><input inputMode="numeric" value={f.cedula} onChange={set('cedula')} className={campo} /></Campo>
              </div>
              {conocido && <p className="text-xs text-emerald-700">Cliente conocido: {conocido.taller_ordenes?.[0]?.count || 0} orden(es) antes.</p>}
            </section>

            <section className="bg-surface border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3">
              <h2 className="text-[15px] font-bold text-zinc-900">2. Equipo</h2>
              <Chips opciones={TIPOS_EQUIPO} valor={f.tipo_equipo} onCambio={set('tipo_equipo')} />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Campo etiqueta="Marca"><input value={f.marca} onChange={set('marca')} className={campo} placeholder="Samsung" /></Campo>
                <Campo etiqueta="Modelo"><input value={f.modelo} onChange={set('modelo')} className={campo} placeholder="Galaxy A15" /></Campo>
                <Campo etiqueta="IMEI / serie"><span className="flex gap-1.5"><input value={f.imei} onChange={set('imei')} className={`${campo} font-mono`} inputMode="numeric" />
                  <button type="button" onClick={() => setCamara(true)} aria-label="Leer el IMEI con la cámara" title="Leer con la cámara" className="h-11 px-2.5 shrink-0 rounded-xl border border-zinc-200 bg-surface text-zinc-600"><ScanLine size={18} /></button></span></Campo>
                <Campo etiqueta="Color"><input value={f.color} onChange={set('color')} className={campo} /></Campo>
              </div>
              <Campo etiqueta="Clave o patrón (para probarlo; se borra al entregar)" className="max-w-xs"><input value={f.clave} onChange={set('clave')} className={campo} autoComplete="off" /></Campo>
            </section>

            <section className="bg-surface border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3">
              <h2 className="text-[15px] font-bold text-zinc-900">3. Cómo llega</h2>
              <span className="text-xs font-medium text-zinc-600">Estado físico</span>
              <Chips multiple opciones={ESTADO_FISICO} valor={f.estado_fisico} onCambio={set('estado_fisico')} />
              <span className="text-xs font-medium text-zinc-600">Deja con el equipo</span>
              <Chips multiple opciones={ACCESORIOS} valor={f.accesorios} onCambio={set('accesorios')} />
              <Campo etiqueta="Falla que reporta el cliente"><textarea rows={2} value={f.falla} onChange={set('falla')} className={`${campo} h-auto py-2.5 resize-none`} /></Campo>
            </section>
          </div>

          <aside className="flex-[1_1_300px] bg-surface border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3 lg:sticky lg:top-4">
            <h2 className="text-[15px] font-bold text-zinc-900">4. Presupuesto y entrega</h2>
            <Campo etiqueta="Presupuesto aproximado"><input inputMode="numeric" value={f.presupuesto} onChange={set('presupuesto')} className={`${campo} text-lg font-bold`} placeholder="$0" /></Campo>
            <Campo etiqueta="Abono hoy"><input inputMode="numeric" value={f.abono} onChange={set('abono')} className={`${campo} text-lg font-bold`} placeholder="$0" /></Campo>
            {abono > 0 && <Chips opciones={['efectivo', 'transferencia']} valor={f.metodo} onCambio={set('metodo')} />}
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Entrega estimada"><input type="date" value={f.entrega_estimada} onChange={set('entrega_estimada')} className={campo} /></Campo>
              <Campo etiqueta="Técnico"><input value={f.tecnico} onChange={set('tecnico')} className={campo} /></Campo>
            </div>
            <div className="p-3 rounded-xl bg-zinc-100 text-sm flex flex-col gap-1">
              <div className="flex justify-between"><span>Presupuesto</span><strong>{pesos(presupuesto)}</strong></div>
              <div className="flex justify-between"><span>Abono</span><strong>−{pesos(abono)}</strong></div>
              <div className="flex justify-between text-[15px] pt-1.5 border-t border-zinc-200"><span>Saldo al entregar</span><strong>{pesos(Math.max(0, presupuesto - abono))}</strong></div>
            </div>
            <button type="submit" disabled={guardando} className="h-12 rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white font-bold disabled:opacity-60">
              {guardando ? 'Guardando…' : 'Guardar orden'}
            </button>
            <p className="text-xs text-zinc-500 text-center">Después le mandas el recibo por WhatsApp, con el enlace para ver cómo va su equipo.</p>
          </aside>
        </div>
      </form>
      {camara && <LectorCamara titulo="IMEI del equipo" onCodigo={codigo => setF(p => ({ ...p, imei: codigo }))} onCerrar={() => setCamara(false)} />}
    </div>
  )
}
