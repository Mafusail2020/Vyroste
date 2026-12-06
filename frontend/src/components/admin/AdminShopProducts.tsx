import { useEffect, useRef, useState } from 'react'
import { toast } from 'react-hot-toast'
import {
  apiErrorMessage,
  createProduct,
  createVariantCopy,
  createVariantGroup,
  deleteProduct,
  fetchShopCategories,
  listProducts,
  listVariantGroups,
  renameVariantGroup,
  updateProduct,
  uploadProductPhoto,
  type VariantGroup,
  type ProductInput,
} from '../../lib/shopAdmin'
import {
  SHOP_TAG_SUGGESTIONS,
  SHOP_UNITS,
  formatUAH,
  type ShopCategory,
  type ShopProduct,
  type ShopUnit,
  type Taste,
} from '../../lib/shopTypes'
import TasteProfile from '../shop/TasteProfile'

/* ─── Form state ─────────────────────────────────────────────────────────── */

interface ProductForm {
  title: string
  description: string
  /** Kept as text so the admin can type «45,50». */
  price: string
  unit: ShopUnit
  category_id: string
  photos: string[]
  tags: string[]
  in_stock: boolean
  is_published: boolean
  taste: Taste
  /** '' = no group, '__new__' = create a group on save, else group id. */
  variant_group: string
  /** Attribute name of the chosen/new group, e.g. «Об'єм». */
  variant_attribute: string
  variant_label: string
}

interface Editor {
  /** null → creating a new product. */
  id: string | null
  form: ProductForm
}

type ToggleField = 'in_stock' | 'is_published'

const MAX_PHOTO_BYTES = 5 * 1024 * 1024
const DEFAULT_EMOJI = '🧺'
const NEW_GROUP = '__new__'

function emptyForm(): ProductForm {
  return {
    title: '',
    description: '',
    price: '',
    unit: 'шт',
    category_id: '',
    photos: [],
    tags: [],
    in_stock: true,
    is_published: true,
    taste: {},
    variant_group: '',
    variant_attribute: '',
    variant_label: '',
  }
}

function formFromProduct(p: ShopProduct): ProductForm {
  return {
    title: p.title,
    description: p.description,
    price: String(p.price),
    unit: p.unit,
    category_id: p.category_id ?? '',
    photos: [...p.photos],
    tags: [...p.tags],
    in_stock: p.in_stock,
    is_published: p.is_published,
    taste: { ...(p.taste ?? {}) },
    variant_group: p.variant_group ?? '',
    variant_attribute: '',
    variant_label: p.variant_label ?? '',
  }
}

function parsePrice(raw: string): number | null {
  const s = raw.trim().replace(/\s/g, '').replace(',', '.')
  if (!s || !/^\d+(\.\d{0,2})?$/.test(s)) return null
  const n = Number(s)
  return Number.isFinite(n) && n >= 0 ? n : null
}

function addTagTo(tags: string[], raw: string): string[] {
  const next = [...tags]
  for (const part of raw.split(',')) {
    const t = part.replace(/\s+/g, ' ').trim()
    if (t && !next.some(x => x.toLowerCase() === t.toLowerCase())) next.push(t)
  }
  return next
}

/* ─── Small UI pieces ────────────────────────────────────────────────────── */

function Switch({ on, onClick, disabled, onLabel, offLabel }: {
  on: boolean
  onClick: () => void
  disabled?: boolean
  onLabel: string
  offLabel: string
}) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} disabled={disabled}
      className={`flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-xl border-2 text-sm font-bold transition-colors disabled:opacity-50
        ${on ? 'border-forest/30 bg-card-green/50 text-forest' : 'border-gray-200 bg-gray-50 text-gray-500'}`}>
      <span className={`relative w-10 h-6 rounded-full transition-colors shrink-0 ${on ? 'bg-forest' : 'bg-gray-300'}`}>
        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
      </span>
      {on ? onLabel : offLabel}
    </button>
  )
}

/* ─── Component ──────────────────────────────────────────────────────────── */

export default function AdminShopProducts() {
  const [products, setProducts] = useState<ShopProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [categories, setCategories] = useState<ShopCategory[]>([])
  const [q, setQ] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  const [editor, setEditor] = useState<Editor | null>(null)
  const [tagInput, setTagInput] = useState('')
  const [uploading, setUploading] = useState(0)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<{ title?: string; price?: string; variant?: string }>({})
  const [groups, setGroups] = useState<VariantGroup[]>([])

  const requestSeq = useRef(0)

  /* ── Data ── */
  function load() {
    const seq = ++requestSeq.current
    listProducts({ q: q.trim(), category_id: categoryFilter })
      .then(rows => { if (seq === requestSeq.current) setProducts(rows) })
    listVariantGroups().then(setGroups)
      .catch(() => { if (seq === requestSeq.current) toast.error('Не вдалось завантажити товари') })
      .finally(() => { if (seq === requestSeq.current) setLoading(false) })
  }

  useEffect(() => {
    fetchShopCategories().then(setCategories)
  }, [])

  // Debounced reload when search / category filter change.
  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, categoryFilter])

  const categoryById = new Map(categories.map(c => [c.id, c]))
  const hasFilters = q.trim() !== '' || categoryFilter !== ''

  /* ── Instant toggles (optimistic) ── */
  async function toggle(p: ShopProduct, field: ToggleField) {
    const key = `${p.id}:${field}`
    if (busy[key]) return
    const prev = p[field]
    const next = !prev
    setBusy(b => ({ ...b, [key]: true }))
    setProducts(ps => ps.map(x => (x.id === p.id ? { ...x, [field]: next } : x)))
    try {
      const updated = await updateProduct(p.id, { [field]: next })
      setProducts(ps => ps.map(x => (x.id === p.id ? updated : x)))
      if (field === 'in_stock') {
        toast.success(!next
          ? 'Позначено: немає в наявності'
          : updated.is_published
          ? 'Товар знову в наявності — хто просив повідомити, отримає лист'
          : 'Товар знову в наявності')
      } else {
        toast.success(next ? 'Товар опубліковано — покупці його бачать' : 'Товар приховано від покупців')
      }
    } catch (err) {
      setProducts(ps => ps.map(x => (x.id === p.id ? { ...x, [field]: prev } : x)))
      toast.error(apiErrorMessage(err, 'Не вдалось зберегти зміну'))
    } finally {
      setBusy(b => { const n = { ...b }; delete n[key]; return n })
    }
  }

  async function remove(p: ShopProduct) {
    setConfirmDelete(null)
    setBusy(b => ({ ...b, [`${p.id}:delete`]: true }))
    try {
      await deleteProduct(p.id)
      setProducts(ps => ps.filter(x => x.id !== p.id))
      toast.success(`«${p.title}» видалено`)
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Не вдалось видалити товар'))
    } finally {
      setBusy(b => { const n = { ...b }; delete n[`${p.id}:delete`]; return n })
    }
  }

  /* ── Editor ── */
  function openCreate() {
    setEditor({ id: null, form: emptyForm() })
    setTagInput('')
    setErrors({})
  }

  function openEdit(p: ShopProduct) {
    const form = formFromProduct(p)
    form.variant_attribute = groups.find(g => g.id === form.variant_group)?.attribute ?? ''
    setEditor({ id: p.id, form })
    setTagInput('')
    setErrors({})
  }

  /** Copy the product into its variant group (group created if needed), then edit the copy. */
  async function makeVariant(p: ShopProduct) {
    const key = `${p.id}:variant`
    if (busy[key]) return
    setBusy(b => ({ ...b, [key]: true }))
    try {
      const copy = await createVariantCopy(p.id, 'Обʼєм')
      const fresh = await listVariantGroups()
      setGroups(fresh)
      load()
      const form = formFromProduct(copy)
      form.variant_attribute = fresh.find(g => g.id === form.variant_group)?.attribute ?? ''
      setEditor({ id: copy.id, form })
      setTagInput('')
      setErrors({})
      toast.success('Створено прихований варіант — вкажіть його назву й ціну')
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Не вдалось створити варіант'))
    } finally {
      setBusy(b => ({ ...b, [key]: false }))
    }
  }

  function closeEditor() {
    if (saving) return
    setEditor(null)
  }

  function patchForm(patch: Partial<ProductForm>) {
    setEditor(ed => (ed ? { ...ed, form: { ...ed.form, ...patch } } : ed))
  }

  function addTag(raw: string) {
    setEditor(ed => (ed ? { ...ed, form: { ...ed.form, tags: addTagTo(ed.form.tags, raw) } } : ed))
  }

  function removeTag(tag: string) {
    setEditor(ed => (ed ? { ...ed, form: { ...ed.form, tags: ed.form.tags.filter(t => t !== tag) } } : ed))
  }

  function movePhoto(i: number, dir: -1 | 1) {
    setEditor(ed => {
      if (!ed) return ed
      const j = i + dir
      const photos = [...ed.form.photos]
      if (j < 0 || j >= photos.length) return ed
      ;[photos[i], photos[j]] = [photos[j], photos[i]]
      return { ...ed, form: { ...ed.form, photos } }
    })
  }

  function removePhoto(i: number) {
    setEditor(ed => (ed ? { ...ed, form: { ...ed.form, photos: ed.form.photos.filter((_, j) => j !== i) } } : ed))
  }

  async function uploadPhotos(files: FileList | null) {
    if (!files || files.length === 0) return
    const list = Array.from(files)
    for (const file of list) {
      if (!file.type.startsWith('image/')) {
        toast.error(`«${file.name}» — це не зображення`)
        continue
      }
      if (file.size > MAX_PHOTO_BYTES) {
        toast.error(`«${file.name}» завелике (максимум 5 МБ)`)
        continue
      }
      setUploading(n => n + 1)
      try {
        const url = await uploadProductPhoto(file)
        setEditor(ed => (ed ? { ...ed, form: { ...ed.form, photos: [...ed.form.photos, url] } } : ed))
      } catch (err) {
        toast.error(apiErrorMessage(err, `Не вдалось завантажити «${file.name}»`))
      } finally {
        setUploading(n => n - 1)
      }
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!editor || saving) return
    const f = editor.form
    const title = f.title.trim()
    const price = parsePrice(f.price)
    const nextErrors: { title?: string; price?: string; variant?: string } = {}
    if (!title) nextErrors.title = 'Вкажіть назву товару'
    if (price === null) nextErrors.price = 'Вкажіть ціну числом, наприклад 120 або 45,50'
    if (f.variant_group && !f.variant_label.trim()) nextErrors.variant = 'Вкажіть варіант, напр. «1 л»'
    if (f.variant_group === NEW_GROUP && !f.variant_attribute.trim()) nextErrors.variant = 'Вкажіть характеристику, напр. «Обʼєм»'
    setErrors(nextErrors)
    if (nextErrors.title || nextErrors.price || nextErrors.variant || price === null) {
      toast.error('Заповніть обовʼязкові поля')
      return
    }
    if (uploading > 0) {
      toast.error('Зачекайте, фото ще завантажуються')
      return
    }

    // Anything still typed in the tag box counts as a tag.
    const tags = tagInput.trim() ? addTagTo(f.tags, tagInput) : f.tags
    const body: ProductInput = {
      title,
      description: f.description.trim(),
      price,
      unit: f.unit,
      category_id: f.category_id || null,
      photos: f.photos,
      tags,
      in_stock: f.in_stock,
      is_published: f.is_published,
      taste: f.taste,
      variant_group: null,
      variant_label: f.variant_group ? f.variant_label.trim() : '',
    }

    setSaving(true)
    try {
      // Variant group: create a new one, or rename the chosen one's attribute if edited.
      if (f.variant_group === NEW_GROUP) {
        body.variant_group = (await createVariantGroup(f.variant_attribute.trim())).id
      } else if (f.variant_group) {
        body.variant_group = f.variant_group
        const g = groups.find(x => x.id === f.variant_group)
        if (g && f.variant_attribute.trim() && f.variant_attribute.trim() !== g.attribute) {
          await renameVariantGroup(g.id, f.variant_attribute.trim())
        }
      }
      if (editor.id) {
        await updateProduct(editor.id, body)
        toast.success('Зміни збережено')
      } else {
        await createProduct(body)
        toast.success(body.is_published ? 'Товар додано і опубліковано' : 'Товар додано (прихований)')
      }
      setEditor(null)
      load()
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Не вдалось зберегти товар'))
    } finally {
      setSaving(false)
    }
  }

  /* ── Render ── */
  const inputCls = 'w-full px-4 py-2.5 border-2 border-gray-200 rounded-xl text-base focus:outline-none focus:border-forest transition-colors bg-white'
  const labelCls = 'block text-sm font-semibold text-gray-600 mb-1.5'

  return (
    <>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h2 className="font-black text-sm uppercase tracking-wide text-gray-700">
          Товари {!loading && `(${products.length})`}
        </h2>
        <button onClick={openCreate}
          className="px-5 py-3 rounded-xl bg-[#6E9150] text-white text-sm font-bold uppercase tracking-wide hover:bg-[#5e7d42] transition-colors">
          + Додати товар
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <input type="search" value={q} onChange={e => setQ(e.target.value)}
          placeholder="🔍 Пошук за назвою…"
          className="flex-1 px-4 py-2.5 border-2 border-gray-200 rounded-xl text-base focus:outline-none focus:border-forest transition-colors bg-white" />
        <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}
          className="sm:w-64 px-3 py-2.5 border-2 border-gray-200 rounded-xl text-base bg-white focus:outline-none focus:border-forest transition-colors">
          <option value="">Усі категорії</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
          <option value="none">Без категорії</option>
        </select>
      </div>

      {/* List */}
      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map(i => <div key={i} className="bg-white rounded-2xl border border-gray-200 h-24 animate-pulse" />)}
        </div>
      ) : products.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <div className="text-5xl mb-3">{hasFilters ? '🔍' : '🫙'}</div>
          {hasFilters ? (
            <>
              <p className="text-base">Нічого не знайдено</p>
              <button onClick={() => { setQ(''); setCategoryFilter('') }}
                className="mt-4 px-4 py-2 rounded-xl bg-gray-100 text-gray-600 text-sm font-bold hover:bg-gray-200 transition-colors">
                Скинути фільтри
              </button>
            </>
          ) : (
            <>
              <p className="text-base">У магазині ще немає товарів</p>
              <button onClick={openCreate}
                className="mt-4 px-5 py-3 rounded-xl bg-[#6E9150] text-white text-sm font-bold hover:bg-[#5e7d42] transition-colors">
                + Додати перший товар
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {products.map(p => {
            const cat = p.category_id ? categoryById.get(p.category_id) : undefined
            const deleting = !!busy[`${p.id}:delete`]
            return (
              <div key={p.id}
                className={`bg-white border rounded-2xl p-4 ${p.is_published ? 'border-gray-200' : 'border-dashed border-gray-300 bg-gray-50/60'}`}>
                <div className="flex gap-4">
                  {/* Thumbnail */}
                  <div className="w-20 h-20 rounded-xl overflow-hidden bg-cream flex items-center justify-center text-3xl shrink-0 border border-gray-100">
                    {p.photos[0]
                      ? <img src={p.photos[0]} alt="" className="w-full h-full object-cover" />
                      : (cat?.emoji ?? DEFAULT_EMOJI)}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-gray-800 text-base leading-snug">
                      {p.title}
                      {p.variant_label && (
                        <span className="ml-2 align-middle inline-block rounded-full bg-card-purple px-2.5 py-0.5 text-xs font-bold text-navy">
                          {p.variant_label}
                        </span>
                      )}
                    </h3>
                    <p className="text-sm text-gray-500 mt-0.5">
                      {cat ? `${cat.emoji} ${cat.name}` : 'Без категорії'}
                    </p>
                    <p className="text-base font-black text-forest mt-1">
                      {formatUAH(p.price)} <span className="text-sm font-semibold text-gray-500">/ {p.unit}</span>
                    </p>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t border-gray-100">
                  <Switch on={p.in_stock} onClick={() => toggle(p, 'in_stock')} disabled={!!busy[`${p.id}:in_stock`]}
                    onLabel="Є в наявності" offLabel="Немає в наявності" />
                  <Switch on={p.is_published} onClick={() => toggle(p, 'is_published')} disabled={!!busy[`${p.id}:is_published`]}
                    onLabel="Опубліковано" offLabel="Приховано" />

                  <div className="flex flex-wrap items-center gap-2 ml-auto">
                    <button onClick={() => openEdit(p)}
                      className="px-4 py-2 rounded-xl bg-card-blue text-navy text-sm font-bold hover:brightness-95 transition">
                      ✏️ Редагувати
                    </button>
                    <button onClick={() => makeVariant(p)} disabled={!!busy[`${p.id}:variant`]}
                      title="Створити копію в тій самій групі (напр. інший обʼєм)"
                      className="px-4 py-2 rounded-xl bg-card-purple text-navy text-sm font-bold hover:brightness-95 transition disabled:opacity-50">
                      ➕ Створити варіант
                    </button>
                    {confirmDelete === p.id ? (
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-red-600">Видалити назавжди?</span>
                        <button onClick={() => remove(p)}
                          className="px-4 py-2 bg-red-500 text-white text-sm font-bold rounded-xl hover:bg-red-600 transition-colors">
                          Так
                        </button>
                        <button onClick={() => setConfirmDelete(null)}
                          className="px-4 py-2 bg-gray-100 text-gray-600 text-sm font-bold rounded-xl hover:bg-gray-200 transition-colors">
                          Ні
                        </button>
                      </div>
                    ) : (
                      <button onClick={() => setConfirmDelete(p.id)} disabled={deleting}
                        className="px-4 py-2 rounded-xl border-2 border-red-200 text-red-500 text-sm font-bold hover:bg-red-50 transition-colors disabled:opacity-40">
                        🗑 Видалити
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Editor modal */}
      {editor && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-start sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
          <div role="dialog" aria-modal="true"
            className="bg-white w-full sm:max-w-2xl sm:rounded-2xl shadow-xl min-h-full sm:min-h-0">
            <form onSubmit={save} noValidate>
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 sticky top-0 bg-white sm:rounded-t-2xl z-10">
                <h3 className="font-black text-forest text-base uppercase tracking-wide">
                  {editor.id ? 'Редагувати товар' : 'Новий товар'}
                </h3>
                <button type="button" onClick={closeEditor} aria-label="Закрити"
                  className="w-10 h-10 rounded-xl bg-gray-100 text-gray-500 text-lg hover:bg-gray-200 transition-colors">
                  ✕
                </button>
              </div>

              <div className="px-6 py-5 space-y-5">
                {/* Title */}
                <div>
                  <label className={labelCls} htmlFor="shop-title">Назва <span className="text-red-400">*</span></label>
                  <input id="shop-title" type="text" value={editor.form.title} autoFocus
                    onChange={e => patchForm({ title: e.target.value })}
                    placeholder="Наприклад: Полуничне варення"
                    className={`${inputCls} ${errors.title ? 'border-red-300' : ''}`} />
                  {errors.title && <p className="text-sm text-red-500 mt-1">{errors.title}</p>}
                </div>

                {/* Category */}
                <div>
                  <label className={labelCls} htmlFor="shop-category">Категорія</label>
                  <select id="shop-category" value={editor.form.category_id}
                    onChange={e => patchForm({ category_id: e.target.value })}
                    className={inputCls}>
                    <option value="">— Без категорії —</option>
                    {categories.map(c => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
                  </select>
                  {categories.length === 0 && (
                    <p className="text-sm text-gray-400 mt-1">Категорії зараз недоступні — товар можна зберегти без категорії.</p>
                  )}
                </div>

                {/* Price + unit */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelCls} htmlFor="shop-price">Ціна, ₴ <span className="text-red-400">*</span></label>
                    <input id="shop-price" type="text" inputMode="decimal" value={editor.form.price}
                      onChange={e => patchForm({ price: e.target.value })}
                      placeholder="120"
                      className={`${inputCls} ${errors.price ? 'border-red-300' : ''}`} />
                    {errors.price && <p className="text-sm text-red-500 mt-1">{errors.price}</p>}
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="shop-unit">За одиницю</label>
                    <select id="shop-unit" value={editor.form.unit}
                      onChange={e => patchForm({ unit: e.target.value as ShopUnit })}
                      className={inputCls}>
                      {SHOP_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                </div>

                {/* Description */}
                <div>
                  <label className={labelCls} htmlFor="shop-description">Опис</label>
                  <textarea id="shop-description" value={editor.form.description} rows={4}
                    onChange={e => patchForm({ description: e.target.value })}
                    placeholder="Склад, смак, як зберігати…"
                    className={`${inputCls} resize-y`} />
                </div>

                {/* Tags */}
                <div>
                  <span className={labelCls}>Мітки</span>
                  {editor.form.tags.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-2">
                      {editor.form.tags.map(t => (
                        <span key={t} className="inline-flex items-center gap-1 pl-3 pr-1 py-1 rounded-full bg-card-green text-forest text-sm font-semibold">
                          {t}
                          <button type="button" onClick={() => removeTag(t)} aria-label={`Прибрати мітку ${t}`}
                            className="w-6 h-6 rounded-full hover:bg-white/60 transition-colors">✕</button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 mb-2">
                    {SHOP_TAG_SUGGESTIONS.filter(s => !editor.form.tags.some(t => t.toLowerCase() === s.toLowerCase())).map(s => (
                      <button key={s} type="button" onClick={() => addTag(s)}
                        className="px-3 py-1.5 rounded-full border-2 border-dashed border-gray-200 text-gray-600 text-sm font-semibold hover:border-forest hover:text-forest transition-colors">
                        + {s}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input type="text" value={tagInput} onChange={e => setTagInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') { e.preventDefault(); addTag(tagInput); setTagInput('') }
                      }}
                      placeholder="Своя мітка…"
                      className={inputCls} />
                    <button type="button" onClick={() => { addTag(tagInput); setTagInput('') }} disabled={!tagInput.trim()}
                      className="px-4 rounded-xl bg-gray-100 text-gray-700 text-sm font-bold hover:bg-gray-200 transition-colors disabled:opacity-40 shrink-0">
                      Додати
                    </button>
                  </div>
                </div>

                {/* Photos */}
                <div>
                  <span className={labelCls}>Фото</span>
                  {editor.form.photos.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-3">
                      {editor.form.photos.map((url, i) => (
                        <div key={url} className={`rounded-xl border-2 overflow-hidden ${i === 0 ? 'border-forest' : 'border-gray-200'}`}>
                          <div className="relative aspect-square bg-cream">
                            <img src={url} alt="" className="w-full h-full object-cover" />
                            {i === 0 && (
                              <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-lg bg-forest text-white text-xs font-bold">
                                Обкладинка
                              </span>
                            )}
                          </div>
                          <div className="flex">
                            <button type="button" onClick={() => movePhoto(i, -1)} disabled={i === 0} aria-label="Посунути ліворуч"
                              className="flex-1 py-2 text-base text-gray-600 hover:bg-gray-100 disabled:opacity-30 transition-colors">←</button>
                            <button type="button" onClick={() => movePhoto(i, 1)} disabled={i === editor.form.photos.length - 1} aria-label="Посунути праворуч"
                              className="flex-1 py-2 text-base text-gray-600 hover:bg-gray-100 disabled:opacity-30 transition-colors">→</button>
                            <button type="button" onClick={() => removePhoto(i)} aria-label="Видалити фото"
                              className="flex-1 py-2 text-base text-red-500 hover:bg-red-50 transition-colors">✕</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <label className="flex items-center justify-center gap-2 px-4 py-4 border-2 border-dashed border-gray-200 rounded-xl text-base text-gray-600 cursor-pointer hover:border-forest hover:text-forest transition-colors">
                    <input type="file" accept="image/*" multiple className="hidden"
                      onChange={e => { uploadPhotos(e.target.files); e.target.value = '' }} />
                    {uploading > 0
                      ? <><span className="w-4 h-4 border-2 border-forest border-t-transparent rounded-full animate-spin" /> Завантаження…</>
                      : '📷 Додати фото'}
                  </label>
                  <p className="text-sm text-gray-400 mt-1.5">Перше фото — обкладинка товару. Стрілками можна змінити порядок. До 5 МБ кожне.</p>
                </div>

                {/* Variants (optional) */}
                <div>
                  <p className="text-sm font-bold text-gray-700 mb-1">Варіанти <span className="font-normal text-gray-400">(необовʼязково)</span></p>
                  <p className="text-sm text-gray-400 mb-3">Один товар у різних обʼємах чи вагах. Варіанти однієї групи показуються в магазині однією карткою, а на сторінці товару — кнопками.</p>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <label className="block">
                      <span className={labelCls}>Група</span>
                      <select value={editor.form.variant_group}
                        onChange={e => {
                          const v = e.target.value
                          const g = groups.find(x => x.id === v)
                          patchForm({ variant_group: v, variant_attribute: g?.attribute ?? (v === NEW_GROUP ? 'Обʼєм' : '') })
                        }}
                        className={inputCls}>
                        <option value="">— Без групи —</option>
                        {groups.map(g => (
                          <option key={g.id} value={g.id}>
                            {g.attribute}: {g.products.map(x => x.variant_label || x.title).join(' · ')}
                          </option>
                        ))}
                        <option value={NEW_GROUP}>+ Нова група…</option>
                      </select>
                    </label>
                    {editor.form.variant_group && (
                      <>
                        <label className="block">
                          <span className={labelCls}>Характеристика</span>
                          <input value={editor.form.variant_attribute} placeholder="Обʼєм"
                            onChange={e => patchForm({ variant_attribute: e.target.value })} className={inputCls} />
                        </label>
                        <label className="block">
                          <span className={labelCls}>Цей варіант</span>
                          <input value={editor.form.variant_label} placeholder="1 л"
                            onChange={e => patchForm({ variant_label: e.target.value })} className={inputCls} />
                        </label>
                      </>
                    )}
                  </div>
                  {errors.variant && <p className="text-sm font-semibold text-red-600 mt-1.5">{errors.variant}</p>}
                </div>

                {/* Taste profile (optional) */}
                <div>
                  <p className="text-sm font-bold text-gray-700 mb-1">Смак <span className="font-normal text-gray-400">(необов’язково)</span></p>
                  <p className="text-sm text-gray-400 mb-3">Натисніть на значок, щоб задати рівень від 1 до 5. Повторне натискання — прибрати. Порожні шкали покупці не бачать.</p>
                  <TasteProfile taste={editor.form.taste}
                    onChange={(key, value) => patchForm({ taste: { ...editor.form.taste, [key]: value } })} />
                </div>

                {/* Flags */}
                <div className="space-y-3">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={editor.form.in_stock}
                      onChange={e => patchForm({ in_stock: e.target.checked })}
                      className="w-5 h-5 accent-forest" />
                    <span className="text-base text-gray-700">Є в наявності</span>
                  </label>
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={editor.form.is_published}
                      onChange={e => patchForm({ is_published: e.target.checked })}
                      className="w-5 h-5 accent-forest" />
                    <span className="text-base text-gray-700">Опублікувати (покупці бачать товар у магазині)</span>
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-3 px-6 py-4 border-t border-gray-100 sticky bottom-0 bg-white sm:rounded-b-2xl">
                <button type="button" onClick={closeEditor} disabled={saving}
                  className="px-5 py-3 rounded-xl bg-gray-100 text-gray-600 text-sm font-bold hover:bg-gray-200 transition-colors disabled:opacity-40">
                  Скасувати
                </button>
                <button type="submit" disabled={saving || uploading > 0}
                  className="px-6 py-3 rounded-xl bg-forest text-white text-sm font-bold hover:bg-forest-dark transition-colors disabled:opacity-40 flex items-center gap-2">
                  {saving && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                  {editor.id ? 'Зберегти зміни' : 'Додати товар'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
