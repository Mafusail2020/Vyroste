/* «Обране» button beside «Кошик» (shop pages only), with a counter. */
import { Link } from 'react-router-dom'
import { Heart } from 'lucide-react'
import { useFavorites } from '../../contexts/FavoritesContext'

export const FAVORITES_PATH = '/shop/favorites'

export default function ShopFavoritesButton() {
  const { count } = useFavorites()
  return (
    <Link
      to={FAVORITES_PATH}
      aria-label={count ? `Обране, товарів: ${count}` : 'Обране'}
      className="group shrink-0 inline-flex items-center gap-3 h-12 px-4 rounded-lg border border-shop-line bg-white text-base text-shop-text hover:border-shop-red transition-colors"
    >
      <span className="relative">
        <Heart className={`w-6 h-6 transition-colors ${count ? 'fill-shop-red text-shop-red' : 'text-shop-muted group-hover:text-shop-red'}`} />
        {count > 0 && (
          <span className="absolute -top-2 -right-2.5 min-w-5 h-5 px-1 rounded-full bg-shop-red text-white text-[11px] font-bold flex items-center justify-center">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </span>
      <span className="hidden sm:inline">Обране</span>
    </Link>
  )
}
