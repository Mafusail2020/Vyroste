import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import api from '../lib/api'
import { articlesWord, categoryLink, type KbCategory } from '../lib/kb'
import KbSidebar from '../components/KbSidebar'
import Seo from '../components/Seo'
import arrowCurveDown from '../assets/arrow_curve_down.png'

interface ArticleCard {
  id: string
  title: string
  slug: string
  excerpt: string | null
  cover_image: string | null
  tags: string[] | null
  views: number
  reading_minutes: number
  category_ids: string[]
}

// Card accent cycles per row of three (green → coral → blue), like the mockup.
const ACCENTS = [
  { badgeBg: '#BBE3BB', badgeText: '#1E4510', bar: '#4B9F2F' },
  { badgeBg: '#FCA5A5', badgeText: '#7F1D1D', bar: '#EF6B6B' },
  { badgeBg: '#C2E3F5', badgeText: '#1A237E', bar: '#6AAEE0' },
]

/** «Усі статті» on the landing shows this many at a time. */
const PAGE = 24

const HERO_IMG =
  'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=1100&q=70'

export default function KnowledgePage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const navigation = useNavigationType()
  const { hash } = useLocation()
  const category = params.get('category') ?? ''
  const sub = params.get('sub') ?? ''
  const q = params.get('q') ?? ''
  const tag = params.get('tag') ?? ''
  const isLanding = !category && !q && !tag

  const [categories, setCategories] = useState<KbCategory[]>([])
  const [catLoading, setCatLoading] = useState(true)
  const [articles, setArticles] = useState<ArticleCard[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [shown, setShown] = useState(PAGE)

  const gridRef = useRef<HTMLDivElement>(null)
  const dealtRef = useRef(false)

  useEffect(() => {
    api.get<KbCategory[]>('/api/knowledge/categories')
      .then(r => setCategories(r.data))
      .catch(() => {})
      .finally(() => setCatLoading(false))
  }, [])

  // Deck-deal: cards start stacked on their row's first card (later cards
  // behind), then slide out to their grid positions, emerging from under the
  // card in front. Stacked immediately; dealt once the grid scrolls into view.
  useLayoutEffect(() => {
    if (!isLanding || dealtRef.current || categories.length === 0) return
    const grid = gridRef.current
    if (!grid) return
    const cards = Array.from(grid.children) as HTMLElement[]
    if (cards.length === 0) return
    dealtRef.current = true

    // Group cards by grid row (shared offsetTop); each row deals from its own
    // first card. Cards start stacked on that row's first card, behind it.
    const rows = new Map<number, HTMLElement[]>()
    cards.forEach(card => {
      const top = card.offsetTop
      if (!rows.has(top)) rows.set(top, [])
      rows.get(top)!.push(card)
    })

    rows.forEach(rowCards => {
      rowCards.sort((a, b) => a.offsetLeft - b.offsetLeft)
      const baseL = rowCards[0].offsetLeft
      rowCards.forEach((card, j) => {
        card.style.transition = 'none'
        card.style.transform = `translate(${baseL - card.offsetLeft}px, 0)`
        card.style.zIndex = String(rowCards.length - j)   // first card on top → rest slide out from under
      })
    })
    void grid.offsetHeight   // flush the stacked start state

    const deal = () => requestAnimationFrame(() => {
      let rowIdx = 0   // rows are insertion-ordered top→bottom
      rows.forEach(rowCards => {
        const rowDelay = rowIdx * 150   // 1st row 0s, 2nd 0.15s, 3rd 0.3s, …
        rowCards.forEach((card, j) => {
          card.style.transition = `transform 1s cubic-bezier(0.16,1,0.3,1) ${rowDelay + j * 130}ms, box-shadow 0.3s ease`
          card.style.transform = 'translate(0, 0)'
        })
        rowIdx++
      })
    })

    // Deal only when the grid enters the viewport (fires immediately if already visible).
    const obs = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) { obs.disconnect(); deal() }
    }, { threshold: 0.15 })
    obs.observe(grid)
    return () => obs.disconnect()
  }, [categories, isLanding])

  useEffect(() => {
    let current = true   // a slow answer for the previous topic must not replace this one
    setLoading(true)
    const qs = new URLSearchParams()
    if (category) qs.set('category', category)
    if (sub) qs.set('sub', sub)
    if (q) qs.set('q', q)
    if (tag) qs.set('tag', tag)
    api.get<ArticleCard[]>(`/api/knowledge/articles?${qs.toString()}`)
      .then(r => { if (current) setArticles(r.data) })
      .catch(() => { if (current) setArticles([]) })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [category, sub, q, tag])

  // Every topic opens at its top; «Back» (POP) keeps the browser's own position.
  useEffect(() => {
    if (navigation !== 'POP' && !hash) window.scrollTo(0, 0)
  }, [category, sub, q, tag, hash, navigation])

  // The section is only there once both lists have loaded (cards push it down).
  const ready = isLanding && !loading && !catLoading
  useEffect(() => {
    if (ready && hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [ready, hash])

  function submitSearch(e: React.FormEvent) {
    e.preventDefault()
    navigate(search.trim() ? `/knowledge?q=${encodeURIComponent(search.trim())}` : '/knowledge')
  }

  const seo = (
    <Seo title="База знань" path="/knowledge"
      description="Гіди по вирощуванню, поради агрономів та відповіді на найпоширеніші питання садівників." />
  )

  /* ── Landing: category grid ───────────────────────────────────────────── */
  if (isLanding) return (
    <div className="bg-cream min-h-screen">
      {seo}
      <div className="max-w-6xl mx-auto px-6 py-12">

        {/* Intro + hero */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(260px,400px)_1fr] gap-10 items-center mb-14">
          <div className="relative">
            <h1 className="text-4xl font-black text-navy mb-4">База знань</h1>
            <p className="text-gray-500 text-sm leading-relaxed mb-6 max-w-xs">
              Усе про сад і город — гіди з вирощування, поради агрономів та відповіді на питання.
            </p>
            <form onSubmit={submitSearch} className="flex items-stretch max-w-sm border border-gray-300 rounded-md bg-[#F6F6F3] p-0.5">
              <input
                type="text" value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Пошук статей…"
                className="flex-1 min-w-0 px-3 py-2 bg-transparent text-sm focus:outline-none"
              />
              <button type="submit"
                className="px-3 flex items-center justify-center rounded bg-[#6E9150] hover:bg-[#5e7d42] transition-colors">
                <Search className="w-4 h-4 text-white" />
              </button>
            </form>
            {/* hand-drawn arrow */}
            <img src={arrowCurveDown} alt="" aria-hidden="true"
              className="hidden lg:block absolute -bottom-16 left-40 w-32 pointer-events-none select-none" />
          </div>
          <div className="rounded-2xl overflow-hidden shadow-lg aspect-[16/9] bg-card-green">
            <img src={HERO_IMG} alt="Сад" className="w-full h-full object-cover" loading="lazy" />
          </div>
        </div>

        {/* Category cards */}
        <div ref={gridRef} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {categories.map((c, i) => {
            const a = ACCENTS[Math.floor(i / 3) % ACCENTS.length]
            // Progress bar fills with the share of articles the user has read.
            const pct = c.article_count > 0
              ? Math.min(100, Math.round((c.read_count / c.article_count) * 100))
              : 0
            return (
              <div key={c.id} className="bg-white rounded-lg border border-gray-100 p-5 flex flex-col hover:shadow-md">
                {/* Header: title + counter on a row, split rule fully below */}
                <div className="mb-3">
                  <div className="flex items-start justify-between gap-3 mb-2.5">
                    <h2 className="font-black text-2xl text-slate-500 leading-tight">{c.name}</h2>
                    <div className="shrink-0 rounded-sm px-2.5 py-1 text-center leading-none" style={{ background: a.badgeBg }}>
                      <div className="font-black text-lg text-gray-700">{c.article_count}</div>
                      <div className="text-[10px] text-gray-500">{articlesWord(c.article_count)}</div>
                    </div>
                  </div>
                  {/* progress rule: accent share = read / total articles */}
                  <div className="h-[3px] rounded-full" style={{ background: `linear-gradient(to right, ${a.bar} 0 ${pct}%, #E5E7EB ${pct}% 100%)` }} />
                </div>

                {c.description && <p className="text-sm text-gray-500 leading-relaxed mb-3">{c.description}</p>}

                {/* Subcategories — full-bleed light-green hover */}
                {(c.subs?.length ?? 0) > 0 && (
                  <ul className="mb-4 flex-1">
                    {c.subs.map(s => (
                      <li key={s.id}>
                        <Link
                          to={categoryLink(c, s)}
                          className="group flex items-center gap-2 text-[15px] text-gray-600 -mx-5 px-5 py-1.5 hover:bg-[#E6F0D5] transition-colors duration-200"
                        >
                          <span className="text-[#4B9F2F] text-sm leading-none transition-transform duration-200 group-hover:translate-x-0.5">▸</span>
                          {s.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}

                <Link to={categoryLink(c)} className="mt-auto text-sm font-bold text-forest hover:underline">
                  Подивитись всі статті ▸
                </Link>
              </div>
            )
          })}
          {catLoading && (
            <div className="col-span-full flex justify-center py-16">
              <div className="w-8 h-8 border-4 border-forest border-t-transparent rounded-full animate-spin" />
            </div>
          )}
          {!catLoading && categories.length === 0 && (
            <div className="col-span-full text-center py-16 text-gray-400">
              <div className="text-4xl mb-3">📚</div>
              <p>Категорій ще немає</p>
            </div>
          )}
        </div>

        {/* Every article, newest first */}
        {articles.length > 0 && (
          <section id="usi-statti" className="mt-16 scroll-mt-28">
            <div className="flex items-baseline gap-3 mb-4">
              <h2 className="text-3xl font-black text-navy">Усі статті</h2>
              <span className="text-lg text-gray-400 tabular-nums">{articles.length}</span>
            </div>
            <ul className="grid grid-cols-1 lg:grid-cols-2 gap-x-10">
              {articles.slice(0, shown).map(a => (
                <li key={a.id} className="border-t border-gray-200">
                  <Link to={`/knowledge/${a.slug}`} className="group flex gap-4 py-4">
                    {a.cover_image
                      ? <img src={a.cover_image} alt="" loading="lazy" className="w-20 h-16 rounded object-cover shrink-0" />
                      : <span className="w-20 h-16 rounded bg-card-green flex items-center justify-center text-2xl shrink-0">📄</span>}
                    <span className="min-w-0">
                      <span className="block font-bold text-slate-600 leading-snug group-hover:text-forest transition-colors">{a.title}</span>
                      <span className="block text-xs text-gray-500 mt-1.5">
                        {[
                          ...categories.filter(c => a.category_ids?.includes(c.id)).map(c => c.name),
                          `${a.reading_minutes} хв читання`,
                        ].join(' · ')}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {articles.length > shown && (
              <button type="button" onClick={() => setShown(n => n + PAGE)}
                className="mt-6 px-5 py-2.5 rounded-md border border-forest text-forest text-sm font-bold hover:bg-forest hover:text-white transition-colors">
                Показати ще {Math.min(PAGE, articles.length - shown)}
              </button>
            )}
          </section>
        )}
      </div>
    </div>
  )

  /* ── Filtered: editorial article feed + sidebar ───────────────────────── */
  const activeCat = categories.find(c => c.slug === category)
  const activeSub = activeCat?.subs?.find(s => s.slug === sub)
  const heading = q ? `Пошук: «${q}»` : tag ? `#${tag}` : activeSub?.name || activeCat?.name || 'База знань'

  return (
    <div className="bg-cream min-h-screen">
      {seo}
      <div className="max-w-6xl mx-auto px-6 py-12">
        <div className="flex flex-col lg:flex-row gap-12">

          {/* ── Main feed ── */}
          <div className="w-full lg:w-8/12">
            {/* Header */}
            {activeCat && activeSub && (
              <Link to={categoryLink(activeCat)} className="inline-block mb-3 text-sm text-gray-500 hover:text-forest">← {activeCat.name}</Link>
            )}
            <h1 className="text-4xl font-black text-navy uppercase tracking-tight leading-none">{heading}</h1>
            {activeCat?.description && !activeSub && (
              <p className="text-sm text-gray-400 mt-4 max-w-md leading-relaxed whitespace-pre-line">{activeCat.description}</p>
            )}
            <div className="flex items-center gap-3 mt-6 mb-12">
              <div className="bg-card-green px-4 py-1.5 rounded-sm">
                <span className="text-5xl font-black text-slate-700 leading-none tabular-nums">{loading ? '—' : articles.length}</span>
              </div>
              <span className="text-2xl text-gray-400">{articlesWord(articles.length)}</span>
            </div>

            {/* On phones the sidebar with the topics is far below the articles */}
            {activeCat && activeCat.subs?.some(s => s.article_count > 0) && (
              <nav aria-label="Підтеми" className="lg:hidden flex flex-wrap gap-2 -mt-6 mb-10">
                {activeCat.subs.filter(s => s.article_count > 0).map(s => (
                  <Link key={s.id} to={categoryLink(activeCat, s)} aria-current={s === activeSub ? 'page' : undefined}
                    className={`px-3 py-2 rounded-full text-sm ${
                      s === activeSub ? 'bg-forest text-white' : 'bg-white border border-gray-200 text-gray-600'
                    }`}>
                    {s.name}
                  </Link>
                ))}
              </nav>
            )}

            {/* Feed */}
            {loading ? (
              <div className="space-y-10">{[0, 1, 2].map(i => (
                <div key={i} className="flex gap-6">
                  <div className="w-5/12 aspect-[4/3] bg-gray-200 animate-pulse" />
                  <div className="w-7/12 space-y-3"><div className="h-7 bg-gray-200 rounded animate-pulse" /><div className="h-4 bg-gray-200 rounded animate-pulse w-5/6" /></div>
                </div>
              ))}</div>
            ) : articles.length === 0 ? (
              <div className="py-20 text-gray-400"><div className="text-4xl mb-3">📭</div><p>Статей не знайдено</p></div>
            ) : (
              <div className="space-y-12">
                {articles.map(a => (
                  <Link key={a.id} to={`/knowledge/${a.slug}`} className="flex flex-col sm:flex-row gap-6 group">
                    <div className="sm:w-5/12 shrink-0">
                      {a.cover_image
                        ? <img src={a.cover_image} alt="" className="w-full aspect-[4/3] object-cover border-b-4 border-gray-500" loading="lazy" />
                        : <div className="w-full aspect-[4/3] bg-card-green flex items-center justify-center text-4xl border-b-4 border-gray-500">📄</div>}
                    </div>
                    <div className="sm:w-7/12">
                      <h2 className="text-2xl font-black text-slate-600 leading-snug group-hover:text-forest transition-colors">{a.title}</h2>
                      {a.excerpt && <p className="text-sm text-gray-500 leading-relaxed mt-4">{a.excerpt}</p>}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* ── Sidebar ── */}
          <aside className="w-full lg:w-4/12">
            <KbSidebar
              categories={categories}
              activeSlug={category || undefined}
              activeSub={sub || undefined}
              initialQuery={q}
            />
          </aside>
        </div>
      </div>
    </div>
  )
}
