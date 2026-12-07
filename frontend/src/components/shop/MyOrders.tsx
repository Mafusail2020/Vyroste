/* Cabinet «Мої замовлення» — the logged-in buyer's paid shop orders. */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ShoppingCart } from 'lucide-react'
import { getMyOrders } from '../../lib/shop'
import { DELIVERY_LABEL, ORDER_STATUS_LABEL, formatUAH, type OrderStatus, type ShopOrder } from '../../lib/shopTypes'

const STATUS_STYLE: Record<OrderStatus, string> = {
  pending:   'bg-amber-100 text-amber-800',
  shipping:  'bg-sky-100 text-sky-800',
  done:      'bg-shop-green/10 text-shop-green',
  cancelled: 'bg-gray-100 text-shop-muted',
}

export default function MyOrders() {
  const [orders, setOrders] = useState<ShopOrder[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    getMyOrders().then(setOrders).catch(() => setError(true))
  }, [])

  if (error) return <p className="py-12 text-center text-shop-muted">Не вдалося завантажити замовлення.</p>
  if (!orders) return <div className="h-32 rounded-lg bg-white border border-shop-line animate-pulse" />

  if (orders.length === 0) {
    return (
      <div className="text-center py-16 text-shop-muted">
        <ShoppingCart className="mx-auto w-10 h-10 mb-3 text-shop-line" aria-hidden="true" />
        <p className="text-shop-muted">Ви ще нічого не замовляли</p>
        <Link to="/shop" className="mt-4 inline-flex h-12 items-center px-6 rounded-lg bg-shop-green text-white hover:bg-shop-green-dark">
          До магазину
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {orders.map(o => (
        <article key={o.id} className="bg-white rounded-lg border border-shop-line p-5">
          <header className="flex flex-wrap items-center gap-3">
            <h3 className="text-lg font-bold text-shop-text">Замовлення №{o.number}</h3>
            <span className={`rounded-full px-3 py-1 text-sm font-bold ${STATUS_STYLE[o.status]}`}>
              {ORDER_STATUS_LABEL[o.status]}
            </span>
            <span className="ml-auto text-sm text-shop-muted">{new Date(o.created_at).toLocaleDateString('uk-UA')}</span>
          </header>
          <ul className="mt-3 space-y-1 text-base text-shop-text">
            {o.items.map(it => (
              <li key={it.id} className="flex justify-between gap-4">
                <span>
                  {it.product_id
                    ? <Link to={`/shop/${it.product_id}`} className="hover:text-shop-red">{it.title}</Link>
                    : it.title}
                  <span className="text-shop-muted"> × {it.quantity}</span>
                </span>
                <span className="whitespace-nowrap">{formatUAH(it.price * it.quantity)}</span>
              </li>
            ))}
          </ul>
          <footer className="mt-3 pt-3 border-t border-shop-line flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-shop-muted">
            <span>{DELIVERY_LABEL[o.delivery_method]} · {o.city}{o.branch ? `, ${o.branch}` : ''}</span>
            {o.ttn && <span>ТТН: <strong className="text-shop-text tracking-wide">{o.ttn}</strong></span>}
            <span className="ml-auto text-lg font-bold text-shop-text">{formatUAH(o.total)}</span>
          </footer>
        </article>
      ))}
    </div>
  )
}
