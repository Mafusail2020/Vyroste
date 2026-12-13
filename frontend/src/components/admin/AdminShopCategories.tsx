/* Admin «Категорії» — what the shop catalog shows at the top of each page:
 * the page title and a short text above the products.
 * The first card is the «Усі товари» start view; then one card per category.
 * Each card saves on its own «Зберегти». */
import { useEffect, useState } from 'react'
import { toast } from 'react-hot-toast'
import {
  apiErrorMessage,
  getAdminCategories,
  updateCategory,
  updateIntro,
  type AdminCategory,
} from '../../lib/shopAdmin'
import type { ShopIntro } from '../../lib/shopTypes'
import { PageHead, SkeletonRows, Spinner } from './ui'

const MAX_DESCRIPTION = 1500

export default function AdminShopCategories() {
  const [data, setData] = useState<{ categories: AdminCategory[]; intro: ShopIntro | null } | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    getAdminCategories().then(setData).catch(() => setError(true))
  }, [])

  const head = (
    <PageHead title="Категорії"
      caption="Заголовок і короткий текст, які покупці бачать угорі сторінки магазину, над товарами." />
  )

  if (error) {
    return <>{head}<div className="adm-alert"><p className="text-base font-bold">Не вдалось завантажити категорії.</p></div></>
  }
  if (!data) return <>{head}<SkeletonRows n={3} h="h-32" /></>

  return (
    <>
      {head}
      {!data.intro ? (
        <div className="adm-alert mb-8">
          <p className="text-base font-bold">Тексти категорій ще не ввімкнені.</p>
          <p className="text-sm text-adm-muted mt-1">Виконайте міграцію <code>024_shop_category_meta.sql</code> у Supabase і оновіть сторінку.</p>
        </div>
      ) : (
        <div className="space-y-10">
          <MetaCard
            heading="Усі товари"
            hint="Початкова сторінка магазину"
            nameLabel="Заголовок сторінки"
            initial={{ name: data.intro.title, description: data.intro.description }}
            onSave={m => updateIntro({ title: m.name, description: m.description })}
          />
          {data.categories.map(c => (
            <MetaCard key={c.id}
              heading={`${c.emoji} ${c.name}`}
              hint={`${c.product_count} тов.`}
              nameLabel="Назва категорії"
              initial={{ name: c.name, description: c.description ?? '' }}
              onSave={m => updateCategory(c.id, m)}
            />
          ))}
        </div>
      )}
    </>
  )
}

interface Meta { name: string; description: string }

function MetaCard({ heading, hint, nameLabel, initial, onSave }: {
  heading: string
  hint: string
  nameLabel: string
  initial: Meta
  onSave: (meta: Meta) => Promise<unknown>
}) {
  const [saved, setSaved] = useState<Meta>(initial)
  const [form, setForm] = useState<Meta>(initial)
  const [saving, setSaving] = useState(false)

  const dirty = form.name.trim() !== saved.name || form.description.trim() !== saved.description

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const next = { name: form.name.trim(), description: form.description.trim() }
    if (!next.name) { toast.error('Вкажіть назву'); return }
    setSaving(true)
    try {
      await onSave(next)
      setSaved(next)
      setForm(next)
      toast.success('Збережено')
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Не вдалось зберегти'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className="adm-section">
      <div className="flex items-baseline gap-3">
        <h3 className="text-lg font-bold text-adm-heading">{heading}</h3>
        <span className="adm-caption tnum">{hint}</span>
      </div>

      <label className="block max-w-xl">
        <span className="adm-label">{nameLabel}</span>
        <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} maxLength={60} className="adm-input" />
      </label>
      <label className="block">
        <span className="adm-label">Текст над товарами <span className="text-adm-faint">необовʼязково</span></span>
        <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
          rows={4} maxLength={MAX_DESCRIPTION} className="adm-input"
          placeholder="2–3 речення про цю категорію: що в ній, як робимо, чим особливе." />
        <span className="adm-caption tnum">{form.description.length} / {MAX_DESCRIPTION}</span>
      </label>

      <div className="flex gap-2">
        <button type="submit" disabled={!dirty || saving} className="adm-btn adm-btn-primary">
          {saving ? <><Spinner /> Зберігаємо…</> : 'Зберегти'}
        </button>
        {dirty && !saving && (
          <button type="button" onClick={() => setForm(saved)} className="adm-btn adm-btn-quiet">Скасувати</button>
        )}
      </div>
    </form>
  )
}
