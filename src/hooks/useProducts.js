import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import { useAuthStore } from '../store/authStore'
import { db } from '../db/localDB'
import { useOnlineStatus } from './useOnlineStatus'

// La carta (categorías y productos) se muestra al instante: primero lo que ya está en memoria (otra mesa la cargó)
// o guardado en el equipo (IndexedDB), y por detrás se pide la versión fresca a internet (las dos consultas a la vez).
// Antes, cada vez que se abría una mesa se esperaba a internet (1–2 s) antes de ver la carta.
const enMemoria = new Map() // restaurante → { categories, products }

const porNombre = (a, b) => a.name.localeCompare(b.name)
const porPrecio = (a, b) => a.price - b.price

async function desdeEquipo(restaurantId) {
  const [cats, prods] = await Promise.all([
    db.cachedCategories.where('restaurant_id').equals(restaurantId).toArray(),
    db.cachedProducts.where('restaurant_id').equals(restaurantId).toArray(),
  ])
  if (!cats.length && !prods.length) return null
  return { categories: cats.filter(c => c.active !== false).sort(porNombre), products: prods.filter(p => p.active !== false).sort(porPrecio) }
}

async function guardarEnEquipo(restaurantId, cats, prods) {
  if (cats.length) {
    await db.cachedCategories.where('restaurant_id').equals(restaurantId).delete()
    await db.cachedCategories.bulkPut(cats)
  }
  if (prods.length) {
    await db.cachedProducts.where('restaurant_id').equals(restaurantId).delete()
    await db.cachedProducts.bulkPut(prods)
  }
}

export function useProducts() {
  const { user } = useAuthStore()
  const isOnline = useOnlineStatus()
  const restaurantId = user?.restaurant_id
  const inicial = restaurantId ? enMemoria.get(restaurantId) : null
  const [categories, setCategories] = useState(inicial?.categories || [])
  const [products, setProducts] = useState(inicial?.products || [])
  const [loading, setLoading] = useState(!inicial)

  useEffect(() => {
    if (!restaurantId) return
    let vivo = true
    const mostrar = (carta) => {
      if (!vivo || !carta) return
      enMemoria.set(restaurantId, carta)
      setCategories(carta.categories)
      setProducts(carta.products)
      setLoading(false)
    }

    async function cargar() {
      // 1) Al instante: memoria, o si no, lo guardado en el equipo
      if (!enMemoria.has(restaurantId)) mostrar(await desdeEquipo(restaurantId).catch(() => null))
      if (!isOnline) { if (vivo) setLoading(false); return }

      // 2) Por detrás: la carta fresca (categorías y productos a la vez)
      const [{ data: catsData, error: e1 }, { data: prodsData, error: e2 }] = await Promise.all([
        supabase.from('categories').select('*').eq('restaurant_id', restaurantId).eq('active', true).order('name'),
        supabase.from('products').select('*').eq('restaurant_id', restaurantId).eq('active', true).order('price'),
      ])
      if (e1 || e2) { if (vivo) setLoading(false); return } // sin respuesta: se queda lo que había
      const cats = catsData || []
      const prods = prodsData || []
      mostrar({ categories: cats, products: prods })
      guardarEnEquipo(restaurantId, cats, prods).catch(() => {})
    }

    cargar()
    return () => { vivo = false }
  }, [restaurantId, isOnline])

  return { categories, products, loading }
}
