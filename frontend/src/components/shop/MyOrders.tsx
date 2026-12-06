/* Cabinet «Мої замовлення» — the logged-in buyer's paid shop orders. */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getMyOrders } from '../../lib/shop'
import { DELIVERY_LABEL, ORDER_STATUS_LABEL, formatUAH, type OrderStatus, type ShopOrder } from '../../lib/shopTypes'

const STATUS_STYLE: Record<OrderStatus, string> = {
  pending:   'bg-amber-100 text-amber-800',
  shipping:  'bg-sky-100 text-sky-800',
  done:      'bg-card-green text-forest-dark',
  cancelled: 'bg-gray-100 text-gray-500',
}

export default function MyOrders() {
  const [orders, setOrders] = useState<ShopOrder[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    getMyOrders().then(setOrders).catch(() => setError(true))
  }, [])

  if (error) return <p className="py-12 text-center text-gray-500">Не вдалося завантажити замовлення.</p>
  if (!orders) return <div className="h-32 rounded-2xl bg-white border border-gray-100 animate-pulse" />

  if (orders.length === 0) {
    return (
      <div className="text-center py-16 text-gray-400">
        <div className="text-4xl mb-3">🧺</div>
        <p className="font-semibold text-gray-500">Ви ще нічого не замовляли</p>
        <Link to="/shop" className="mt-4 inline-flex h-12 items-center px-6 rounded-xl bg-forest text-white font-bold">
          До магазину
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {orders.map(o => (
        <article key={o.id} className="bg-white rounded-2xl border border-gray-100 p-5">
          <header className="flex flex-wrap items-center gap-3">
            <h3 className="text-lg font-black text-gray-900">Замовлення №{o.number}</h3>
            <span className={`rounded-full px-3 py-1 text-sm font-bold ${STATUS_STYLE[o.status]}`}>
              {ORDER_STATUS_LABEL[o.status]}
            </span>
            <span className="ml-auto text-sm text-gray-500">{new Date(o.created_at).toLocaleDateString('uk-UA')}</span>
          </header>
          <ul className="mt-3 space-y-1 text-base text-gray-700">
            {o.items.map(it => (
              <li key={it.id} className="flex justify-between gap-4">
                <span>
                  {it.product_id
                    ? <Link to={`/shop/${it.product_id}`} className="hover:text-forest">{it.title}</Link>
                    : it.title}
                  <span className="text-gray-400"> × {it.quantity}</span>
                </span>
                <span className="whitespace-nowrap">{formatUAH(it.price * it.quantity)}</span>
              </li>
            ))}
          </ul>
          <footer className="mt-3 pt-3 border-t border-gray-100 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-gray-600">
            <span>{DELIVERY_LABEL[o.delivery_method]} · {o.city}{o.branch ? `, ${o.branch}` : ''}</span>
            {o.ttn && <span>ТТН: <strong className="text-gray-900 tracking-wide">{o.ttn}</strong></span>}
            <span className="ml-auto text-lg font-black text-gray-900">{formatUAH(o.total)}</span>
          </footer>
        </article>
      ))}
    </div>
  )
}
