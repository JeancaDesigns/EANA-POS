import { useRef, useState } from 'react'
import { useCarga } from '../useCarga.js'
import { cierresDelMes, guardarCierre, borrarCierre, totalesCierres, diasSinCierre, ventasDe, diferenciaDe, hojaCierres, subirArchivo, borrarArchivo, nombreArchivo } from '../datos.js'
import { mesActual, mesVecino, nombreMesCap, nombreMes, fechaConDia, fechaLarga, fechaCorta, hoyCO, conPuntos, aNumero, num, dinero, mensajeError, momento } from '../util.js'
import { descargarExcel } from '../xlsx.js'
import Icono from '../iconos.jsx'
import { Cabecera, SelectorPeriodo, Estado, Dinero, BotonExcel, Vacio, Dialogo, Confirmar, Campo, CampoDinero, CampoArchivo, VerArchivo } from '../ui.jsx'
import { useAviso } from '../avisos.js'
import { textoDePdf, interpretarCierre } from '../importarCierre.js'

export default function Cierres() {
  const [mes, setMes] = useState(mesActual)
  const carga = useCarga(() => cierresDelMes(mes), [mes])
  const [editando, setEditando] = useState(null)
  const [viendo, setViendo] = useState(null) // cierre del POS (solo lectura)
  const abrir = c => (c.origen === 'pos' ? setViendo(c) : setEditando(c))
  const avisar = useAviso()
  const elegirPdf = useRef(null)
  const [leyendo, setLeyendo] = useState(false)

  // Reporte de cierre en PDF (WPOSS u otro): se lee aquí y abre el formulario lleno para revisarlo
  async function importarPdf(archivo) {
    if (!archivo) return
    setLeyendo(true)
    try {
      const texto = await textoDePdf(archivo)
      if (!texto.trim()) throw new Error('El PDF no tiene texto (parece una imagen escaneada): registre el cierre a mano y adjúntelo.')
      const v = interpretarCierre(texto)
      const fecha = v.fecha || hoyCO()
      const previo = (cierres || []).find(c => c.origen !== 'pos' && c.fecha === fecha)
      const campos = Object.fromEntries(['efectivo', 'tarjeta', 'transferencia', 'otros', 'propinas', 'caja_esperada', 'caja_contada'].filter(k => v[k] != null).map(k => [k, v[k]]))
      setEditando({
        ...(previo || {}), fecha, ...campos,
        notas: previo?.notas || 'Importado del reporte de cierre (PDF)',
        _archivo: archivo, _importe: { texto, encontrados: v.encontrados, total: v.total, sinFecha: !v.fecha },
      })
      if (!Object.keys(campos).length) avisar('No encontré valores en el PDF: llénelos a mano con el texto que se muestra', 'error')
    } catch (e) {
      avisar(e.message || 'No se pudo leer el PDF', 'error')
    } finally {
      setLeyendo(false)
      if (elegirPdf.current) elegirPdf.current.value = ''
    }
  }
  const cierres = carga.datos
  const t = cierres ? totalesCierres(cierres) : null
  const faltan = cierres ? diasSinCierre(mes, cierres) : []
  const nuevo = (fecha = hoyCO()) => setEditando({ fecha })

  return (
    <>
      <Cabecera titulo="Cierres de caja" descripcion="Las cajas que se cierran en el POS aparecen solas; los días sin POS se registran a mano.">
        <SelectorPeriodo texto={nombreMesCap(mes)} onAnterior={() => setMes(mesVecino(mes, -1))} onSiguiente={() => setMes(mesVecino(mes, 1))} sinSiguiente={mes >= mesActual()} />
        {cierres?.length > 0 && <BotonExcel onClick={() => descargarExcel([{ ...hojaCierres(cierres), titulo: `Cierres de caja — ${nombreMesCap(mes)}` }], `${nombreArchivo()} - Cierres ${mes}`)} />}
        <button className="btn" onClick={() => elegirPdf.current?.click()} disabled={leyendo}><Icono n="documento" tam={18} />{leyendo ? 'Leyendo PDF…' : 'Importar PDF de cierre'}</button>
        <input ref={elegirPdf} type="file" accept="application/pdf,.pdf" className="oculto" onChange={e => importarPdf(e.target.files[0])} aria-label="Reporte de cierre en PDF" />
        <button className="btn primario" onClick={() => nuevo()}><Icono n="mas" tam={18} />Registrar cierre</button>
      </Cabecera>

      <Estado carga={carga}>
        {cierres && <div className={carga.cargando ? 'actualizando' : ''}>
          <section className="indicadores cuatro">
            <article className="indicador"><span className="ind-etiqueta">Ventas del mes</span><Dinero v={t.ventas} className="ind-valor" /><span className="ind-nota">{cierres.length} {cierres.length === 1 ? 'cierre' : 'cierres'}</span></article>
            <article className="indicador"><span className="ind-etiqueta">Promedio diario</span><Dinero v={cierres.length ? t.ventas / cierres.length : 0} className="ind-valor" /><span className="ind-nota">por día con cierre</span></article>
            <article className="indicador"><span className="ind-etiqueta">Propinas</span><Dinero v={t.propinas} className="ind-valor" /><span className="ind-nota">no son ingreso del negocio</span></article>
            <article className="indicador"><span className="ind-etiqueta">Diferencias de caja</span><Dinero v={t.diferencia} signo className="ind-valor" /><span className="ind-nota">{t.conDiferencia ? `${t.conDiferencia} ${t.conDiferencia === 1 ? 'día' : 'días'} con diferencia` : 'Todo cuadró'}</span></article>
          </section>

          {faltan.length > 0 && (
            <section className="pendientes">
              <span className="pendientes-titulo"><Icono n="alerta" tam={17} />Días sin cierre registrado</span>
              <div className="fichas">
                {faltan.map(d => <button key={d} className="ficha" onClick={() => nuevo(d)}>{fechaConDia(d)}<Icono n="mas" tam={14} /></button>)}
              </div>
            </section>
          )}

          {cierres.length === 0
            ? <Vacio icono="caja" titulo={`Sin cierres en ${nombreMes(mes)}`} texto="Registre cada día las ventas por medio de pago y el arqueo de caja que aparecen en el resumen de cierre." accion={<button className="btn primario" onClick={() => nuevo()}><Icono n="mas" tam={18} />Registrar cierre</button>} />
            : <section className="panel sin-relleno">
                <table className="tabla">
                  <thead><tr>
                    <th>Fecha</th><th className="num">Efectivo</th><th className="num">Tarjeta</th><th className="num">Transferencia</th>
                    <th className="num solo-ancho">Otros</th><th className="num">Total ventas</th><th className="num solo-ancho">Propinas</th><th className="num">Diferencia</th><th aria-label="Soporte" />
                  </tr></thead>
                  <tbody>
                    {cierres.map(c => {
                      const d = diferenciaDe(c)
                      return (
                        <tr key={c.id} className="fila-clic" onClick={() => abrir(c)} tabIndex={0} onKeyDown={e => e.key === 'Enter' && abrir(c)}>
                          <td><b>{fechaConDia(c.fecha)}</b>{c.origen === 'pos' && <span className="etiqueta-pos" title="Cierre de caja del POS">POS</span>}
                            {c.origen === 'pos'
                              ? <small className="sub">{c.estado === 'closed' ? `${c.pagos} ${c.pagos === 1 ? 'pago' : 'pagos'}` : 'Caja abierta'}</small>
                              : c.responsable && <small className="sub">{c.responsable}</small>}</td>
                          <td className="num" data-l="Efectivo"><Dinero v={c.efectivo} guion /></td>
                          <td className="num" data-l="Tarjeta"><Dinero v={c.tarjeta} guion /></td>
                          <td className="num" data-l="Transferencia"><Dinero v={c.transferencia} guion /></td>
                          <td className="num solo-ancho" data-l="Otros"><Dinero v={c.otros} guion /></td>
                          <td className="num fuerte" data-l="Total ventas"><Dinero v={ventasDe(c)} /></td>
                          <td className="num solo-ancho" data-l="Propinas"><Dinero v={c.propinas} guion /></td>
                          <td className="num" data-l="Diferencia">{d === null ? <span className="tenue">—</span> : d === 0 ? <span className="cuadro"><Icono n="check" tam={14} />Cuadró</span> : <Dinero v={d} signo />}</td>
                          <td className="acc"><VerArchivo ruta={c.adjunto_path} /></td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot><tr>
                    <td>Total</td><td className="num"><Dinero v={t.efectivo} /></td><td className="num"><Dinero v={t.tarjeta} /></td><td className="num"><Dinero v={t.transferencia} /></td>
                    <td className="num solo-ancho"><Dinero v={t.otros} /></td><td className="num total-final"><Dinero v={t.ventas} /></td><td className="num solo-ancho"><Dinero v={t.propinas} /></td><td className="num"><Dinero v={t.diferencia} signo /></td><td />
                  </tr></tfoot>
                </table>
              </section>}
        </div>}
      </Estado>

      {viendo && <DetallePos c={viendo} onCerrar={() => setViendo(null)} />}
      {editando && <FormCierre inicial={editando} onCerrar={cambio => { setEditando(null); if (cambio) carga.recargar() }} />}
    </>
  )
}

// Cierre de una caja del POS: se lee tal cual, no se edita aquí
function DetallePos({ c, onCerrar }) {
  const d = diferenciaDe(c)
  const hora = t => (t ? new Date(t).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' }) : '—')
  const fila = (txt, v, extra = '') => <p className={extra}><span>{txt}</span><Dinero v={v} /></p>
  return (
    <Dialogo titulo="Cierre de caja del POS" subtitulo={`${fechaLarga(c.fecha)} · abrió ${hora(c.abierta)}${c.cerrada ? `, cerró ${hora(c.cerrada)}` : ''}`} onCerrar={onCerrar}
      pie={<><span className="espacio" /><button type="button" className="btn primario" onClick={onCerrar}>Listo</button></>}>
      <div className="detalle-pos">
        {fila('Ventas en efectivo', c.efectivo)}
        {fila('Ventas por transferencia', c.transferencia)}
        {fila('Total ventas', ventasDe(c), 'fuerte')}
        {fila('Propinas (no son venta)', c.propinas)}
        {fila('Base de caja', c.base)}
        {num(c.entradas) > 0 && fila('Entradas a caja', c.entradas)}
        {num(c.salidas) > 0 && fila('Salidas de caja', c.salidas)}
        {fila('Efectivo esperado', c.caja_esperada)}
        {c.estado === 'closed'
          ? <>{fila('Efectivo contado', c.caja_contada)}
              <p className="fuerte"><span>{d === 0 ? 'La caja cuadró' : d > 0 ? 'Sobrante' : 'Faltante'}</span>{d === 0 ? <Icono n="check" /> : <Dinero v={Math.abs(d)} />}</p></>
          : <p><span>Estado</span><span>Caja abierta</span></p>}
        {c.notas && <span className="nota-pos">{c.notas}</span>}
      </div>
    </Dialogo>
  )
}

// Lo que se leyó del PDF: qué línea dio cada valor y si la suma cuadra con el total del reporte
const NOMBRE_CAMPO = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia', otros: 'Otros', propinas: 'Propinas', caja_esperada: 'Efectivo esperado', caja_contada: 'Efectivo contado', total: 'Total del reporte' }
function LeidoDelPdf({ importe, total }) {
  const { encontrados, texto, sinFecha } = importe
  const cuadra = importe.total == null || Math.abs(importe.total - total) < 1
  return (
    <div className="leido-pdf">
      <p className="leido-titulo"><Icono n="documento" tam={16} />Leído del PDF: revise los valores antes de guardar</p>
      {sinFecha && <p className="mensaje aviso"><Icono n="alerta" tam={16} />No encontré la fecha en el reporte: quedó la de hoy. Cámbiela si no es.</p>}
      {!cuadra && <p className="mensaje aviso"><Icono n="alerta" tam={16} />El reporte dice total {dinero(importe.total)} y los medios de pago suman {dinero(total)}. Revise si falta algún medio.</p>}
      {Object.keys(encontrados).length > 0 && (
        <ul>{Object.entries(encontrados).map(([k, linea]) => <li key={k}><b>{NOMBRE_CAMPO[k]}</b><span>{linea}</span></li>)}</ul>
      )}
      <details><summary>Ver todo el texto del PDF</summary><pre>{texto}</pre></details>
    </div>
  )
}

const aTexto = v => (v === null || v === undefined || v === '' ? '' : conPuntos(String(Math.round(num(v)))))

function FormCierre({ inicial, onCerrar }) {
  const avisar = useAviso()
  const [f, setF] = useState(() => ({
    fecha: inicial.fecha, responsable: inicial.responsable || '', notas: inicial.notas || '',
    efectivo: aTexto(inicial.efectivo), tarjeta: aTexto(inicial.tarjeta), transferencia: aTexto(inicial.transferencia), otros: aTexto(inicial.otros),
    propinas: aTexto(inicial.propinas), caja_esperada: aTexto(inicial.caja_esperada), caja_contada: aTexto(inicial.caja_contada),
  }))
  const [archivo, setArchivo] = useState(inicial._archivo || null)
  const [quitar, setQuitar] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const [borrando, setBorrando] = useState(false)
  const cambia = k => v => setF(x => ({ ...x, [k]: v }))
  const total = ['efectivo', 'tarjeta', 'transferencia', 'otros'].reduce((s, k) => s + aNumero(f[k]), 0)
  const dif = f.caja_esperada !== '' && f.caja_contada !== '' ? aNumero(f.caja_contada) - aNumero(f.caja_esperada) : null
  const ruta = quitar ? null : inicial.adjunto_path

  async function guardar(e) {
    e.preventDefault()
    if (!f.fecha) return setError('Indique la fecha del cierre.')
    if (!total) return setError('Registre al menos un valor de ventas.')
    setGuardando(true); setError('')
    let subido = null
    try {
      let adjunto_path = ruta || null
      if (archivo) { subido = await subirArchivo('cierres', archivo); adjunto_path = subido }
      const fila = {
        fecha: f.fecha, responsable: f.responsable.trim() || null, notas: f.notas.trim() || null, adjunto_path,
        efectivo: aNumero(f.efectivo), tarjeta: aNumero(f.tarjeta), transferencia: aNumero(f.transferencia), otros: aNumero(f.otros),
        propinas: aNumero(f.propinas),
        caja_esperada: f.caja_esperada === '' ? null : aNumero(f.caja_esperada), caja_contada: f.caja_contada === '' ? null : aNumero(f.caja_contada),
      }
      await guardarCierre(fila, inicial.id)
      if (inicial.adjunto_path && inicial.adjunto_path !== adjunto_path) await borrarArchivo(inicial.adjunto_path)
      avisar(inicial.id ? 'Cierre actualizado' : `Cierre del ${fechaCorta(f.fecha)} registrado`)
      onCerrar(true)
    } catch (er) {
      if (subido) await borrarArchivo(subido)
      setError(mensajeError(er)); setGuardando(false)
    }
  }

  return (
    <>
      <Dialogo titulo={inicial.id ? 'Cierre de caja' : 'Registrar cierre de caja'} subtitulo={f.fecha ? fechaLarga(f.fecha) : ''} onCerrar={() => onCerrar(false)} ancho="grande"
        pie={<>
          {inicial.id && <button type="button" className="btn-texto peligro" onClick={() => setBorrando(true)}><Icono n="basura" tam={16} />Eliminar</button>}
          <span className="espacio" />
          <button type="button" className="btn" onClick={() => onCerrar(false)} disabled={guardando}>Cancelar</button>
          <button type="submit" form="form-cierre" className="btn primario" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar cierre'}</button>
        </>}>
        <form id="form-cierre" onSubmit={guardar} className="formulario">
          <div className="fila-campos">
            <Campo etiqueta="Fecha de la jornada"><input type="date" value={f.fecha} max={hoyCO()} onChange={e => cambia('fecha')(e.target.value)} required /></Campo>
            <Campo etiqueta="Responsable del cierre" opcional><input value={f.responsable} onChange={e => cambia('responsable')(e.target.value)} placeholder="Quién cerró la caja" /></Campo>
          </div>

          <fieldset className="grupo">
            <legend>Ventas por medio de pago</legend>
            <div className="fila-campos cuatro">
              <Campo etiqueta="Efectivo"><CampoDinero valor={f.efectivo} onCambio={cambia('efectivo')} /></Campo>
              <Campo etiqueta="Tarjeta (datáfono)"><CampoDinero valor={f.tarjeta} onCambio={cambia('tarjeta')} /></Campo>
              <Campo etiqueta="Transferencia"><CampoDinero valor={f.transferencia} onCambio={cambia('transferencia')} /></Campo>
              <Campo etiqueta="Otros"><CampoDinero valor={f.otros} onCambio={cambia('otros')} /></Campo>
            </div>
            <div className="total-linea"><span>Total ventas</span><b>{dinero(total)}</b></div>
          </fieldset>

          <fieldset className="grupo">
            <legend>Arqueo de caja</legend>
            <div className="fila-campos tres">
              <Campo etiqueta="Efectivo esperado" ayuda="Lo que el sistema dice que debe haber"><CampoDinero valor={f.caja_esperada} onCambio={cambia('caja_esperada')} /></Campo>
              <Campo etiqueta="Efectivo contado" ayuda="Lo que se contó al cerrar"><CampoDinero valor={f.caja_contada} onCambio={cambia('caja_contada')} /></Campo>
              <Campo etiqueta="Propinas" ayuda="No suman a las ventas"><CampoDinero valor={f.propinas} onCambio={cambia('propinas')} /></Campo>
            </div>
            {dif !== null && (
              <div className={`total-linea ${dif === 0 ? 'ok' : dif > 0 ? 'sobra' : 'falta'}`}>
                <span>{dif === 0 ? 'La caja cuadró' : dif > 0 ? 'Sobrante' : 'Faltante'}</span><b>{dif === 0 ? <Icono n="check" /> : dinero(Math.abs(dif))}</b>
              </div>
            )}
          </fieldset>

          {inicial._importe && <LeidoDelPdf importe={inicial._importe} total={total} />}
          <CampoArchivo etiqueta="Resumen del cierre" ruta={ruta} archivo={archivo} onArchivo={a => { setArchivo(a); setQuitar(false) }} onQuitar={() => { setArchivo(null); setQuitar(true) }} />
          <Campo etiqueta="Observaciones" opcional ancho><textarea rows={2} value={f.notas} onChange={e => cambia('notas')(e.target.value)} placeholder="Novedades del día, explicación de diferencias…" /></Campo>
          {error && <p className="mensaje error"><Icono n="alerta" tam={18} />{error}</p>}
          {inicial.actualizado && <p className="auditoria">Última modificación: {momento(inicial.actualizado)}</p>}
        </form>
      </Dialogo>
      {borrando && <Confirmar titulo="Eliminar cierre" texto={`Se eliminará el cierre del ${fechaLarga(inicial.fecha)}. Esta acción no se puede deshacer.`}
        onNo={() => setBorrando(false)} onSi={async () => {
          try { await borrarCierre(inicial.id); await borrarArchivo(inicial.adjunto_path); avisar('Cierre eliminado'); onCerrar(true) } catch (e) { avisar(mensajeError(e), 'error'); setBorrando(false) }
        }} />}
    </>
  )
}
