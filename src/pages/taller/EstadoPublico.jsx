import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../../supabaseClient'
import { numeroOrden, pesos, whatsapp } from '../../utils/taller'

// Página pública: el cliente ve cómo va su equipo con el enlace que le llega por WhatsApp.
// Solo esa orden y sin datos privados (taller_estado no devuelve cédula, clave, IMEI ni costos).
const PASOS = [
  { id: 'recibido', nombre: 'Recibido' },
  { id: 'diagnostico', nombre: 'Diagnóstico' },
  { id: 'reparacion', nombre: 'Reparación' },
  { id: 'listo', nombre: 'Listo' },
  { id: 'entregado', nombre: 'Entregado' },
]
const POSICION = { recibido: 0, diagnostico: 1, espera: 1, reparacion: 2, listo: 3, entregado: 4, devuelto: 4 }
const TEXTO = {
  recibido: ['Recibido', 'Ya tenemos tu equipo. Pronto lo revisamos y te contamos qué tiene.'],
  diagnostico: ['En diagnóstico', 'Estamos revisando qué tiene tu equipo.'],
  espera: ['En espera', 'Estamos esperando un repuesto o tu aprobación del presupuesto.'],
  reparacion: ['En reparación', 'Estamos arreglando tu equipo. Te avisamos por WhatsApp cuando esté listo.'],
  listo: ['¡Listo para recoger!', 'Tu equipo ya está arreglado. Pasa por él en el horario del local.'],
  entregado: ['Entregado', 'Gracias por confiar en nosotros.'],
  devuelto: ['Devuelto', 'El equipo se devolvió sin arreglar.'],
}

export default function EstadoPublico() {
  const { codigo } = useParams()
  const [d, setD] = useState(undefined)

  useEffect(() => {
    let vivo = true
    supabase.rpc('taller_estado', { p_codigo: codigo }).then(({ data }) => { if (vivo) setD(data || null) })
    return () => { vivo = false }
  }, [codigo])

  if (d === undefined) return <div className="min-h-screen bg-canvas" />
  if (!d) return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-6 text-center">
      <div><p className="font-bold text-zinc-900">No encontramos esa orden</p><p className="text-sm text-zinc-500 mt-1">Revisa el enlace que te llegó por WhatsApp.</p></div>
    </div>
  )

  const pos = POSICION[d.estado] ?? 0
  const [titulo, texto] = TEXTO[d.estado] || [d.estado, '']
  const saldo = Math.max(0, Number(d.total) - Number(d.abonado))
  const cerrada = d.estado === 'entregado' || d.estado === 'devuelto'

  return (
    <div className="min-h-screen bg-canvas">
      <div className="max-w-md mx-auto px-4 py-6 flex flex-col gap-4">
        <header className="flex items-center gap-3">
          {d.logo_url
            ? <img src={d.logo_url} alt="" className="size-11 rounded-xl object-contain bg-surface border border-zinc-200" />
            : <div className="size-11 rounded-xl bg-[var(--brand)] text-white flex items-center justify-center font-extrabold">{(d.local || '').slice(0, 2).toUpperCase()}</div>}
          <div><strong className="text-zinc-900">{d.local}</strong><div className="text-xs text-zinc-500">Servicio técnico</div></div>
        </header>

        <section className="bg-surface border border-zinc-200 rounded-2xl p-5 flex flex-col gap-2.5">
          <span className="text-xs text-zinc-500">Orden {numeroOrden(d.numero)} · {d.equipo || d.tipo_equipo}</span>
          <strong className="text-2xl tracking-tight text-zinc-900">{titulo}</strong>
          <p className="text-sm text-zinc-600 leading-relaxed">{texto}</p>
          <div className="grid grid-cols-5 gap-1 mt-1">
            {PASOS.map((p, i) => <span key={p.id} className={`h-1.5 rounded-full ${i <= pos ? 'bg-[var(--brand)]' : 'bg-zinc-200'}`} />)}
          </div>
          <div className="flex justify-between text-[11px] text-zinc-500">{PASOS.map(p => <span key={p.id}>{p.nombre}</span>)}</div>
        </section>

        <section className="bg-surface border border-zinc-200 rounded-2xl p-4 flex flex-col gap-2 text-sm">
          {d.entrega_estimada && !cerrada && <div className="flex justify-between"><span className="text-zinc-500">Entrega estimada</span><strong>{new Date(`${d.entrega_estimada}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' })}</strong></div>}
          {Number(d.total) > 0 && <div className="flex justify-between"><span className="text-zinc-500">Total</span><strong>{pesos(d.total)}</strong></div>}
          {Number(d.abonado) > 0 && <div className="flex justify-between"><span className="text-zinc-500">Abonaste</span><strong className="text-emerald-700">{pesos(d.abonado)}</strong></div>}
          {!cerrada && Number(d.total) > 0 && <div className="flex justify-between pt-2 border-t border-zinc-100"><span>Pagas al recoger</span><strong className="text-base">{pesos(saldo)}</strong></div>}
        </section>

        {d.whatsapp && (
          <a href={whatsapp(d.whatsapp, `Hola, pregunto por la orden ${numeroOrden(d.numero)} (${d.equipo}).`)} target="_blank" rel="noopener noreferrer"
            className="h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center">Escribir al local por WhatsApp</a>
        )}
        <p className="text-xs text-zinc-500 text-center">Solo ves esta orden. No mostramos tu cédula ni la clave del equipo.</p>
      </div>
    </div>
  )
}
