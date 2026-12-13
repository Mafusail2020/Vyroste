/* Catalog card. Default: francis-miot.com style — large square photo on a cream
 * backdrop, centred name, then price with the cart button beside it; cards are
 * separated by white space (the parent grid sets the gaps). `mini`: the small
 * flat Rozetka-style tile used in the «Вітрина» rows (the row draws the lines).
 * On hover the photo slides to the product's other photos every 2 s. */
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
  /** Much smaller card for the «Вітрина» rows. */
  mini?: boolean
}

const SLIDE_MS = 2000

export default function ProductCard({ product, emoji = '🫙', mini = false }: Props) {
  const cart = useCart()
  const inCart = cart.has(product.id)
  const href = `/shop/${product.id}`
  const photos = product.photos
  const [hovered, setHovered] = useState(false)
  const [slide, setSlide] = useState(0)

  // Hover slideshow: advance every 2 s while the pointer is over the card.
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

  const hover = {
    onMouseEnter: () => setHovered(true),
    onMouseLeave: () => { setHovered(false); setSlide(0) },
  }

  const photo = (fit: 'cover' | 'contain', emojiSize: string) => (
    <>
      {photos.length ? (
        <div className="w-full h-full overflow-hidden">
          <div className="flex h-full transition-transform duration-500 ease-in-out"
            style={{ transform: `translateX(-${slide * 100}%)` }}>
            {photos.map((src, i) => (
              <img key={src} src={src} alt={i === 0 ? product.title : ''} loading="lazy"
                className={`w-full h-full shrink-0 ${fit === 'cover' ? 'object-cover' : 'object-contain'} ${product.in_stock ? '' : 'opacity-50'}`} />
            ))}
          </div>
        </div>
      ) : (
        <span className={`absolute inset-0 flex items-center justify-center ${emojiSize} ${product.in_stock ? '' : 'opacity-40 grayscale'}`} aria-hidden="true">
          {emoji}
        </span>
      )}
      {hovered && photos.length > 1 && (
        <span className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5" aria-hidden="true">
          {photos.map((src, i) => (
            <span key={src} className={`w-1.5 h-1.5 rounded-full transition-colors ${i === slide ? 'bg-shop-green' : 'bg-white/80'}`} />
          ))}
        </span>
      )}
    </>
  )

  const action = (btn: string, icon: string) =>
    !product.in_stock ? (
      <Link to={href} aria-label={`Повідомити про наявність «${product.title}»`} title="Повідомити, коли з’явиться"
        className={`shrink-0 ${btn} flex items-center justify-center border-2 border-shop-line text-shop-muted hover:border-shop-green hover:text-shop-green transition-colors`}>
        <Bell className={icon} />
      </Link>
    ) : variants > 1 ? (
      <Link to={href} aria-label={`Обрати варіант «${product.title}»`} title="Обрати варіант"
        className={`shrink-0 ${btn} flex items-center justify-center bg-shop-green text-white hover:bg-shop-green-dark active:scale-95 transition-all`}>
        <ShoppingCart className={icon} />
      </Link>
    ) : inCart ? (
      <Link to={CART_PATH} aria-label={`«${product.title}» вже в кошику — перейти до кошика`} title="Вже в кошику"
        className={`shrink-0 ${btn} flex items-center justify-center border-2 border-shop-green text-shop-green hover:bg-shop-green/5 transition-colors`}>
        <ShoppingCart className={icon} />
      </Link>
    ) : (
      <button onClick={addToCart} aria-label={`Додати «${product.title}» в кошик`} title="Купити"
        className={`shrink-0 ${btn} flex items-center justify-center bg-shop-green text-white hover:bg-shop-green-dark active:scale-95 transition-all`}>
        <ShoppingCart className={icon} />
      </button>
    )

  const price = (size: string, fromSize: string) => (
    <span className={`font-bold leading-none ${size} ${product.in_stock ? 'text-shop-text' : 'text-shop-muted'}`}>
      {priceFrom < priceTo && <span className={`font-normal ${fromSize}`}>від </span>}
      {formatUAH(priceFrom)}
    </span>
  )

  if (mini) {
    return (
      <article {...hover}
        className="group relative flex flex-col bg-white border-r-2 border-b-2 border-shop-divider hover:z-10 hover:shadow-[0_2px_16px_rgba(0,0,0,0.12)] transition-shadow p-2.5">
        {isNew && (
          <span className="absolute z-10 top-2 left-2 rounded-full bg-shop-orange font-bold uppercase text-white text-[10px] px-2 py-0.5">Новинка</span>
        )}
        <span className="absolute z-10 top-2 right-2">
          <FavoriteButton productId={product.id} title={product.title} small />
        </span>
        <Link to={href} data-fly-source className="relative block h-28 mb-2">{photo('contain', 'text-5xl')}</Link>
        <Link to={href} className="line-clamp-2 text-shop-text hover:text-shop-red transition-colors text-[13px] leading-snug min-h-[2.2rem]">
          {product.title}
        </Link>
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <p className="leading-none">{price('text-base', 'text-xs')}</p>
          {action('w-9 h-9 rounded-md', 'w-5 h-5')}
        </div>
      </article>
    )
  }

  return (
    <article {...hover} className="group relative flex flex-col text-center">
      <div className="relative">
        {isNew && (
          <span className="absolute z-10 top-3 left-3 rounded-full bg-shop-orange font-bold uppercase text-white text-xs px-2.5 py-1">Новинка</span>
        )}
        <span className="absolute z-10 top-3 right-3">
          <FavoriteButton productId={product.id} title={product.title} />
        </span>
        <Link to={href} data-fly-source tabIndex={-1} aria-hidden="true"
          className="relative block aspect-square bg-shop-cream overflow-hidden">
          {photo('cover', 'text-8xl')}
        </Link>
      </div>

      <Link to={href}
        className="mt-4 line-clamp-2 min-h-[3.25rem] text-base md:text-lg leading-snug text-shop-text hover:text-shop-red transition-colors">
        {product.title}
      </Link>
      {!product.in_stock && <p className="mt-1 text-sm text-shop-muted">Немає в наявності</p>}

      <div className="mt-auto pt-3 flex items-center justify-center gap-4">
        {price('text-2xl', 'text-base')}
        {action('w-12 h-12 rounded-lg', 'w-6 h-6')}
      </div>
    </article>
  )
}
