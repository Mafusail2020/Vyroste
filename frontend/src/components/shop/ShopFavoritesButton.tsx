/* «Обране» button beside «Кошик» (shop pages only); the heart is filled red
 * while anything is saved (no counter). */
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
      <Heart className={`w-6 h-6 transition-colors ${count ? 'fill-shop-red text-shop-red' : 'text-shop-muted group-hover:text-shop-red'}`} />
      <span className="hidden sm:inline">Обране</span>
    </Link>
  )
}
