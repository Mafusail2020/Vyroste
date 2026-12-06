/* Heart toggle for «Обране»: outline by default, red on hover, filled red once
 * the product is a favourite; pops on each press. */
import { useState } from 'react'
import { Heart } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { useFavorites } from '../../contexts/FavoritesContext'

interface Props {
  productId: string
  title: string
  /** `overlay` = round button on a photo; `box` = square button beside «Купити». */
  variant?: 'overlay' | 'box'
}

export default function FavoriteButton({ productId, title, variant = 'overlay' }: Props) {
  const fav = useFavorites()
  const on = fav.has(productId)
  const [pops, setPops] = useState(0)

  function press(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    const added = fav.toggle(productId)
    setPops(n => n + 1)
    toast(added ? `«${title}» додано в обране` : `«${title}» прибрано з обраного`, { icon: added ? '❤️' : '🤍' })
  }

  const shape = variant === 'box'
    ? 'w-12 h-12 rounded-lg border border-shop-line bg-white hover:border-shop-red'
    : 'w-10 h-10 rounded-full bg-white/90 shadow-sm hover:bg-white'

  return (
    <button type="button" onClick={press} aria-pressed={on}
      aria-label={on ? `Прибрати «${title}» з обраного` : `Додати «${title}» в обране`}
      title={on ? 'В обраному' : 'Додати в обране'}
      className={`group/fav shrink-0 flex items-center justify-center transition-colors ${shape}`}>
      <Heart key={pops}
        className={`w-6 h-6 transition-colors ${pops ? 'anim-badge-pop' : ''} ${
          on ? 'fill-shop-red text-shop-red' : 'text-shop-muted group-hover/fav:text-shop-red'
        }`} />
    </button>
  )
}
