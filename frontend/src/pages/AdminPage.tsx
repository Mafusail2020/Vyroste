import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import { ArrowDown, ArrowUp, Check, Circle, ExternalLink, ImagePlus, MapPin, Plus, Star, Trash2, X } from 'lucide-react'
import api from '../lib/api'
import AdminShopProducts from '../components/admin/AdminShopProducts'
import AdminShopOrders from '../components/admin/AdminShopOrders'
import AdminShowcase from '../components/admin/AdminShowcase'
import AdminShopCategories from '../components/admin/AdminShopCategories'
import {
  AdminGate, AdminShell, Confirm, Empty, PageHead, Section, SkeletonRows, Spinner, Stat,
  type AdminTab,
} from '../components/admin/ui'

/* ─── Types ──────────────────────────────────────────────────────────────── */

interface Nursery {
  id: string
  name: string
  description: string | null
  address: string | null
  phone: string | null
  email: string | null
  website: string | null
  latitude: number
  longitude: number
  created_at: string
}

interface BlogPost {
  id: string
  category: string
  title: string
  excerpt: string | null
  author: string
  emoji: string
  gradient_from: string
  gradient_to: string
  cover_image: string | null
  is_featured: boolean
  views: number
  published: boolean
  created_at: string
}

interface PendingReview {
  id: string
  nursery_id: string
  nursery_name: string | null
  author_name: string | null
  rating: number
  text: string
  created_at: string
}

interface Profile { is_admin: boolean }

interface AdminUser {
  id: string
  email: string
  display_name: string | null
}

/* ─── Newsletter ─────────────────────────────────────────────────────────── */

type BlockType = 'heading' | 'text' | 'image' | 'button'
interface NlBlock {
  type: BlockType
  text?: string
  url?: string
  label?: string
  alt?: string
}
interface Newsletter {
  enabled: boolean
  send_dow: number   // 0=Mon .. 6=Sun
  send_hour: number  // UTC hour
  subject: string
  audience: 'all' | 'premium'
  blocks: NlBlock[]
  last_sent_at?: string | null
}

const DOW_UK = ['Понеділок', 'Вівторок', 'Середа', 'Четвер', "Пʼятниця", 'Субота', 'Неділя']

/* ─── Constants ──────────────────────────────────────────────────────────── */

const CATEGORIES = ['Поради', 'Вирощування', 'Місячний календар', 'Технології', 'Мапи'] as const

const COLOR_PRESETS = [
  { label: 'Зелений',    from: '#BBE3BB', to: '#C2E3F5' },
  { label: 'Фіолетовий', from: '#D8C8F0', to: '#E9D8F8' },
  { label: 'Жовтий',     from: '#FEF3C7', to: '#FDE68A' },
  { label: 'Персиковий', from: '#FED7AA', to: '#FCA5A5' },
  { label: 'Блакитний',  from: '#C2E3F5', to: '#A7D8F5' },
  { label: "М'ятний",    from: '#D1FAE5', to: '#BBE3BB' },
]

const QUICK_EMOJIS = ['🌱','🌿','🍅','🥒','🥕','🌻','🌙','🌡️','🗺️','🍓','🌸','🌳','🪴','🌾','💧','🌍']

/* ─── Blog form state ────────────────────────────────────────────────────── */

function emptyForm() {
  return {
    category: 'Поради' as string,
    title: '',
    excerpt: '',
    content: '',
    author: 'Виросте',
    emoji: '🌱',
    gradient_from: '#BBE3BB',
    gradient_to: '#C2E3F5',
    cover_image: '',
    published: true,
  }
}

/* ─── Page ───────────────────────────────────────────────────────────────── */

export default function AdminPage() {
  const [isAdmin,   setIsAdmin]   = useState<boolean | null>(null)
  const [pageLoad,  setPageLoad]  = useState(true)
  const location = useLocation()
  const [activeTab, setActiveTab] = useState<AdminTab>(
    () => (location.state as { tab?: AdminTab } | null)?.tab ?? 'nurseries',
  )

  // Nurseries
  const [nurseries, setNurseries] = useState<Nursery[]>([])
  const [acting,    setActing]    = useState<string | null>(null)

  // Reviews (moderation)
  const [reviews,        setReviews]        = useState<PendingReview[]>([])
  const [reviewsLoading, setReviewsLoading] = useState(false)

  // Admins
  const [admins,        setAdmins]        = useState<AdminUser[]>([])
  const [adminsLoading, setAdminsLoading] = useState(false)
  const [newAdminEmail, setNewAdminEmail] = useState('')
  const [addingAdmin,   setAddingAdmin]   = useState(false)

  // Blog
  const [posts,       setPosts]       = useState<BlogPost[]>([])
  const [blogLoading, setBlogLoading] = useState(false)
  const [showForm,    setShowForm]    = useState(false)
  const [formSaving,  setFormSaving]  = useState(false)
  const [form, setForm] = useState(emptyForm())
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  // Newsletter
  const [nl,        setNl]        = useState<Newsletter | null>(null)
  const [nlLoading, setNlLoading] = useState(false)
  const [nlError,   setNlError]   = useState(false)
  const [nlSaving,  setNlSaving]  = useState(false)
  const [nlSending, setNlSending] = useState(false)
  const [nlTesting, setNlTesting] = useState(false)
  const [nlConfirmSend, setNlConfirmSend] = useState(false)

  /* ── Bootstrap ── */
  useEffect(() => {
    Promise.all([
      api.get<Profile>('/api/users/me'),
      api.get<Nursery[]>('/api/admin/nurseries').catch(() => ({ data: [] })),
    ]).then(([pr, nr]) => {
      setIsAdmin(pr.data.is_admin === true)
      setNurseries(nr.data)
    }).catch(() => setIsAdmin(false)).finally(() => setPageLoad(false))
  }, [])

  /* ── Load blog posts when tab switched ── */
  useEffect(() => {
    if (activeTab !== 'blog' || !isAdmin) return
    loadBlogPosts()
  }, [activeTab, isAdmin])

  function loadBlogPosts() {
    setBlogLoading(true)
    api.get<BlogPost[]>('/api/blog/admin/posts')
      .then(r => setPosts(r.data))
      .catch(() => toast.error('Не вдалось завантажити статті'))
      .finally(() => setBlogLoading(false))
  }

  /* ── Load pending reviews when tab switched ── */
  useEffect(() => {
    if (activeTab !== 'reviews' || !isAdmin) return
    setReviewsLoading(true)
    api.get<PendingReview[]>('/api/admin/reviews')
      .then(r => setReviews(r.data))
      .catch(() => toast.error('Не вдалось завантажити відгуки'))
      .finally(() => setReviewsLoading(false))
  }, [activeTab, isAdmin])

  /* ── Admins ── */
  useEffect(() => {
    if (activeTab !== 'admins' || !isAdmin) return
    setAdminsLoading(true)
    api.get<AdminUser[]>('/api/admin/admins')
      .then(r => setAdmins(r.data))
      .catch(() => toast.error('Не вдалось завантажити адмінів'))
      .finally(() => setAdminsLoading(false))
  }, [activeTab, isAdmin])

  /* ── Newsletter ── */
  function loadNewsletter() {
    setNlLoading(true)
    setNlError(false)
    api.get<Newsletter>('/api/newsletter')
      .then(r => setNl(r.data))
      .catch(() => { setNlError(true); toast.error('Не вдалось завантажити розсилку') })
      .finally(() => setNlLoading(false))
  }
  useEffect(() => {
    if (activeTab !== 'newsletter' || !isAdmin || nl) return
    loadNewsletter()
  }, [activeTab, isAdmin, nl])

  function patchNl(patch: Partial<Newsletter>) {
    setNl(prev => prev && { ...prev, ...patch })
  }
  function setBlock(i: number, patch: Partial<NlBlock>) {
    setNl(prev => prev && { ...prev, blocks: prev.blocks.map((b, j) => j === i ? { ...b, ...patch } : b) })
  }
  function addBlock(type: BlockType) {
    const base: NlBlock =
      type === 'button' ? { type, label: 'Відкрити', url: '' } : { type, text: '' }
    setNl(prev => prev && { ...prev, blocks: [...prev.blocks, base] })
  }
  function removeBlock(i: number) {
    setNl(prev => prev && { ...prev, blocks: prev.blocks.filter((_, j) => j !== i) })
  }
  function moveBlock(i: number, dir: -1 | 1) {
    setNl(prev => {
      if (!prev) return prev
      const j = i + dir
      if (j < 0 || j >= prev.blocks.length) return prev
      const blocks = [...prev.blocks]
      ;[blocks[i], blocks[j]] = [blocks[j], blocks[i]]
      return { ...prev, blocks }
    })
  }
  async function uploadBlockImage(i: number, file: File) {
    const fd = new FormData(); fd.append('file', file)
    try {
      const r = await api.post<{ url: string }>('/api/newsletter/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setBlock(i, { url: r.data.url })
      toast.success('Фото завантажено')
    } catch {
      toast.error('Не вдалось завантажити фото')
    }
  }
  async function saveNewsletter() {
    if (!nl) return
    setNlSaving(true)
    try {
      const r = await api.put<Newsletter>('/api/newsletter', nl)
      setNl(r.data)
      toast.success('Збережено')
    } catch {
      toast.error('Не вдалось зберегти')
    } finally {
      setNlSaving(false)
    }
  }
  async function sendNewsletterNow() {
    setNlSending(true)
    try {
      const r = await api.post<{ queued: boolean; recipients: number }>('/api/newsletter/send')
      toast.success(`Розсилку запущено для ${r.data.recipients} отримувачів`)
    } catch {
      toast.error('Не вдалось надіслати')
    } finally {
      setNlSending(false)
      setNlConfirmSend(false)
    }
  }

  async function sendNewsletterTest() {
    setNlTesting(true)
    try {
      const r = await api.post<{ sent_to: string }>('/api/newsletter/test')
      toast.success(`Тестовий лист надіслано на ${r.data.sent_to}`)
    } catch {
      toast.error('Не вдалось надіслати тест')
    } finally {
      setNlTesting(false)
    }
  }

  async function addAdmin(e: React.FormEvent) {
    e.preventDefault()
    const email = newAdminEmail.trim()
    if (!email) return
    setAddingAdmin(true)
    try {
      await api.post('/api/admin/admins', { email })
      setNewAdminEmail('')
      toast.success('Адміна додано')
      const r = await api.get<AdminUser[]>('/api/admin/admins')
      setAdmins(r.data)
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
      toast.error(detail ?? 'Не вдалось додати')
    } finally {
      setAddingAdmin(false)
    }
  }

  async function revokeAdmin(id: string) {
    setActing(id)
    try {
      await api.delete(`/api/admin/admins/${id}`)
      setAdmins(prev => prev.filter(a => a.id !== id))
      toast.success('Права знято')
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
      toast.error(detail ?? 'Помилка')
    } finally {
      setActing(null)
    }
  }

  async function moderateReview(id: string, status: 'approved' | 'rejected') {
    setActing(id)
    try {
      await api.patch(`/api/admin/reviews/${id}`, { status })
      setReviews(prev => prev.filter(r => r.id !== id))
      toast.success(status === 'approved' ? 'Відгук схвалено' : 'Відгук відхилено')
    } catch {
      toast.error('Помилка. Спробуйте ще раз.')
    } finally {
      setActing(null)
    }
  }

  /* ── Nursery actions ── */
  async function setStatus(id: string, status: 'verified' | 'rejected') {
    setActing(id)
    try {
      await api.patch(`/api/admin/nurseries/${id}/status`, { status })
      setNurseries(prev => prev.filter(n => n.id !== id))
      toast.success(status === 'verified' ? 'Розсадник верифіковано' : 'Розсадник відхилено')
    } catch {
      toast.error('Помилка. Спробуйте ще раз.')
    } finally {
      setActing(null)
    }
  }

  /* ── Blog actions ── */
  async function handleCreatePost(e: React.FormEvent) {
    e.preventDefault()
    if (!form.title.trim()) { toast.error('Введіть заголовок'); return }
    setFormSaving(true)
    try {
      await api.post('/api/blog/posts', {
        ...form,
        title:   form.title.trim(),
        excerpt: form.excerpt.trim() || null,
        content: form.content.trim() || null,
        author:  form.author.trim() || 'Виросте',
        cover_image: form.cover_image.trim() || null,
      })
      toast.success('Статтю опубліковано!')
      setShowForm(false)
      setForm(emptyForm())
      loadBlogPosts()
    } catch {
      toast.error('Помилка збереження')
    } finally {
      setFormSaving(false)
    }
  }

  async function uploadCover(file: File) {
    const fd = new FormData(); fd.append('file', file)
    try {
      const r = await api.post<{ url: string }>('/api/blog/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setForm(f => ({ ...f, cover_image: r.data.url }))
      toast.success('Фото завантажено')
    } catch {
      toast.error('Не вдалось завантажити фото')
    }
  }

  async function featurePost(id: string) {
    try {
      await api.patch(`/api/blog/posts/${id}/feature`)
      toast.success('Головну статтю оновлено')
      loadBlogPosts()
    } catch {
      toast.error('Помилка')
    }
  }

  async function togglePublish(post: BlogPost) {
    try {
      await api.patch(`/api/blog/posts/${post.id}`, { published: !post.published })
      toast.success(post.published ? 'Статтю приховано' : 'Статтю опубліковано')
      loadBlogPosts()
    } catch {
      toast.error('Помилка')
    }
  }

  async function deletePost(id: string) {
    try {
      await api.delete(`/api/blog/posts/${id}`)
      toast.success('Статтю видалено')
      setPosts(prev => prev.filter(p => p.id !== id))
    } catch {
      toast.error('Помилка видалення')
    } finally {
      setConfirmDelete(null)
    }
  }

  /* ── Access gates ── */
  if (pageLoad || !isAdmin) return <AdminGate loading={pageLoad} />

  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('uk-UA')

  /* ── Main ── */
  return (
    <AdminShell active={activeTab} onSelect={setActiveTab}
      counts={{ nurseries: nurseries.length, reviews: reviews.length }}>

      {/* ── NURSERIES ─────────────────────────────────────────────────── */}
      {activeTab === 'nurseries' && (
        <>
          <PageHead title="Розсадники"
            caption="Заявки від розсадників, що чекають перевірки. Після верифікації розсадник зʼявляється на мапі."
            actions={<Stat value={nurseries.length}>очікують<br />перевірки</Stat>} />

          {nurseries.length === 0 ? (
            <Empty title="Немає заявок на перевірку" hint="Нові заявки зʼявляться тут автоматично." />
          ) : (
            <div className="adm-list">
              {nurseries.map(n => (
                <article key={n.id} className="py-5 flex flex-col md:flex-row md:items-start gap-5">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <h3 className="text-base font-bold text-adm-heading">{n.name}</h3>
                      <span className="adm-caption tnum">Подано {fmtDate(n.created_at)}</span>
                    </div>
                    {/* Rich text; the API returns it already cleaned (app/html_clean.py) */}
                    {n.description && (
                      <div className="prose-article mt-1.5 max-h-64 overflow-y-auto text-sm"
                        dangerouslySetInnerHTML={{ __html: n.description }} />
                    )}
                    <dl className="mt-3 grid sm:grid-cols-2 gap-x-8 gap-y-1.5 text-[13px]">
                      {n.address && <Field label="Адреса">{n.address}</Field>}
                      {n.phone && <Field label="Телефон"><a href={`tel:${n.phone}`} className="underline decoration-adm-line underline-offset-2 hover:decoration-adm-ink">{n.phone}</a></Field>}
                      {n.email && <Field label="Email"><a href={`mailto:${n.email}`} className="underline decoration-adm-line underline-offset-2 hover:decoration-adm-ink break-all">{n.email}</a></Field>}
                      {n.website && <Field label="Сайт"><a href={n.website} target="_blank" rel="noopener noreferrer" className="underline decoration-adm-line underline-offset-2 hover:decoration-adm-ink break-all">{n.website.replace(/^https?:\/\//, '')}</a></Field>}
                      <Field label="Координати"><span className="tnum">{n.latitude.toFixed(4)}, {n.longitude.toFixed(4)}</span></Field>
                    </dl>
                  </div>
                  <div className="flex flex-wrap md:flex-col gap-2 shrink-0 md:w-48">
                    <button onClick={() => setStatus(n.id, 'verified')} disabled={acting === n.id}
                      className="adm-btn adm-btn-primary">
                      {acting === n.id ? <Spinner /> : <Check className="w-4 h-4" />} Верифікувати
                    </button>
                    <button onClick={() => setStatus(n.id, 'rejected')} disabled={acting === n.id}
                      className="adm-btn adm-btn-danger">
                      <X className="w-4 h-4" /> Відхилити
                    </button>
                    <a href={`https://maps.google.com/?q=${n.latitude},${n.longitude}`}
                      target="_blank" rel="noopener noreferrer"
                      className="adm-btn adm-btn-sm adm-btn-quiet">
                      <MapPin className="w-4 h-4" /> Перевірити місце
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* ── REVIEWS ───────────────────────────────────────────────────── */}
      {activeTab === 'reviews' && (
        <>
          <PageHead title="Відгуки"
            caption="Відгуки про розсадники. Покупці бачать відгук лише після схвалення."
            actions={!reviewsLoading && <Stat value={reviews.length}>на<br />модерації</Stat>} />

          {reviewsLoading ? (
            <SkeletonRows n={3} h="h-20" />
          ) : reviews.length === 0 ? (
            <Empty title="Немає відгуків на перевірці" />
          ) : (
            <div className="adm-list">
              {reviews.map(r => (
                <article key={r.id} className="py-5 flex flex-col md:flex-row md:items-start gap-5">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-bold text-adm-heading">{r.author_name || 'Користувач'}</span>
                      <span className="flex text-[15px] leading-none" aria-label={`Оцінка ${r.rating} з 5`}>
                        {[0, 1, 2, 3, 4].map(s => (
                          <span key={s} className={s < r.rating ? 'text-adm-ink' : 'text-adm-line'}>★</span>
                        ))}
                      </span>
                      <span className="adm-caption tnum">{fmtDate(r.created_at)}</span>
                    </div>
                    <p className="mt-1 adm-caption">Розсадник: <span className="font-semibold text-adm-ink">{r.nursery_name ?? r.nursery_id}</span></p>
                    <p className="mt-2.5 text-sm leading-relaxed">{r.text}</p>
                  </div>
                  <div className="flex flex-wrap md:flex-col gap-2 shrink-0 md:w-40">
                    <button onClick={() => moderateReview(r.id, 'approved')} disabled={acting === r.id}
                      className="adm-btn adm-btn-primary">
                      {acting === r.id ? <Spinner /> : <Check className="w-4 h-4" />} Схвалити
                    </button>
                    <button onClick={() => moderateReview(r.id, 'rejected')} disabled={acting === r.id}
                      className="adm-btn adm-btn-danger">
                      <X className="w-4 h-4" /> Відхилити
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* ── ADMINS ────────────────────────────────────────────────────── */}
      {activeTab === 'admins' && (
        <>
          <PageHead title="Адміністратори" caption="Надайте або зніміть права доступу за email користувача." />

          <Section title="Додати адміна">
            <form onSubmit={addAdmin} className="flex flex-col sm:flex-row gap-2 max-w-xl">
              <label className="flex-1">
                <span className="sr-only">Email користувача</span>
                <input type="email" value={newAdminEmail} onChange={e => setNewAdminEmail(e.target.value)}
                  placeholder="email@example.com" required className="adm-input" />
              </label>
              <button type="submit" disabled={addingAdmin} className="adm-btn adm-btn-primary">
                {addingAdmin && <Spinner />} Додати
              </button>
            </form>
          </Section>

          <Section title="Поточні адміни" aside={!adminsLoading && <span className="adm-caption tnum">{admins.length}</span>} className="mt-8">
            {adminsLoading ? (
              <SkeletonRows n={2} h="h-10" />
            ) : admins.length === 0 ? (
              <Empty title="Адмінів ще немає" />
            ) : (
              <div className="adm-list">
                {admins.map(a => (
                  <div key={a.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-semibold text-adm-heading truncate">{a.display_name || a.email || a.id}</p>
                      {a.email && <p className="adm-caption truncate">{a.email}</p>}
                    </div>
                    <button onClick={() => revokeAdmin(a.id)} disabled={acting === a.id}
                      className="adm-btn adm-btn-sm adm-btn-danger">
                      {acting === a.id && <Spinner className="w-3.5 h-3.5" />} Зняти права
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Section>
        </>
      )}

      {/* ── BLOG ──────────────────────────────────────────────────────── */}
      {activeTab === 'blog' && (
        <>
          <PageHead title="Блог"
            caption={blogLoading ? 'Завантаження…' : <span className="tnum">Статей: {posts.length}</span>}
            actions={
              <button onClick={() => { setShowForm(v => !v); setForm(emptyForm()) }}
                className={`adm-btn ${showForm ? 'adm-btn-quiet' : 'adm-btn-primary'}`}>
                {showForm ? <><X className="w-4 h-4" /> Скасувати</> : <><Plus className="w-4 h-4" /> Нова стаття</>}
              </button>
            } />

          {/* Add form */}
          {showForm && (
            <div className="adm-note p-6 mb-8">
              <h2 className="adm-h2 mb-5">Нова стаття</h2>
              <form onSubmit={handleCreatePost} className="space-y-5">

                {/* Emoji + Title row */}
                <div className="flex gap-3">
                  <div className="shrink-0">
                    <label className="adm-label">Emoji</label>
                    <input value={form.emoji} onChange={e => setForm(f => ({ ...f, emoji: e.target.value }))}
                      className="adm-input w-16 text-center text-lg px-1" />
                  </div>
                  <div className="flex-1">
                    <label className="adm-label">Заголовок <span className="text-adm-red">*</span></label>
                    <input type="text" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                      placeholder="Заголовок статті..." className="adm-input" />
                  </div>
                </div>

                {/* Quick emoji picks */}
                <div>
                  <span className="adm-label">Швидкий вибір emoji</span>
                  <div className="flex flex-wrap gap-1">
                    {QUICK_EMOJIS.map(e => (
                      <button key={e} type="button" onClick={() => setForm(f => ({ ...f, emoji: e }))}
                        className={`w-9 h-9 text-lg flex items-center justify-center border transition-colors
                          ${form.emoji === e ? 'border-adm-ink bg-adm-tint' : 'border-adm-line bg-adm-surface hover:border-adm-ink'}`}>
                        {e}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Category + Author */}
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="adm-label">Категорія</label>
                    <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                      className="adm-input">
                      {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="adm-label">Автор</label>
                    <input type="text" value={form.author} onChange={e => setForm(f => ({ ...f, author: e.target.value }))}
                      className="adm-input" />
                  </div>
                </div>

                {/* Excerpt */}
                <div>
                  <label className="adm-label">Анотація (для картки)</label>
                  <textarea value={form.excerpt} onChange={e => setForm(f => ({ ...f, excerpt: e.target.value }))}
                    rows={2} placeholder="Короткий опис для попереднього перегляду..."
                    className="adm-input resize-none" />
                </div>

                {/* Content */}
                <div>
                  <label className="adm-label">Текст статті</label>
                  <textarea value={form.content} onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
                    rows={6} placeholder="Основний текст. Кожен новий рядок — новий абзац."
                    className="adm-input resize-y font-mono text-sm" />
                </div>

                {/* Cover photo */}
                <div>
                  <span className="adm-label">Фото обкладинки</span>
                  {form.cover_image ? (
                    <div className="flex items-center gap-3">
                      <img src={form.cover_image} alt="обкладинка" className="w-24 h-16 object-cover border border-adm-line" />
                      <button type="button" onClick={() => setForm(f => ({ ...f, cover_image: '' }))}
                        className="adm-btn adm-btn-sm adm-btn-danger">Прибрати фото</button>
                    </div>
                  ) : (
                    <label className="adm-drop">
                      <input type="file" accept="image/*" className="hidden"
                        onChange={e => { const f = e.target.files?.[0]; if (f) uploadCover(f); e.target.value = '' }} />
                      <ImagePlus className="w-4 h-4" /> Завантажити фото
                    </label>
                  )}
                  <p className="adm-caption mt-1.5">Якщо завантажити фото — воно замінить emoji та градієнт на картці.</p>
                </div>

                {/* Color preset (fallback when no photo) */}
                <div>
                  <span className="adm-label">Колір обкладинки <span className="text-adm-faint">(якщо без фото)</span></span>
                  <div className="flex flex-wrap gap-1">
                    {COLOR_PRESETS.map(p => {
                      const active = form.gradient_from === p.from && form.gradient_to === p.to
                      return (
                        <button key={p.label} type="button"
                          onClick={() => setForm(f => ({ ...f, gradient_from: p.from, gradient_to: p.to }))}
                          className={`flex items-center gap-2 h-9 px-3 border text-xs font-semibold transition-colors
                            ${active ? 'border-adm-ink bg-adm-tint text-adm-heading' : 'border-adm-line bg-adm-surface text-adm-muted hover:border-adm-ink'}`}>
                          <span className="w-4 h-4 shrink-0 border border-black/10"
                            style={{ background: `linear-gradient(135deg, ${p.from}, ${p.to})` }} />
                          {p.label}
                        </button>
                      )
                    })}
                  </div>
                  {/* Preview */}
                  <div className="mt-2 h-12 border border-adm-line flex items-center justify-center text-2xl overflow-hidden"
                    style={form.cover_image ? undefined : { background: `linear-gradient(135deg, ${form.gradient_from}, ${form.gradient_to})` }}>
                    {form.cover_image
                      ? <img src={form.cover_image} alt="" className="w-full h-full object-cover" />
                      : form.emoji}
                  </div>
                </div>

                {/* Published */}
                <label className="flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" checked={form.published}
                    onChange={e => setForm(f => ({ ...f, published: e.target.checked }))}
                    className="w-4 h-4" />
                  <span className="text-sm font-medium">Опублікувати одразу</span>
                </label>

                <div className="flex justify-end gap-2 pt-4 border-t border-adm-line">
                  <button type="button" onClick={() => setShowForm(false)} className="adm-btn adm-btn-quiet">
                    Скасувати
                  </button>
                  <button type="submit" disabled={formSaving} className="adm-btn adm-btn-primary">
                    {formSaving && <Spinner />}
                    {formSaving ? 'Збереження...' : 'Опублікувати'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Posts list */}
          {blogLoading ? (
            <SkeletonRows n={3} h="h-12" />
          ) : posts.length === 0 ? (
            <Empty title="Статей ще немає" hint="Додайте першу кнопкою «Нова стаття»." />
          ) : (
            <div className="adm-list">
              {posts.map(p => (
                <div key={p.id} className={`py-3 flex items-center gap-4 ${p.published ? '' : 'adm-hatch'}`}>
                  {/* Cover preview */}
                  <div className="adm-thumb w-12 h-12 text-2xl"
                    style={p.cover_image ? undefined : { background: `linear-gradient(135deg, ${p.gradient_from}, ${p.gradient_to})` }}>
                    {p.cover_image
                      ? <img src={p.cover_image} alt="" className="w-full h-full object-cover" />
                      : p.emoji}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      {p.is_featured && <span className="adm-badge adm-badge-ink"><Star className="w-3 h-3 fill-current" /> Головна</span>}
                      {!p.published && <span className="adm-badge adm-badge-hatch">Прихована</span>}
                      <span className="adm-badge">{p.category}</span>
                    </div>
                    <p className="font-semibold text-adm-heading truncate">{p.title}</p>
                    <p className="adm-caption tnum mt-0.5">
                      {p.author} · {fmtDate(p.created_at)} · {p.views} перегл.
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button onClick={() => featurePost(p.id)} title={p.is_featured ? 'Головна стаття' : 'Зробити головною'}
                      aria-label={p.is_featured ? 'Головна стаття' : 'Зробити головною'}
                      className={`adm-icon ${p.is_featured ? 'adm-icon-on' : ''}`}>
                      <Star className={`w-4 h-4 ${p.is_featured ? 'fill-current' : ''}`} />
                    </button>
                    <a href={`/blog/${p.id}`} target="_blank" rel="noopener noreferrer"
                      className="adm-icon" title="Переглянути" aria-label="Переглянути">
                      <ExternalLink className="w-4 h-4" />
                    </a>
                    <button onClick={() => togglePublish(p)} title={p.published ? 'Приховати' : 'Опублікувати'}
                      aria-label={p.published ? 'Приховати' : 'Опублікувати'}
                      className={`adm-icon ${p.published ? 'adm-icon-on' : ''}`}>
                      {p.published ? <Check className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
                    </button>
                    {confirmDelete === p.id ? (
                      <span className="ml-1"><Confirm question="Видалити?" onYes={() => deletePost(p.id)} onNo={() => setConfirmDelete(null)} /></span>
                    ) : (
                      <button onClick={() => setConfirmDelete(p.id)} title="Видалити" aria-label="Видалити"
                        className="adm-icon adm-icon-danger">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ── NEWSLETTER ────────────────────────────────────────────────── */}
      {activeTab === 'newsletter' && (
        <>
          <PageHead title="Розсилка" caption="Щотижневий лист підписникам: розклад, тема, аудиторія та вміст." />

          {nlLoading ? (
            <div className="py-20 flex justify-center text-adm-ink"><Spinner className="w-7 h-7" /></div>
          ) : nlError || !nl ? (
            <div className="adm-alert">
              <p className="text-base font-bold">Не вдалось завантажити розсилку</p>
              <p className="text-sm text-adm-muted mt-1">Переконайтесь, що виконано міграцію <code>017_newsletter.sql</code> у Supabase.</p>
              <button onClick={loadNewsletter} className="adm-btn adm-btn-ghost mt-4">Спробувати ще раз</button>
            </div>
          ) : (
            <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-10 items-start">

              {/* Editor */}
              <div className="space-y-8">
                {/* Schedule */}
                <Section title="Розклад">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={nl.enabled}
                      onChange={e => patchNl({ enabled: e.target.checked })}
                      className="w-4 h-4" />
                    <span className="text-sm font-medium">Увімкнути щотижневу автоматичну розсилку</span>
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="adm-label">День тижня</label>
                      <select value={nl.send_dow} onChange={e => patchNl({ send_dow: Number(e.target.value) })}
                        className="adm-input">
                        {DOW_UK.map((d, i) => <option key={i} value={i}>{d}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="adm-label">Час (UTC)</label>
                      <select value={nl.send_hour} onChange={e => patchNl({ send_hour: Number(e.target.value) })}
                        className="adm-input tnum">
                        {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
                      </select>
                    </div>
                  </div>
                  <p className="adm-caption">
                    Київ — це UTC+2/+3. Напр. 07:00 UTC ≈ 09:00–10:00 за Києвом.
                    {nl.last_sent_at && <> · Востаннє: <span className="tnum">{new Date(nl.last_sent_at).toLocaleString('uk-UA')}</span></>}
                  </p>
                </Section>

                {/* Meta */}
                <Section title="Лист">
                  <div>
                    <label className="adm-label">Тема листа</label>
                    <input type="text" value={nl.subject} onChange={e => patchNl({ subject: e.target.value })}
                      className="adm-input" />
                  </div>
                  <div>
                    <label className="adm-label">Кому</label>
                    <select value={nl.audience} onChange={e => patchNl({ audience: e.target.value as 'all' | 'premium' })}
                      className="adm-input">
                      <option value="all">Усім користувачам</option>
                      <option value="premium">Лише Преміум</option>
                    </select>
                  </div>
                </Section>

                {/* Blocks */}
                <Section title="Вміст листа" aside={<span className="adm-caption tnum">Блоків: {nl.blocks.length}</span>}>
                  <div className="space-y-2">
                    {nl.blocks.map((b, i) => (
                      <div key={i} className="border border-adm-line bg-adm-surface p-3">
                        <div className="flex items-center justify-between mb-2">
                          <span className="adm-eyebrow">
                            <span className="tnum">{i + 1}</span> · {b.type === 'heading' ? 'Заголовок' : b.type === 'text' ? 'Текст' : b.type === 'image' ? 'Фото' : 'Кнопка'}
                          </span>
                          <div className="flex items-center gap-1">
                            <button type="button" onClick={() => moveBlock(i, -1)} disabled={i === 0}
                              aria-label="Вище" className="adm-icon w-8 h-8"><ArrowUp className="w-3.5 h-3.5" /></button>
                            <button type="button" onClick={() => moveBlock(i, 1)} disabled={i === nl.blocks.length - 1}
                              aria-label="Нижче" className="adm-icon w-8 h-8"><ArrowDown className="w-3.5 h-3.5" /></button>
                            <button type="button" onClick={() => removeBlock(i)}
                              aria-label="Видалити блок" className="adm-icon adm-icon-danger w-8 h-8"><Trash2 className="w-3.5 h-3.5" /></button>
                          </div>
                        </div>

                        {b.type === 'heading' && (
                          <input type="text" value={b.text ?? ''} onChange={e => setBlock(i, { text: e.target.value })}
                            placeholder="Текст заголовка" className="adm-input font-bold" />
                        )}
                        {b.type === 'text' && (
                          <textarea value={b.text ?? ''} onChange={e => setBlock(i, { text: e.target.value })}
                            rows={3} placeholder="Абзац тексту. Новий рядок — новий рядок у листі."
                            className="adm-input resize-y" />
                        )}
                        {b.type === 'image' && (
                          <div className="space-y-2">
                            {b.url && <img src={b.url} alt="" className="w-full max-h-48 object-cover border border-adm-line" />}
                            <label className="adm-drop min-h-11 text-[13px]">
                              <input type="file" accept="image/*" className="hidden"
                                onChange={e => { const f = e.target.files?.[0]; if (f) uploadBlockImage(i, f); e.target.value = '' }} />
                              <ImagePlus className="w-4 h-4" /> {b.url ? 'Замінити фото' : 'Завантажити фото'}
                            </label>
                            <input type="text" value={b.url ?? ''} onChange={e => setBlock(i, { url: e.target.value })}
                              placeholder="або вставте URL зображення" className="adm-input text-[13px]" />
                          </div>
                        )}
                        {b.type === 'button' && (
                          <div className="grid grid-cols-2 gap-2">
                            <input type="text" value={b.label ?? ''} onChange={e => setBlock(i, { label: e.target.value })}
                              placeholder="Напис на кнопці" className="adm-input" />
                            <input type="text" value={b.url ?? ''} onChange={e => setBlock(i, { url: e.target.value })}
                              placeholder="Посилання (https://…)" className="adm-input" />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Add block buttons */}
                  <div className="flex flex-wrap gap-1">
                    {([['heading', 'Заголовок'], ['text', 'Текст'], ['image', 'Фото'], ['button', 'Кнопка']] as [BlockType, string][]).map(([t, label]) => (
                      <button key={t} type="button" onClick={() => addBlock(t)} className="adm-btn adm-btn-sm adm-btn-quiet">
                        <Plus className="w-3.5 h-3.5" /> {label}
                      </button>
                    ))}
                  </div>
                </Section>

                {/* Actions */}
                <Section>
                  <div className="flex flex-wrap items-center gap-2">
                    <button onClick={saveNewsletter} disabled={nlSaving} className="adm-btn adm-btn-primary">
                      {nlSaving && <Spinner />}{nlSaving ? 'Збереження…' : 'Зберегти'}
                    </button>
                    <button onClick={sendNewsletterTest} disabled={nlTesting || nl.blocks.length === 0} className="adm-btn adm-btn-quiet">
                      {nlTesting ? 'Надсилання…' : 'Тест собі'}
                    </button>
                    {!nlConfirmSend ? (
                      <button onClick={() => setNlConfirmSend(true)} disabled={nl.blocks.length === 0} className="adm-btn adm-btn-ghost">
                        Надіслати зараз
                      </button>
                    ) : (
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">Надіслати {nl.audience === 'premium' ? 'Преміум' : 'усім'} зараз?</span>
                        <button onClick={sendNewsletterNow} disabled={nlSending} className="adm-btn adm-btn-sm adm-btn-primary">
                          {nlSending ? 'Надсилання…' : 'Так'}
                        </button>
                        <button onClick={() => setNlConfirmSend(false)} disabled={nlSending} className="adm-btn adm-btn-sm adm-btn-quiet">
                          Ні
                        </button>
                      </span>
                    )}
                  </div>
                  <p className="adm-caption">«Зберегти» не надсилає лист — лише записує розклад і вміст. «Надіслати зараз» ігнорує розклад.</p>
                </Section>
              </div>

              {/* Live preview */}
              <div className="lg:sticky lg:top-[125px]">
                <p className="adm-eyebrow mb-2">Попередній перегляд</p>
                <div className="overflow-hidden border border-adm-line">
                  <div className="bg-forest py-5 text-center">
                    <span className="text-white font-black tracking-[2px] text-lg">🌱 ВИРОСТЕ</span>
                  </div>
                  <div className="bg-gray-50 p-6">
                    {nl.blocks.length === 0 && <p className="text-sm text-gray-400 text-center py-8">Додайте блоки ліворуч…</p>}
                    {nl.blocks.map((b, i) => (
                      <div key={i}>
                        {b.type === 'heading' && <h2 className="text-forest text-lg font-bold mt-5 mb-2">{b.text}</h2>}
                        {b.type === 'text' && <p className="text-[15px] leading-relaxed text-gray-700 mb-4 whitespace-pre-line">{b.text}</p>}
                        {b.type === 'image' && b.url && <img src={b.url} alt={b.alt ?? ''} className="w-full rounded-xl my-4" />}
                        {b.type === 'button' && b.url && (
                          <div className="text-center my-6">
                            <span className="inline-block px-8 py-3.5 bg-forest text-white font-black text-sm rounded-lg">{b.label || 'Відкрити'}</span>
                          </div>
                        )}
                      </div>
                    ))}
                    <hr className="border-gray-200 my-5" />
                    <p className="text-xs text-gray-400 text-center">Виросте — ваш персональний садовий помічник</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ── SHOP ──────────────────────────────────────────────────────── */}
      {activeTab === 'shop_products' && <AdminShopProducts />}
      {activeTab === 'shop_orders' && <AdminShopOrders />}
      {activeTab === 'shop_showcase' && <AdminShowcase />}
      {activeTab === 'shop_categories' && <AdminShopCategories />}
    </AdminShell>
  )
}

/** Label / value pair in a nursery's contact list. */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 min-w-0">
      <dt className="w-24 shrink-0 text-adm-faint">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}
