import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useNavigationType, useParams } from 'react-router-dom'
import type { JSONContent } from '@tiptap/react'
import api from '../lib/api'
import { categoryLink, type KbCategory } from '../lib/kb'
import { renderArticleHtml, extractToc, internalPath, slugifyHeading } from '../lib/tiptap'
import KbSidebar from '../components/KbSidebar'
import ArticleToc from '../components/ArticleToc'
import BookmarkButton from '../components/BookmarkButton'
import Seo from '../components/Seo'

interface RelatedArticle {
  id: string
  title: string
  slug: string
  excerpt: string | null
  cover_image: string | null
  reading_minutes: number
}

interface Article {
  id: string
  /** Main one first. */
  category_ids: string[]
  subcategory_ids: string[]
  title: string
  slug: string
  excerpt: string | null
  seo_description: string | null
  content: JSONContent
  cover_image: string | null
  tags: string[] | null
  author: string | null
  views: number
  reading_minutes: number
  created_at: string
  related: RelatedArticle[]
}

export default function ArticlePage() {
  const { slug } = useParams<{ slug: string }>()
  const navigate = useNavigate()
  const navigation = useNavigationType()
  const [article, setArticle] = useState<Article | null>(null)
  const [categories, setCategories] = useState<KbCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState<'missing' | 'error' | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const readSentRef = useRef<string | null>(null)

  useEffect(() => {
    api.get<KbCategory[]>('/api/knowledge/categories').then(r => setCategories(r.data)).catch(() => {})
  }, [])

  // Links from the bottom of a long page must open an article at its beginning.
  // «Back» (POP) keeps the browser's own scroll position.
  useEffect(() => {
    if (navigation !== 'POP') window.scrollTo(0, 0)
  }, [slug, navigation])

  useEffect(() => {
    if (!slug) return
    setLoading(true); setFailed(null)
    api.get<Article>(`/api/knowledge/articles/${slug}`)
      .then(r => {
        setArticle(r.data)
        // Guard against React StrictMode's double-mount firing two reads.
        if (readSentRef.current !== r.data.id) {
          readSentRef.current = r.data.id
          api.post(`/api/knowledge/articles/${r.data.id}/read`).catch(() => {})
        }
      })
      .catch(err => setFailed(err?.response?.status === 404 ? 'missing' : 'error'))
      .finally(() => setLoading(false))
  }, [slug])

  const html = useMemo(() => (article ? renderArticleHtml(article.content) : ''), [article])
  const toc = useMemo(() => (article ? extractToc(article.content) : []), [article])

  // Assign ids to rendered headings so the TOC anchors + scroll-spy line up.
  useEffect(() => {
    if (!contentRef.current) return
    contentRef.current.querySelectorAll('h2, h3').forEach(h => {
      if (h.textContent) h.id = slugifyHeading(h.textContent)
    })
  }, [html])

  /** Links between our own articles open without reloading the site. */
  function followLink(e: React.MouseEvent) {
    const path = internalPath((e.target as Element).closest('a')?.getAttribute('href') ?? '')
    if (!path || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate(path)
  }

  const topics = (article?.category_ids ?? []).flatMap(id => categories.find(c => c.id === id) ?? [])

  if (loading) return (
    <div className="max-w-6xl mx-auto px-6 py-10">
      <div className="h-64 bg-white rounded-2xl border border-gray-100 animate-pulse" />
    </div>
  )
  if (failed || !article) return (
    <div className="max-w-xl mx-auto px-6 py-20 text-center text-gray-400">
      {/* Only a real 404 may drop out of search; an API hiccup must not. */}
      {failed === 'missing' && <Seo title="Статтю не знайдено" noindex />}
      <div className="text-4xl mb-3">📭</div>
      <p className="font-semibold text-gray-500">
        {failed === 'missing' ? 'Статтю не знайдено' : 'Не вдалося завантажити статтю. Спробуйте оновити сторінку.'}
      </p>
      <Link to="/knowledge" className="text-forest hover:underline text-sm mt-3 inline-block">← До бази знань</Link>
    </div>
  )

  return (
    <div className="max-w-6xl mx-auto px-6 py-10">
      <Seo title={article.title} description={article.seo_description || article.excerpt} image={article.cover_image} type="article" path={`/knowledge/${article.slug}`} />
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-10">

        {/* ── Main: article ── */}
        <article className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link to="/knowledge" className="text-sm text-gray-400 hover:text-forest">← База знань</Link>
            {topics.map(c => (
              <span key={c.id} className="inline-flex flex-wrap items-center gap-2">
                <Link to={categoryLink(c)}
                  className="text-xs font-bold uppercase tracking-wide text-forest bg-forest/10 px-2.5 py-1 rounded-full">
                  {c.emoji} {c.name}
                </Link>
                {(c.subs ?? []).filter(s => article.subcategory_ids.includes(s.id)).map(s => (
                  <Link key={s.id} to={categoryLink(c, s)} className="text-xs text-gray-500 hover:text-forest hover:underline">
                    {s.name}
                  </Link>
                ))}
              </span>
            ))}
          </div>

          <h1 className="text-3xl md:text-4xl font-black text-gray-900 leading-tight mt-3 mb-3">{article.title}</h1>

          <div className="flex flex-wrap items-center gap-3 text-sm text-gray-400 mb-6">
            <span>{article.author}</span>
            <span>·</span>
            <span>⏱ {article.reading_minutes} хв читання</span>
            <span>·</span>
            <span>👁 {article.views}</span>
            <span className="ml-auto"><BookmarkButton articleId={article.id} /></span>
          </div>

          {article.cover_image && (
            <img src={article.cover_image} alt={article.title} className="w-full rounded-2xl object-cover mb-8 max-h-96" />
          )}

          <div ref={contentRef} onClick={followLink} className="prose-article" dangerouslySetInnerHTML={{ __html: html }} />

          {(article.tags?.length ?? 0) > 0 && (
            <div className="flex flex-wrap gap-2 mt-8 pt-6 border-t border-gray-100">
              {article.tags!.map(t => (
                <Link key={t} to={`/knowledge?tag=${encodeURIComponent(t)}`}
                  className="text-xs px-2.5 py-1 rounded-full bg-gray-100 text-gray-600 hover:bg-forest/10 hover:text-forest">
                  #{t}
                </Link>
              ))}
            </div>
          )}

          {/* Related */}
          {article.related.length > 0 && (
            <div className="mt-12">
              <h2 className="font-black text-sm uppercase tracking-wide text-gray-700 mb-4">Схожі статті</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {article.related.map(r => (
                  <Link key={r.id} to={`/knowledge/${r.slug}`}
                    className="flex gap-3 bg-white rounded-xl border border-gray-100 p-3 hover:shadow-md transition-all">
                    {r.cover_image
                      ? <img src={r.cover_image} alt="" className="w-16 h-16 rounded-lg object-cover shrink-0" />
                      : <div className="w-16 h-16 rounded-lg bg-card-green flex items-center justify-center text-xl shrink-0">📄</div>}
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-800 text-sm leading-tight line-clamp-2">{r.title}</p>
                      <p className="text-xs text-gray-400 mt-1">⏱ {r.reading_minutes} хв</p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </article>

        {/* ── Sidebar ── */}
        <aside className="space-y-8">
          <div className="sticky top-24 space-y-8">
            <ArticleToc items={toc} />
            <KbSidebar categories={categories} activeSlug={topics[0]?.slug} />
          </div>
        </aside>
      </div>
    </div>
  )
}
