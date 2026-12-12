import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react'
import { supabase } from '../supabaseClient'
import { useAuthStore } from '../store/authStore'
import { entrarEnRestaurante, destinoPorRol } from '../utils/entrar'
import { colorMarca } from '../utils/marca'
import LogoNegocio from './LogoNegocio'

const ROLES = { admin: 'Administración', cajero: 'Caja', mesero: 'Mesero', cocina: 'Cocina', domiciliario: 'Domicilios', dev: 'Soporte' }
const textoRoles = r => (r || []).map(x => ROLES[x] || x).join(' · ')

// Tarjetas que se deslizan, una al centro. La del centro queda completa (.on) y las de los lados más chicas.
// En PC: flechas y teclado (← →). Empieza en la última que se usó.
function Carrusel({ items, inicial = 0, children }) {
  const ref = useRef(null)
  const [actual, setActual] = useState(inicial)
  const [caben, setCaben] = useState(false)
  const pocas = items.length <= 1 || caben

  // ¿Caben todas a la vez? (PC con pocos negocios): se centran juntas, sin achicar las de los lados.
  // Solo se mide al cambiar el tamaño, nunca mientras se desliza.
  const medir = useCallback(() => {
    const el = ref.current
    if (!el) return
    const hijos = el.children
    const ancho = hijos[0]?.offsetWidth || 0
    setCaben(hijos.length * ancho + (hijos.length - 1) * 16 + 32 <= el.clientWidth)
  }, [])

  // La tarjeta del centro (clase "on") la avisa el navegador con IntersectionObserver: no hay trabajo en cada
  // movimiento del dedo, y el cambio de tamaño es una transición de transform/opacity (va por la tarjeta gráfica).
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const hijos = [...el.children]
    if (pocas) { hijos.forEach(c => c.classList.add('on')); return }
    const io = new IntersectionObserver(entradas => {
      const e = entradas.find(x => x.isIntersecting)
      if (!e) return
      const i = hijos.indexOf(e.target)
      hijos.forEach((c, k) => c.classList.toggle('on', k === i))
      setActual(i)
    }, { root: el, rootMargin: '0px -49% 0px -49%', threshold: 0 })
    hijos.forEach(c => io.observe(c))
    return () => io.disconnect()
  }, [pocas, items.length])

  const ir = useCallback((i, suave = true) => {
    const el = ref.current
    const c = el?.children[Math.max(0, Math.min(items.length - 1, i))]
    if (c) el.scrollTo({ left: c.offsetLeft + c.offsetWidth / 2 - el.clientWidth / 2, behavior: suave ? 'smooth' : 'auto' })
  }, [items.length])

  useEffect(() => {
    ir(inicial, false)
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [inicial, ir, medir])

  useEffect(() => {
    const tecla = e => {
      if (e.key === 'ArrowRight') ir(actual + 1)
      if (e.key === 'ArrowLeft') ir(actual - 1)
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [actual, ir])

  const flecha = 'hidden lg:flex absolute top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-surface border border-zinc-200 items-center justify-center text-zinc-700 hover:text-zinc-900 hover:border-zinc-400 transition-colors disabled:opacity-0'
  return (
    <div className="flex flex-col gap-2 w-full">
      <div className="relative w-full">
        {!pocas && <button aria-label="Anterior" onClick={() => ir(actual - 1)} disabled={actual === 0} className={`${flecha} left-2 xl:left-[calc(50%-480px)]`}><ChevronLeft size={20} /></button>}
        <div ref={ref} className={`carrusel ${pocas ? 'pocas' : ''}`}>
          {children}
        </div>
        {!pocas && <button aria-label="Siguiente" onClick={() => ir(actual + 1)} disabled={actual === items.length - 1} className={`${flecha} right-2 xl:right-[calc(50%-480px)]`}><ChevronRight size={20} /></button>}
      </div>
      {!pocas && (
        <div className="puntos" role="tablist">
          {items.map((it, i) => <button key={it.id} aria-label={it.name} className={i === actual ? 'on' : ''} onClick={() => ir(i)} />)}
        </div>
      )}
    </div>
  )
}

function Tarjeta({ item, i, onElegir, actual }) {
  const color = colorMarca(item.theme)
  const grupo = item.tipo === 'grupo'
  const chip = actual ? 'Estás aquí' : item.ultima ? 'Última vez' : null
  const sub = grupo ? `${item.sedes} sedes · ${item.marcas} marcas` : [item.address, textoRoles(item.roles)].filter(Boolean).join(' · ')
  // de dónde sale la ola de color: donde se tocó (o el botón, si fue con teclado)
  const elegir = (e, conTeclado) => {
    const b = e.currentTarget.querySelector('.tn-boton')?.getBoundingClientRect()
    const toque = !conTeclado && (e.clientX || e.clientY) ? { x: e.clientX, y: e.clientY } : b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null
    onElegir(item, toque)
  }
  // Es un div con rol de botón y no un <button>: el WebView viejo de la Sunmi T2 (Android 7) no deja que lo de adentro
  // de un <button> ocupe todo el ancho, y la franja de color y el logo se encogían a la izquierda.
  return (
    <div role="button" tabIndex={0} className="tarjeta-negocio" style={{ '--c': color, '--i': i }}
      onClick={e => elegir(e, false)}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegir(e, true) } }}>
      <div className="tn-luz">
        {chip && <span className="tn-chip">{chip}</span>}
        <LogoNegocio className="tn-logo" size={104} url={item.logo_url} fondo={item.logo_fondo} nombre={item.name} color={color} />
      </div>
      <div className="tn-cuerpo">
        <p className="tn-nombre">{item.name}</p>
        {sub && <p className="tn-sub">{sub}</p>}
        {grupo && item.logos?.length > 0 && (
          <div className="tn-minis" aria-hidden="true">{item.logos.map(l => <LogoNegocio key={l.url} size={30} url={l.url} fondo={l.fondo} />)}</div>
        )}
        <span className="tn-boton">{grupo ? 'Ver sedes' : actual ? 'Seguir aquí' : 'Entrar'}<ChevronRight size={17} /></span>
      </div>
    </div>
  )
}

// Elegir negocio y sede. Lo usan el inicio (después de iniciar sesión) y el logo de la barra (modo "cambio").
// Un solo negocio = entra directo; un solo grupo = pasa a sus sedes (y si tiene una sola sede, entra directo).
export default function SelectorNegocio({ modo = 'inicio', onClose, onSinNegocios }) {
  const navigate = useNavigate()
  const { slug: slugActual, grupoId } = useAuthStore()
  const [entradas, setEntradas] = useState(null)
  const [grupo, setGrupo] = useState(null)
  const [sedes, setSedes] = useState(null)
  const [error, setError] = useState('')
  const enCambio = modo === 'cambio'

  const entrar = useCallback(async (item, toque) => {
    if (enCambio && item.slug === slugActual) { onClose?.(); return }
    setError('')
    const promesa = entrarEnRestaurante(item.slug, { nombre: item.name, logo: item.logo_url, fondo: item.logo_fondo, theme: item.theme, toque })
    onClose?.()
    const { perfil, error: e } = await promesa
    if (e) { setError(e); return }
    let volver = null
    try { volver = sessionStorage.getItem('volver-a'); sessionStorage.removeItem('volver-a') } catch { /* sin storage */ }
    navigate(volver && volver.startsWith(`/${item.slug}/`) ? volver : destinoPorRol(item.slug, perfil.roles))
  }, [enCambio, slugActual, onClose, navigate])

  const abrirGrupo = useCallback(async (g, directo) => {
    setGrupo(g); setSedes(null)
    const { data, error: e } = await supabase.rpc('mis_sedes', { p_grupo: g.slug })
    if (e) { setError('No se pudieron cargar las sedes. Revisa la conexión.'); return }
    if (directo && data?.length === 1) { entrar(data[0]); return }
    setSedes(data || [])
  }, [entrar])

  useEffect(() => {
    let vivo = true
    supabase.rpc('mis_entradas').then(({ data, error: e }) => {
      if (!vivo) return
      if (e) { setError('No se pudieron cargar tus negocios. Revisa la conexión.'); setEntradas([]); return }
      const lista = data || []
      setEntradas(lista)
      if (lista.length === 0) { onSinNegocios?.(); return }
      if (enCambio) {
        const g = grupoId && lista.find(x => x.tipo === 'grupo' && x.id === grupoId)
        if (g) abrirGrupo(g, false)
        return
      }
      if (lista.length === 1) {
        if (lista[0].tipo === 'grupo') abrirGrupo(lista[0], true)
        else entrar(lista[0])
      }
    })
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- se carga una vez al abrir
  }, [])

  const elegir = (item, toque) => (item.tipo === 'grupo' ? abrirGrupo(item, false) : entrar(item, toque))
  const viendoSedes = !!grupo
  const lista = viendoSedes ? sedes : entradas
  const inicial = Math.max(0, (lista || []).findIndex(x => (enCambio ? x.slug === slugActual : false) || x.ultima))
  const color = colorMarca(grupo?.theme)

  return (
    <div className="w-full flex flex-col items-center gap-5">
      {viendoSedes ? (
        <div className="flex flex-col items-center gap-3 text-center px-4" key={grupo.slug} style={{ animation: 'in-sube .45s ease-out both' }}>
          <div className="relative">
            <span className="absolute -inset-6 rounded-full blur-2xl opacity-60" style={{ background: color }} aria-hidden="true" />
            <LogoNegocio className="tn-logo" size={80} url={grupo.logo_url} fondo={grupo.logo_fondo} nombre={grupo.name} color={color} />
          </div>
          <div>
            <h1 className="text-[28px] sm:text-[34px] font-extrabold tracking-tight text-zinc-900 leading-tight">{grupo.name}</h1>
            <p className="text-sm text-zinc-500 mt-1">
              {sedes ? `¿A qué sede vas a entrar? · ${sedes.length} ${sedes.length === 1 ? 'sede' : 'sedes'} con tu usuario` : 'Cargando sedes…'}
            </p>
          </div>
        </div>
      ) : (
        <div className="text-center px-4">
          <h1 className="text-[26px] sm:text-[30px] font-extrabold tracking-tight text-zinc-900 leading-tight">
            {enCambio ? 'Cambiar de negocio' : '¿A dónde vas a entrar?'}
          </h1>
          <p className="text-sm text-zinc-500 mt-1">{entradas ? `${entradas.length} negocios con tu usuario` : 'Cargando tus negocios…'}</p>
        </div>
      )}

      {error && <p role="alert" className="text-sm font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5 mx-4">{error}</p>}

      {lista && lista.length > 0 ? (
        <Carrusel key={viendoSedes ? grupo.slug : 'negocios'} items={lista} inicial={inicial}>
          {lista.map((it, i) => (
            <Tarjeta key={it.id} item={viendoSedes ? { ...it, tipo: 'restaurante', roles: it.roles } : it} i={i}
              actual={enCambio && it.slug === slugActual} onElegir={elegir} />
          ))}
        </Carrusel>
      ) : (
        <div className="carrusel pocas w-full" aria-hidden="true">
          {[0, 1].map(i => <div key={i} className="tarjeta-negocio animate-pulse" style={{ '--i': i, '--c': '#252A35' }} />)}
        </div>
      )}

      {viendoSedes && entradas?.length > 1 && (
        <button onClick={() => { setGrupo(null); setSedes(null) }} className="flex items-center gap-1.5 text-sm font-bold text-zinc-500 hover:text-zinc-900 py-2">
          <ArrowLeft size={16} /> Todos tus negocios
        </button>
      )}
    </div>
  )
}
