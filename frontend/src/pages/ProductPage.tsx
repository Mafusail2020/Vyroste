/* /shop/:id — product detail: gallery, price, quantity, «У кошик» / «Купити зараз»,
 * delivery info, description, «Повідомити, коли з'явиться», related products. */
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Bell, Check, CreditCard, ShoppingBasket, Truck } from 'lucide-react'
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
      <div className="max-w-6xl mx-auto px-4 md:px-6 py-10 grid md:grid-cols-2 gap-10 animate-pulse">
        <div className="aspect-square rounded-3xl bg-[#F1E7D2]" />
        <div className="space-y-4">
          <div className="h-10 bg-gray-200 rounded w-3/4" />
          <div className="h-12 bg-gray-200 rounded w-1/3" />
          <div className="h-14 bg-gray-200 rounded-xl" />
        </div>
      </div>
    )
  }

  if (state !== 'ok' || !product) {
    return (
      <div className="max-w-xl mx-auto px-6 py-24 text-center">
        <div className="text-6xl">{state === 'notfound' ? '🫙' : '😕'}</div>
        <h1 className="mt-4 text-2xl font-black text-gray-900">
          {state === 'notfound' ? 'Такого товару немає' : 'Не вдалося завантажити товар'}
        </h1>
        <p className="mt-2 text-base text-gray-600">
          {state === 'notfound' ? 'Можливо, його вже розкупили або прибрали з продажу.' : 'Перевірте інтернет і спробуйте ще раз.'}
        </p>
        <Link to="/shop" className="mt-6 inline-flex h-12 items-center px-6 rounded-xl bg-forest text-white font-bold">
          До магазину
        </Link>
      </div>
    )
  }

  const p = product
  const photos = p.photos
  const emoji = p.category?.emoji ?? '🫙'
  const inCart = cart.has(p.id)

  function addToCart() {
    cart.add(p, qty)
    toast.success(`«${p.title}» × ${qty} у кошику`, { icon: '🧺' })
  }

  function buyNow() {
    cart.add(p, qty)
    navigate(CART_PATH)
  }

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-6 py-8">
      <Seo title={p.title} description={p.description.slice(0, 160)} image={photos[0]} path={`/shop/${p.id}`} />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <nav className="text-sm text-gray-500" aria-label="Навігація">
        <Link to="/" className="hover:text-forest">Головна</Link>
        <span className="mx-2">›</span>
        <Link to="/shop" className="hover:text-forest">Магазин</Link>
        {p.category && (
          <>
            <span className="mx-2">›</span>
            <Link to={`/shop?cat=${encodeURIComponent(p.category.slug)}`} className="hover:text-forest">{p.category.name}</Link>
          </>
        )}
      </nav>
      <ShopCartButton />
      </div>

      <div className="grid md:grid-cols-2 gap-8 lg:gap-12">
        {/* Gallery */}
        <div>
          <div className="relative aspect-square rounded-3xl overflow-hidden bg-gradient-to-b from-[#FBF7EE] to-[#F1E7D2] border border-[#E6DCC6]">
            {photos.length ? (
              <img src={photos[photoIdx]} alt={p.title} className={`w-full h-full object-cover ${p.in_stock ? '' : 'grayscale opacity-75'}`} />
            ) : (
              <span className="absolute inset-0 flex items-center justify-center text-[9rem]" aria-hidden="true">{emoji}</span>
            )}
          </div>
          {photos.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {photos.map((src, i) => (
                <button key={src} onClick={() => setPhotoIdx(i)} aria-label={`Фото ${i + 1}`}
                  className={`shrink-0 w-20 h-20 rounded-xl overflow-hidden border-2 ${i === photoIdx ? 'border-forest' : 'border-transparent opacity-70 hover:opacity-100'}`}>
                  <img src={src} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Buy box */}
        <div>
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 leading-tight">{p.title}</h1>
          {p.tags.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {p.tags.map(t => (
                <Link key={t} to={`/shop?tags=${encodeURIComponent(t)}`}
                  className="rounded-full bg-[#F3E6C8] border border-[#E0CC9E] px-3 py-1 text-sm font-semibold text-[#6B4A1E] hover:border-forest">
                  {t}
                </Link>
              ))}
            </div>
          )}

          <div className="mt-6 rounded-2xl bg-white border border-gray-200 p-5">
            <p>
              <span className="text-4xl font-black text-forest">{formatUAH(p.price)}</span>
              <span className="text-lg text-gray-500"> / {p.unit}</span>
            </p>
            <p className={`mt-1 text-base font-bold ${p.in_stock ? 'text-forest' : 'text-gray-500'}`}>
              {p.in_stock ? '✓ Є в наявності' : 'Немає в наявності'}
            </p>

            {p.in_stock ? (
              <>
                <div className="mt-5 flex items-center gap-4">
                  <span className="text-base text-gray-700">Кількість:</span>
                  <QtyStepper value={qty} onChange={setQty} size="lg" />
                </div>
                <div className="mt-5 grid sm:grid-cols-2 gap-3">
                  <button onClick={addToCart}
                    className="h-14 flex items-center justify-center gap-2 rounded-xl border-2 border-forest bg-white text-lg font-bold text-forest hover:bg-forest/5">
                    {inCart ? <Check className="w-5 h-5" /> : <ShoppingBasket className="w-5 h-5" />}
                    {inCart ? 'Додати ще' : 'У кошик'}
                  </button>
                  <button onClick={buyNow}
                    className="h-14 rounded-xl bg-forest text-lg font-bold text-white hover:bg-forest-dark">
                    Купити зараз
                  </button>
                </div>
                {inCart && (
                  <Link to={CART_PATH} className="mt-3 block text-center text-base font-semibold text-forest underline">
                    Перейти до кошика →
                  </Link>
                )}
              </>
            ) : (
              <NotifyForm productId={p.id} />
            )}
          </div>

          <ul className="mt-4 rounded-2xl bg-white border border-gray-200 p-5 space-y-3 text-base text-gray-700">
            <li className="flex gap-3">
              <Truck className="w-6 h-6 text-forest shrink-0" />
              <span><strong>Доставка:</strong> Нова Пошта або Укрпошта по всій Україні. Вартість — за тарифами перевізника, сплачується при отриманні.</span>
            </li>
            <li className="flex gap-3">
              <CreditCard className="w-6 h-6 text-forest shrink-0" />
              <span><strong>Оплата:</strong> карткою онлайн (Visa, Mastercard, Apple Pay, Google Pay).</span>
            </li>
          </ul>
        </div>
      </div>

      {p.description && (
        <section className="mt-12 max-w-3xl">
          <h2 className="text-2xl font-black text-gray-900 mb-3">Опис</h2>
          <p className="text-[17px] leading-relaxed text-gray-700 whitespace-pre-line">{p.description}</p>
        </section>
      )}

      {p.related.length > 0 && (
        <section className="mt-14">
          <h2 className="text-2xl font-black text-gray-900 mb-5">Вам також може сподобатися</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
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
      <p className="mt-5 rounded-xl bg-card-green/50 p-4 text-base font-semibold text-forest-dark">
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
      <p className="text-base text-gray-700 mb-3">Залиште email — повідомимо, щойно товар знову буде в наявності.</p>
      <div className="flex flex-col sm:flex-row gap-2">
        <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="ваш@email.com"
          aria-label="Email" className="flex-1 h-14 rounded-xl border-2 border-gray-200 px-4 text-base outline-none focus:border-forest" />
        <button type="submit" disabled={sending}
          className="h-14 px-6 flex items-center justify-center gap-2 rounded-xl bg-forest text-base font-bold text-white hover:bg-forest-dark disabled:opacity-60">
          <Bell className="w-5 h-5" /> {sending ? 'Зачекайте…' : 'Повідомити мене'}
        </button>
      </div>
    </form>
  )
}
