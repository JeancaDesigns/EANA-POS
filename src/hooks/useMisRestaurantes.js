import { useState, useEffect } from 'react'
import { supabase } from '../supabaseClient'
import { useAuthStore } from '../store/authStore'

// Restaurantes donde esta cuenta puede trabajar (el dev: todos). Se pide una vez por sesión.
let cache = null
export function useMisRestaurantes() {
  const { user } = useAuthStore()
  const isDev = user?.roles?.includes('dev')
  const clave = user ? `${user.auth_user_id || user.id}:${isDev}` : null
  const [lista, setLista] = useState(() => (cache?.clave === clave ? cache.lista : []))
  useEffect(() => {
    if (!clave || cache?.clave === clave) return
    let vivo = true
    const consulta = isDev
      ? supabase.from('restaurants').select('id, name, slug, logo_url').order('name')
      : supabase.rpc('mis_restaurantes')
    consulta.then(({ data }) => {
      cache = { clave, lista: data || [] }
      if (vivo) setLista(cache.lista)
    })
    return () => { vivo = false }
  }, [clave, isDev])
  return lista
}
