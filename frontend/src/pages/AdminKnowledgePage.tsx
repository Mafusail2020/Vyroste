import { useEffect, useState } from 'react'
import { toast } from 'react-hot-toast'
import { ArrowLeft, Check, Circle, Pencil, Plus, Tags, Trash2, Upload } from 'lucide-react'
import type { JSONContent } from '@tiptap/react'
import api from '../lib/api'
import type { AdminArticle, KbCategory, KbTopics } from '../lib/kb'
import { shrinkImage } from '../lib/shrinkImage'
import { addTags } from '../lib/tags'
import TipTapEditor from '../components/TipTapEditor'
import AdminKbCategories from '../components/admin/AdminKbCategories'
import { QuickTopics, TagInput, TopicPicker } from '../components/admin/KbTopics'
import { AdminGate, AdminShell, Empty, PageHead, Section, Spinner } from '../components/admin/ui'

interface Profile { is_admin: boolean }

const EMPTY_DOC: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] }

/** Google shows about this many characters of a description. */
const SEO_LENGTH = 160

interface FormState extends KbTopics {
  id: string | null
  title: string
  excerpt: string
  seo_description: string
  cover_image: string
  tags: string[]
  published: boolean
  content: JSONContent
}

const emptyForm = (): FormState => ({
  id: null, category_ids: [], subcategory_ids: [], title: '', excerpt: '', seo_description: '', cover_image: '', tags: [], published: false, content: EMPTY_DOC,
})

/** «Город (Томати, Огірки) · Теплиця» */
function topicText(a: AdminArticle, categories: KbCategory[]): string {
  return categories.filter(c => a.category_ids.includes(c.id)).map(c => {
    const subs = c.subs.filter(s => a.subcategory_ids.includes(s.id)).map(s => s.name)
    return subs.length ? `${c.name} (${subs.join(', ')})` : c.name
  }).join(' · ')
}

/** Choices of the list filter besides category ids: what still has to be filled in. */
const GAPS = {
  no_category: 'Без категорії',
  no_sub: 'Без підтем',
  no_tags: 'Без тегів',
} as const

function matchesFilter(a: AdminArticle, filter: string): boolean {
  switch (filter) {
    case '': return true
    case 'no_category': return a.category_ids.length === 0
    case 'no_sub': return a.subcategory_ids.length === 0
    case 'no_tags': return !a.tags?.length
    default: return a.category_ids.includes(filter)
  }
}

export default function AdminKnowledgePage() {
  const [isAdmin,  setIsAdmin]  = useState<boolean | null>(null)
  const [pageLoad, setPageLoad] = useState(true)
  const [categories, setCategories] = useState<KbCategory[]>([])
  const [articles,   setArticles]   = useState<AdminArticle[]>([])
  const [form, setForm]       = useState<FormState | null>(null)   // null = list view
  const [saving, setSaving]   = useState(false)
  const [tagInput, setTagInput] = useState('')
  const [uploads, setUploads] = useState(0)   // pictures on their way into the text
  const [view, setView]       = useState<'articles' | 'categories'>('articles')
  const [filter, setFilter]   = useState('')
  const [quickId, setQuickId] = useState<string | null>(null)   // article with the topics panel open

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
    api.get<KbCategory[]>('/api/knowledge/categories').then(r => setCategories(r.data)).catch(() => {})
    api.get<AdminArticle[]>('/api/knowledge/admin/articles').then(r => setArticles(r.data)).catch(() => {})
  }

  /** Open the editor (or the list, with null). Half-typed tags never carry over. */
  function showForm(next: FormState | null) {
    setTagInput('')
    setUploads(0)
    setForm(next)
  }

  function openEdit(a: AdminArticle) {
    showForm({
      id: a.id, category_ids: a.category_ids, subcategory_ids: a.subcategory_ids,
      title: a.title, excerpt: a.excerpt ?? '', seo_description: a.seo_description ?? '',
      cover_image: a.cover_image ?? '', tags: a.tags ?? [], published: a.published,
      content: a.content && (a.content as JSONContent).type ? a.content : EMPTY_DOC,
    })
  }

  async function save() {
    if (!form) return
    if (!form.title.trim()) { toast.error('Введіть заголовок'); return }
    setSaving(true)
    const payload = {
      category_ids: form.category_ids,
      subcategory_ids: form.subcategory_ids,
      title: form.title.trim(),
      excerpt: form.excerpt.trim() || null,
      seo_description: form.seo_description.trim() || null,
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

  async function togglePublish(a: AdminArticle) {
    await api.patch(`/api/knowledge/articles/${a.id}`, { published: !a.published }).catch(() => {})
    loadAll()
  }

  async function uploadCover(file: File) {
    try {
      // JPEG: messengers don't all show WebP in link previews.
      const fd = new FormData(); fd.append('file', await shrinkImage(file, 'image/jpeg'))
      const r = await api.post<{ url: string }>('/api/knowledge/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } })
      setForm(f => f && { ...f, cover_image: r.data.url })
    } catch { toast.error('Не вдалось завантажити фото. Спробуйте JPG або PNG до 5 МБ.') }
  }

  if (pageLoad || !isAdmin) return <AdminGate loading={pageLoad} />

  const saveButton = (
    <button onClick={save} disabled={saving || uploads > 0} className="adm-btn adm-btn-primary">
      {(saving || uploads > 0) && <Spinner />}{uploads > 0 ? 'Завантаження фото…' : saving ? 'Збереження…' : 'Зберегти'}
    </button>
  )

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
            {saveButton}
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

        <div>
          <span className="adm-label">Статус</span>
          <label className="adm-input flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form.published} onChange={e => setForm(f => f && { ...f, published: e.target.checked })} className="w-4 h-4" />
            <span className="text-sm font-medium">Опубліковано</span>
          </label>
        </div>

        <TopicPicker categories={categories} value={form} onChange={topics => setForm(f => f && { ...f, ...topics })} />

        <div>
          <label className="adm-label" htmlFor="kb-excerpt">Анотація</label>
          <textarea id="kb-excerpt"
            value={form.excerpt} onChange={e => setForm(f => f && { ...f, excerpt: e.target.value })}
            rows={2} placeholder="Анотація (для картки і пошуку)"
            className="adm-input resize-none"
          />
        </div>

        <div>
          <label className="adm-label" htmlFor="kb-seo">Опис для Google (необовʼязково)</label>
          <textarea id="kb-seo"
            value={form.seo_description} onChange={e => setForm(f => f && { ...f, seo_description: e.target.value })}
            rows={2} placeholder="Порожньо — Google отримає анотацію"
            aria-describedby="kb-seo-hint"
            className="adm-input resize-none"
          />
          <p id="kb-seo-hint" className="adm-caption mt-1.5 flex justify-between gap-4">
            <span>Google показує приблизно перші {SEO_LENGTH} символів. На сайті цей опис не видно.</span>
            <span className={`tnum shrink-0 ${form.seo_description.length > SEO_LENGTH ? 'text-adm-red font-semibold' : ''}`}>
              {form.seo_description.length} / {SEO_LENGTH}
            </span>
          </p>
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

        <TagInput id="kb-tags" tags={form.tags} text={tagInput}
          onTags={tags => setForm(f => f && { ...f, tags })} onText={setTagInput} />

        {/* Body */}
        <Section title="Текст статті">
          <div className="bg-adm-surface">
            <TipTapEditor key={form.id ?? 'new'} initialContent={form.content}
              toolbarTop="top-[145px] lg:top-[97px]" /* the admin tab strip adds 48px on small screens */
              linkTargets={articles.filter(a => a.id !== form.id)}
              onUploading={busy => setUploads(n => Math.max(0, n + (busy ? 1 : -1)))}
              onChange={doc => setForm(f => f && { ...f, content: doc })} />
          </div>
        </Section>

        <div className="flex justify-end gap-2 pt-5 border-t border-adm-line">
          <button onClick={() => showForm(null)} className="adm-btn adm-btn-quiet">Скасувати</button>
          {saveButton}
        </div>
      </div>
    </AdminShell>
  )

  /* ── List view ── */
  // The article being edited stays in sight even when it no longer fits the filter.
  const shown = articles.filter(a => a.id === quickId || matchesFilter(a, filter))
  return (
    <AdminShell active="knowledge">
      <PageHead title="База знань"
        caption={<span className="tnum">Статей: {articles.length} · Категорій: {categories.length}</span>}
        actions={
          <button onClick={() => showForm(emptyForm())} className="adm-btn adm-btn-primary">
            <Plus className="w-4 h-4" /> Нова стаття
          </button>
        } />

      <div className="flex border-b border-adm-line mb-6">
        {([['articles', 'Статті'], ['categories', 'Категорії']] as const).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setView(key)} aria-pressed={view === key}
            className={`h-11 px-4 -mb-px text-sm font-semibold border-b-2 transition-colors
              ${view === key ? 'border-adm-ink text-adm-heading' : 'border-transparent text-adm-muted hover:text-adm-ink'}`}>
            {label}
          </button>
        ))}
      </div>

      {view === 'categories' && (
        <AdminKbCategories categories={categories} articles={articles} onReorder={setCategories} onChanged={loadAll} />
      )}

      {/* Articles */}
      {view === 'articles' && <>
        <label className="flex flex-wrap items-center gap-3 mb-4">
          <span className="text-sm text-adm-muted">Показати</span>
          <select value={filter} onChange={e => setFilter(e.target.value)} className="adm-input w-auto max-w-full">
            <option value="">Усі статті</option>
            {Object.entries(GAPS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            {categories.map(c => <option key={c.id} value={c.id}>{`${c.emoji ?? ''} ${c.name}`.trim()}</option>)}
          </select>
          <span className="adm-caption tnum">{shown.length}</span>
        </label>
        {articles.length === 0 ? (
          <Empty title="Статей ще немає" hint="Створіть першу кнопкою «Нова стаття»." />
        ) : shown.length === 0 ? (
          <Empty title="Таких статей немає" />
        ) : (
          <div className="adm-list">
            {shown.map(a => (
              <div key={a.id}>
                <div className={`flex items-center gap-4 py-3 ${a.published ? '' : 'adm-hatch'}`}>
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
                    <p className="adm-caption mt-0.5">{topicText(a, categories) || 'Без категорії'}</p>
                    {(a.tags?.length ?? 0) > 0 && (
                      <p className="adm-caption mt-0.5">{a.tags!.map(t => `#${t}`).join('  ')}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button onClick={() => setQuickId(id => (id === a.id ? null : a.id))} title="Теми і теги"
                      aria-label="Теми і теги" aria-expanded={quickId === a.id} className="adm-icon">
                      <Tags className="w-4 h-4" />
                    </button>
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
                {quickId === a.id && (
                  <QuickTopics article={a} categories={categories} onClose={() => setQuickId(null)}
                    onSaved={() => { setQuickId(null); loadAll() }} />
                )}
              </div>
            ))}
          </div>
        )}
      </>}
    </AdminShell>
  )
}
