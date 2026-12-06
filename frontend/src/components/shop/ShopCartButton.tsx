/* Basket button shown only inside the shop (catalog + product pages) — the cart
 * is reachable from the «Магазин» tab only, not from the global header. */
import { Link } from 'react-router-dom'
import { ShoppingBasket } from 'lucide-react'
import { useCart } from '../../contexts/CartContext'
import { formatUAH } from '../../lib/shopTypes'

export const CART_PATH = '/shop/cart'

export default function ShopCartButton() {
  const { count, total } = useCart()
  return (
    <Link
      to={CART_PATH}
      aria-label={count ? `Кошик, товарів: ${count}` : 'Кошик'}
      className={`shrink-0 inline-flex items-center gap-2.5 h-14 pl-4 pr-5 rounded-2xl border-2 text-base font-bold transition-colors ${
        count ? 'border-forest bg-forest text-white hover:bg-forest-dark' : 'border-gray-200 bg-white text-gray-700 hover:border-forest hover:text-forest'
      }`}
    >
      <span className="relative">
        <ShoppingBasket className="w-6 h-6" />
        {count > 0 && (
          <span className="absolute -top-2 -right-2.5 min-w-5 h-5 px-1 rounded-full bg-[#C0392B] text-white text-[11px] font-black flex items-center justify-center">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </span>
      <span className="hidden sm:inline">{count ? formatUAH(total) : 'Кошик'}</span>
    </Link>
  )
}
