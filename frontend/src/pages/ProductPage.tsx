/* /shop/:id — product detail: gallery on the left; buy box + description on the
 * right; «Повідомити, коли з'явиться» when out of stock; related products below. */
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Bell, Check, ShoppingCart } from 'lucide-react'
import { toast } from 'react-hot-toast'
import Seo from '../components/Seo'
import ProductCard from '../components/shop/ProductCard'
import ProductGallery from '../components/shop/ProductGallery'
import TasteProfile from '../components/shop/TasteProfile'
import QtyStepper from '../components/shop/QtyStepper'
import ShopCartButton, { CART_PATH } from '../components/shop/ShopCartButton'
import ShopFavoritesButton from '../components/shop/ShopFavoritesButton'
import FavoriteButton from '../components/shop/FavoriteButton'
import { useAuth } from '../contexts/AuthContext'
import { useCart } from '../contexts/CartContext'
import { apiErrorMessage, getProduct, subscribeBackInStock, type ProductDetail, type ProductVariant } from '../lib/shop'
import { displayTitle, formatUAH } from '../lib/shopTypes'
import { flyToCart } from '../lib/flyToCart'

/** Width of the md QtyStepper: 2×40px buttons + 56px field + 2×4px gaps. */
const STEPPER_W = 144

export default function ProductPage() {
  const { id = '' } = useParams()
  // Keyed so gallery/quantity state resets when navigating between products.
  return <ProductView key={id} id={id} />
}

function ProductView({ id }: { id: string }) {
  const navigate = useNavigate()
  const cart = useCart()
  const [product, setProduct] = useState<ProductDetail | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'notfound' | 'error'>('loading')

  useEffect(() => {
    let cancelled = false
    getProduct(id)
      .then(p => { if (!cancelled) { setProduct(p); setState('ok') } })
      .catch(err => {
        if (cancelled) return
        setState((err as { response?: { status?: number } })?.response?.status === 404 ? 'notfound' : 'error')
      })
    window.scrollTo(0, 0)
    return () => { cancelled = true }
  }, [id])

  if (state === 'loading') {
    return (
      <div className="bg-white min-h-[calc(100vh-97px)]">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 animate-pulse">
          <div className="h-4 bg-gray-100 rounded w-64" />
          <div className="mt-5 h-8 bg-gray-100 rounded w-2/3" />
          <div className="mt-6 grid md:grid-cols-2 gap-10">
            <div className="aspect-square bg-gray-100 rounded" />
            <div className="h-64 bg-gray-100 rounded-lg" />
          </div>
        </div>
      </div>
    )
  }

  if (state !== 'ok' || !product) {
    return (
      <div className="bg-white min-h-[calc(100vh-97px)] px-6 py-24 text-center text-shop-text">
        <h1 className="text-2xl font-bold">
          {state === 'notfound' ? 'Такого товару немає' : 'Не вдалося завантажити товар'}
        </h1>
        <p className="mt-2 text-base text-shop-muted">
          {state === 'notfound' ? 'Можливо, його вже розкупили або прибрали з продажу.' : 'Перевірте інтернет і спробуйте ще раз.'}
        </p>
        <Link to="/shop" className="mt-6 inline-flex h-12 items-center px-6 rounded-lg bg-shop-green text-white hover:bg-shop-green-dark">
          До магазину
        </Link>
      </div>
    )
  }

  const p = product
  const photos = p.photos
  const emoji = p.category?.emoji ?? '🫙'
  const inCart = cart.has(p.id)

  const cartQty = cart.lines.find(l => l.product_id === p.id)?.quantity ?? 0

  function buy() {
    flyToCart(document.querySelector('[data-fly-source="gallery"]'), photos[0], emoji)
    cart.add(p, 1)
    toast.success(`«${displayTitle(p)}» додано в кошик`)
  }

  const crumb = 'text-shop-muted hover:text-shop-red'

  return (
    <div className="bg-white min-h-[calc(100vh-97px)] text-shop-text">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-6">
        <Seo title={p.title} description={p.description.slice(0, 160)} image={photos[0]} path={`/shop/${p.id}`} />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav className="text-sm" aria-label="Навігація">
            <Link to="/shop" className={crumb}>Магазин</Link>
            {p.category && (
              <>
                <span className="mx-2 text-shop-muted">›</span>
                <Link to={`/shop?cat=${encodeURIComponent(p.category.slug)}`} className={crumb}>{p.category.name}</Link>
              </>
            )}
          </nav>
          <div className="flex gap-3">
            <ShopFavoritesButton />
            <ShopCartButton />
          </div>
        </div>

        <h1 className="mt-4 text-2xl md:text-[28px] leading-tight">{displayTitle(p)}</h1>

        <div className="mt-6 grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-8 lg:gap-12">
          <ProductGallery photos={photos} title={p.title} emoji={emoji} dimmed={!p.in_stock} />

          {/* Buy box */}
          <div className="space-y-4">
            {p.variants.length > 1 && (
              <VariantPicker variants={p.variants} currentId={p.id} attribute={p.variant_attribute} />
            )}
            <div className="rounded-lg border border-shop-line p-6">
              <p className={`text-base ${p.in_stock ? 'text-shop-green' : 'text-shop-muted'}`}>
                {p.in_stock ? 'Є в наявності' : 'Немає в наявності'}
              </p>
              <p className="mt-3 leading-none">
                <span className={`text-4xl font-bold ${p.in_stock ? '' : 'text-shop-muted'}`}>{formatUAH(p.price)}</span>
                <span className="ml-2 text-base text-shop-muted">за {p.unit}</span>
              </p>

              {p.in_stock ? (
                // One persistent layout so the change animates: on «Купити» the button's left
                // edge glides right (it gets shorter from the left) while fading to a white/outline
                // «В кошику»; the − 1 + counter slides out from under it into the freed space.
                // «−» at 1 removes the item and plays it in reverse.
                <div className="mt-6 flex gap-3">
                  <div className="relative flex-1 h-12">
                    <div inert={!inCart}
                      className={`absolute left-0 top-0 h-12 flex items-center transition-all duration-500 ease-out motion-reduce:transition-none ${
                        inCart ? 'translate-x-0 opacity-100' : 'translate-x-10 opacity-0'
                      }`}>
                      <QtyStepper value={cartQty || 1} onChange={n => cart.setQuantity(p.id, n)}
                        onRemove={() => { cart.remove(p.id); toast(`«${displayTitle(p)}» прибрано з кошика`) }} />
                    </div>
                    <button onClick={inCart ? () => navigate(CART_PATH) : buy}
                      style={{ left: inCart ? STEPPER_W + 12 : 0 }}
                      className={`absolute top-0 right-0 z-10 h-12 flex items-center justify-center gap-2 rounded-lg border-2 border-shop-green text-lg whitespace-nowrap overflow-hidden transition-[left,background-color,color] duration-500 ease-out motion-reduce:transition-none ${
                        inCart ? 'bg-white text-shop-green hover:bg-[#EEF7F1]' : 'bg-shop-green text-white hover:bg-shop-green-dark'
                      }`}>
                      {inCart ? <Check className="w-6 h-6 shrink-0" /> : <ShoppingCart className="w-6 h-6 shrink-0" />}
                      <span className={inCart ? 'hidden min-[420px]:inline' : ''}>{inCart ? 'В кошику' : 'Купити'}</span>
                    </button>
                  </div>
                  <FavoriteButton productId={p.id} title={displayTitle(p)} variant="box" />
                </div>
              ) : (
                <NotifyForm productId={p.id} />
              )}
            </div>

            {Object.keys(p.taste ?? {}).length > 0 && (
              <section className="pt-2">
                <h2 className="text-xl font-bold mb-3">Смак</h2>
                <TasteProfile taste={p.taste} />
              </section>
            )}

            {p.description && (
              <section className="pt-2">
                <h2 className="text-xl font-bold mb-2">Опис</h2>
                <p className="text-base leading-relaxed whitespace-pre-line">{p.description}</p>
              </section>
            )}
          </div>
        </div>

      </div>

      {p.related.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 md:px-8 pb-10">
          <h2 className="text-xl font-bold mb-4">Вам також може сподобатися</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 border-l-2 border-t-2 border-shop-divider">
            {p.related.map(r => <ProductCard key={r.id} product={r} emoji={emoji} />)}
          </div>
        </section>
      )}
    </div>
  )
}

/** Rozetka-style variant buttons: each opens that variant's own page;
 *  current = green outline, out of stock = dashed + struck through. */
function VariantPicker({ variants, currentId, attribute }: {
  variants: ProductVariant[]; currentId: string; attribute: string
}) {
  const current = variants.find(v => v.id === currentId)
  return (
    <div className="rounded-lg border border-shop-line p-6">
      <p className="text-base text-shop-muted">
        {attribute || 'Варіант'}: <strong className="text-shop-text">{current?.variant_label}</strong>
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        {variants.map(v => {
          const active = v.id === currentId
          const cls = active
            ? 'border-shop-green bg-shop-green/5 text-shop-text'
            : v.in_stock
              ? 'border-shop-line text-shop-text hover:border-shop-green'
              : 'border-dashed border-shop-line text-shop-muted hover:border-shop-muted'
          return (
            <Link key={v.id} to={`/shop/${v.id}`} replace aria-current={active ? 'true' : undefined}
              title={v.in_stock ? undefined : 'Немає в наявності'}
              className={`relative min-w-20 h-12 px-5 flex items-center justify-center rounded-lg border text-base transition-colors ${cls}`}>
              {v.variant_label}
              {!v.in_stock && (
                <span className="absolute left-1/2 top-1/2 w-9 h-px bg-shop-muted -translate-x-1/2 -translate-y-1/2 rotate-[35deg]" aria-hidden="true" />
              )}
            </Link>
          )
        })}
      </div>
    </div>
  )
}

function NotifyForm({ productId }: { productId: string }) {
  const { user } = useAuth()
  const [email, setEmail] = useState(user?.email ?? '')
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState(false)

  if (done) {
    return (
      <p className="mt-5 rounded-lg bg-shop-green/10 p-4 text-base text-shop-green">
        ✓ Готово! Напишемо на {email}, щойно товар з’явиться.
      </p>
    )
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSending(true)
    try {
      await subscribeBackInStock(productId, email.trim())
      setDone(true)
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Не вдалося підписатися'))
    } finally {
      setSending(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-5">
      <p className="text-base text-shop-muted mb-3">Залиште email — повідомимо, щойно товар знову буде в наявності.</p>
      <div className="flex flex-col sm:flex-row gap-2">
        <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="ваш@email.com"
          aria-label="Email" className="flex-1 h-12 rounded-lg border border-shop-line px-4 text-base outline-none focus:border-shop-green" />
        <button type="submit" disabled={sending}
          className="h-12 px-6 flex items-center justify-center gap-2 rounded-lg bg-shop-green text-base text-white hover:bg-shop-green-dark disabled:opacity-60">
          <Bell className="w-5 h-5" /> {sending ? 'Зачекайте…' : 'Повідомити мене'}
        </button>
      </div>
    </form>
  )
}
