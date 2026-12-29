/* /shop/order/success?order=<id> — WayForPay returnUrl. The webhook may land a
 * moment after the redirect, so poll the order status briefly. The cart is
 * cleared only once the order is confirmed paid. */
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Clock, Loader2, SearchX } from 'lucide-react'
import Seo from '../components/Seo'
import { useAuth } from '../contexts/AuthContext'
import { useCart } from '../contexts/CartContext'
import { CART_PATH } from '../components/shop/ShopCartButton'
import { getOrderStatus, type OrderStatusInfo } from '../lib/shop'
import { formatUAH } from '../lib/shopTypes'

const POLL_MS = 2500
const MAX_POLLS = 8

export default function ShopOrderSuccessPage() {
  const [sp] = useSearchParams()
  const orderId = sp.get('order') ?? ''
  const { user } = useAuth()
  const { clear } = useCart()
  const [info, setInfo] = useState<OrderStatusInfo | null>(null)
  const [phase, setPhase] = useState<'checking' | 'paid' | 'unpaid' | 'missing'>(orderId ? 'checking' : 'missing')

  useEffect(() => {
    if (!orderId) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let polls = 0

    const tick = async () => {
      polls += 1
      try {
        const s = await getOrderStatus(orderId)
        if (cancelled) return
        setInfo(s)
        if (s.payment_status === 'paid') { setPhase('paid'); return }
      } catch {
        if (cancelled) return
        if (polls === 1) { setPhase('missing'); return }
      }
      if (polls >= MAX_POLLS) setPhase('unpaid')
      else timer = setTimeout(tick, POLL_MS)
    }
    tick()
    return () => { cancelled = true; clearTimeout(timer) }
  }, [orderId])

  useEffect(() => { if (phase === 'paid') clear() }, [phase])   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="bg-white min-h-[calc(100vh-97px)] px-6 py-20 text-center text-shop-text *:max-w-xl *:mx-auto">
      <Seo title="Замовлення" path="/shop/order/success" noindex />

      {phase === 'checking' && (
        <>
          <Loader2 className="mx-auto w-14 h-14 text-shop-green animate-spin" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-bold text-shop-text">Перевіряємо оплату…</h1>
          <p className="mt-2 text-base text-shop-muted">Це займе кілька секунд. Не закривайте сторінку.</p>
        </>
      )}

      {phase === 'paid' && info && (
        <>
          <CheckCircle2 className="mx-auto w-16 h-16 text-shop-green" aria-hidden="true" />
          <h1 className="mt-4 text-3xl font-bold text-shop-green">Дякуємо за покупку!</h1>
          <p className="mt-3 text-lg text-shop-text">
            Замовлення <strong>№{info.number}</strong> на суму <strong>{formatUAH(info.total)}</strong> оплачено.
          </p>
          <p className="mt-2 text-base text-shop-muted">
            Ми надіслали підтвердження на email. Коли відправимо посилку — напишемо номер ТТН.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
            {user && (
              <Link to="/cabinet?tab=orders" className="h-14 inline-flex items-center justify-center px-6 rounded-lg border border-shop-green text-base font-bold text-shop-green">
                Мої замовлення
              </Link>
            )}
            <Link to="/shop" className="h-14 inline-flex items-center justify-center px-6 rounded-lg bg-shop-green text-base font-bold text-white">
              Повернутися до магазину
            </Link>
          </div>
        </>
      )}

      {phase === 'unpaid' && (
        <>
          <Clock className="mx-auto w-16 h-16 text-shop-orange" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-bold text-shop-text">Оплату ще не підтверджено</h1>
          <p className="mt-2 text-base text-shop-muted">
            Якщо гроші вже списано — не хвилюйтеся, підтвердження прийде на email протягом кількох хвилин.
            Якщо оплата не пройшла — товари залишилися у кошику, можна спробувати ще раз.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
            <Link to={CART_PATH} className="h-14 inline-flex items-center justify-center px-6 rounded-lg bg-shop-green text-base font-bold text-white">
              Повернутися до кошика
            </Link>
            <Link to="/contact" className="h-14 inline-flex items-center justify-center px-6 rounded-lg border border-shop-line text-base font-bold text-shop-text">
              Написати нам
            </Link>
          </div>
        </>
      )}

      {phase === 'missing' && (
        <>
          <SearchX className="mx-auto w-16 h-16 text-shop-muted" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-bold text-shop-text">Замовлення не знайдено</h1>
          <Link to="/shop" className="mt-6 inline-flex h-14 items-center px-6 rounded-lg bg-shop-green text-base font-bold text-white">
            До магазину
          </Link>
        </>
      )}
    </div>
  )
}
