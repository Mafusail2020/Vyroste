/* Heart toggle for «Обране»: outline by default, red on hover, filled red once
 * the product is a favourite; pops on each press, and on adding red rays burst
 * out from the heart (drawn from the centre outward, then erased the same way). */
import { useState } from 'react'
import { Heart } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { useFavorites } from '../../contexts/FavoritesContext'

interface Props {
  productId: string
  title: string
  /** `overlay` = round button on a photo; `box` = square button beside «Купити». */
  variant?: 'overlay' | 'box'
  /** Smaller overlay heart (mini showcase cards). */
  small?: boolean
}

export default function FavoriteButton({ productId, title, variant = 'overlay', small = false }: Props) {
  const fav = useFavorites()
  const on = fav.has(productId)
  const [pops, setPops] = useState(0)
  const [bursts, setBursts] = useState(0)

  function press(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    const added = fav.toggle(productId)
    setPops(n => n + 1)
    if (added) setBursts(n => n + 1)
    toast(added ? `«${title}» додано в обране` : `«${title}» прибрано з обраного`, { icon: added ? '❤️' : '🤍' })
  }

  const shape = variant === 'box'
    ? 'w-12 h-12 rounded-lg border border-shop-line bg-white hover:border-shop-red'
    : `${small ? 'w-8 h-8' : 'w-10 h-10'} rounded-full bg-white/90 shadow-sm hover:bg-white`

  return (
    <button type="button" onClick={press} aria-pressed={on}
      aria-label={on ? `Прибрати «${title}» з обраного` : `Додати «${title}» в обране`}
      title={on ? 'В обраному' : 'Додати в обране'}
      className={`group/fav relative shrink-0 flex items-center justify-center transition-colors ${shape}`}>
      {bursts > 0 && on && <Burst key={bursts} />}
      <Heart key={pops}
        className={`${small ? 'w-4 h-4' : 'w-6 h-6'} transition-colors ${pops ? 'anim-badge-pop' : ''} ${
          on ? 'fill-shop-red text-shop-red' : 'text-shop-muted group-hover/fav:text-shop-red'
        }`} />
    </button>
  )
}

const RAYS = 8

/** 8 short red rays around the heart; keyed by the caller so each add replays it. */
function Burst() {
  return (
    <svg viewBox="-32 -32 64 64" aria-hidden="true"
      className="anim-heart-burst pointer-events-none absolute left-1/2 top-1/2 w-16 h-16 -translate-x-1/2 -translate-y-1/2 overflow-visible">
      {Array.from({ length: RAYS }, (_, i) => {
        const a = (i / RAYS) * Math.PI * 2 - Math.PI / 2
        const [c, s] = [Math.cos(a), Math.sin(a)]
        return (
          <line key={i} x1={c * 15} y1={s * 15} x2={c * 27} y2={s * 27} pathLength={1}
            stroke="var(--color-shop-red)" strokeWidth={2.5} strokeLinecap="butt" />
        )
      })}
    </svg>
  )
}
