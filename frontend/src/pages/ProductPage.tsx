/* /shop/:id — product detail: gallery, price, quantity, «У кошик» / «Купити зараз»,
 * delivery info, description, «Повідомити, коли з'явиться», related products. */
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Bell, CreditCard, ShoppingCart, Truck } from 'lucide-react'
import { toast } from 'react-hot-toast'
import Seo from '../components/Seo'
import ProductCard from '../components/shop/ProductCard'
import QtyStepper from '../components/shop/QtyStepper'
import ShopCartButton, { CART_PATH } from '../components/shop/ShopCartButton'
import { useAuth } from '../contexts/AuthContext'
import { useCart } from '../contexts/CartContext'
import { apiErrorMessage, getProduct, subscribeBackInStock, type ProductDetail } from '../lib/shop'
import { formatUAH } from '../lib/shopTypes'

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
  const [photoIdx, setPhotoIdx] = useState(0)
  const [qty, setQty] = useState(1)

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

  function buy() {
    if (inCart) { navigate(CART_PATH); return }
    cart.add(p, qty)
    toast.success(`«${p.title}» додано в кошик`)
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
          <ShopCartButton />
        </div>

        <h1 className="mt-4 text-2xl md:text-[28px] leading-tight">{p.title}</h1>

        <div className="mt-6 grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-8 lg:gap-12">
          {/* Gallery: vertical thumbnails on the left, like Rozetka */}
          <div className="flex gap-3">
            {photos.length > 1 && (
              <div className="hidden sm:flex flex-col gap-2">
                {photos.map((src, i) => (
                  <button key={src} onClick={() => setPhotoIdx(i)} aria-label={`Фото ${i + 1}`}
                    className={`w-16 h-16 rounded border p-1 ${i === photoIdx ? 'border-shop-green' : 'border-shop-line hover:border-shop-muted'}`}>
                    <img src={src} alt="" className="w-full h-full object-contain" />
                  </button>
                ))}
              </div>
            )}
            <div className="relative flex-1 aspect-square">
              {photos.length ? (
                <img src={photos[photoIdx]} alt={p.title} className={`w-full h-full object-contain ${p.in_stock ? '' : 'opacity-50'}`} />
              ) : (
                <span className={`absolute inset-0 flex items-center justify-center text-[10rem] ${p.in_stock ? '' : 'opacity-40 grayscale'}`} aria-hidden="true">{emoji}</span>
              )}
            </div>
          </div>
          {photos.length > 1 && (
            <div className="sm:hidden -mt-4 flex gap-2 overflow-x-auto">
              {photos.map((src, i) => (
                <button key={src} onClick={() => setPhotoIdx(i)} aria-label={`Фото ${i + 1}`}
                  className={`shrink-0 w-16 h-16 rounded border p-1 ${i === photoIdx ? 'border-shop-green' : 'border-shop-line'}`}>
                  <img src={src} alt="" className="w-full h-full object-contain" />
                </button>
              ))}
            </div>
          )}

          {/* Buy box */}
          <div className="space-y-4">
            <div className="rounded-lg border border-shop-line p-6">
              <p className={`text-base ${p.in_stock ? 'text-shop-green' : 'text-shop-muted'}`}>
                {p.in_stock ? 'Є в наявності' : 'Немає в наявності'}
              </p>
              <p className="mt-3 leading-none">
                <span className={`text-4xl font-bold ${p.in_stock ? '' : 'text-shop-muted'}`}>{formatUAH(p.price)}</span>
                <span className="ml-2 text-base text-shop-muted">за {p.unit}</span>
              </p>

              {p.in_stock ? (
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <QtyStepper value={qty} onChange={setQty} />
                  <button onClick={buy}
                    className={`flex-1 min-w-48 h-12 flex items-center justify-center gap-2 rounded-lg text-lg transition-colors ${
                      inCart ? 'border-2 border-shop-green text-shop-green hover:bg-shop-green/5' : 'bg-shop-green text-white hover:bg-shop-green-dark'
                    }`}>
                    <ShoppingCart className="w-6 h-6" />
                    {inCart ? 'В кошику' : 'Купити'}
                  </button>
                </div>
              ) : (
                <NotifyForm productId={p.id} />
              )}
            </div>

            <div className="rounded-lg border border-shop-line divide-y divide-shop-line">
              <div className="flex gap-4 p-5">
                <Truck className="w-6 h-6 text-shop-muted shrink-0" />
                <div>
                  <p className="font-bold">Доставка</p>
                  <p className="mt-1 text-base text-shop-muted">Нова Пошта або Укрпошта по всій Україні. Вартість — за тарифами перевізника, сплачується при отриманні.</p>
                </div>
              </div>
              <div className="flex gap-4 p-5">
                <CreditCard className="w-6 h-6 text-shop-muted shrink-0" />
                <div>
                  <p className="font-bold">Оплата</p>
                  <p className="mt-1 text-base text-shop-muted">Карткою онлайн: Visa, Mastercard, Apple Pay, Google Pay.</p>
                </div>
              </div>
            </div>

            {p.tags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {p.tags.map(t => (
                  <Link key={t} to={`/shop?tags=${encodeURIComponent(t)}`}
                    className="rounded-full border border-shop-line px-3 py-1 text-sm hover:border-shop-green">
                    {t}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        {p.description && (
          <section className="mt-12 pt-8 border-t border-shop-line max-w-4xl">
            <h2 className="text-xl font-bold mb-3">Опис</h2>
            <p className="text-base leading-relaxed whitespace-pre-line">{p.description}</p>
          </section>
        )}
      </div>

      {p.related.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 md:px-8 pb-10">
          <h2 className="text-xl font-bold mb-4">Вам також може сподобатися</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 border-l border-t border-shop-line">
            {p.related.map(r => <ProductCard key={r.id} product={r} emoji={emoji} />)}
          </div>
        </section>
      )}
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
