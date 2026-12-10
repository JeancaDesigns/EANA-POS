import { useCallback, useEffect, useMemo, useState } from 'react'
import { useCarga } from '../useCarga.js'
import { deudores, historialDeuda, guardarDeudor, moverDeuda, anularMovimiento, borrarDeudor, deudoresDistintos, juntarDeudores, separarDeudores, hojaDeudas, nombreArchivo, restauranteActivo } from '../datos.js'
import { num, dinero, aNumero, mensajeError, momento, fechaCO, fechaCorta, hoyCO } from '../util.js'
import { descargarExcel } from '../xlsx.js'
import Icono from '../iconos.jsx'
import { Cabecera, Estado, Dinero, BotonExcel, Vacio, Dialogo, Confirmar, Campo, CampoDinero } from '../ui.jsx'
import { useAviso } from '../avisos.js'
import { gruposParecidos } from '../nombres.js'

// Deudas (fiados) del restaurante: son las mismas del POS. Lo que se haga aquí se ve en la caja y al revés.
const sinTildes = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const dias = ts => (ts ? Math.floor((Date.parse(hoyCO()) - Date.parse(fechaCO(ts))) / 864e5) : null)
const hace = ts => {
  const d = dias(ts)
  if (d === null) return '—'
  return d <= 0 ? 'Hoy' : d === 1 ? 'Ayer' : d < 60 ? `Hace ${d} días` : fechaCorta(fechaCO(ts))
}
const FILTROS = [['debe', 'Deben'], ['saldados', 'Saldados'], ['todos', 'Todos']]

export default function Deudas() {
  const carga = useCarga(() => deudores(), [])
  const [filtro, setFiltro] = useState('debe')
  const [busca, setBusca] = useState('')
  const [viendo, setViendo] = useState(null)
  const [nuevo, setNuevo] = useState(false)
  const [revisando, setRevisando] = useState(false)
  // Pares que ya dijeron que son personas distintas (si falla, se pregunta por todos)
  const distintos = useCarga(() => deudoresDistintos().catch(() => new Set()), [])
  const lista = carga.datos
  const grupos = useMemo(() => (lista && distintos.datos ? gruposParecidos(lista, distintos.datos) : []), [lista, distintos.datos])

  const q = sinTildes(busca.trim())
  const visibles = (lista || []).filter(d =>
    (filtro === 'todos' || (filtro === 'debe' ? num(d.saldo) > 0 : num(d.saldo) <= 0)) &&
    (!q || sinTildes(`${d.nombre} ${d.telefono}`).includes(q)))
  const conSaldo = (lista || []).filter(d => num(d.saldo) > 0)
  const total = conSaldo.reduce((s, d) => s + num(d.saldo), 0)
  const viejas = conSaldo.filter(d => dias(d.ultimo_abono || d.creado) > 30)
  const mayor = conSaldo[0]
  const recargar = () => { carga.recargar(); distintos.recargar() }
  const cerrarRevision = useCallback(() => setRevisando(false), [])

  return (
    <>
      <Cabecera titulo="Deudas" descripcion="Quién le debe al restaurante. Son las mismas del POS: un abono aquí se ve en la caja y al revés.">
        {conSaldo.length > 0 && <BotonExcel onClick={() => descargarExcel([{ ...hojaDeudas(conSaldo), titulo: `Deudas — ${restauranteActivo()?.nombre} — ${fechaCorta(hoyCO())}` }], `${nombreArchivo()} - Deudas ${hoyCO()}`)} />}
        <button className="btn primario" onClick={() => setNuevo(true)}><Icono n="mas" tam={18} />Nueva deuda</button>
      </Cabecera>

      <Estado carga={carga}>
        {lista && <div className={carga.cargando ? 'actualizando' : ''}>
          <section className="indicadores cuatro">
            <article className="indicador destacado"><span className="ind-etiqueta">Por cobrar</span><Dinero v={total} className="ind-valor" /><span className="ind-nota">{conSaldo.length} {conSaldo.length === 1 ? 'persona' : 'personas'}</span></article>
            <article className="indicador"><span className="ind-etiqueta">Deuda más alta</span><Dinero v={mayor?.saldo || 0} className="ind-valor" /><span className="ind-nota">{mayor?.nombre || 'Nadie debe'}</span></article>
            <article className="indicador"><span className="ind-etiqueta">Sin abonar en 30 días</span><span className="ind-valor">{viejas.length}</span><span className="ind-nota">{viejas.length ? dinero(viejas.reduce((s, d) => s + num(d.saldo), 0)) : 'Todo al día'}</span></article>
            <article className="indicador"><span className="ind-etiqueta">Abonado en total</span><Dinero v={(lista || []).reduce((s, d) => s + num(d.abonado_total), 0)} className="ind-valor" /><span className="ind-nota">de {dinero((lista || []).reduce((s, d) => s + num(d.fiado_total), 0))} fiado</span></article>
          </section>

          {grupos.length > 0 && (
            <button className="franja-aviso" onClick={() => setRevisando(true)}>
              <Icono n="alerta" tam={18} />
              <span><b>{grupos.length === 1 ? '1 posible cliente repetido' : `${grupos.length} posibles clientes repetidos`}</b>: {grupos.slice(0, 3).map(g => g.deudores.map(d => d.nombre).join(' / ')).join(' · ')}{grupos.length > 3 ? '…' : ''}. Revíselos para juntarlos o dejarlos separados.</span>
              <Icono n="der" tam={16} />
            </button>
          )}

          {lista.length === 0
            ? <Vacio icono="deudas" titulo="Nadie le debe al restaurante" texto="Los fiados de la caja del POS aparecen aquí solos. También puede agregar una deuda a mano." accion={<button className="btn primario" onClick={() => setNuevo(true)}><Icono n="mas" tam={18} />Nueva deuda</button>} />
            : <>
                <div className="herramientas">
                  <label className="buscador">
                    <Icono n="buscar" tam={18} />
                    <input type="search" placeholder="Buscar por nombre o teléfono" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar deudores" />
                  </label>
                  <div className="segmentado compacto" role="tablist" aria-label="Filtrar">
                    {FILTROS.map(([id, txt]) => <button key={id} role="tab" aria-selected={filtro === id} className={filtro === id ? 'activo' : ''} onClick={() => setFiltro(id)}>{txt}</button>)}
                  </div>
                </div>
                {visibles.length === 0
                  ? <p className="nota-suave">{filtro === 'saldados' ? 'Nadie ha saldado su deuda todavía.' : 'Nadie coincide con la búsqueda.'}</p>
                  : <section className="panel sin-relleno">
                      <table className="tabla">
                        <thead><tr><th>Nombre</th><th className="num">Debe</th><th className="solo-ancho">Último movimiento</th><th className="solo-ancho">Último abono</th><th aria-label="Abrir" /></tr></thead>
                        <tbody>
                          {visibles.map(d => {
                            const vieja = num(d.saldo) > 0 && dias(d.ultimo_abono || d.creado) > 30
                            return (
                              <tr key={d.id} className="fila-clic" onClick={() => setViendo(d)} tabIndex={0} onKeyDown={e => e.key === 'Enter' && setViendo(d)}>
                                <td><b>{d.nombre}</b><small className="sub">{[d.telefono, `${d.movimientos} ${d.movimientos === 1 ? 'movimiento' : 'movimientos'}`].filter(Boolean).join(' · ')}</small></td>
                                <td className="num fuerte" data-l="Debe">{num(d.saldo) > 0 ? <Dinero v={d.saldo} /> : <span className="cuadro"><Icono n="check" tam={14} />Saldado</span>}</td>
                                <td className="solo-ancho tenue">{hace(d.ultimo)}</td>
                                <td className="solo-ancho">{d.ultimo_abono ? <span className={vieja ? 'negativo' : 'tenue'}>{hace(d.ultimo_abono)}</span> : <span className={vieja ? 'negativo' : 'tenue'}>Nunca</span>}</td>
                                <td className="acc"><Icono n="der" tam={18} /></td>
                              </tr>
                            )
                          })}
                        </tbody>
                        {filtro === 'debe' && <tfoot><tr><td>Total</td><td className="num total-final"><Dinero v={visibles.reduce((s, d) => s + num(d.saldo), 0)} /></td><td className="solo-ancho" /><td className="solo-ancho" /><td /></tr></tfoot>}
                      </table>
                    </section>}
              </>}
        </div>}
      </Estado>

      {revisando && <Repetidos grupos={grupos} onCambio={recargar} onCerrar={cerrarRevision} />}
      {nuevo && <FormDeudor onCerrar={cambio => { setNuevo(false); if (cambio) recargar() }} />}
      {viendo && <Deudor d={viendo} onCerrar={cambio => { setViendo(null); if (cambio) recargar() }} onCambio={recargar} />}
    </>
  )
}

// Crear un deudor (con su primera deuda) o editar nombre y teléfono
function FormDeudor({ inicial, onCerrar }) {
  const avisar = useAviso()
  const editando = !!inicial
  const [f, setF] = useState({ nombre: inicial?.nombre || '', telefono: inicial?.telefono || '', monto: '', nota: '' })
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const cambia = k => v => setF(x => ({ ...x, [k]: v }))

  async function guardar(e) {
    e.preventDefault()
    if (f.nombre.trim().length < 2) return setError('Escriba el nombre.')
    if (!editando && !aNumero(f.monto)) return setError('Escriba cuánto debe.')
    setGuardando(true); setError('')
    try {
      await guardarDeudor({ id: inicial?.id, nombre: f.nombre, telefono: f.telefono, monto: aNumero(f.monto), nota: f.nota })
      avisar(editando ? 'Datos actualizados' : `Deuda de ${f.nombre.trim()} registrada`)
      onCerrar(true)
    } catch (er) { setError(mensajeError(er)); setGuardando(false) }
  }

  return (
    <Dialogo titulo={editando ? 'Editar deudor' : 'Nueva deuda'} subtitulo={editando ? inicial.nombre : 'Para alguien que aún no está en la lista'} onCerrar={() => onCerrar(false)}
      pie={<>
        <span className="espacio" />
        <button type="button" className="btn" onClick={() => onCerrar(false)} disabled={guardando}>Cancelar</button>
        <button type="submit" form="form-deudor" className="btn primario" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
      </>}>
      <form id="form-deudor" onSubmit={guardar} className="formulario">
        <div className="fila-campos">
          <Campo etiqueta="Nombre"><input value={f.nombre} onChange={e => cambia('nombre')(e.target.value)} maxLength={80} required /></Campo>
          <Campo etiqueta="Teléfono" opcional><input type="tel" inputMode="tel" value={f.telefono} onChange={e => cambia('telefono')(e.target.value)} placeholder="Para recordarle por WhatsApp" /></Campo>
        </div>
        {!editando && <div className="fila-campos">
          <Campo etiqueta="Cuánto debe"><CampoDinero valor={f.monto} onCambio={cambia('monto')} /></Campo>
          <Campo etiqueta="Nota" opcional><input value={f.nota} onChange={e => cambia('nota')(e.target.value)} placeholder="Qué se llevó" maxLength={200} /></Campo>
        </div>}
        {editando && <p className="tenue chico">Para cambiar lo que debe, use «Agregar deuda» o «Abonar»: así queda en el historial.</p>}
        {error && <p className="mensaje error"><Icono n="alerta" tam={18} />{error}</p>}
      </form>
    </Dialogo>
  )
}

// Detalle de un deudor: saldo, abonar, agregar deuda, saldar, editar e historial
function Deudor({ d, onCerrar, onCambio }) {
  const avisar = useAviso()
  const historial = useCarga(() => historialDeuda(d.id), [d.id])
  const [saldo, setSaldo] = useState(num(d.saldo))
  const [accion, setAccion] = useState(null) // 'payment' | 'debt'
  const [monto, setMonto] = useState('')
  const [nota, setNota] = useState('')
  const [medio, setMedio] = useState('Efectivo')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const [editando, setEditando] = useState(false)
  const [anulando, setAnulando] = useState(null)
  const [borrando, setBorrando] = useState(false)
  const [cambio, setCambio] = useState(false)

  const abrir = (tipo, valor = '') => { setAccion(tipo); setMonto(valor ? String(valor) : ''); setNota(''); setError('') }
  async function mover(e) {
    e.preventDefault()
    const v = aNumero(monto)
    if (!v) return setError('Escriba el valor.')
    setGuardando(true); setError('')
    try {
      const nuevo = await moverDeuda(d.id, accion, v, accion === 'payment' ? [medio, nota.trim()].filter(Boolean).join(' · ') : nota)
      avisar(accion === 'payment' ? (nuevo <= 0 ? `${d.nombre} quedó a paz y salvo` : `Abono registrado · debe ${dinero(nuevo)}`) : `Deuda agregada · debe ${dinero(nuevo)}`)
      setSaldo(num(nuevo)); setAccion(null); setCambio(true); historial.recargar(); onCambio()
    } catch (er) { setError(mensajeError(er)) }
    setGuardando(false)
  }

  const telefono = String(d.telefono || '').replace(/\D/g, '')
  const whatsapp = telefono.length >= 7 && saldo > 0
    ? `https://wa.me/${telefono.length === 10 ? '57' + telefono : telefono}?text=${encodeURIComponent(`Hola ${d.nombre}, te escribimos de ${restauranteActivo()?.nombre}. Tienes un saldo pendiente de ${dinero(saldo)}. ¡Gracias!`)}`
    : null

  if (editando) return <FormDeudor inicial={d} onCerrar={c => { setEditando(false); if (c) { setCambio(true); onCerrar(true) } }} />

  return (
    <>
      <Dialogo titulo={d.nombre} subtitulo={[d.telefono, `Desde ${fechaCorta(fechaCO(d.creado))}`].filter(Boolean).join(' · ')} onCerrar={() => onCerrar(cambio)} ancho="grande"
        pie={<>
          {saldo <= 0 && <button type="button" className="btn-texto peligro" onClick={() => setBorrando(true)}><Icono n="basura" tam={16} />Borrar</button>}
          <button type="button" className="btn-texto" onClick={() => setEditando(true)}><Icono n="editar" tam={16} />Editar datos</button>
          <span className="espacio" />
          {whatsapp && <a className="btn" href={whatsapp} target="_blank" rel="noopener noreferrer"><Icono n="whatsapp" tam={17} />Recordar</a>}
          <button type="button" className="btn primario" onClick={() => onCerrar(cambio)}>Listo</button>
        </>}>
        <div className="deuda-saldo">
          <div><small>{saldo > 0 ? 'Debe' : 'Estado'}</small><b className={saldo > 0 ? 'negativo' : 'positivo'}>{saldo > 0 ? dinero(saldo) : 'A paz y salvo'}</b></div>
          <div className="deuda-acciones">
            {saldo > 0 && <button className="btn primario" onClick={() => abrir('payment')}>Abonar</button>}
            {saldo > 0 && <button className="btn" onClick={() => abrir('payment', saldo)}>Saldar todo</button>}
            <button className="btn" onClick={() => abrir('debt')}><Icono n="mas" tam={16} />Agregar deuda</button>
          </div>
        </div>

        {accion && (
          <form className="deuda-form" onSubmit={mover}>
            <div className="fila-campos">
              <Campo etiqueta={accion === 'payment' ? 'Valor del abono' : 'Valor de la deuda'}><CampoDinero valor={monto} onCambio={setMonto} /></Campo>
              {accion === 'payment'
                ? <Campo etiqueta="Medio"><select value={medio} onChange={e => setMedio(e.target.value)}>{['Efectivo', 'Transferencia', 'Nequi', 'Otro'].map(m => <option key={m}>{m}</option>)}</select></Campo>
                : <Campo etiqueta="Nota" opcional><input value={nota} onChange={e => setNota(e.target.value)} placeholder="Qué se llevó" maxLength={200} /></Campo>}
            </div>
            {accion === 'payment' && <Campo etiqueta="Nota" opcional ancho><input value={nota} onChange={e => setNota(e.target.value)} maxLength={200} /></Campo>}
            {accion === 'payment' && aNumero(monto) > saldo && <p className="tenue chico">El abono no puede pasar de lo que debe: se registrará {dinero(saldo)}.</p>}
            {accion === 'payment' && <p className="tenue chico">Un abono hecho aquí no entra a la caja abierta del POS. Si llegó en efectivo al cajón, regístrelo desde el POS.</p>}
            {error && <p className="mensaje error"><Icono n="alerta" tam={18} />{error}</p>}
            <div className="deuda-form-pie">
              <button type="button" className="btn" onClick={() => setAccion(null)} disabled={guardando}>Cancelar</button>
              <button type="submit" className="btn primario" disabled={guardando}>{guardando ? 'Guardando…' : accion === 'payment' ? 'Registrar abono' : 'Agregar deuda'}</button>
            </div>
          </form>
        )}

        <h3 className="subtitulo-dialogo">Historial</h3>
        <Estado carga={historial} esqueleto="lista">
          {historial.datos && (historial.datos.length === 0
            ? <p className="tenue">Sin movimientos.</p>
            : <ul className="historial-deuda">
                {historial.datos.map(m => (
                  <li key={m.id}>
                    <span className={`tipo ${m.tipo === 'payment' ? 'abono' : 'fiado'}`}>{m.tipo === 'payment' ? 'Abono' : 'Fiado'}</span>
                    <span className="detalle"><b>{m.tipo === 'payment' ? '−' : '+'}{dinero(m.monto)}</b><small>{momento(m.fecha)}{m.nota ? ` · ${m.nota}` : ''}{m.pedido ? ' · desde el POS' : ''}</small></span>
                    {!m.pedido && <button className="btn-icono" title="Anular (fue un error)" aria-label="Anular movimiento" onClick={() => setAnulando(m)}><Icono n="basura" tam={16} /></button>}
                  </li>
                ))}
              </ul>)}
        </Estado>
      </Dialogo>

      {anulando && <Confirmar titulo="Anular movimiento" accion="Anular" texto={`Se quitará el ${anulando.tipo === 'payment' ? 'abono' : 'fiado'} de ${dinero(anulando.monto)} del ${momento(anulando.fecha)} y se corregirá el saldo. Úselo solo si fue un error.`}
        onNo={() => setAnulando(null)} onSi={async () => {
          try { const s = await anularMovimiento(anulando.id); setSaldo(num(s)); setCambio(true); avisar('Movimiento anulado'); historial.recargar(); onCambio() } catch (e) { avisar(mensajeError(e), 'error') }
          setAnulando(null)
        }} />}
      {borrando && <Confirmar titulo="Borrar deudor" texto={`Se borrará a ${d.nombre} de la lista. Solo se puede si no debe nada y no tiene fiados de pedidos del POS.`}
        onNo={() => setBorrando(false)} onSi={async () => {
          try { await borrarDeudor(d.id); avisar('Deudor borrado'); onCerrar(true) } catch (e) { avisar(mensajeError(e), 'error'); setBorrando(false) }
        }} />}
    </>
  )
}

// Posibles clientes repetidos: uno por uno, juntarlos (todo el historial pasa a uno) o dejarlos separados.
const claveGrupo = g => g.deudores.map(d => d.id).sort().join(',')
function Repetidos({ grupos, onCambio, onCerrar }) {
  const [hechos, setHechos] = useState(() => new Set()) // resueltos o dejados para después (mientras recarga)
  const pendientes = grupos.filter(g => !hechos.has(claveGrupo(g)))
  const g = pendientes[0]
  useEffect(() => { if (!g) onCerrar() }, [g, onCerrar])
  if (!g) return null
  const listo = cambio => { setHechos(h => new Set(h).add(claveGrupo(g))); if (cambio) onCambio() }
  return <Grupo key={claveGrupo(g)} g={g} numero={grupos.length - pendientes.length + 1} de={grupos.length} onListo={listo} onCerrar={onCerrar} />
}

function Grupo({ g, numero, de, onListo, onCerrar }) {
  const avisar = useAviso()
  const [marcados, setMarcados] = useState(() => new Set(g.deudores.map(d => d.id)))
  const [queda, setQueda] = useState(g.deudores[0].id)
  const [nombre, setNombre] = useState(g.deudores[0].nombre)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const [confirmando, setConfirmando] = useState(false)

  const elegidos = g.deudores.filter(d => marcados.has(d.id))
  const total = elegidos.reduce((s, d) => s + num(d.saldo), 0)
  const destino = marcados.has(queda) ? queda : elegidos[0]?.id
  function marcar(id) {
    const n = new Set(marcados); n.has(id) ? n.delete(id) : n.add(id)
    setMarcados(n)
    // Si quita el que iba a quedar, queda el siguiente marcado (con su nombre)
    if (id === destino && !n.has(id)) {
      const otro = g.deudores.find(d => n.has(d.id))
      if (otro) { setQueda(otro.id); setNombre(otro.nombre) }
    }
  }
  function elegirQueda(d) {
    setQueda(d.id); setNombre(d.nombre)
    if (!marcados.has(d.id)) setMarcados(new Set(marcados).add(d.id))
  }

  async function juntar() {
    setConfirmando(false)
    if (elegidos.length < 2) return setError('Marque al menos dos nombres para juntar.')
    if (nombre.trim().length < 2) return setError('Escriba el nombre con el que queda.')
    setGuardando(true); setError('')
    try {
      const otros = elegidos.filter(d => d.id !== destino).map(d => d.id)
      const saldo = await juntarDeudores(destino, otros, nombre.trim())
      // Los que desmarcó son otra persona: no volver a preguntar por ellos junto a este
      for (const d of g.deudores.filter(d => !marcados.has(d.id))) await separarDeudores([destino, d.id]).catch(() => {})
      avisar(`Juntados en «${nombre.trim()}» · debe ${dinero(saldo)}`)
      onListo(true)
    } catch (e) { setError(mensajeError(e)); setGuardando(false) }
  }
  async function separar() {
    setGuardando(true); setError('')
    try { await separarDeudores(g.deudores.map(d => d.id)); avisar('Listo: quedan separados'); onListo(true) } catch (e) { setError(mensajeError(e)); setGuardando(false) }
  }

  return (
    <Dialogo titulo="¿Es la misma persona?" subtitulo={`${de > 1 ? `${numero} de ${de} · ` : ''}${g.motivos.join(', ')}`} onCerrar={onCerrar} ancho="grande"
      pie={<>
        {de > 1 && <button type="button" className="btn-texto" onClick={() => onListo(false)} disabled={guardando}>Después</button>}
        <span className="espacio" />
        <button type="button" className="btn" onClick={separar} disabled={guardando}>Son distintas</button>
        <button type="button" className="btn primario" onClick={() => setConfirmando(true)} disabled={guardando || elegidos.length < 2}>{guardando ? 'Guardando…' : elegidos.length < g.deudores.length ? `Juntar ${elegidos.length}` : 'Juntar'}</button>
      </>}>
      <p className="tenue chico">Estos nombres se parecen. Si son el mismo cliente, júntelos: todos los fiados y abonos pasan a un solo nombre y las deudas se suman. Si alguno es otra persona, desmárquelo.</p>
      <ul className="repetidos">
        {g.deudores.map(d => (
          <li key={d.id} className={marcados.has(d.id) ? '' : 'fuera'}>
            <label className="rep-marca"><input type="checkbox" checked={marcados.has(d.id)} onChange={() => marcar(d.id)} aria-label={`Incluir a ${d.nombre}`} /></label>
            <span className="rep-dato"><b>{d.nombre}</b><small>{[d.telefono, `${d.movimientos} ${Number(d.movimientos) === 1 ? 'movimiento' : 'movimientos'}`, `último: ${hace(d.ultimo).toLowerCase()}`].filter(Boolean).join(' · ')}</small></span>
            <span className="rep-saldo">{num(d.saldo) > 0 ? <Dinero v={d.saldo} /> : <span className="tenue">Saldado</span>}</span>
            <label className="rep-queda"><input type="radio" name="queda" checked={destino === d.id} onChange={() => elegirQueda(d)} />Queda este</label>
          </li>
        ))}
      </ul>
      {elegidos.length >= 2 && (
        <div className="fila-campos">
          <Campo etiqueta="Queda con el nombre"><input value={nombre} onChange={e => setNombre(e.target.value)} maxLength={80} /></Campo>
          <Campo etiqueta="Debe en total"><input value={dinero(total)} readOnly tabIndex={-1} /></Campo>
        </div>
      )}
      {error && <p className="mensaje error"><Icono n="alerta" tam={18} />{error}</p>}
      {confirmando && <Confirmar titulo="Juntar deudas" accion="Juntar" peligro={false}
        texto={`${elegidos.map(d => d.nombre).join(', ')} quedarán como «${nombre.trim()}», debiendo ${dinero(total)}. Todo el historial se conserva. Esto no se puede deshacer.`}
        onNo={() => setConfirmando(false)} onSi={juntar} />}
    </Dialogo>
  )
}
