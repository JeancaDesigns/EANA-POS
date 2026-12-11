import { useNavigate, useLocation } from 'react-router-dom'
import { useAuthStore, signOutAndClear } from '../store/authStore'
import {
  UtensilsCrossed, Wallet, ChefHat, Bike, Settings, LogOut, Clock, ShoppingCart, ArrowLeftRight, Wrench, ShoppingBag, Package, BarChart3, Building2,
} from 'lucide-react'
import { confirmar } from '../utils/dialogo'
import { useState } from 'react'
import CambiarRestaurante from './CambiarRestaurante'
import { useMisRestaurantes } from '../hooks/useMisRestaurantes'
import LogoNegocio from './LogoNegocio'

const NAV_ITEMS = {
  grupo: { path: 'grupo', label: 'Holding', icon: Building2 },
  taller: { path: 'taller', label: 'Taller', icon: Wrench, modulo: 'taller' },
  vender: { path: 'vender', label: 'Vender', icon: ShoppingBag, modulo: 'taller' },
  inventario: { path: 'inventario', label: 'Inventario', icon: Package, modulo: 'taller' },
  resumen: { path: 'resumen', label: 'Resumen', icon: BarChart3, modulo: 'taller' },
  mesero: { path: 'mesero', label: 'Mesas', icon: UtensilsCrossed },
  caja: { path: 'caja', label: 'Caja', icon: Wallet },
  cocina: { path: 'cocina', label: 'Cocina', icon: ChefHat },
  domiciliario: { path: 'domiciliario', label: 'Domis', icon: Bike },
  turno: { path: 'turno', label: 'Turno', icon: Clock, modulo: 'asistencia' },
  compras: { path: 'compras', label: 'Compras', icon: ShoppingCart, modulo: 'compras' },
  admin: { path: 'admin', label: 'Admin', icon: Settings },
}

const ROLE_TABS = {
  admin: ['grupo', 'taller', 'vender', 'inventario', 'resumen', 'mesero', 'caja', 'cocina', 'domiciliario', 'turno', 'compras', 'admin'],
  cajero: ['taller', 'vender', 'mesero', 'caja', 'cocina', 'turno'],
  mesero: ['mesero', 'cocina', 'turno'],
  cocina: ['cocina', 'turno'],
  domiciliario: ['domiciliario', 'turno'],
  // El dev ve lo mismo que un admin en cualquier restaurante (sin marcar turno: no es del personal)
  dev: ['grupo', 'taller', 'vender', 'inventario', 'resumen', 'mesero', 'caja', 'cocina', 'domiciliario', 'compras', 'admin'],
}

export default function NavBar() {
  const { user, slug, modules, logoUrl, logoFondo, grupoId, restaurantName } = useAuthStore()
  const navigate = useNavigate()
  const location = useLocation()
  const misRestaurantes = useMisRestaurantes()
  const [elegir, setElegir] = useState(false)
  const variosRestaurantes = misRestaurantes.length > 1

  // Ocultar en rutas públicas
  if (!user || !slug) return null
  if (location.pathname.endsWith('/login') || location.pathname.includes('/pedir')) return null

  const tabs = [...new Set(user.roles.flatMap(role => ROLE_TABS[role] || []))]
  const orderedTabs = Object.keys(NAV_ITEMS).filter(t => tabs.includes(t) && (t === 'grupo' ? !!grupoId : modules.includes(NAV_ITEMS[t].modulo || t)))

  if (orderedTabs.length < 1) return null

  async function handleLogout() {
    if (!(await confirmar('Tendrás que volver a ingresar con tu usuario.', { titulo: '¿Cerrar sesión?', aceptar: 'Cerrar sesión' }))) return
    await signOutAndClear()
    navigate('/')
  }

  const initials = (slug || '').split('-').map(w => w[0]).join('').slice(0, 2).toUpperCase()

  return (
    <nav
      aria-label="Navegación principal"
      className="
        fixed bottom-0 left-0 right-0 z-50
        h-[80px] lg:h-full lg:w-[92px]
        lg:top-0 lg:right-auto
        bg-surface border-t lg:border-t-0 lg:border-r border-zinc-200
        flex lg:flex-col items-center
        pb-[env(safe-area-inset-bottom)]
      "
    >
      {/* Marca del restaurante (solo escritorio / tablet horizontal) */}
      <div className="hidden lg:flex pt-5 pb-4">
        {(() => {
          const marca = logoUrl ? (
            <LogoNegocio data-logo-negocio size={44} url={logoUrl} fondo={logoFondo} nombre={restaurantName || slug} />
          ) : (
            <div data-logo-negocio className="w-11 h-11 rounded-xl bg-[var(--brand)] text-white flex items-center justify-center text-sm font-extrabold">
              {initials}
            </div>
          )
          if (!variosRestaurantes) return marca
          // Con varios restaurantes, el logo abre el selector (la flechita lo indica)
          return (
            <button onClick={() => setElegir(true)} aria-label="Cambiar de negocio" title="Cambiar de negocio"
              className="relative rounded-xl hover:ring-2 hover:ring-[var(--brand-border)] transition-shadow">
              {marca}
              <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-surface border border-zinc-200 shadow-sm flex items-center justify-center text-zinc-600">
                <ArrowLeftRight size={11} strokeWidth={2.5} />
              </span>
            </button>
          )
        })()}
      </div>
      {elegir && <CambiarRestaurante onClose={() => setElegir(false)} />}

      <div className="flex lg:flex-col items-stretch justify-around lg:justify-start w-full px-2 lg:px-3 lg:gap-1">
        {orderedTabs.map(tab => {
          const item = NAV_ITEMS[tab]
          const fullPath = `/${slug}/${item.path}`
          const isActive = location.pathname === fullPath || location.pathname.startsWith(`${fullPath}/`)
          const Icon = item.icon

          return (
            <button
              key={tab}
              onClick={() => navigate(fullPath)}
              aria-current={isActive ? 'page' : undefined}
              className={`
                relative flex-1 lg:flex-none
                h-[60px] lg:h-[64px] rounded-xl
                flex flex-col items-center justify-center gap-1
                transition-colors cursor-pointer
                ${isActive
                  ? 'text-[var(--brand-text)] lg:bg-[var(--brand-light)]'
                  : 'text-zinc-500 hover:text-zinc-900 lg:hover:bg-zinc-50'}
              `}
            >
              {isActive && (
                <span aria-hidden="true" className="absolute top-0 lg:top-3 lg:bottom-3 left-1/2 lg:left-0 -translate-x-1/2 lg:translate-x-0 w-8 lg:w-[3px] h-[3px] lg:h-auto rounded-full bg-[var(--brand)]" />
              )}
              <Icon size={22} strokeWidth={isActive ? 2.2 : 1.8} aria-hidden="true" />
              <span className={`text-[11px] ${isActive ? 'font-bold' : 'font-semibold'}`}>
                {item.label}
              </span>
            </button>
          )
        })}
      </div>

      <div className="hidden lg:flex mt-auto mb-5 px-3 w-full">
        <button
          onClick={handleLogout}
          className="
            w-full h-[64px] rounded-xl
            flex flex-col items-center justify-center gap-1
            text-zinc-500 hover:text-red-600 hover:bg-red-50
            transition-colors cursor-pointer
          "
        >
          <LogOut size={22} strokeWidth={1.8} aria-hidden="true" />
          <span className="text-[11px] font-semibold">Salir</span>
        </button>
      </div>
    </nav>
  )
}
