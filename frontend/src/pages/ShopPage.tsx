/* «Магазин» catalog, laid out like francis-miot.com: shop header (search + category
 * menu), breadcrumb, banner with the page title, then two columns — categories +
 * filters on the left, text · sort/count · 3-column grid on the right.
 * All filters live in the URL (?q=&cat=&min=&max=&tags=&units=&stock=1&sort=)
 * so the Back button and shared links keep them. */
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronDown, ChevronUp, Search, SlidersHorizontal, X } from 'lucide-react'
import { toast } from 'react-hot-toast'
import Seo from '../components/Seo'
import ProductCard from '../components/shop/ProductCard'
import ShowcaseRows from '../components/shop/ShowcaseRows'
import ShopHeader from '../components/shop/ShopHeader'
import Breadcrumbs, { type Crumb } from '../components/shop/Breadcrumbs'
import CategoryHero from '../components/shop/CategoryHero'
import BackToTop from '../components/shop/BackToTop'
import { SHOP_WRAP, SITE_HEADER_PX } from '../components/shop/shopLayout'
import {
  getCategories, getFacets, getIntro, getProducts, SHOP_SORTS,
  type LiveFacets, type ProductQuery, type ShopFacets, type ShopSort,
} from '../lib/shop'
import { SHOP_UNITS, formatUAH, type ShopCategory, type ShopIntro, type ShopProduct } from '../lib/shopTypes'

const PER_PAGE = 24
/** Three large cards per row, as on francis-miot.com (two on phones). */
const GRID = 'grid grid-cols-2 md:grid-cols-3 gap-x-4 md:gap-x-6 gap-y-10'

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
    units: (sp.get('units') ?? '').split(',').filter(Boolean),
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
  const [intro, setIntro] = useState<ShopIntro | null>(null)

  // Results are tagged with the request they answer; `loading` is derived.
  const requestKey = `${queryKey}#${reloadKey}`
  const [result, setResult] = useState<{
    key: string; items: ShopProduct[]; total: number; page: number; error: boolean; facets?: LiveFacets
  } | null>(null)
  // Live counts stay from the previous result while the next one loads (no flicker).
  const live = result?.facets ?? null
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
    getIntro().then(setIntro).catch(() => {})
  }, [])

  // Refetch page 1 whenever filters in the URL change.
  useEffect(() => {
    let cancelled = false
    const key = requestKey
    getProducts({ ...readQuery(new URLSearchParams(key.split('#')[0])), page: 1, per_page: PER_PAGE })
      .then(res => { if (!cancelled) setResult({ key, items: res.items, total: res.total, page: 1, error: false, facets: res.facets }) })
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
  function update(patch: Record<string, string | undefined>, closeDrawer = true) {
    const next = new URLSearchParams(sp)
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === '') next.delete(k)
      else next.set(k, v)
    }
    setSp(next)
    if (closeDrawer) setDrawerOpen(false)
  }

  function toggleUnit(unit: string) {
    const units = query.units ?? []
    const next = units.includes(unit) ? units.filter(u => u !== unit) : [...units, unit]
    update({ units: next.join(',') })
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
  if (activeCat) chips.push({ label: activeCat.name, clear: () => update({ cat: undefined }) })
  if (query.price_min != null || query.price_max != null) {
    const from = query.price_min != null ? `від ${formatUAH(query.price_min)}` : ''
    const to = query.price_max != null ? `до ${formatUAH(query.price_max)}` : ''
    chips.push({ label: `${from} ${to}`.trim(), clear: () => update({ min: undefined, max: undefined }) })
  }
  for (const t of query.tags ?? []) chips.push({ label: t, clear: () => toggleTag(t) })
  for (const u of query.units ?? []) chips.push({ label: u, clear: () => toggleUnit(u) })
  if (query.in_stock) chips.push({ label: 'Є в наявності', clear: () => update({ stock: undefined }) })

  const resetAll = () => { setSp(new URLSearchParams(query.sort !== 'new' ? { sort: query.sort! } : {})); setDrawerOpen(false) }

  const filters = (
    <FiltersPanel
      categories={categories}
      facets={facets}
      query={query}
      onCategory={slug => update({ cat: slug })}
      onPrice={(min, max) => update({ min, max }, false)}   // auto-applies while typing: keep drawer open
      onToggleTag={toggleTag}
      onInStock={v => update({ stock: v ? '1' : undefined })}
      live={live}
      onToggleUnit={toggleUnit}
    />
  )

  // Page heading: a search shows its own title; otherwise the category (or start view) banner.
  const searching = !!query.q
  const startView = chips.length === 0
  const crumbs: Crumb[] = [{ label: 'Магазин', to: '/shop' }]
  if (activeCat) crumbs.push({ label: activeCat.name, to: `/shop?cat=${encodeURIComponent(activeCat.slug)}` })
  if (searching) crumbs.push({ label: `Пошук: «${query.q}»` })
  const description = searching ? '' : activeCat ? activeCat.description ?? '' : intro?.description ?? ''

  return (
    <div className="bg-white min-h-[calc(100vh-97px)] text-shop-text">
      <Seo
        title={activeCat ? `${activeCat.name} — Магазин` : 'Магазин домашніх смаколиків'}
        description="Домашнє варення, соління, мед, солодощі та овочі від Виросте. Доставка Новою Поштою та Укрпоштою по всій Україні."
        path="/shop"
      />

      <ShopHeader
        search={{ value: search, onChange: setSearch, onSearch: text => update({ q: text || undefined }) }}
        active={searching ? undefined : query.category ?? ''}
      />
      <Breadcrumbs items={crumbs} />

      {searching ? (
        <div className={`${SHOP_WRAP} pt-8`}>
          <h1 className="text-2xl md:text-3xl font-bold">Результати пошуку «{query.q}»</h1>
        </div>
      ) : (
        <CategoryHero
          title={activeCat ? activeCat.name : intro?.title ?? 'Магазин'}
          image={activeCat ? activeCat.banner_image : intro?.banner_image}
          emoji={activeCat?.emoji}
        />
      )}

      <div className={SHOP_WRAP}>
        {/* «Вітрина»: curated rows — only on the start view, hidden while searching/filtering */}
        {startView && <div className="pt-4"><ShowcaseRows emojiByCat={emojiByCat} /></div>}

        <div className="pt-8 pb-16 flex items-start gap-10">
          {/* Left column: categories + filters; stays in view while the grid scrolls */}
          <aside className="hidden lg:block w-64 shrink-0 sticky overflow-y-auto pb-6 pr-1"
            style={{ top: SITE_HEADER_PX + 16, maxHeight: `calc(100vh - ${SITE_HEADER_PX + 16}px)` }}>
            {filters}
          </aside>

          {/* Right column: text · sort + count · grid */}
          <section className="flex-1 min-w-0">
            {description && (
              <p className="mb-6 text-base leading-relaxed text-shop-text/85 whitespace-pre-line">{description}</p>
            )}

            <div className="mb-8 flex flex-wrap items-center gap-3">
              <button onClick={() => setDrawerOpen(true)}
                className="lg:hidden flex items-center gap-2 h-12 px-4 rounded-lg border border-shop-line text-base">
                <SlidersHorizontal className="w-5 h-5 text-shop-green" /> Фільтри
                {chips.length > 0 && <span className="rounded-full bg-shop-green text-white text-xs px-2 py-0.5">{chips.length}</span>}
              </button>
              <label className="relative flex-1 min-w-0 sm:flex-none">
                <span className="sr-only">Сортування</span>
                <select
                  value={query.sort} onChange={e => update({ sort: e.target.value === 'new' ? undefined : e.target.value })}
                  className="appearance-none w-full sm:w-auto h-12 sm:min-w-56 rounded-lg border-2 border-shop-divider bg-white pl-4 pr-10 text-base outline-none focus:border-shop-green cursor-pointer"
                >
                  {Object.entries(SHOP_SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-shop-muted pointer-events-none" />
              </label>
              <p className="w-full sm:w-auto sm:ml-auto text-base text-shop-muted">
                {loading ? 'Шукаємо…' : `Знайдено ${total} ${plural(total)}`}
              </p>
            </div>

            {loading ? (
              <div className={GRID}>
                {Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="animate-pulse">
                    <div className="aspect-square bg-gray-100" />
                    <div className="mt-4 mx-auto h-4 bg-gray-100 rounded w-5/6" />
                    <div className="mt-2 mx-auto h-4 bg-gray-100 rounded w-2/3" />
                    <div className="mt-4 mx-auto h-10 bg-gray-100 rounded w-1/2" />
                  </div>
                ))}
              </div>
            ) : error && items.length === 0 ? (
              <EmptyState title="Не вдалося завантажити товари" text="Перевірте інтернет і спробуйте ще раз.">
                <button onClick={() => setReloadKey(k => k + 1)} className="mt-5 h-12 px-6 rounded-lg bg-shop-green text-white hover:bg-shop-green-dark">
                  Спробувати ще раз
                </button>
              </EmptyState>
            ) : items.length === 0 ? (
              <EmptyState title="Нічого не знайшли" text={chips.length ? 'Спробуйте прибрати кілька фільтрів.' : 'Товари скоро з’являться — зазирніть пізніше.'}>
                {chips.length > 0 && (
                  <button onClick={resetAll} className="mt-5 h-12 px-6 rounded-lg bg-shop-green text-white hover:bg-shop-green-dark">
                    Скинути фільтри
                  </button>
                )}
              </EmptyState>
            ) : (
              <>
                <div className={GRID}>
                  {items.map(p => (
                    <ProductCard key={p.id} product={p}
                      emoji={p.category_id ? emojiByCat.get(p.category_id) : undefined} />
                  ))}
                </div>
                {items.length < total && (
                  <div className="pt-12 flex justify-center">
                    <button onClick={loadMore} disabled={loadingMore}
                      className="h-12 px-10 rounded-lg border-2 border-shop-divider text-base text-shop-green hover:border-shop-green disabled:opacity-60 transition-colors">
                      {loadingMore ? 'Завантажуємо…' : `Показати ще ${Math.min(PER_PAGE, total - items.length)} ${plural(Math.min(PER_PAGE, total - items.length))}`}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>

      <BackToTop />

      {/* Mobile filter drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Фільтри">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[88%] max-w-sm bg-white overflow-y-auto px-5 pb-6 shadow-2xl">
            <div className="sticky top-0 z-10 bg-white flex items-center justify-between py-4 border-b border-shop-line">
              <h2 className="text-lg font-bold">Фільтри</h2>
              <button onClick={() => setDrawerOpen(false)} className="p-2 -mr-2" aria-label="Закрити">
                <X className="w-6 h-6" />
              </button>
            </div>
            {filters}
            {chips.length > 0 && (
              <button onClick={resetAll} className="mt-4 w-full h-12 rounded-lg border border-shop-line text-base text-shop-green">
                Очистити всі фільтри
              </button>
            )}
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
  /** Live counts for the current filters (null until the first result). */
  live: LiveFacets | null
  onToggleUnit: (unit: string) => void
}

function FiltersPanel({ categories, facets, query, onCategory, onPrice, onToggleTag, onInStock, live, onToggleUnit }: FiltersProps) {
  const [treeOpen, setTreeOpen] = useState(true)
  // Categories that have any goods at all (plus the selected one); live count per filters.
  const visible = categories.filter(c => (c.product_count ?? 0) > 0 || c.slug === query.category)
  // Missing from live counts = 0 matches; before the first result use the static totals.
  const catCount = (c: ShopCategory) => (live ? live.categories[c.id] ?? 0 : c.product_count ?? 0)
  // Tags / units: every option that exists, with its live count (0 = greyed out).
  const tagList = live ? Object.keys(live.tags) : (facets?.tags ?? []).map(t => t.tag)
  const unitOrder = (u: string) => { const i = (SHOP_UNITS as readonly string[]).indexOf(u); return i < 0 ? 99 : i }
  const unitList = live ? Object.keys(live.units).sort((a, b) => unitOrder(a) - unitOrder(b)) : []

  const catLink = (on: boolean, empty: boolean) =>
    `w-full text-left py-3 border-b border-shop-line text-base ${
      on ? 'text-shop-green font-semibold' : empty ? 'text-shop-muted/50 cursor-default' : 'hover:text-shop-red'
    }`

  return (
    <div>
      {/* «Категорії»: plain links divided by lines */}
      <div className="pt-1">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Категорії</h2>
          <button onClick={() => setTreeOpen(o => !o)} aria-expanded={treeOpen} aria-label={treeOpen ? 'Згорнути категорії' : 'Розгорнути категорії'}
            className="p-1 text-shop-muted hover:text-shop-text">
            {treeOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
          </button>
        </div>
        {treeOpen && (
          <ul className="mt-2">
            <li>
              <button onClick={() => onCategory(undefined)} aria-current={!query.category ? 'true' : undefined}
                className={catLink(!query.category, false)}>
                Усі товари
              </button>
            </li>
            {visible.map(c => {
              const active = query.category === c.slug
              const n = catCount(c)
              const empty = n === 0 && !active
              return (
                <li key={c.id}>
                  <button onClick={() => onCategory(c.slug)} aria-current={active ? 'true' : undefined} disabled={empty}
                    className={catLink(active, empty)}>
                    {c.name} <span className={empty ? '' : 'text-shop-muted font-normal'}>({n})</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <h2 className="mt-8 mb-1 text-xl font-bold">Фільтри</h2>

      <FilterSection title="Ціна">
        <PriceFilter
          facets={facets} initialMin={query.price_min} initialMax={query.price_max} onApply={onPrice} />
      </FilterSection>

      {tagList.length > 0 && (
        <FilterSection title="Особливості">
          <div className="space-y-1">
            {tagList.map(tag => (
              <Checkbox key={tag} checked={query.tags?.includes(tag) ?? false} onChange={() => onToggleTag(tag)}
                label={tag} count={live?.tags[tag]} />
            ))}
          </div>
        </FilterSection>
      )}

      {unitList.length > 0 && (
        <FilterSection title="Фасування">
          <div className="space-y-1">
            {unitList.map(u => (
              <Checkbox key={u} checked={query.units?.includes(u) ?? false} onChange={() => onToggleUnit(u)}
                label={u} count={live?.units[u]} />
            ))}
          </div>
        </FilterSection>
      )}

      <FilterSection title="Наявність">
        <Checkbox checked={!!query.in_stock} onChange={onInStock} label="Є в наявності" />
      </FilterSection>
    </div>
  )
}

function FilterSection({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true)
  return (
    <section className="border-b border-shop-line py-4">
      <button onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="w-full flex items-center justify-between text-base font-bold">
        {title}
        {open ? <ChevronUp className="w-5 h-5 text-shop-muted" /> : <ChevronDown className="w-5 h-5 text-shop-muted" />}
      </button>
      {open && <div className="mt-3">{children}</div>}
    </section>
  )
}

/** Applies automatically ~0.7s after typing stops (Enter applies at once).
 *  Not remounted on URL change, so focus survives; local values re-sync only
 *  when the URL changes from elsewhere (chip removed, «Очистити», Back). */
function PriceFilter({ facets, initialMin, initialMax, onApply }: {
  facets: ShopFacets | null
  initialMin?: number
  initialMax?: number
  onApply: (min: string | undefined, max: string | undefined) => void
}) {
  const urlMin = initialMin?.toString() ?? ''
  const urlMax = initialMax?.toString() ?? ''
  const [min, setMin] = useState(urlMin)
  const [max, setMax] = useState(urlMax)
  const [seen, setSeen] = useState(`${urlMin}|${urlMax}`)
  if (`${urlMin}|${urlMax}` !== seen) {
    setSeen(`${urlMin}|${urlMax}`)
    if (urlMin !== min.trim()) setMin(urlMin)
    if (urlMax !== max.trim()) setMax(urlMax)
  }

  const m = min.trim()
  const x = max.trim()
  const dirty = m !== urlMin || x !== urlMax

  useEffect(() => {
    if (!dirty) return
    const t = setTimeout(() => onApply(m || undefined, x || undefined), 700)
    return () => clearTimeout(t)
  }, [dirty, m, x, onApply])

  function applyNow(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && dirty) onApply(m || undefined, x || undefined)
  }

  const input = 'w-full min-w-0 h-10 rounded-lg border border-shop-line px-3 text-base outline-none focus:border-shop-green'
  return (
    <div className="flex items-center gap-2">
      <input type="number" inputMode="decimal" min={0} value={min} onChange={e => setMin(e.target.value)} onKeyDown={applyNow}
        placeholder={facets ? String(Math.floor(facets.price_min)) : 'від'} aria-label="Ціна від" className={input} />
      <span className="text-shop-muted">–</span>
      <input type="number" inputMode="decimal" min={0} value={max} onChange={e => setMax(e.target.value)} onKeyDown={applyNow}
        placeholder={facets ? String(Math.ceil(facets.price_max)) : 'до'} aria-label="Ціна до" className={input} />
    </div>
  )
}

function Checkbox({ checked, onChange, label, count }: {
  checked: boolean; onChange: (v: boolean) => void; label: React.ReactNode; count?: number
}) {
  const empty = count === 0 && !checked
  return (
    <label className={`flex items-center gap-3 py-1.5 text-base ${empty ? 'text-shop-muted/50 cursor-default' : 'cursor-pointer hover:text-shop-red'}`}>
      <input type="checkbox" checked={checked} disabled={empty} onChange={e => onChange(e.target.checked)}
        className="w-5 h-5 rounded border-shop-line accent-shop-green shrink-0 disabled:opacity-40" />
      <span className="flex-1">
        {label}
        {count != null && <span className={empty ? '' : 'text-shop-muted'}> ({count})</span>}
      </span>
    </label>
  )
}

function EmptyState({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="py-20 px-6 text-center">
      <Search className="mx-auto w-12 h-12 text-shop-line" aria-hidden="true" />
      <h2 className="mt-4 text-xl font-bold">{title}</h2>
      <p className="mt-1 text-base text-shop-muted">{text}</p>
      {children}
    </div>
  )
}
