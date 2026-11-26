import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'

// ¿Hay una caja abierta en el restaurante? true / false / null (aún no se sabe).
// Revisa al montar, cada 30 s, al volver a la app y al volver internet.
// Sin conexión (o si la consulta falla) se queda con lo último que supo: no bloquea por no saber.
export function useCajaAbierta(restaurantId) {
  const [abierta, setAbierta] = useState(null)

  useEffect(() => {
    if (!restaurantId) return
    let vivo = true
    async function revisar() {
      if (!navigator.onLine) return
      const { count, error } = await supabase
        .from('cash_registers')
        .select('id', { count: 'exact', head: true })
        .eq('restaurant_id', restaurantId).eq('status', 'open')
      if (vivo && !error) setAbierta((count || 0) > 0)
    }
    revisar()
    const t = setInterval(revisar, 30000)
    const alVolver = () => { if (document.visibilityState === 'visible') revisar() }
    document.addEventListener('visibilitychange', alVolver)
    window.addEventListener('online', revisar)
    return () => {
      vivo = false
      clearInterval(t)
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener('online', revisar)
    }
  }, [restaurantId])

  return abierta
}
