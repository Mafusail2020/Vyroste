/* Shop header shown on every shop page (catalog, product, cart, favourites), under
 * the site header: search + «Обране» + «Кошик», then the shop's categories as a
 * menu (francis-miot.com style). On phones the menu scrolls sideways.
 * The catalog passes its own search state; other pages send searches to /shop?q=. */
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import SearchBox from './SearchBox'
import ShopCartButton from './ShopCartButton'
import ShopFavoritesButton from './ShopFavoritesButton'
import { getCategories } from '../../lib/shop'
import type { ShopCategory } from '../../lib/shopTypes'
import { SHOP_WRAP } from './shopLayout'

interface Props {
  /** Controlled search (catalog page). Without it the box searches via /shop?q=. */
  search?: { value: string; onChange: (v: string) => void; onSearch: (q: string) => void }
  /** Highlighted menu item: a category slug, '' = «Усі товари», undefined = none. */
  active?: string
}

export default function ShopHeader({ search, active }: Props) {
  const navigate = useNavigate()
  const [categories, setCategories] = useState<ShopCategory[]>([])
  const [ownSearch, setOwnSearch] = useState('')

  useEffect(() => { getCategories().then(setCategories).catch(() => {}) }, [])

  const box = search ?? {
    value: ownSearch,
    onChange: setOwnSearch,
    onSearch: (q: string) => navigate(q ? `/shop?q=${encodeURIComponent(q)}` : '/shop'),
  }
  const shown = categories.filter(c => (c.product_count ?? 0) > 0 || c.slug === active)

  const item = (on: boolean) =>
    `relative block shrink-0 px-3 py-3.5 text-base whitespace-nowrap transition-colors ${
      on ? 'text-shop-green font-semibold' : 'text-shop-text hover:text-shop-red'
    }`
  const bar = <span className="absolute left-3 right-3 bottom-0 h-[3px] rounded-t bg-shop-green" aria-hidden="true" />

  return (
    <div className="bg-white border-b border-shop-line">
      <div className={`${SHOP_WRAP} pt-5 flex gap-3`}>
        <SearchBox value={box.value} onChange={box.onChange} onSearch={box.onSearch} />
        <ShopFavoritesButton />
        <ShopCartButton />
      </div>
      <nav aria-label="Категорії магазину" className={`${SHOP_WRAP} mt-2`}>
        <ul className="-mx-3 flex overflow-x-auto [scrollbar-width:none]">
          <li>
            <Link to="/shop" className={item(active === '')} aria-current={active === '' ? 'page' : undefined}>
              Усі товари{active === '' && bar}
            </Link>
          </li>
          {shown.map(c => (
            <li key={c.id}>
              <Link to={`/shop?cat=${encodeURIComponent(c.slug)}`} className={item(active === c.slug)}
                aria-current={active === c.slug ? 'page' : undefined}>
                {c.name}{active === c.slug && bar}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
