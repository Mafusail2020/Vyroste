/* Shop grid card styled like a hand-written jar label: the kraft-paper label
 * overlaps the bottom of the photo, with a stitched (dashed) inner border. */
import { Link } from 'react-router-dom'
import { ShoppingBasket, Check, Bell } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { useCart } from '../../contexts/CartContext'
import { CART_PATH } from './ShopCartButton'
import { formatUAH, type ShopProduct } from '../../lib/shopTypes'

interface Props {
  product: ShopProduct
  /** Category emoji shown when the product has no photo. */
  emoji?: string
}

export default function ProductCard({ product, emoji = '🫙' }: Props) {
  const cart = useCart()
  const inCart = cart.has(product.id)
  const href = `/shop/${product.id}`
  const photo = product.photos[0]

  function addToCart() {
    cart.add(product)
    toast.success(`«${product.title}» у кошику`, { icon: '🧺' })
  }

  return (
    <article className="group flex flex-col rounded-2xl bg-white border border-[#E6DCC6] shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 overflow-hidden">
      <Link to={href} className="relative block aspect-square bg-gradient-to-b from-[#FBF7EE] to-[#F1E7D2]">
        {photo ? (
          <img src={photo} alt={product.title} loading="lazy"
            className={`w-full h-full object-cover ${product.in_stock ? '' : 'grayscale opacity-70'}`} />
        ) : (
          <span className={`absolute inset-0 flex items-center justify-center text-7xl ${product.in_stock ? '' : 'grayscale opacity-60'}`} aria-hidden="true">
            {emoji}
          </span>
        )}
        {!product.in_stock && (
          <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-gray-800/85 text-white text-xs font-bold">
            Немає в наявності
          </span>
        )}
        {product.in_stock && product.tags.includes('новинка') && (
          <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-[#C0392B] text-white text-xs font-bold -rotate-3 shadow">
            Новинка
          </span>
        )}
      </Link>

      {/* The jar label */}
      <div className="relative -mt-7 mx-3 rounded-xl bg-[#F3E6C8] p-1 shadow-[0_2px_0_#D9C59B]">
        <div className="rounded-lg border-2 border-dashed border-[#C9A96E] px-3 py-2.5 text-center">
          <Link to={href} className="block font-bold text-[17px] leading-snug text-[#4A3216] hover:text-forest line-clamp-2 min-h-[2.75rem]">
            {product.title}
          </Link>
        </div>
      </div>

      <div className="flex flex-col flex-1 px-4 pt-3 pb-4">
        <p className="mt-auto text-center">
          <span className="text-2xl font-black text-forest">{formatUAH(product.price)}</span>
          <span className="text-sm text-gray-500"> / {product.unit}</span>
        </p>

        {!product.in_stock ? (
          <Link to={href}
            className="mt-3 flex items-center justify-center gap-2 rounded-xl border-2 border-gray-300 py-3 text-base font-bold text-gray-600 hover:border-forest hover:text-forest transition-colors">
            <Bell className="w-5 h-5" /> Повідомити
          </Link>
        ) : inCart ? (
          <Link to={CART_PATH}
            className="mt-3 flex items-center justify-center gap-2 rounded-xl border-2 border-forest py-3 text-base font-bold text-forest hover:bg-forest/5 transition-colors">
            <Check className="w-5 h-5" /> У кошику
          </Link>
        ) : (
          <button onClick={addToCart}
            className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-forest py-3 text-base font-bold text-white hover:bg-forest-dark active:scale-[0.98] transition-all">
            <ShoppingBasket className="w-5 h-5" /> У кошик
          </button>
        )}
      </div>
    </article>
  )
}
