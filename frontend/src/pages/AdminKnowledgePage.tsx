import { useEffect, useState } from 'react'
import { toast } from 'react-hot-toast'
import { ArrowLeft, Check, Circle, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import type { JSONContent } from '@tiptap/react'
import api from '../lib/api'
import { addTags } from '../lib/tags'
import TipTapEditor from '../components/TipTapEditor'
import { AdminGate, AdminShell, Empty, PageHead, Section, Spinner } from '../components/admin/ui'

interface Category { id: string; name: string; slug: string; emoji: string | null }
interface Article {
  id: string
  category_id: string | null
  title: string
  slug: string
  excerpt: string | null
  content: JSONContent
  cover_image: string | null
  tags: string[] | null
  published: boolean
  views: number
}
interface Profile { is_admin: boolean }

const EMPTY_DOC: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] }

interface FormState {
  id: string | null
  category_id: string
  title: string
  excerpt: string
  cover_image: string
  tags: string[]
  published: boolean
  content: JSONContent
}

const emptyForm = (): FormState => ({
  id: null, category_id: '', title: '', excerpt: '', cover_image: '', tags: [], published: false, content: EMPTY_DOC,
})

export default function AdminKnowledgePage() {
  const [isAdmin,  setIsAdmin]  = useState<boolean | null>(null)
  const [pageLoad, setPageLoad] = useState(true)
  const [categories, setCategories] = useState<Category[]>([])
  const [articles,   setArticles]   = useState<Article[]>([])
  const [form, setForm]       = useState<FormState | null>(null)   // null = list view
  const [saving, setSaving]   = useState(false)
  const [tagInput, setTagInput] = useState('')
  const [newCat, setNewCat]   = useState({ name: '', emoji: '', description: '', subcategories: '' })

  useEffect(() => {
    api.get<Profile>('/api/users/me')
      .then(r => {
        setIsAdmin(r.data.is_admin === true)
        if (r.data.is_admin) loadAll()
      })
      .catch(() => setIsAdmin(false))
      .finally(() => setPageLoad(false))
  }, [])

  function loadAll() {
    api.get<Category[]>('/api/knowledge/categories').then(r => setCategories(r.data)).catch(() => {})
    api.get<Article[]>('/api/knowledge/admin/articles').then(r => setArticles(r.data)).catch(() => {})
  }

  /** Open the editor (or the list, with null). Half-typed tags never carry over. */
  function showForm(next: FormState | null) {
    setTagInput('')
    setForm(next)
  }

  function openEdit(a: Article) {
    showForm({
      id: a.id, category_id: a.category_id ?? '', title: a.title, excerpt: a.excerpt ?? '',
      cover_image: a.cover_image ?? '', tags: a.tags ?? [], published: a.published,
      content: a.content && (a.content as JSONContent).type ? a.content : EMPTY_DOC,
    })
  }

  async function save() {
    if (!form) return
    if (!form.title.trim()) { toast.error('Введіть заголовок'); return }
    setSaving(true)
    const payload = {
      category_id: form.category_id || null,
      title: form.title.trim(),
      excerpt: form.excerpt.trim() || null,
      cover_image: form.cover_image.trim() || null,
      tags: addTags(form.tags, tagInput),   // include a tag typed without Enter
      published: form.published,
      content: form.content,
    }
    try {
      if (form.id) await api.patch(`/api/knowledge/articles/${form.id}`, payload)
      else await api.post('/api/knowledge/articles', payload)
      toast.success('Збережено')
      showForm(null)
      loadAll()
    } catch {
      toast.error('Помилка збереження')
    } finally {
      setSaving(false)
    }
  }

  async function remove(id: string) {
    if (!window.confirm('Видалити статтю?')) return
    await api.delete(`/api/knowledge/articles/${id}`).catch(() => {})
    setArticles(prev => prev.filter(a => a.id !== id))
  }

  async function togglePublish(a: Article) {
    await api.patch(`/api/knowledge/articles/${a.id}`, { published: !a.published }).catch(() => {})
    loadAll()
  }

  async function addCategory() {
    if (!newCat.name.trim()) return
    try {
      await api.post('/api/knowledge/categories', {
        name: newCat.name.trim(),
        emoji: newCat.emoji.trim() || null,
        description: newCat.description.trim() || null,
        subcategories: newCat.subcategories.split(',').map(s => s.trim()).filter(Boolean),
      })
      setNewCat({ name: '', emoji: '', description: '', subcategories: '' })
      api.get<Category[]>('/api/knowledge/categories').then(r => setCategories(r.data))
    } catch { toast.error('Помилка') }
  }

  async function uploadCover(file: File) {
    const fd = new FormData(); fd.append('file', file)
    try {
      const r = await api.post<{ url: string }>('/api/knowledge/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } })
      setForm(f => f && { ...f, cover_image: r.data.url })
    } catch { toast.error('Не вдалось завантажити') }
  }

  if (pageLoad || !isAdmin) return <AdminGate loading={pageLoad} />

  /* ── Editor view ── */
  if (form) return (
    <AdminShell active="knowledge">
      <button onClick={() => showForm(null)} className="inline-flex items-center gap-1.5 text-sm text-adm-muted hover:text-adm-ink mb-3">
        <ArrowLeft className="w-4 h-4" /> Назад до списку
      </button>
      <PageHead title={form.id ? 'Редагувати статтю' : 'Нова стаття'}
        actions={
          <>
            <button onClick={() => showForm(null)} className="adm-btn adm-btn-quiet">Скасувати</button>
            <button onClick={save} disabled={saving} className="adm-btn adm-btn-primary">
              {saving && <Spinner />}{saving ? 'Збереження…' : 'Зберегти'}
            </button>
          </>
        } />

      <div className="max-w-3xl space-y-5">
        <div>
          <label className="adm-label" htmlFor="kb-title">Заголовок</label>
          <input id="kb-title"
            type="text" value={form.title} onChange={e => setForm(f => f && { ...f, title: e.target.value })}
            placeholder="Заголовок статті"
            className="adm-input text-lg font-bold min-h-12"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="adm-label" htmlFor="kb-category">Категорія</label>
            <select id="kb-category" value={form.category_id} onChange={e => setForm(f => f && { ...f, category_id: e.target.value })}
              className="adm-input">
              <option value="">Без категорії</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
            </select>
          </div>
          <div>
            <span className="adm-label">Статус</span>
            <label className="adm-input flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.published} onChange={e => setForm(f => f && { ...f, published: e.target.checked })} className="w-4 h-4" />
              <span className="text-sm font-medium">Опубліковано</span>
            </label>
          </div>
        </div>

        <div>
          <label className="adm-label" htmlFor="kb-excerpt">Анотація</label>
          <textarea id="kb-excerpt"
            value={form.excerpt} onChange={e => setForm(f => f && { ...f, excerpt: e.target.value })}
            rows={2} placeholder="Анотація (для картки і пошуку)"
            className="adm-input resize-none"
          />
        </div>

        {/* Cover */}
        <div>
          <label className="adm-label" htmlFor="kb-cover">Обкладинка</label>
          <div className="flex items-center gap-2">
            {form.cover_image && <img src={form.cover_image} alt="cover" className="w-11 h-11 object-cover border border-adm-line shrink-0" />}
            <input id="kb-cover"
              type="text" value={form.cover_image} onChange={e => setForm(f => f && { ...f, cover_image: e.target.value })}
              placeholder="URL обкладинки"
              className="adm-input flex-1"
            />
            <label className="adm-btn adm-btn-quiet cursor-pointer" title="Завантажити фото">
              <Upload className="w-4 h-4" /> Фото
              <input type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) uploadCover(f) }} />
            </label>
          </div>
        </div>

        {/* Tags */}
        <div>
          <label className="adm-label" htmlFor="kb-tags">Теги</label>
          {form.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {form.tags.map(t => (
                <span key={t} className="adm-badge adm-badge-ink pr-1">
                  {t}
                  <button type="button" aria-label={`Прибрати тег ${t}`}
                    onClick={() => setForm(f => f && { ...f, tags: f.tags.filter(x => x !== t) })}
                    className="w-5 h-5 inline-flex items-center justify-center hover:bg-adm-hover hover:text-white">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <input id="kb-tags"
            type="text" value={tagInput}
            onChange={e => {
              const v = e.target.value
              if (!/[,;]/.test(v)) { setTagInput(v); return }
              // A comma, typed or pasted, finishes the tags before it.
              const cut = Math.max(v.lastIndexOf(','), v.lastIndexOf(';'))
              setForm(f => f && { ...f, tags: addTags(f.tags, v.slice(0, cut)) })
              setTagInput(v.slice(cut + 1).trimStart())
            }}
            onKeyDown={e => {
              if (e.key !== 'Enter') return
              e.preventDefault()
              setForm(f => f && { ...f, tags: addTags(f.tags, tagInput) })
              setTagInput('')
            }}
            placeholder="томати, розсада, теплиця"
            aria-describedby="kb-tags-hint"
            className="adm-input"
          />
          <p id="kb-tags-hint" className="adm-caption mt-1.5">
            Через кому або Enter. Теги видно внизу статті, за ними працює пошук.
          </p>
        </div>

        {/* Body */}
        <Section title="Текст статті">
          <div className="bg-adm-surface">
            <TipTapEditor key={form.id ?? 'new'} initialContent={form.content}
              toolbarTop="top-[145px] lg:top-[97px]" /* the admin tab strip adds 48px on small screens */
              onChange={doc => setForm(f => f && { ...f, content: doc })} />
          </div>
        </Section>

        <div className="flex justify-end gap-2 pt-5 border-t border-adm-line">
          <button onClick={() => showForm(null)} className="adm-btn adm-btn-quiet">Скасувати</button>
          <button onClick={save} disabled={saving} className="adm-btn adm-btn-primary">
            {saving && <Spinner />}{saving ? 'Збереження…' : 'Зберегти'}
          </button>
        </div>
      </div>
    </AdminShell>
  )

  /* ── List view ── */
  return (
    <AdminShell active="knowledge">
      <PageHead title="База знань"
        caption={<span className="tnum">Статей: {articles.length} · Категорій: {categories.length}</span>}
        actions={
          <button onClick={() => showForm(emptyForm())} className="adm-btn adm-btn-primary">
            <Plus className="w-4 h-4" /> Нова стаття
          </button>
        } />

      {/* Categories manager */}
      <Section title="Категорії">
        <div className="flex flex-wrap gap-1.5">
          {categories.map(c => (
            <span key={c.id} className="adm-badge text-sm text-adm-ink">{`${c.emoji ?? ''} ${c.name}`.trim()}</span>
          ))}
          {categories.length === 0 && <span className="text-sm text-adm-muted">Ще немає категорій</span>}
        </div>
        <div className="adm-note space-y-2">
          <p className="adm-eyebrow">Нова категорія</p>
          <div className="flex gap-2">
            <input value={newCat.emoji} onChange={e => setNewCat(c => ({ ...c, emoji: e.target.value }))} placeholder="🌱"
              aria-label="Emoji" className="adm-input w-14 text-center px-1" />
            <input value={newCat.name} onChange={e => setNewCat(c => ({ ...c, name: e.target.value }))} placeholder="Назва категорії"
              aria-label="Назва категорії" className="adm-input flex-1" />
            <button onClick={addCategory} className="adm-btn adm-btn-ghost">Додати</button>
          </div>
          <input value={newCat.description} onChange={e => setNewCat(c => ({ ...c, description: e.target.value }))} placeholder="Короткий опис категорії"
            aria-label="Опис категорії" className="adm-input" />
          <input value={newCat.subcategories} onChange={e => setNewCat(c => ({ ...c, subcategories: e.target.value }))} placeholder="Підтеми через кому: Косточкові, Семечкові, Виноград"
            aria-label="Підтеми" className="adm-input" />
        </div>
      </Section>

      {/* Articles */}
      <Section title="Статті" aside={<span className="adm-caption tnum">{articles.length}</span>} className="mt-10">
        {articles.length === 0 ? (
          <Empty title="Статей ще немає" hint="Створіть першу кнопкою «Нова стаття»." />
        ) : (
          <div className="adm-list">
            {articles.map(a => (
              <div key={a.id} className={`flex items-center gap-4 py-3 ${a.published ? '' : 'adm-hatch'}`}>
                <div className="adm-thumb w-11 h-11">
                  {a.cover_image
                    ? <img src={a.cover_image} alt="" className="w-full h-full object-cover" />
                    : <span className="text-xs text-adm-faint">KB</span>}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {!a.published && <span className="adm-badge adm-badge-hatch">Чернетка</span>}
                    <p className="font-semibold text-adm-heading truncate">{a.title}</p>
                  </div>
                  <p className="adm-caption tnum mt-0.5">{a.views} перегл. · /{a.slug}</p>
                  {(a.tags?.length ?? 0) > 0 && (
                    <p className="adm-caption mt-0.5">{a.tags!.map(t => `#${t}`).join('  ')}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button onClick={() => togglePublish(a)} title={a.published ? 'Приховати' : 'Опублікувати'}
                    aria-label={a.published ? 'Приховати' : 'Опублікувати'}
                    className={`adm-icon ${a.published ? 'adm-icon-on' : ''}`}>
                    {a.published ? <Check className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
                  </button>
                  <button onClick={() => openEdit(a)} title="Редагувати" aria-label="Редагувати" className="adm-icon">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => remove(a.id)} title="Видалити" aria-label="Видалити" className="adm-icon adm-icon-danger">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
    </AdminShell>
  )
}
