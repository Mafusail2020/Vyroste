/* Shopping cart — kept in localStorage so it survives reloads and works for
 * guests. Each line stores a display snapshot; CartPage revalidates prices and
 * stock against the server before checkout (the server re-prices anyway). */
import { createContext, useContext, useEffect, useState } from 'react'
import { displayTitle, type ShopProduct } from '../lib/shopTypes'

const STORAGE_KEY = 'vyroste.cart.v1'
export const MAX_QTY = 99

export interface CartLine {
  product_id: string
  quantity: number
  title: string
  price: number
  unit: string
  photo: string | null
}

interface CartContextValue {
  lines: CartLine[]
  count: number
  total: number
  add: (p: ShopProduct, quantity?: number) => void
  setQuantity: (productId: string, quantity: number) => void
  remove: (productId: string) => void
  /** Refresh snapshots from fresh server data; drops products no longer sold. */
  sync: (fresh: ShopProduct[]) => void
  clear: () => void
  has: (productId: string) => boolean
}

const CartContext = createContext<CartContextValue | null>(null)

function load(): CartLine[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter((l): l is CartLine => typeof l?.product_id === 'string' && Number.isFinite(l?.quantity))
      : []
  } catch {
    return []
  }
}

const clamp = (n: number) => Math.max(1, Math.min(MAX_QTY, Math.round(n)))

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(load)

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(lines)) } catch { /* storage full/blocked */ }
  }, [lines])

  // Keep several open tabs in step.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === STORAGE_KEY) setLines(load()) }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  function add(p: ShopProduct, quantity = 1) {
    setLines(prev => {
      const existing = prev.find(l => l.product_id === p.id)
      if (existing) {
        return prev.map(l => l.product_id === p.id ? { ...l, quantity: clamp(l.quantity + quantity) } : l)
      }
      return [...prev, {
        product_id: p.id, quantity: clamp(quantity), title: displayTitle(p),
        price: p.price, unit: p.unit, photo: p.photos[0] ?? null,
      }]
    })
  }

  function setQuantity(productId: string, quantity: number) {
    setLines(prev => prev.map(l => l.product_id === productId ? { ...l, quantity: clamp(quantity) } : l))
  }

  function remove(productId: string) {
    setLines(prev => prev.filter(l => l.product_id !== productId))
  }

  function sync(fresh: ShopProduct[]) {
    const byId = new Map(fresh.map(p => [p.id, p]))
    setLines(prev => prev.flatMap(l => {
      const p = byId.get(l.product_id)
      return p ? [{ ...l, title: displayTitle(p), price: p.price, unit: p.unit, photo: p.photos[0] ?? null }] : []
    }))
  }

  const count = lines.reduce((s, l) => s + l.quantity, 0)
  const total = Math.round(lines.reduce((s, l) => s + l.price * l.quantity, 0) * 100) / 100

  return (
    <CartContext.Provider value={{
      lines, count, total, add, setQuantity, remove, sync,
      clear: () => setLines([]),
      has: id => lines.some(l => l.product_id === id),
    }}>
      {children}
    </CartContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used inside CartProvider')
  return ctx
}
