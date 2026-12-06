/* Cart button shown only inside the shop (catalog + product pages) — the cart
 * is reachable from the «Магазин» tab only, not from the global header.
 * It is the landing spot of the fly-to-cart animation (`data-cart-target`) and
 * bumps + pops its badge on each `cart:bump` event. */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ShoppingCart } from 'lucide-react'
import { useCart } from '../../contexts/CartContext'
import { CART_BUMP_EVENT } from '../../lib/flyToCart'
import { formatUAH } from '../../lib/shopTypes'

export const CART_PATH = '/shop/cart'

export default function ShopCartButton() {
  const { count, total } = useCart()
  // Incrementing key restarts the CSS animations on every bump.
  const [bumps, setBumps] = useState(0)

  useEffect(() => {
    const onBump = () => setBumps(n => n + 1)
    window.addEventListener(CART_BUMP_EVENT, onBump)
    return () => window.removeEventListener(CART_BUMP_EVENT, onBump)
  }, [])

  return (
    <Link
      to={CART_PATH}
      data-cart-target
      aria-label={count ? `Кошик, товарів: ${count}` : 'Кошик'}
      className="shrink-0 inline-flex items-center gap-3 h-12 px-4 rounded-lg border border-shop-line bg-white text-base text-shop-text hover:border-shop-green transition-colors"
    >
      <span key={bumps} className={`relative ${bumps ? 'anim-cart-bump' : ''}`}>
        <ShoppingCart className="w-6 h-6 text-shop-green" />
        {count > 0 && (
          <span className={`absolute -top-2 -right-2.5 min-w-5 h-5 px-1 rounded-full bg-shop-red text-white text-[11px] font-bold flex items-center justify-center ${bumps ? 'anim-badge-pop' : ''}`}>
            {count > 99 ? '99+' : count}
          </span>
        )}
      </span>
      <span className="hidden sm:inline">{count ? formatUAH(total) : 'Кошик'}</span>
    </Link>
  )
}
