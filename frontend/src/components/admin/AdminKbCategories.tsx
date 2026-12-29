/* Knowledge base categories: add, edit (with subcategories), reorder, delete.
 * Deleting a category that has articles asks where to move them. */
import { useState } from 'react'
import { toast } from 'react-hot-toast'
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, X } from 'lucide-react'
import api from '../../lib/api'
import { articlesWord, moveItem, type AdminArticle, type KbCategory } from '../../lib/kb'
import { addTags } from '../../lib/tags'
import { Confirm, Empty, Spinner } from './ui'

interface Props {
  categories: KbCategory[]
  /** All articles, drafts too: visitors' counts leave drafts out. */
  articles: AdminArticle[]
  onReorder: (next: KbCategory[]) => void
  onChanged: () => void
}

export default function AdminKbCategories({ categories, articles, onReorder, onChanged }: Props) {
  const [open, setOpen] = useState<{ id: string; mode: 'edit' | 'delete' } | null>(null)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)

  const countOf = (id: string) => articles.filter(a => a.category_ids.includes(id)).length

  async function reorder(i: number, dir: -1 | 1) {
    const next = moveItem(categories, i, dir)
    onReorder(next)
    setBusy(true)
    try {
      await api.put('/api/knowledge/categories/order', { ids: next.map(c => c.id) })
    } catch {
      toast.error('Не вдалось змінити порядок')
      onChanged()
    } finally {
      setBusy(false)
    }
  }

  function done() {
    setOpen(null)
    setAdding(false)
    onChanged()
  }

  return (
    <div className="space-y-5">
      {adding
        ? <CategoryEditor articles={articles} onSaved={done} onClose={() => setAdding(false)} />
        : (
          <button type="button" onClick={() => { setAdding(true); setOpen(null) }} className="adm-btn adm-btn-ghost">
            <Plus className="w-4 h-4" /> Нова категорія
          </button>
        )}

      {categories.length === 0 ? <Empty title="Ще немає категорій" /> : (
        <div className="adm-list">
          {categories.map((c, i) => {
            const n = countOf(c.id)
            const mode = open?.id === c.id ? open.mode : null
            return (
              <div key={c.id} className="py-3">
                <div className="flex items-center gap-2 sm:gap-3">
                  <span className="adm-thumb w-11 h-11">{c.emoji || <span className="text-xs text-adm-faint">KB</span>}</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-adm-heading">{c.name}</p>
                    <p className="adm-caption mt-0.5">
                      <span className="tnum">{n} {articlesWord(n)}</span>
                      {c.subs.length > 0 && ` · ${c.subs.map(s => s.name).join(', ')}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => reorder(i, -1)} disabled={busy || i === 0}
                      title="Вище" aria-label={`Вище: ${c.name}`} className="adm-icon"><ArrowUp className="w-4 h-4" /></button>
                    <button type="button" onClick={() => reorder(i, 1)} disabled={busy || i === categories.length - 1}
                      title="Нижче" aria-label={`Нижче: ${c.name}`} className="adm-icon"><ArrowDown className="w-4 h-4" /></button>
                    <button type="button" onClick={() => { setAdding(false); setOpen(mode === 'edit' ? null : { id: c.id, mode: 'edit' }) }}
                      title="Редагувати" aria-label={`Редагувати: ${c.name}`} aria-expanded={mode === 'edit'} className="adm-icon">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => setOpen(mode === 'delete' ? null : { id: c.id, mode: 'delete' })}
                      title="Видалити" aria-label={`Видалити: ${c.name}`} aria-expanded={mode === 'delete'} className="adm-icon adm-icon-danger">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {mode === 'edit' && (
                  <div className="mt-3"><CategoryEditor category={c} articles={articles} onSaved={done} onClose={() => setOpen(null)} /></div>
                )}
                {mode === 'delete' && (
                  <DeletePanel category={c} count={n} others={categories.filter(x => x.id !== c.id)}
                    onDeleted={done} onClose={() => setOpen(null)} />
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Value of the «don't move the articles» choice. */
const NOWHERE = 'nowhere'

function DeletePanel({ category, count, others, onDeleted, onClose }: {
  category: KbCategory
  count: number
  others: KbCategory[]
  onDeleted: () => void
  onClose: () => void
}) {
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    try {
      await api.delete(`/api/knowledge/categories/${category.id}`, {
        params: target && target !== NOWHERE ? { move_to: target } : {},
      })
      toast.success(`Категорію «${category.name}» видалено`)
      onDeleted()
    } catch {
      toast.error('Не вдалось видалити категорію')
      setBusy(false)
    }
  }

  return (
    <div className="adm-note mt-3 space-y-3">
      {count > 0 && (
        <div>
          <label className="adm-label" htmlFor={`move-${category.id}`}>
            У категорії {count} {articlesWord(count)}. Куди перенести?
          </label>
          <select id={`move-${category.id}`} value={target} onChange={e => setTarget(e.target.value)} className="adm-input">
            <option value="">Оберіть категорію…</option>
            {others.map(c => <option key={c.id} value={c.id}>{`${c.emoji ?? ''} ${c.name}`.trim()}</option>)}
            <option value={NOWHERE}>Нікуди: статті лишаться без цієї категорії</option>
          </select>
          <p className="adm-caption mt-1.5">Самі статті не видаляються. Інші їхні категорії не зміняться.</p>
        </div>
      )}
      {count === 0 || target
        ? <Confirm question={`Видалити «${category.name}»?`} yes="Видалити" no="Скасувати" busy={busy} onYes={run} onNo={onClose} />
        : <button type="button" onClick={onClose} className="adm-btn adm-btn-sm adm-btn-quiet">Скасувати</button>}
    </div>
  )
}

interface SubDraft { key: string; id: string | null; name: string }

/** Form for a new category (no `category`) or an existing one. */
function CategoryEditor({ category, articles, onSaved, onClose }: {
  category?: KbCategory
  articles: AdminArticle[]
  onSaved: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(category?.name ?? '')
  const [emoji, setEmoji] = useState(category?.emoji ?? '')
  const [description, setDescription] = useState(category?.description ?? '')
  const [subs, setSubs] = useState<SubDraft[]>((category?.subs ?? []).map(s => ({ key: s.id, id: s.id, name: s.name })))
  const [newSub, setNewSub] = useState('')
  const [saving, setSaving] = useState(false)
  const uid = category?.id ?? 'new'

  /** The list plus what is typed in the «new» field (several with commas). */
  function withTyped(): SubDraft[] {
    const names = subs.map(s => s.name)
    const added = addTags(names, newSub).slice(names.length)
    return [...subs, ...added.map(n => ({ key: crypto.randomUUID(), id: null, name: n }))]
  }

  function addSubs() {
    setSubs(withTyped())
    setNewSub('')
  }

  async function save() {
    if (!name.trim()) { toast.error('Введіть назву категорії'); return }
    const all = withTyped().filter(s => s.name.trim())
    const names = all.map(s => s.name.trim().toLowerCase())
    if (new Set(names).size < names.length) { toast.error('Є дві підтеми з однаковою назвою'); return }
    setSaving(true)
    const base = { name: name.trim(), emoji: emoji.trim() || null, description: description.trim() || null }
    try {
      if (category) {
        await api.patch(`/api/knowledge/categories/${category.id}`, {
          ...base, subs: all.map(s => ({ id: s.id, name: s.name.trim() })),
        })
      } else {
        await api.post('/api/knowledge/categories', { ...base, subcategories: all.map(s => s.name.trim()) })
      }
      toast.success('Збережено')
      onSaved()
    } catch {
      toast.error('Не вдалось зберегти категорію')
      setSaving(false)
    }
  }

  return (
    <div className="adm-note space-y-4">
      {!category && <p className="adm-eyebrow">Нова категорія</p>}
      <div className="flex gap-2">
        <div>
          <label className="adm-label" htmlFor={`emoji-${uid}`}>Emoji</label>
          <input id={`emoji-${uid}`} value={emoji} onChange={e => setEmoji(e.target.value)} placeholder="🌱"
            className="adm-input w-16 text-center px-1" />
        </div>
        <div className="flex-1">
          <label className="adm-label" htmlFor={`name-${uid}`}>Назва</label>
          <input id={`name-${uid}`} value={name} onChange={e => setName(e.target.value)} placeholder="Назва категорії" className="adm-input" />
        </div>
      </div>
      <div>
        <label className="adm-label" htmlFor={`desc-${uid}`}>Опис</label>
        <textarea id={`desc-${uid}`} value={description} onChange={e => setDescription(e.target.value)} rows={2}
          placeholder="Короткий опис для картки" className="adm-input resize-none" />
      </div>

      <div>
        <p className="adm-label">Підтеми</p>
        {subs.length > 0 && (
          <div className="adm-list mb-2">
            {subs.map((s, i) => {
              const n = s.id ? articles.filter(a => a.subcategory_ids.includes(s.id!)).length : 0
              return (
                <div key={s.key} className="flex items-center gap-1.5 py-1.5">
                  <input value={s.name} aria-label={`Підтема ${i + 1}`}
                    onChange={e => setSubs(list => list.map(x => (x.key === s.key ? { ...x, name: e.target.value } : x)))}
                    className="adm-input flex-1 min-w-0" />
                  <span className="adm-caption tnum w-20 text-right shrink-0">{n > 0 ? `${n} ${articlesWord(n)}` : ''}</span>
                  <button type="button" onClick={() => setSubs(list => moveItem(list, i, -1))} disabled={i === 0}
                    aria-label={`Вище: ${s.name}`} className="adm-icon"><ArrowUp className="w-4 h-4" /></button>
                  <button type="button" onClick={() => setSubs(list => moveItem(list, i, 1))} disabled={i === subs.length - 1}
                    aria-label={`Нижче: ${s.name}`} className="adm-icon"><ArrowDown className="w-4 h-4" /></button>
                  <button type="button" onClick={() => setSubs(list => list.filter(x => x.key !== s.key))}
                    aria-label={`Прибрати підтему ${s.name}`} className="adm-icon adm-icon-danger"><X className="w-4 h-4" /></button>
                </div>
              )
            })}
          </div>
        )}
        <div className="flex gap-2">
          <input value={newSub} onChange={e => setNewSub(e.target.value)} aria-label="Нова підтема"
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSubs() } }}
            placeholder="Нова підтема (кілька — через кому)" className="adm-input flex-1" />
          <button type="button" onClick={addSubs} disabled={!newSub.trim()} className="adm-btn adm-btn-quiet">Додати</button>
        </div>
        {category && (
          <p className="adm-caption mt-1.5">Якщо прибрати підтему, її статті залишаться в категорії.</p>
        )}
      </div>

      <div className="flex gap-2">
        <button type="button" onClick={save} disabled={saving} className="adm-btn adm-btn-sm adm-btn-primary">
          {saving && <Spinner className="w-3.5 h-3.5" />}Зберегти
        </button>
        <button type="button" onClick={onClose} disabled={saving} className="adm-btn adm-btn-sm adm-btn-quiet">Скасувати</button>
      </div>
    </div>
  )
}
