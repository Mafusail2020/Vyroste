/* Admin «Категорії» — what the shop catalog shows at the top of each page:
 * a banner photo with the title, and a short text above the products.
 * The first card is the «Усі товари» start view; then one card per category.
 * Each card saves on its own «Зберегти». */
import { useEffect, useState } from 'react'
import { toast } from 'react-hot-toast'
import { ImagePlus, Trash2 } from 'lucide-react'
import {
  apiErrorMessage,
  getAdminCategories,
  updateCategory,
  updateIntro,
  uploadProductPhoto,
  type AdminCategory,
  type CategoryMetaPatch,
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
      caption="Банер із назвою та короткий текст, які покупці бачать угорі сторінки магазину. Без фото показується світла смуга з емодзі категорії." />
  )

  if (error) {
    return <>{head}<div className="adm-alert"><p className="text-base font-bold">Не вдалось завантажити категорії.</p></div></>
  }
  if (!data) return <>{head}<SkeletonRows n={3} h="h-40" /></>

  return (
    <>
      {head}
      {!data.intro ? (
        <div className="adm-alert mb-8">
          <p className="text-base font-bold">Банери ще не ввімкнені.</p>
          <p className="text-sm text-adm-muted mt-1">Виконайте міграцію <code>024_shop_category_meta.sql</code> у Supabase і оновіть сторінку.</p>
        </div>
      ) : (
        <div className="space-y-10">
          <MetaCard
            heading="Усі товари"
            hint="Початкова сторінка магазину"
            nameLabel="Заголовок на банері"
            initial={{ name: data.intro.title, description: data.intro.description, banner_image: data.intro.banner_image }}
            onSave={patch => updateIntro({ title: patch.name, description: patch.description, banner_image: patch.banner_image })}
          />
          {data.categories.map(c => (
            <MetaCard key={c.id}
              heading={`${c.emoji} ${c.name}`}
              hint={`${c.product_count} тов.`}
              nameLabel="Назва категорії"
              initial={{ name: c.name, description: c.description ?? '', banner_image: c.banner_image ?? null }}
              onSave={patch => updateCategory(c.id, patch)}
            />
          ))}
        </div>
      )}
    </>
  )
}

interface Meta { name: string; description: string; banner_image: string | null }

function MetaCard({ heading, hint, nameLabel, initial, onSave }: {
  heading: string
  hint: string
  nameLabel: string
  initial: Meta
  onSave: (patch: Required<Pick<CategoryMetaPatch, 'name' | 'description' | 'banner_image'>>) => Promise<unknown>
}) {
  const [saved, setSaved] = useState<Meta>(initial)
  const [form, setForm] = useState<Meta>(initial)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)

  const dirty = form.name.trim() !== saved.name || form.description.trim() !== saved.description || form.banner_image !== saved.banner_image

  async function upload(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const url = await uploadProductPhoto(file, 'banners')
      setForm(f => ({ ...f, banner_image: url }))
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Не вдалось завантажити фото'))
    } finally {
      setUploading(false)
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const next = { name: form.name.trim(), description: form.description.trim(), banner_image: form.banner_image }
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

      <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-5">
        {/* Banner preview — same crop as the shop (wide strip) */}
        <div>
          <span className="adm-label">Банер</span>
          <div className="relative aspect-[4/1] bg-adm-tint border border-adm-line overflow-hidden flex items-center">
            {form.banner_image && <img src={form.banner_image} alt="" className="absolute inset-0 w-full h-full object-cover" />}
            <span className="relative ml-4 bg-white/95 px-3 py-1.5 text-sm font-bold text-adm-heading truncate max-w-[70%]">
              {form.name.trim() || '—'}
            </span>
          </div>
          <div className="mt-2 flex gap-2">
            <label className="adm-drop flex-1 min-h-11">
              <input type="file" accept="image/*" className="hidden"
                onChange={e => { upload(e.target.files); e.target.value = '' }} />
              {uploading ? <><Spinner /> Завантаження…</> : <><ImagePlus className="w-4 h-4" /> {form.banner_image ? 'Замінити фото' : 'Додати фото'}</>}
            </label>
            {form.banner_image && (
              <button type="button" onClick={() => setForm(f => ({ ...f, banner_image: null }))}
                className="adm-btn adm-btn-ghost"><Trash2 className="w-4 h-4" /> Прибрати</button>
            )}
          </div>
          <p className="adm-caption mt-1">Широке горизонтальне фото, бажано від 1600 px завширшки. До 5 МБ.</p>
        </div>

        <div className="space-y-4">
          <label className="block">
            <span className="adm-label">{nameLabel}</span>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} maxLength={60} className="adm-input" />
          </label>
          <label className="block">
            <span className="adm-label">Текст над товарами <span className="text-adm-faint">необовʼязково</span></span>
            <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              rows={5} maxLength={MAX_DESCRIPTION} className="adm-input"
              placeholder="2–3 речення про цю категорію: що в ній, як робимо, чим особливе." />
            <span className="adm-caption tnum">{form.description.length} / {MAX_DESCRIPTION}</span>
          </label>
        </div>
      </div>

      <div className="flex gap-2">
        <button type="submit" disabled={!dirty || saving || uploading} className="adm-btn adm-btn-primary">
          {saving ? <><Spinner /> Зберігаємо…</> : 'Зберегти'}
        </button>
        {dirty && !saving && (
          <button type="button" onClick={() => setForm(saved)} className="adm-btn adm-btn-quiet">Скасувати</button>
        )}
      </div>
    </form>
  )
}
