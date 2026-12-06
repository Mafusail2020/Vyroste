/* «Магазин» — Rozetka-style catalog: filter sidebar on the left, product grid on
 * the right. All filters live in the URL (?q=&cat=&min=&max=&tags=&stock=1&sort=)
 * so the Back button and shared links keep them. */
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { toast } from 'react-hot-toast'
import Seo from '../components/Seo'
import ProductCard from '../components/shop/ProductCard'
import ShopCartButton from '../components/shop/ShopCartButton'
import {
  getCategories, getFacets, getProducts, SHOP_SORTS,
  type ProductQuery, type ShopFacets, type ShopSort,
} from '../lib/shop'
import { formatUAH, type ShopCategory, type ShopProduct } from '../lib/shopTypes'

const PER_PAGE = 24

/* ── URL ⇄ query ─────────────────────────────────────────────────────────── */

function num(v: string | null): number | undefined {
  if (v == null || v === '') return undefined
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

function readQuery(sp: URLSearchParams): ProductQuery {
  const sort = sp.get('sort')
  return {
    q: sp.get('q') ?? '',
    category: sp.get('cat') ?? '',
    price_min: num(sp.get('min')),
    price_max: num(sp.get('max')),
    tags: (sp.get('tags') ?? '').split(',').filter(Boolean),
    in_stock: sp.get('stock') === '1',
    sort: sort && sort in SHOP_SORTS ? (sort as ShopSort) : 'new',
  }
}

function plural(n: number): string {
  const m10 = n % 10, m100 = n % 100
  if (m10 === 1 && m100 !== 11) return 'товар'
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'товари'
  return 'товарів'
}

/* ── Page ────────────────────────────────────────────────────────────────── */

export default function ShopPage() {
  const [sp, setSp] = useSearchParams()
  const query = readQuery(sp)
  const queryKey = sp.toString()

  const [categories, setCategories] = useState<ShopCategory[]>([])
  const [facets, setFacets] = useState<ShopFacets | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  // Results are tagged with the request they answer; `loading` is derived.
  const requestKey = `${queryKey}#${reloadKey}`
  const [result, setResult] = useState<{
    key: string; items: ShopProduct[]; total: number; page: number; error: boolean
  } | null>(null)
  const loading = result?.key !== requestKey
  const items = loading ? [] : result.items
  const total = loading ? 0 : result.total
  const error = !loading && result.error

  // Search box mirrors the URL `q` (reset on chip removal / Back button).
  const [search, setSearch] = useState(query.q ?? '')
  const [searchFor, setSearchFor] = useState(query.q ?? '')
  if ((query.q ?? '') !== searchFor) {
    setSearchFor(query.q ?? '')
    setSearch(query.q ?? '')
  }

  useEffect(() => {
    getCategories().then(setCategories).catch(() => {})
    getFacets().then(setFacets).catch(() => {})
  }, [])

  // Refetch page 1 whenever filters in the URL change.
  useEffect(() => {
    let cancelled = false
    const key = requestKey
    getProducts({ ...readQuery(new URLSearchParams(key.split('#')[0])), page: 1, per_page: PER_PAGE })
      .then(res => { if (!cancelled) setResult({ key, items: res.items, total: res.total, page: 1, error: false }) })
      .catch(() => { if (!cancelled) setResult({ key, items: [], total: 0, page: 1, error: true }) })
    return () => { cancelled = true }
  }, [requestKey])

  async function loadMore() {
    if (!result) return
    const key = result.key
    const nextPage = result.page + 1
    setLoadingMore(true)
    try {
      const res = await getProducts({ ...query, page: nextPage, per_page: PER_PAGE })
      setResult(prev => prev && prev.key === key ? {
        ...prev,
        items: [...prev.items, ...res.items.filter(p => !prev.items.some(x => x.id === p.id))],
        total: res.total,
        page: nextPage,
      } : prev)
    } catch {
      toast.error('Не вдалося завантажити ще товари')
    } finally {
      setLoadingMore(false)
    }
  }

  /** Patch URL params; empty values are removed. */
  function update(patch: Record<string, string | undefined>) {
    const next = new URLSearchParams(sp)
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === '') next.delete(k)
      else next.set(k, v)
    }
    setSp(next)
    setDrawerOpen(false)
  }

  function toggleTag(tag: string) {
    const tags = query.tags ?? []
    const next = tags.includes(tag) ? tags.filter(t => t !== tag) : [...tags, tag]
    update({ tags: next.join(',') })
  }

  const emojiByCat = new Map(categories.map(c => [c.id, c.emoji]))
  const activeCat = categories.find(c => c.slug === query.category)

  const chips: { label: string; clear: () => void }[] = []
  if (query.q) chips.push({ label: `«${query.q}»`, clear: () => update({ q: undefined }) })
  if (activeCat) chips.push({ label: `${activeCat.emoji} ${activeCat.name}`, clear: () => update({ cat: undefined }) })
  if (query.price_min != null || query.price_max != null) {
    const from = query.price_min != null ? `від ${formatUAH(query.price_min)}` : ''
    const to = query.price_max != null ? `до ${formatUAH(query.price_max)}` : ''
    chips.push({ label: `Ціна ${from} ${to}`.trim(), clear: () => update({ min: undefined, max: undefined }) })
  }
  for (const t of query.tags ?? []) chips.push({ label: t, clear: () => toggleTag(t) })
  if (query.in_stock) chips.push({ label: 'В наявності', clear: () => update({ stock: undefined }) })

  const resetAll = () => { setSp(new URLSearchParams(query.sort !== 'new' ? { sort: query.sort! } : {})); setDrawerOpen(false) }

  const filters = (
    <FiltersPanel
      categories={categories}
      facets={facets}
      query={query}
      onCategory={slug => update({ cat: slug })}
      onPrice={(min, max) => update({ min, max })}
      onToggleTag={toggleTag}
      onInStock={v => update({ stock: v ? '1' : undefined })}
      onReset={resetAll}
      hasFilters={chips.length > 0}
    />
  )

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-6 py-8">
      <Seo
        title={activeCat ? `${activeCat.name} — Магазин` : 'Магазин домашніх смаколиків'}
        description="Домашнє варення, соління, мед, солодощі та овочі від Виросте. Доставка Новою Поштою та Укрпоштою по всій Україні."
        path="/shop"
      />

      {/* Breadcrumbs + title */}
      <nav className="text-sm text-gray-500 mb-2" aria-label="Навігація">
        <Link to="/" className="hover:text-forest">Головна</Link>
        <span className="mx-2">›</span>
        {activeCat ? (
          <>
            <button onClick={() => update({ cat: undefined })} className="hover:text-forest">Магазин</button>
            <span className="mx-2">›</span>
            <span className="text-gray-700">{activeCat.name}</span>
          </>
        ) : <span className="text-gray-700">Магазин</span>}
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-black text-forest">
            {activeCat ? `${activeCat.emoji} ${activeCat.name}` : 'Магазин'}
          </h1>
          <p className="mt-1 text-base text-gray-600">Домашні смаколики — варимо, солимо й пакуємо самі.</p>
        </div>
        <ShopCartButton />
      </div>

      {/* Search */}
      <form
        onSubmit={e => { e.preventDefault(); update({ q: search.trim() || undefined }) }}
        className="mt-5 flex gap-2"
        role="search"
      >
        <label className="relative flex-1">
          <span className="sr-only">Пошук товарів</span>
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="search" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Що шукаємо? Наприклад: полуничне варення"
            className="w-full h-14 pl-12 pr-4 rounded-2xl border-2 border-gray-200 bg-white text-base outline-none focus:border-forest transition-colors"
          />
        </label>
        <button type="submit" className="h-14 px-6 md:px-8 rounded-2xl bg-forest text-white text-base font-bold hover:bg-forest-dark transition-colors">
          Знайти
        </button>
      </form>

      {/* Category tiles on the landing view */}
      {!activeCat && !query.q && categories.length > 0 && (
        <div className="mt-6 flex gap-3 overflow-x-auto pb-2 -mx-4 px-4 md:mx-0 md:px-0">
          {categories.filter(c => (c.product_count ?? 0) > 0).map(c => (
            <button key={c.id} onClick={() => update({ cat: c.slug })}
              className="shrink-0 flex flex-col items-center justify-center w-28 h-28 rounded-2xl bg-white border border-[#E6DCC6] hover:border-forest hover:shadow-md transition-all">
              <span className="text-4xl" aria-hidden="true">{c.emoji}</span>
              <span className="mt-1.5 px-2 text-center text-sm font-semibold text-gray-700 leading-tight">{c.name}</span>
            </button>
          ))}
        </div>
      )}

      <div className="mt-8 flex gap-8 items-start">
        {/* Desktop sidebar */}
        <aside className="hidden lg:block w-72 shrink-0 sticky top-28">{filters}</aside>

        <section className="flex-1 min-w-0">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <button onClick={() => setDrawerOpen(true)}
              className="lg:hidden flex items-center gap-2 h-12 px-5 rounded-xl border-2 border-gray-200 bg-white text-base font-bold text-gray-700">
              <SlidersHorizontal className="w-5 h-5" /> Фільтри
              {chips.length > 0 && <span className="ml-1 rounded-full bg-forest text-white text-xs px-2 py-0.5">{chips.length}</span>}
            </button>
            <p className="text-base text-gray-600">
              {loading ? 'Шукаємо…' : <>Знайдено <strong className="text-gray-900">{total}</strong> {plural(total)}</>}
            </p>
            <label className="ml-auto flex items-center gap-2 text-base text-gray-600">
              <span className="hidden sm:inline">Сортувати:</span>
              <select
                value={query.sort} onChange={e => update({ sort: e.target.value === 'new' ? undefined : e.target.value })}
                className="h-12 rounded-xl border-2 border-gray-200 bg-white px-3 text-base font-semibold text-gray-800 outline-none focus:border-forest"
              >
                {Object.entries(SHOP_SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
          </div>

          {/* Active filter chips */}
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-5">
              {chips.map(c => (
                <button key={c.label} onClick={c.clear}
                  className="flex items-center gap-1.5 rounded-full bg-card-green/60 border border-card-green pl-3.5 pr-2.5 py-1.5 text-sm font-semibold text-forest-dark hover:bg-card-green">
                  {c.label} <X className="w-4 h-4" aria-label="Прибрати" />
                </button>
              ))}
              <button onClick={resetAll} className="px-3 py-1.5 text-sm font-semibold text-gray-500 underline hover:text-forest">
                Скинути все
              </button>
            </div>
          )}

          {/* Grid */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="rounded-2xl bg-white border border-[#E6DCC6] overflow-hidden animate-pulse">
                  <div className="aspect-square bg-[#F1E7D2]" />
                  <div className="p-4 space-y-3">
                    <div className="h-5 bg-gray-200 rounded w-3/4 mx-auto" />
                    <div className="h-7 bg-gray-200 rounded w-1/3 mx-auto" />
                    <div className="h-12 bg-gray-200 rounded-xl" />
                  </div>
                </div>
              ))}
            </div>
          ) : error && items.length === 0 ? (
            <EmptyState emoji="😕" title="Не вдалося завантажити товари" text="Перевірте інтернет і спробуйте ще раз.">
              <button onClick={() => setReloadKey(k => k + 1)} className="mt-5 h-12 px-6 rounded-xl bg-forest text-white font-bold">
                Спробувати ще раз
              </button>
            </EmptyState>
          ) : items.length === 0 ? (
            <EmptyState emoji="🫙" title="Нічого не знайшли" text={chips.length ? 'Спробуйте прибрати кілька фільтрів.' : 'Товари скоро з’являться — зазирніть пізніше.'}>
              {chips.length > 0 && (
                <button onClick={resetAll} className="mt-5 h-12 px-6 rounded-xl bg-forest text-white font-bold">
                  Скинути фільтри
                </button>
              )}
            </EmptyState>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {items.map(p => (
                  <ProductCard key={p.id} product={p} emoji={p.category_id ? emojiByCat.get(p.category_id) : undefined} />
                ))}
              </div>
              {items.length < total && (
                <div className="mt-8 text-center">
                  <button onClick={loadMore} disabled={loadingMore}
                    className="h-14 px-10 rounded-2xl border-2 border-forest bg-white text-base font-bold text-forest hover:bg-forest hover:text-white disabled:opacity-60 transition-colors">
                    {loadingMore ? 'Завантажуємо…' : `Показати ще (${total - items.length})`}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Mobile filter drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Фільтри">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[88%] max-w-sm bg-cream overflow-y-auto p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-black text-forest">Фільтри</h2>
              <button onClick={() => setDrawerOpen(false)} className="p-2 -mr-2" aria-label="Закрити">
                <X className="w-7 h-7" />
              </button>
            </div>
            {filters}
          </div>
        </div>
      )}
    </div>
  )
}

/* ── Filters sidebar ─────────────────────────────────────────────────────── */

interface FiltersProps {
  categories: ShopCategory[]
  facets: ShopFacets | null
  query: ProductQuery
  onCategory: (slug: string | undefined) => void
  onPrice: (min: string | undefined, max: string | undefined) => void
  onToggleTag: (tag: string) => void
  onInStock: (v: boolean) => void
  onReset: () => void
  hasFilters: boolean
}

function FiltersPanel({ categories, facets, query, onCategory, onPrice, onToggleTag, onInStock, onReset, hasFilters }: FiltersProps) {
  const allCount = categories.reduce((s, c) => s + (c.product_count ?? 0), 0)
  const section = 'rounded-2xl bg-white border border-gray-200 p-4'
  const heading = 'text-base font-black text-gray-900 mb-3'

  return (
    <div className="space-y-4">
      <div className={section}>
        <h3 className={heading}>Категорії</h3>
        <ul className="space-y-0.5">
          <li>
            <CategoryRow active={!query.category} label="Усі товари" emoji="🧺" count={allCount} onClick={() => onCategory(undefined)} />
          </li>
          {categories.map(c => (
            <li key={c.id}>
              <CategoryRow active={query.category === c.slug} label={c.name} emoji={c.emoji}
                count={c.product_count ?? 0} onClick={() => onCategory(c.slug)} />
            </li>
          ))}
        </ul>
      </div>

      {/* Keyed by the URL values so the inputs reset on chip removal / Back. */}
      <PriceFilter key={`${query.price_min ?? ''}-${query.price_max ?? ''}`}
        className={section} headingClass={heading} facets={facets}
        initialMin={query.price_min} initialMax={query.price_max} onApply={onPrice} />

      {facets && facets.tags.length > 0 && (
        <div className={section}>
          <h3 className={heading}>Особливості</h3>
          <div className="space-y-1">
            {facets.tags.map(({ tag, count }) => (
              <Checkbox key={tag} checked={query.tags?.includes(tag) ?? false} onChange={() => onToggleTag(tag)}
                label={<>{tag} <span className="text-gray-400">({count})</span></>} />
            ))}
          </div>
        </div>
      )}

      <div className={section}>
        <Checkbox checked={!!query.in_stock} onChange={onInStock} label={<strong>Тільки в наявності</strong>} />
      </div>

      {hasFilters && (
        <button onClick={onReset} className="w-full h-12 rounded-xl border-2 border-gray-300 bg-white text-base font-bold text-gray-700 hover:border-forest hover:text-forest">
          Скинути всі фільтри
        </button>
      )}
    </div>
  )
}

function PriceFilter({ className, headingClass, facets, initialMin, initialMax, onApply }: {
  className: string
  headingClass: string
  facets: ShopFacets | null
  initialMin?: number
  initialMax?: number
  onApply: (min: string | undefined, max: string | undefined) => void
}) {
  const [min, setMin] = useState(initialMin?.toString() ?? '')
  const [max, setMax] = useState(initialMax?.toString() ?? '')
  return (
    <form className={className} onSubmit={e => { e.preventDefault(); onApply(min.trim() || undefined, max.trim() || undefined) }}>
      <h3 className={headingClass}>Ціна, ₴</h3>
      <div className="flex items-center gap-2">
        <input type="number" inputMode="decimal" min={0} value={min} onChange={e => setMin(e.target.value)}
          placeholder={facets ? String(Math.floor(facets.price_min)) : 'від'} aria-label="Ціна від"
          className="w-full h-11 rounded-lg border-2 border-gray-200 px-3 text-base outline-none focus:border-forest" />
        <span className="text-gray-400">—</span>
        <input type="number" inputMode="decimal" min={0} value={max} onChange={e => setMax(e.target.value)}
          placeholder={facets ? String(Math.ceil(facets.price_max)) : 'до'} aria-label="Ціна до"
          className="w-full h-11 rounded-lg border-2 border-gray-200 px-3 text-base outline-none focus:border-forest" />
      </div>
      <button type="submit" className="mt-3 w-full h-11 rounded-lg bg-forest text-white text-base font-bold hover:bg-forest-dark">
        Застосувати
      </button>
    </form>
  )
}

function CategoryRow({ active, label, emoji, count, onClick }: {
  active: boolean; label: string; emoji: string; count: number; onClick: () => void
}) {
  return (
    <button onClick={onClick} aria-pressed={active}
      className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[15px] transition-colors ${
        active ? 'bg-card-green/60 text-forest-dark font-bold' : count === 0 ? 'text-gray-400 hover:bg-gray-50' : 'text-gray-700 hover:bg-gray-50'
      }`}>
      <span aria-hidden="true">{emoji}</span>
      <span className="flex-1">{label}</span>
      <span className="text-sm text-gray-400">{count}</span>
    </button>
  )
}

function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: React.ReactNode }) {
  return (
    <label className="flex items-center gap-3 rounded-lg px-1.5 py-1.5 text-[15px] text-gray-700 cursor-pointer hover:bg-gray-50">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)}
        className="w-5 h-5 rounded accent-forest shrink-0" />
      <span>{label}</span>
    </label>
  )
}

function EmptyState({ emoji, title, text, children }: { emoji: string; title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-white border border-dashed border-[#C9A96E] py-16 px-6 text-center">
      <div className="text-6xl" aria-hidden="true">{emoji}</div>
      <h2 className="mt-4 text-xl font-black text-gray-900">{title}</h2>
      <p className="mt-1 text-base text-gray-600">{text}</p>
      {children}
    </div>
  )
}
