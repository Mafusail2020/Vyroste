/* Rozetka-style catalog tile: flat, separated from neighbours by 1px grid
 * lines (the parent grid draws them), photo on white, left-aligned title,
 * bold price with a square cart button on the same row, availability line. */
import { Link } from 'react-router-dom'
import { Bell, ShoppingCart } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { useCart } from '../../contexts/CartContext'
import { CART_PATH } from './ShopCartButton'
import { formatUAH, type ShopProduct } from '../../lib/shopTypes'

interface Props {
  product: ShopProduct
  /** Category emoji shown when the product has no photo. */
  emoji?: string
  compact?: boolean
}

export default function ProductCard({ product, emoji = '🫙', compact = false }: Props) {
  const cart = useCart()
  const inCart = cart.has(product.id)
  const href = `/shop/${product.id}`
  const photo = product.photos[0]
  const isNew = product.in_stock && product.tags.includes('новинка')

  function addToCart() {
    cart.add(product)
    toast.success(`«${product.title}» додано в кошик`)
  }

  return (
    <article className={`group relative flex flex-col bg-white border-r-2 border-b-2 border-shop-divider hover:z-10 hover:shadow-[0_2px_16px_rgba(0,0,0,0.12)] transition-shadow ${compact ? 'p-3' : 'p-4'}`}>
      {isNew && (
        <span className="absolute top-3 left-3 z-10 rounded-full bg-shop-orange px-2.5 py-1 text-xs font-bold uppercase text-white">
          Новинка
        </span>
      )}

      <Link to={href} className={`relative block ${compact ? 'h-36' : 'h-52'} mb-3`}>
        {photo ? (
          <img src={photo} alt={product.title} loading="lazy"
            className={`w-full h-full object-contain ${product.in_stock ? '' : 'opacity-50'}`} />
        ) : (
          <span className={`absolute inset-0 flex items-center justify-center ${compact ? 'text-6xl' : 'text-8xl'} ${product.in_stock ? '' : 'opacity-40 grayscale'}`} aria-hidden="true">
            {emoji}
          </span>
        )}
      </Link>

      <Link to={href}
        className={`line-clamp-2 text-shop-text hover:text-shop-red transition-colors ${compact ? 'text-sm min-h-10' : 'text-base min-h-12'}`}>
        {product.title}
      </Link>

      <div className="mt-auto pt-3 flex items-end justify-between gap-2">
        <p className="leading-none">
          <span className={`font-bold ${compact ? 'text-xl' : 'text-2xl'} ${product.in_stock ? 'text-shop-text' : 'text-shop-muted'}`}>
            {formatUAH(product.price)}
          </span>
          <span className="block mt-1 text-xs text-shop-muted">за {product.unit}</span>
        </p>

        {!product.in_stock ? (
          <Link to={href} aria-label={`Повідомити про наявність «${product.title}»`} title="Повідомити, коли з’явиться"
            className="shrink-0 w-12 h-12 flex items-center justify-center rounded-lg border-2 border-shop-line text-shop-muted hover:border-shop-green hover:text-shop-green transition-colors">
            <Bell className="w-6 h-6" />
          </Link>
        ) : inCart ? (
          <Link to={CART_PATH} aria-label={`«${product.title}» вже в кошику — перейти до кошика`} title="Вже в кошику"
            className="shrink-0 w-12 h-12 flex items-center justify-center rounded-lg border-2 border-shop-green text-shop-green hover:bg-shop-green/5 transition-colors">
            <ShoppingCart className="w-6 h-6" />
          </Link>
        ) : (
          <button onClick={addToCart} aria-label={`Додати «${product.title}» в кошик`} title="Купити"
            className="shrink-0 w-12 h-12 flex items-center justify-center rounded-lg bg-shop-green text-white hover:bg-shop-green-dark active:scale-95 transition-all">
            <ShoppingCart className="w-6 h-6" />
          </button>
        )}
      </div>

      <p className={`mt-2 text-sm ${product.in_stock ? 'text-shop-green' : 'text-shop-muted'}`}>
        {product.in_stock ? 'Є в наявності' : 'Немає в наявності'}
      </p>
    </article>
  )
}
