/* Where an article belongs: categories, subcategories and tags. Used by the
 * article form and by the quick edit in the article list. */
import { useState } from 'react'
import { toast } from 'react-hot-toast'
import { X } from 'lucide-react'
import api from '../../lib/api'
import { addTags } from '../../lib/tags'
import type { AdminArticle, KbCategory, KbTopics } from '../../lib/kb'
import { Spinner } from './ui'

const toggled = (list: string[], id: string) =>
  list.includes(id) ? list.filter(x => x !== id) : [...list, id]

/** Tick several categories; each ticked one shows its subcategories. */
export function TopicPicker({ categories, value, onChange }: {
  categories: KbCategory[]
  value: KbTopics
  onChange: (next: KbTopics) => void
}) {
  function toggleCategory(c: KbCategory) {
    const category_ids = toggled(value.category_ids, c.id)
    const own = c.subs.map(s => s.id)
    onChange({
      category_ids,
      subcategory_ids: category_ids.includes(c.id)
        ? value.subcategory_ids
        : value.subcategory_ids.filter(id => !own.includes(id)),
    })
  }

  const withSubs = categories.filter(c => value.category_ids.includes(c.id) && c.subs.length > 0)

  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="adm-label">Категорії (можна кілька)</legend>
        <div className="grid sm:grid-cols-2 border-t border-l border-adm-line">
          {categories.map(c => {
            const on = value.category_ids.includes(c.id)
            return (
              <label key={c.id}
                className={`flex items-center gap-2.5 min-h-11 px-3 py-2 border-r border-b border-adm-line text-sm cursor-pointer
                  ${on ? 'bg-adm-tint font-semibold text-adm-heading' : 'bg-adm-surface hover:bg-adm-paper'}`}>
                <input type="checkbox" checked={on} onChange={() => toggleCategory(c)} className="w-4 h-4 shrink-0" />
                {`${c.emoji ?? ''} ${c.name}`.trim()}
              </label>
            )
          })}
        </div>
        {categories.length === 0 && <p className="text-sm text-adm-muted">Ще немає категорій</p>}
      </fieldset>

      {withSubs.map(c => (
        <fieldset key={c.id}>
          <legend className="adm-label">Підтеми: {c.name}</legend>
          <div className="flex flex-wrap gap-1.5">
            {c.subs.map(s => {
              const on = value.subcategory_ids.includes(s.id)
              return (
                <button key={s.id} type="button" aria-pressed={on}
                  onClick={() => onChange({ ...value, subcategory_ids: toggled(value.subcategory_ids, s.id) })}
                  className={`adm-btn adm-btn-sm ${on ? 'adm-btn-primary' : 'adm-btn-quiet'}`}>
                  {s.name}
                </button>
              )
            })}
          </div>
        </fieldset>
      ))}
    </div>
  )
}

/** Tag chips + a field where a comma or Enter finishes a tag. The half-typed
 * text lives in the parent, so saving can include it. */
export function TagInput({ id, tags, text, onTags, onText }: {
  id: string
  tags: string[]
  text: string
  onTags: (tags: string[]) => void
  onText: (text: string) => void
}) {
  return (
    <div>
      <label className="adm-label" htmlFor={id}>Теги</label>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {tags.map(t => (
            <span key={t} className="adm-badge adm-badge-ink pr-1">
              {t}
              <button type="button" aria-label={`Прибрати тег ${t}`} onClick={() => onTags(tags.filter(x => x !== t))}
                className="w-5 h-5 inline-flex items-center justify-center hover:bg-adm-hover hover:text-white">
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <input id={id}
        type="text" value={text}
        onChange={e => {
          const v = e.target.value
          if (!/[,;]/.test(v)) { onText(v); return }
          // A comma, typed or pasted, finishes the tags before it.
          const cut = Math.max(v.lastIndexOf(','), v.lastIndexOf(';'))
          onTags(addTags(tags, v.slice(0, cut)))
          onText(v.slice(cut + 1).trimStart())
        }}
        onKeyDown={e => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          onTags(addTags(tags, text))
          onText('')
        }}
        placeholder="томати, розсада, теплиця"
        aria-describedby={`${id}-hint`}
        className="adm-input"
      />
      <p id={`${id}-hint`} className="adm-caption mt-1.5">
        Через кому або Enter. Теги видно внизу статті, за ними працює пошук.
      </p>
    </div>
  )
}

/** Topics and tags of one article, edited right in the list. */
export function QuickTopics({ article, categories, onSaved, onClose }: {
  article: AdminArticle
  categories: KbCategory[]
  onSaved: () => void
  onClose: () => void
}) {
  const [topics, setTopics] = useState<KbTopics>({
    category_ids: article.category_ids, subcategory_ids: article.subcategory_ids,
  })
  const [tags, setTags] = useState(article.tags ?? [])
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)

  async function save() {
    setSaving(true)
    try {
      await api.patch(`/api/knowledge/articles/${article.id}`, { ...topics, tags: addTags(tags, text) })
      toast.success('Збережено')
      onSaved()
    } catch {
      toast.error('Помилка збереження')
      setSaving(false)
    }
  }

  return (
    <div className="adm-note mb-4 space-y-4">
      <TopicPicker categories={categories} value={topics} onChange={setTopics} />
      <TagInput id={`tags-${article.id}`} tags={tags} text={text} onTags={setTags} onText={setText} />
      <div className="flex gap-2">
        <button type="button" onClick={save} disabled={saving} className="adm-btn adm-btn-sm adm-btn-primary">
          {saving && <Spinner className="w-3.5 h-3.5" />}Зберегти
        </button>
        <button type="button" onClick={onClose} disabled={saving} className="adm-btn adm-btn-sm adm-btn-quiet">Скасувати</button>
      </div>
    </div>
  )
}
