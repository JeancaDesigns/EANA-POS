import { useEffect } from 'react'
import { X } from 'lucide-react'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import SelectorNegocio from './SelectorNegocio'

// Cambiar de negocio o de sede (logo de la barra en PC, menú en el celular): el mismo carrusel del inicio,
// a pantalla completa sobre la app. Si estás en una sede de un grupo, abre directo las sedes del grupo.
export default function CambiarRestaurante({ onClose }) {
  const isOnline = useOnlineStatus()

  useEffect(() => {
    const tecla = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [onClose])

  return (
    <div role="dialog" aria-label="Cambiar de negocio"
      className="fixed inset-0 z-[120] bg-canvas/95 backdrop-blur-md flex flex-col items-center justify-center overflow-y-auto py-12"
      style={{ animation: 'in-fondo .25s ease-out both' }}>
      <button onClick={onClose} aria-label="Cerrar"
        className="absolute top-4 right-4 w-11 h-11 rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900">
        <X size={20} />
      </button>
      {isOnline
        ? <SelectorNegocio modo="cambio" onClose={onClose} />
        : <p className="text-sm text-red-600 px-6 text-center">Sin conexión: para cambiar de negocio hace falta internet.</p>}
    </div>
  )
}
