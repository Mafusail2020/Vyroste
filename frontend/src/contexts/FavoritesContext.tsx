/* Favourites («Обране») — product ids kept in localStorage, like the cart, so
 * they work for guests too. The favourites page fetches the products by id. */
import { createContext, useContext, useEffect, useState } from 'react'

const STORAGE_KEY = 'vyroste.favorites.v1'

interface FavoritesContextValue {
  ids: string[]
  count: number
  has: (productId: string) => boolean
  /** Returns true when the product is now a favourite. */
  toggle: (productId: string) => boolean
  /** Drop ids the server no longer returns (deleted / unpublished products). */
  prune: (keep: string[]) => void
}

const FavoritesContext = createContext<FavoritesContextValue | null>(null)

function load(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function FavoritesProvider({ children }: { children: React.ReactNode }) {
  const [ids, setIds] = useState<string[]>(load)

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ids)) } catch { /* storage blocked */ }
  }, [ids])

  // Keep several open tabs in step.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === STORAGE_KEY) setIds(load()) }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  function toggle(productId: string): boolean {
    const adding = !ids.includes(productId)
    // Newest first.
    setIds(prev => (prev.includes(productId) ? prev.filter(x => x !== productId) : [productId, ...prev]))
    return adding
  }

  function prune(keep: string[]) {
    const ok = new Set(keep)
    setIds(prev => (prev.every(id => ok.has(id)) ? prev : prev.filter(id => ok.has(id))))
  }

  return (
    <FavoritesContext.Provider value={{ ids, count: ids.length, has: id => ids.includes(id), toggle, prune }}>
      {children}
    </FavoritesContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useFavorites() {
  const ctx = useContext(FavoritesContext)
  if (!ctx) throw new Error('useFavorites must be used inside FavoritesProvider')
  return ctx
}
