import { Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import { useEffect, useState, useCallback } from 'react'
import { useAuthStore, signOutAndClear, cambiarRestaurante } from './store/authStore'
import { useCajaAbierta } from './hooks/useCajaAbierta'
import { useLocation, useParams } from 'react-router-dom'
import { supabase } from './supabaseClient'
import Login from './pages/Login'
import MeseroHome from './pages/mesero/MeseroHome'
import CajeroHome from './pages/cajero/CajeroHome'
import CocinaHome from './pages/cocina/CocinaHome'
import AdminHome from './pages/admin/AdminHome'
import PedidoPublico from './pages/pedir/PedidoPublico'
import DomiciliarioHome from './pages/domiciliario/DomiciliarioHome'
import MiTurno from './pages/turno/MiTurno'
import ComprasHome from './pages/compras/ComprasHome'
import TallerHome from './pages/taller/TallerHome'
import NuevaOrden from './pages/taller/NuevaOrden'
import DetalleOrden from './pages/taller/DetalleOrden'
import EstadoPublico from './pages/taller/EstadoPublico'
import Vender from './pages/taller/Vender'
import InventarioTaller from './pages/taller/Inventario'
import ResumenTaller from './pages/taller/Resumen'
import Inicio from './pages/Inicio'
import NavBar from './components/NavBar'
import StatusDrawer from './components/StatusDrawer'
import DialogoHost from './components/Dialogo'
import Asistente from './components/Asistente'
import AvisoVersion from './components/AvisoVersion'
import IntroEana from './components/IntroEana'
import IntroNegocio from './components/IntroNegocio'
import 'leaflet/dist/leaflet.css'
import { useSyncQueue } from './hooks/useSyncQueue'
import { useEstacionImpresion } from './hooks/useEstacionImpresion'
import DevConfig from './pages/dev/DevConfig'
import HoldingPanel from './pages/grupo/HoldingPanel'
import { aplicarMarca } from './utils/marca'

// ── SlugGuard ────────────────────────────────────────────────────────────────
function SlugGuard({ children }) {
  const { slug } = useParams()
  const [valid, setValid] = useState(null)

  useEffect(() => {
    let vivo = true
    async function validate() {
      // Por la función pública: con sesión, la tabla solo deja ver los restaurantes propios
      const { data, error } = await supabase.rpc('restaurante_publico', { p_slug: slug })
      if (!vivo) return
      // Sin conexión no se puede saber: se deja pasar (antes mostraba "no encontrado" y
      // bloqueaba el POS sin internet). Solo un enlace que de verdad no existe se rechaza.
      setValid(error ? true : !!data)
      // Sin conexión: el color guardado de la última vez
      let tema = data?.theme
      try { if (data) localStorage.setItem(`marca.${slug}`, tema || ''); else tema = localStorage.getItem(`marca.${slug}`) } catch { /* sin almacenamiento */ }
      aplicarMarca(tema)
    }
    validate()
    return () => { vivo = false }
  }, [slug])
  // Al salir del restaurante (inicio, /dev) vuelve el morado de EANA
  useEffect(() => () => aplicarMarca(null), [])

  if (valid === null) return <div className="min-h-screen bg-canvas" />

  if (valid === false) return (
    <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-4 px-4">
      <h1 className="text-zinc-900 font-bold text-xl tracking-tight">
        Negocio no encontrado
      </h1>
      <p className="text-zinc-400 text-sm text-center">
        El enlace que usaste no corresponde a ningún negocio registrado.
      </p>
      <button
        onClick={() => window.location.href = '/'}
        className="
          mt-2 px-6 py-3 rounded-2xl
          bg-[var(--brand)] hover:bg-[var(--brand-hover)]
          text-white font-semibold text-sm
          transition-all active:scale-95
        "
      >
        Volver al inicio
      </button>
    </div>
  )

  return children
}

// ── RoleRedirect ─────────────────────────────────────────────────────────────
function RoleRedirect() {
  const { user, loading, modules } = useAuthStore()
  const { slug } = useParams()

  if (loading) return <div className="min-h-screen bg-canvas" />
  if (!user) return <Navigate to={`/${slug}/login`} />
  // Servicio técnico: el admin empieza en el taller
  if (modules?.includes('taller') && user.roles.some(r => ['admin', 'dev', 'cajero'].includes(r))) return <Navigate to={`/${slug}/taller`} />
  if (user.roles.includes('cocina')) return <Navigate to={`/${slug}/cocina`} />
  if (user.roles.includes('cajero')) return <Navigate to={`/${slug}/caja`} />
  if (user.roles.includes('mesero')) return <Navigate to={`/${slug}/mesero`} />
  if (user.roles.includes('admin')) return <Navigate to={`/${slug}/admin`} />
  if (user.roles.includes('domiciliario')) return <Navigate to={`/${slug}/domiciliario`} />
  if (user.roles.includes('dev')) return <Navigate to={`/${slug}/admin`} />
  return <Navigate to={`/${slug}/login`} />
}

// ── El dev entra a otro restaurante desde su enlace ─────────────────────────
function DevCambiaRestaurante({ slug, volverA }) {
  const [error, setError] = useState(false)
  useEffect(() => {
    let vivo = true
    cambiarRestaurante(slug).catch(() => { if (vivo) setError(true) })
    return () => { vivo = false }
  }, [slug])
  if (error) return <Navigate to={`/${volverA}`} />
  return <div className="min-h-screen bg-canvas" />
}

// ── ProtectedRoute ───────────────────────────────────────────────────────────
function ProtectedRoute({ children, roles }) {
  const { user, slug: storeSlug, loading } = useAuthStore()
  const { slug: urlSlug } = useParams()
  const location = useLocation()

  if (loading) return <div className="min-h-screen bg-canvas" />
  if (!user) {
    // Volver aquí después de iniciar sesión (p. ej. el enlace del QR de turnos)
    try { sessionStorage.setItem('volver-a', location.pathname + location.search) } catch { /* sin storage */ }
    return <Navigate to={`/${urlSlug}/login`} />
  }
  if (!storeSlug) return <div className="min-h-screen bg-canvas" />

  const isDev = user.roles.includes('dev')

  // El dev abrió el enlace de otro restaurante: pasarse a ese (la base de datos lo confirma)
  if (isDev && storeSlug !== urlSlug) return <DevCambiaRestaurante slug={urlSlug} volverA={storeSlug} />

  if (!isDev && storeSlug !== urlSlug) {
    return <Navigate to={`/${storeSlug}/${user.roles.includes('cocina') ? 'cocina' :
      user.roles.includes('cajero') ? 'caja' :
        user.roles.includes('mesero') ? 'mesero' :
          user.roles.includes('admin') ? 'admin' :
            user.roles.includes('domiciliario') ? 'domiciliario' : 'login'
      }`} />
  }

  if (roles && !roles.some(r => user.roles.includes(r)) && !isDev) {
    return <Navigate to={`/${urlSlug}`} />
  }

  return children
}

// ── App ──────────────────────────────────────────────────────────────────────
export default function App() {
  const { user, init, intro } = useAuthStore()
  const location = useLocation()
  const navigate = useNavigate()

  // Animación de EANA POS al abrir la app (no en el menú público de los clientes). Al entrar a un negocio
  // sale la del logo de ese negocio (IntroNegocio, con los datos en `intro`).
  const [abriendo, setAbriendo] = useState(() => !location.pathname.includes('/pedir'))
  const finAbrir = useCallback(() => setAbriendo(false), [])
  const finIntro = useCallback(() => useAuthStore.setState({ intro: null }), [])

  const isPublicRoute =
    location.pathname === '/' ||
    location.pathname.endsWith('/login') ||
    location.pathname.includes('/pedir') ||
    location.pathname.includes('/estado/') ||
    location.pathname.startsWith('/dev')

  const cerrarSesion = useCallback(async () => {
    await signOutAndClear()
    navigate('/')
  }, [navigate])

  // Comandas impresas solas en el equipo que sea estación de impresión (Caja)
  useEstacionImpresion(user && !isPublicRoute ? user.restaurant_id : null)

  // A nadie se le cierra la sesión por inactividad (caja, cocina, estación de impresión y admin quedan
  // fijos y sin tocar). Meseros (sin rol de caja, admin ni dev): solo pueden usar el sistema mientras
  // haya una caja abierta.
  const soloMesero = !!user?.roles?.includes('mesero') && !user.roles.some(r => ['admin', 'cajero', 'dev'].includes(r))
  const cajaAbierta = useCajaAbierta(soloMesero && !isPublicRoute ? user.restaurant_id : null)

  useEffect(() => {
    init()
  }, [init]) // init es una acción del store: no cambia

  useSyncQueue()

  return (
    <>
      {!isPublicRoute && <StatusDrawer />}
      <DialogoHost />
      {abriendo && <IntroEana onFin={finAbrir} />}
      {intro && <IntroNegocio datos={intro} onFin={finIntro} />}
      <div className={
        user && !isPublicRoute
          ? 'con-nav pb-[80px] lg:pb-0 lg:pl-[92px]'
          : ''
      }>
        <Routes>

          <Route path="/dev/*" element={<DevConfig />} />

          <Route path="/" element={<Inicio />} />

          <Route path="/:slug/login" element={
            <SlugGuard><Login /></SlugGuard>
          } />

          <Route path="/:slug/mesero" element={
            <SlugGuard>
              <ProtectedRoute roles={['mesero', 'admin', 'cajero']}>
                <MeseroHome />
              </ProtectedRoute>
            </SlugGuard>
          } />

          <Route path="/:slug/caja" element={
            <SlugGuard>
              <ProtectedRoute roles={['cajero', 'admin']}>
                <CajeroHome />
              </ProtectedRoute>
            </SlugGuard>
          } />

          <Route path="/:slug/cocina" element={
            <SlugGuard>
              <ProtectedRoute roles={['cocina', 'cajero', 'admin', 'mesero', 'domiciliario']}>
                <CocinaHome />
              </ProtectedRoute>
            </SlugGuard>
          } />

          <Route path="/:slug/grupo" element={
            <SlugGuard>
              <ProtectedRoute roles={['admin']}>
                <HoldingPanel />
              </ProtectedRoute>
            </SlugGuard>
          } />

          <Route path="/:slug/admin" element={
            <SlugGuard>
              <ProtectedRoute roles={['admin']}>
                <AdminHome />
              </ProtectedRoute>
            </SlugGuard>
          } />

          <Route path="/:slug/domiciliario" element={
            <SlugGuard>
              <ProtectedRoute roles={['domiciliario', 'admin']}>
                <DomiciliarioHome />
              </ProtectedRoute>
            </SlugGuard>
          } />

          <Route path="/:slug/turno" element={
            <SlugGuard>
              <ProtectedRoute>
                <MiTurno />
              </ProtectedRoute>
            </SlugGuard>
          } />

          <Route path="/:slug/compras" element={
            <SlugGuard>
              <ProtectedRoute roles={['admin', 'cajero']}>
                <ComprasHome />
              </ProtectedRoute>
            </SlugGuard>
          } />

          <Route path="/:slug/taller" element={
            <SlugGuard>
              <ProtectedRoute roles={['admin', 'cajero']}>
                <TallerHome />
              </ProtectedRoute>
            </SlugGuard>
          } />
          <Route path="/:slug/taller/nueva" element={
            <SlugGuard>
              <ProtectedRoute roles={['admin', 'cajero']}>
                <NuevaOrden />
              </ProtectedRoute>
            </SlugGuard>
          } />
          <Route path="/:slug/taller/:id" element={
            <SlugGuard>
              <ProtectedRoute roles={['admin', 'cajero']}>
                <DetalleOrden />
              </ProtectedRoute>
            </SlugGuard>
          } />
          <Route path="/:slug/vender" element={
            <SlugGuard>
              <ProtectedRoute roles={['admin', 'cajero']}>
                <Vender />
              </ProtectedRoute>
            </SlugGuard>
          } />
          <Route path="/:slug/inventario" element={
            <SlugGuard>
              <ProtectedRoute roles={['admin', 'cajero']}>
                <InventarioTaller />
              </ProtectedRoute>
            </SlugGuard>
          } />
          <Route path="/:slug/resumen" element={
            <SlugGuard>
              <ProtectedRoute roles={['admin', 'cajero']}>
                <ResumenTaller />
              </ProtectedRoute>
            </SlugGuard>
          } />
          <Route path="/:slug/estado/:codigo" element={
            <SlugGuard><EstadoPublico /></SlugGuard>
          } />

          <Route path="/:slug/pedir" element={
            <SlugGuard><PedidoPublico /></SlugGuard>
          } />

          <Route path="/:slug" element={
            <SlugGuard><RoleRedirect /></SlugGuard>
          } />
          <Route path="/:slug/*" element={
            <SlugGuard><RoleRedirect /></SlugGuard>
          } />

          <Route path="*" element={<Navigate to="/" />} />

        </Routes>
      </div>

      {!isPublicRoute && user && <NavBar />}
      {!isPublicRoute && user && <Asistente />}

      {/* ── Mesero con la caja cerrada: no hay nada que hacer hasta que la abran ── */}
      {soloMesero && !isPublicRoute && cajaAbierta === false && (
        <div className="fixed inset-0 z-[150] bg-canvas flex flex-col items-center justify-center gap-5 p-6 text-center">
          <span className="w-16 h-16 rounded-full bg-zinc-100 border border-zinc-200 flex items-center justify-center text-3xl" aria-hidden="true">🔒</span>
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-zinc-900">La caja está cerrada</h2>
            <p className="text-sm text-zinc-500 mt-1 max-w-xs">Cuando abran la caja, esta pantalla se quita sola y puedes tomar pedidos.</p>
          </div>
          <button onClick={cerrarSesion} className="h-11 px-5 rounded-xl border border-zinc-300 bg-surface text-sm font-bold text-zinc-700">
            Cerrar sesión
          </button>
        </div>
      )}

      {/* ── Aviso de versión nueva (no recarga solo) ── */}
      {user && !location.pathname.includes('/pedir') && !location.pathname.includes('/estado/') && <AvisoVersion />}

    </>
  )
}