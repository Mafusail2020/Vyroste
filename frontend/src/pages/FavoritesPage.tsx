/* /shop/favorites — «Обране»: the products the visitor hearted (newest first). */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Heart } from 'lucide-react'
import Seo from '../components/Seo'
import ProductCard from '../components/shop/ProductCard'
import { FAVORITES_PATH } from '../components/shop/ShopFavoritesButton'
import ShopHeader from '../components/shop/ShopHeader'
import Breadcrumbs from '../components/shop/Breadcrumbs'
import BackToTop from '../components/shop/BackToTop'
import { SHOP_WRAP } from '../components/shop/shopLayout'
import { useFavorites } from '../contexts/FavoritesContext'
import { getCategories, getProductsByIds } from '../lib/shop'
import type { ShopProduct } from '../lib/shopTypes'

const GRID = 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 md:gap-x-6 gap-y-10'

export default function FavoritesPage() {
  const fav = useFavorites()
  const [loaded, setLoaded] = useState<{ key: string; items: ShopProduct[] } | null>(null)
  const [emojiByCat, setEmojiByCat] = useState<Map<string, string>>(new Map())

  // Fetch once per id set; keep the stored order (newest first).
  const key = [...fav.ids].sort().join(',')
  useEffect(() => {
    if (!key) return
    let cancelled = false
    // The ids endpoint returns ≤60 per call — fetch in batches so nothing gets pruned by mistake.
    const all = key.split(',')
    const batches = Array.from({ length: Math.ceil(all.length / 60) }, (_, i) => all.slice(i * 60, i * 60 + 60))
    Promise.all(batches.map(getProductsByIds))
      .then(parts => parts.flat())
      .then(items => { if (!cancelled) setLoaded({ key, items }) })
      .catch(() => { /* keep favourites untouched on network errors */ })
    return () => { cancelled = true }
  }, [key])

  useEffect(() => {
    getCategories().then(cs => setEmojiByCat(new Map(cs.map(c => [c.id, c.emoji])))).catch(() => {})
  }, [])

  // Un-hearting removes the tile at once (no refetch); unknown ids are pruned.
  const byId = new Map((loaded?.items ?? []).map(p => [p.id, p]))
  const items = fav.ids.map(id => byId.get(id)).filter((p): p is ShopProduct => !!p)
  const loading = !!key && loaded?.key !== key && !loaded
  useEffect(() => {
    if (loaded && loaded.key === key) fav.prune(loaded.items.map(p => p.id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded])

  return (
    <div className="bg-white min-h-[calc(100vh-97px)] text-shop-text">
      <Seo title="Обране" path={FAVORITES_PATH} />
      <ShopHeader />
      <Breadcrumbs items={[{ label: 'Магазин', to: '/shop' }, { label: 'Обране' }]} />
      <div className={`${SHOP_WRAP} pt-8 pb-16`}>
        <h1 className="mb-8 text-2xl md:text-3xl font-bold">Обране {fav.count > 0 && <span className="text-shop-muted font-normal">({fav.count})</span>}</h1>

      {fav.count === 0 ? (
        <div className="py-20 px-6 text-center">
          <Heart className="mx-auto w-14 h-14 text-shop-line" aria-hidden="true" />
          <h2 className="mt-4 text-xl font-bold">Тут поки порожньо</h2>
          <p className="mt-1 text-base text-shop-muted">Натискайте ♡ на товарах, щоб зберегти їх сюди.</p>
          <Link to="/shop" className="mt-6 inline-flex h-12 items-center px-6 rounded-lg bg-shop-green text-white hover:bg-shop-green-dark">
            До магазину
          </Link>
        </div>
      ) : loading ? (
        <div className={GRID}>
          {fav.ids.slice(0, 4).map(id => (
            <div key={id} className="animate-pulse">
              <div className="aspect-square bg-gray-100" />
              <div className="mt-4 mx-auto h-4 bg-gray-100 rounded w-5/6" />
            </div>
          ))}
        </div>
      ) : (
        <div className={GRID}>
          {items.map(p => (
            <ProductCard key={p.id} product={p} emoji={p.category_id ? emojiByCat.get(p.category_id) : undefined} />
          ))}
        </div>
      )}
      </div>
      <BackToTop />
    </div>
  )
}
