/* Rozetka-style catalog tile: flat, separated from neighbours by grid lines
 * (the parent grid draws them), photo on white, left-aligned title, bold price
 * with a square cart button on the same row, availability line. On hover the
 * photo slides to the product's other photos every 2 s. */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, ShoppingCart } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { useCart } from '../../contexts/CartContext'
import { CART_PATH } from './ShopCartButton'
import { formatUAH, type ShopProduct, type ShopTile } from '../../lib/shopTypes'
import { flyToCart } from '../../lib/flyToCart'
import FavoriteButton from './FavoriteButton'

interface Props {
  /** A product, or a variant-group tile (price range + variant count). */
  product: ShopProduct | ShopTile
  /** Category emoji shown when the product has no photo. */
  emoji?: string
  compact?: boolean
  /** Much smaller card for the «Вітрина» rows. */
  mini?: boolean
}

const SLIDE_MS = 2000

function variantsWord(n: number): string {
  const m10 = n % 10, m100 = n % 100
  if (m10 === 1 && m100 !== 11) return 'варіант'
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'варіанти'
  return 'варіантів'
}

export default function ProductCard({ product, emoji = '🫙', compact = false, mini = false }: Props) {
  const S = mini
    ? { pad: 'p-2.5', img: 'h-28 mb-2', emoji: 'text-5xl', title: 'text-[13px] leading-snug min-h-[2.2rem]', price: 'text-base', sub: 'text-[11px]',
        btn: 'w-9 h-9 rounded-md', icon: 'w-5 h-5', badge: 'top-2 left-2 text-[10px] px-2 py-0.5', heart: 'top-2 right-2' }
    : compact
      ? { pad: 'p-3', img: 'h-36 mb-3', emoji: 'text-6xl', title: 'text-sm min-h-10', price: 'text-xl', sub: 'text-xs',
          btn: 'w-12 h-12 rounded-lg', icon: 'w-6 h-6', badge: 'top-3 left-3 text-xs px-2.5 py-1', heart: 'top-3 right-3' }
      : { pad: 'p-4', img: 'h-52 mb-3', emoji: 'text-8xl', title: 'text-base min-h-12', price: 'text-2xl', sub: 'text-xs',
          btn: 'w-12 h-12 rounded-lg', icon: 'w-6 h-6', badge: 'top-3 left-3 text-xs px-2.5 py-1', heart: 'top-3 right-3' }
  const cart = useCart()
  const inCart = cart.has(product.id)
  const href = `/shop/${product.id}`
  const photos = product.photos
  const [hovered, setHovered] = useState(false)
  const [slide, setSlide] = useState(0)

  // Hover slideshow: advance every 2 s while the pointer is over the tile.
  useEffect(() => {
    if (!hovered || photos.length < 2) return
    const t = setInterval(() => setSlide(i => (i + 1) % photos.length), SLIDE_MS)
    return () => clearInterval(t)
  }, [hovered, photos.length])
  const isNew = product.in_stock && product.tags.includes('новинка')
  const tile = 'variant_count' in product ? product : null
  const variants = tile?.variant_count ?? 1
  const priceFrom = tile?.price_min ?? product.price
  const priceTo = tile?.price_max ?? product.price

  function addToCart(e: React.MouseEvent<HTMLElement>) {
    flyToCart(e.currentTarget.closest('article')?.querySelector('[data-fly-source]'), photos[slide], emoji)
    cart.add(product)
    toast.success(`«${product.title}» додано в кошик`)
  }

  return (
    <article
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => { setHovered(false); setSlide(0) }}
      className={`group relative flex flex-col bg-white border-r-2 border-b-2 border-shop-divider hover:z-10 hover:shadow-[0_2px_16px_rgba(0,0,0,0.12)] transition-shadow ${S.pad}`}>
      {isNew && (
        <span className={`absolute z-10 rounded-full bg-shop-orange font-bold uppercase text-white ${S.badge}`}>
          Новинка
        </span>
      )}

      <span className={`absolute z-10 ${S.heart}`}>
        <FavoriteButton productId={product.id} title={product.title} small={mini} />
      </span>

      <Link to={href} data-fly-source className={`relative block ${S.img}`}>
        {photos.length ? (
          <div className="w-full h-full overflow-hidden">
            <div className="flex h-full transition-transform duration-500 ease-in-out"
              style={{ transform: `translateX(-${slide * 100}%)` }}>
              {photos.map((src, i) => (
                <img key={src} src={src} alt={i === 0 ? product.title : ''} loading="lazy"
                  className={`w-full h-full shrink-0 object-contain ${product.in_stock ? '' : 'opacity-50'}`} />
              ))}
            </div>
          </div>
        ) : (
          <span className={`absolute inset-0 flex items-center justify-center ${S.emoji} ${product.in_stock ? '' : 'opacity-40 grayscale'}`} aria-hidden="true">
            {emoji}
          </span>
        )}
        {hovered && photos.length > 1 && (
          <span className="absolute bottom-1 left-1/2 -translate-x-1/2 flex gap-1.5" aria-hidden="true">
            {photos.map((src, i) => (
              <span key={src} className={`w-1.5 h-1.5 rounded-full transition-colors ${i === slide ? 'bg-shop-green' : 'bg-shop-divider'}`} />
            ))}
          </span>
        )}
      </Link>

      <Link to={href}
        className={`line-clamp-2 text-shop-text hover:text-shop-red transition-colors ${S.title}`}>
        {product.title}
      </Link>

      <div className={`mt-auto flex items-end justify-between gap-2 ${mini ? 'pt-2' : 'pt-3'}`}>
        <p className="leading-none">
          <span className={`font-bold ${S.price} ${product.in_stock ? 'text-shop-text' : 'text-shop-muted'}`}>
            {priceFrom < priceTo && <span className={`font-normal ${mini ? 'text-xs' : 'text-base'}`}>від </span>}
            {formatUAH(priceFrom)}
          </span>
          <span className={`block mt-1 text-shop-muted ${S.sub}`}>
            {variants > 1 ? `${variants} ${variantsWord(variants)}` : `за ${product.unit}`}
          </span>
        </p>

        {!product.in_stock ? (
          <Link to={href} aria-label={`Повідомити про наявність «${product.title}»`} title="Повідомити, коли з’явиться"
            className={`shrink-0 ${S.btn} flex items-center justify-center border-2 border-shop-line text-shop-muted hover:border-shop-green hover:text-shop-green transition-colors`}>
            <Bell className={S.icon} />
          </Link>
        ) : variants > 1 ? (
          <Link to={href} aria-label={`Обрати варіант «${product.title}»`} title="Обрати варіант"
            className={`shrink-0 ${S.btn} flex items-center justify-center bg-shop-green text-white hover:bg-shop-green-dark active:scale-95 transition-all`}>
            <ShoppingCart className={S.icon} />
          </Link>
        ) : inCart ? (
          <Link to={CART_PATH} aria-label={`«${product.title}» вже в кошику — перейти до кошика`} title="Вже в кошику"
            className={`shrink-0 ${S.btn} flex items-center justify-center border-2 border-shop-green text-shop-green hover:bg-shop-green/5 transition-colors`}>
            <ShoppingCart className={S.icon} />
          </Link>
        ) : (
          <button onClick={addToCart} aria-label={`Додати «${product.title}» в кошик`} title="Купити"
            className={`shrink-0 ${S.btn} flex items-center justify-center bg-shop-green text-white hover:bg-shop-green-dark active:scale-95 transition-all`}>
            <ShoppingCart className={S.icon} />
          </button>
        )}
      </div>

      {!mini && (
        <p className={`mt-2 text-sm ${product.in_stock ? 'text-shop-green' : 'text-shop-muted'}`}>
          {product.in_stock ? 'Є в наявності' : 'Немає в наявності'}
        </p>
      )}
    </article>
  )
}
