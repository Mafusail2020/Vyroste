/* Breadcrumb strip under the shop header: «Головна › Магазин › …».
 * The last item is the current page (plain text). */
import { Link } from 'react-router-dom'
import { SHOP_WRAP } from './shopLayout'

export interface Crumb {
  label: string
  to?: string
}

export default function Breadcrumbs({ items }: { items: Crumb[] }) {
  const all: Crumb[] = [{ label: 'Головна', to: '/' }, ...items]
  return (
    <nav aria-label="Навігація" className="bg-shop-cream">
      <ol className={`${SHOP_WRAP} py-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm`}>
        {all.map((c, i) => {
          const last = i === all.length - 1
          return (
            <li key={i} className="flex items-center gap-2 min-w-0">
              {i > 0 && <span className="text-shop-muted" aria-hidden="true">›</span>}
              {c.to && !last ? (
                <Link to={c.to} className="text-shop-muted hover:text-shop-red">{c.label}</Link>
              ) : (
                <span className="text-shop-green font-semibold truncate" aria-current={last ? 'page' : undefined}>{c.label}</span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
