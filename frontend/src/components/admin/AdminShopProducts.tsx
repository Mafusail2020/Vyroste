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
import { ArrowLeft, ArrowRight, CopyPlus, ImagePlus, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { Confirm, Empty, PageHead, SkeletonRows, Spinner, Toggle } from './ui'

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
  /** «Вид» properties for the catalog's category filter. */
  properties: string[]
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
    properties: [],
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
    properties: [...(p.properties ?? [])],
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
  const [propInput, setPropInput] = useState('')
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
    setPropInput('')
    setErrors({})
  }

  function openEdit(p: ShopProduct) {
    const form = formFromProduct(p)
    form.variant_attribute = groups.find(g => g.id === form.variant_group)?.attribute ?? ''
    setEditor({ id: p.id, form })
    setTagInput('')
    setPropInput('')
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
    setPropInput('')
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

  function addProp(raw: string) {
    setEditor(ed => (ed ? { ...ed, form: { ...ed.form, properties: addTagTo(ed.form.properties, raw) } } : ed))
  }

  function removeProp(prop: string) {
    setEditor(ed => (ed ? { ...ed, form: { ...ed.form, properties: ed.form.properties.filter(t => t !== prop) } } : ed))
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

    // Anything still typed in the tag / property box counts too.
    const tags = tagInput.trim() ? addTagTo(f.tags, tagInput) : f.tags
    const properties = propInput.trim() ? addTagTo(f.properties, propInput) : f.properties
    const hadProperties = !!products.find(x => x.id === editor.id)?.properties?.length
    const body: ProductInput = {
      title,
      description: f.description.trim(),
      price,
      unit: f.unit,
      category_id: f.category_id || null,
      photos: f.photos,
      tags,
      ...(properties.length || hadProperties ? { properties } : {}),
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
  const inputCls = 'adm-input'
  const labelCls = 'adm-label'

  return (
    <>
      <PageHead title="Товари"
        caption={loading ? 'Завантаження…' : <span className="tnum">Знайдено: {products.length}</span>}
        actions={
          <button onClick={openCreate} className="adm-btn adm-btn-primary">
            <Plus className="w-4 h-4" /> Додати товар
          </button>
        } />

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-2 pb-5">
        <label className="relative flex-1">
          <span className="sr-only">Пошук за назвою</span>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-adm-faint pointer-events-none" />
          <input type="search" value={q} onChange={e => setQ(e.target.value)}
            placeholder="Пошук за назвою…" className="adm-input pl-9" />
        </label>
        <label className="sm:w-64">
          <span className="sr-only">Категорія</span>
          <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} className="adm-input">
            <option value="">Усі категорії</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
            <option value="none">Без категорії</option>
          </select>
        </label>
      </div>

      {/* List */}
      {loading ? (
        <SkeletonRows n={4} h="h-16" />
      ) : products.length === 0 ? (
        hasFilters ? (
          <Empty title="Нічого не знайдено"
            action={<button onClick={() => { setQ(''); setCategoryFilter('') }} className="adm-btn adm-btn-ghost">Скинути фільтри</button>} />
        ) : (
          <Empty title="У магазині ще немає товарів"
            action={<button onClick={openCreate} className="adm-btn adm-btn-primary"><Plus className="w-4 h-4" /> Додати перший товар</button>} />
        )
      ) : (
        <div className="adm-list">
          {products.map(p => {
            const cat = p.category_id ? categoryById.get(p.category_id) : undefined
            const deleting = !!busy[`${p.id}:delete`]
            return (
              <article key={p.id} className={`py-4 flex flex-col xl:flex-row xl:items-center gap-4 ${p.is_published ? '' : 'adm-hatch'}`}>
                <div className="flex gap-4 flex-1 min-w-0">
                  {/* Thumbnail */}
                  <div className="adm-thumb w-16 h-16 text-2xl">
                    {p.photos[0]
                      ? <img src={p.photos[0]} alt="" className="w-full h-full object-cover" />
                      : (cat?.emoji ?? DEFAULT_EMOJI)}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-adm-heading leading-snug">{p.title}</h3>
                      {p.variant_label && <span className="adm-badge adm-badge-ink">{p.variant_label}</span>}
                      {!p.is_published && <span className="adm-badge adm-badge-hatch">Прихований</span>}
                      {!p.in_stock && <span className="adm-badge adm-badge-red">Немає в наявності</span>}
                    </div>
                    <p className="adm-caption mt-0.5">{cat ? `${cat.emoji} ${cat.name}` : 'Без категорії'}</p>
                    <p className="tnum mt-1 text-base font-bold text-adm-heading">
                      {formatUAH(p.price)} <span className="text-xs font-normal text-adm-muted">/ {p.unit}</span>
                    </p>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 xl:justify-end">
                  <div className="flex flex-wrap items-center gap-1.5">
                  <Toggle on={p.in_stock} onClick={() => toggle(p, 'in_stock')} disabled={!!busy[`${p.id}:in_stock`]}
                    onLabel="Є в наявності" offLabel="Немає в наявності" />
                  <Toggle on={p.is_published} onClick={() => toggle(p, 'is_published')} disabled={!!busy[`${p.id}:is_published`]}
                    onLabel="Опубліковано" offLabel="Приховано" />
                  </div>
                  <div className="flex items-center gap-1.5 ml-auto xl:ml-0">
                  <button onClick={() => openEdit(p)} className="adm-icon" title="Редагувати" aria-label="Редагувати">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => makeVariant(p)} disabled={!!busy[`${p.id}:variant`]}
                    title="Створити варіант — копію в тій самій групі (напр. інший обʼєм)" aria-label="Створити варіант"
                    className="adm-icon">
                    {busy[`${p.id}:variant`] ? <Spinner className="w-3.5 h-3.5" /> : <CopyPlus className="w-4 h-4" />}
                  </button>
                  {confirmDelete === p.id ? (
                    <Confirm question="Видалити назавжди?" onYes={() => remove(p)} onNo={() => setConfirmDelete(null)} />
                  ) : (
                    <button onClick={() => setConfirmDelete(p.id)} disabled={deleting}
                      title="Видалити" aria-label="Видалити" className="adm-icon adm-icon-danger">
                      {deleting ? <Spinner className="w-3.5 h-3.5" /> : <Trash2 className="w-4 h-4" />}
                    </button>
                  )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* Editor modal */}
      {editor && (
        <div className="fixed inset-0 z-50 bg-adm-strong/50 flex items-stretch sm:items-center justify-center sm:p-6">
          <div role="dialog" aria-modal="true" aria-labelledby="shop-editor-title"
            className="bg-adm-paper w-full sm:max-w-2xl h-full sm:h-auto sm:max-h-full flex flex-col border border-adm-line shadow-[0_24px_64px_rgba(11,22,38,0.25)]">
            <form onSubmit={save} noValidate className="flex flex-col flex-1 min-h-0">
              <div className="shrink-0 flex items-center justify-between gap-4 px-6 h-16 border-b border-adm-line bg-adm-surface">
                <h3 id="shop-editor-title" className="adm-h2">
                  {editor.id ? 'Редагувати товар' : 'Новий товар'}
                </h3>
                <button type="button" onClick={closeEditor} aria-label="Закрити" className="adm-icon">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto px-6 py-6 space-y-6">
                {/* Title */}
                <div>
                  <label className={labelCls} htmlFor="shop-title">Назва <span className="text-adm-red">*</span></label>
                  <input id="shop-title" type="text" value={editor.form.title} autoFocus
                    onChange={e => patchForm({ title: e.target.value })}
                    placeholder="Наприклад: Полуничне варення"
                    className={`${inputCls} ${errors.title ? 'adm-input-error' : ''}`} />
                  {errors.title && <p className="adm-error">{errors.title}</p>}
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
                    <p className="adm-caption mt-1">Категорії зараз недоступні — товар можна зберегти без категорії.</p>
                  )}
                </div>

                {/* Price + unit */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelCls} htmlFor="shop-price">Ціна, ₴ <span className="text-adm-red">*</span></label>
                    <input id="shop-price" type="text" inputMode="decimal" value={editor.form.price}
                      onChange={e => patchForm({ price: e.target.value })}
                      placeholder="120"
                      className={`${inputCls} tnum ${errors.price ? 'adm-input-error' : ''}`} />
                    {errors.price && <p className="adm-error">{errors.price}</p>}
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
                <div className="adm-section">
                  <h4 className="text-base font-bold text-adm-heading">Мітки</h4>
                  {editor.form.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {editor.form.tags.map(t => (
                        <span key={t} className="adm-badge adm-badge-ink pr-1">
                          {t}
                          <button type="button" onClick={() => removeTag(t)} aria-label={`Прибрати мітку ${t}`}
                            className="w-5 h-5 inline-flex items-center justify-center hover:bg-adm-hover hover:text-white">
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {SHOP_TAG_SUGGESTIONS.filter(s => !editor.form.tags.some(t => t.toLowerCase() === s.toLowerCase())).map(s => (
                      <button key={s} type="button" onClick={() => addTag(s)}
                        className="h-8 px-2.5 border border-dashed border-adm-line text-[13px] text-adm-muted hover:border-adm-ink hover:text-adm-ink transition-colors">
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
                      className="adm-btn adm-btn-quiet">
                      Додати
                    </button>
                  </div>
                </div>

                {/* «Вид» properties — the category filter in the shop lists these */}
                <div className="adm-section">
                  <div>
                    <h4 className="text-base font-bold text-adm-heading">Вид <span className="text-sm font-normal text-adm-faint">для фільтра категорії</span></h4>
                    <p className="adm-caption mt-1">Напр. «Чорниця», «Яблуко», «Липовий». У магазині фільтр «Вид» категорії показує всі такі значення її товарів.</p>
                  </div>
                  {editor.form.properties.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {editor.form.properties.map(t => (
                        <span key={t} className="adm-badge adm-badge-ink pr-1">
                          {t}
                          <button type="button" onClick={() => removeProp(t)} aria-label={`Прибрати ${t}`}
                            className="w-5 h-5 inline-flex items-center justify-center hover:bg-adm-hover hover:text-white">
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {(() => {
                    // Suggest what other products of the same category already use.
                    const used = editor.form.properties.map(t => t.toLowerCase())
                    const sugg = [...new Set(products
                      .filter(x => x.id !== editor.id && (x.category_id ?? '') === editor.form.category_id)
                      .flatMap(x => x.properties ?? []))]
                      .filter(t => !used.includes(t.toLowerCase()))
                      .sort((a, b) => a.localeCompare(b, 'uk'))
                      .slice(0, 24)
                    return sugg.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {sugg.map(t => (
                          <button key={t} type="button" onClick={() => addProp(t)}
                            className="h-8 px-2.5 border border-dashed border-adm-line text-[13px] text-adm-muted hover:border-adm-ink hover:text-adm-ink transition-colors">
                            + {t}
                          </button>
                        ))}
                      </div>
                    )
                  })()}
                  <div className="flex gap-2">
                    <input type="text" value={propInput} onChange={e => setPropInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') { e.preventDefault(); addProp(propInput); setPropInput('') }
                      }}
                      placeholder="Новий вид, напр. «Чорниця»…"
                      className={inputCls} />
                    <button type="button" onClick={() => { addProp(propInput); setPropInput('') }} disabled={!propInput.trim()}
                      className="adm-btn adm-btn-quiet">
                      Додати
                    </button>
                  </div>
                </div>

                {/* Photos */}
                <div className="adm-section">
                  <h4 className="text-base font-bold text-adm-heading">Фото</h4>
                  {editor.form.photos.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {editor.form.photos.map((url, i) => (
                        <div key={url} className={`border bg-adm-surface ${i === 0 ? 'border-adm-ink' : 'border-adm-line'}`}>
                          <div className="relative aspect-square bg-adm-tint">
                            <img src={url} alt="" className="w-full h-full object-cover" />
                            {i === 0 && (
                              <span className="absolute top-0 left-0 px-2 py-0.5 bg-adm-ink text-adm-paper text-xs font-semibold">
                                Обкладинка
                              </span>
                            )}
                          </div>
                          <div className="flex border-t border-adm-line divide-x divide-adm-line">
                            <button type="button" onClick={() => movePhoto(i, -1)} disabled={i === 0} aria-label="Посунути ліворуч"
                              className="flex-1 h-9 flex items-center justify-center text-adm-ink hover:bg-adm-hover hover:text-white disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-adm-ink transition-colors"><ArrowLeft className="w-4 h-4" /></button>
                            <button type="button" onClick={() => movePhoto(i, 1)} disabled={i === editor.form.photos.length - 1} aria-label="Посунути праворуч"
                              className="flex-1 h-9 flex items-center justify-center text-adm-ink hover:bg-adm-hover hover:text-white disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-adm-ink transition-colors"><ArrowRight className="w-4 h-4" /></button>
                            <button type="button" onClick={() => removePhoto(i)} aria-label="Видалити фото"
                              className="flex-1 h-9 flex items-center justify-center text-adm-red hover:bg-adm-red hover:text-white transition-colors"><X className="w-4 h-4" /></button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <label className="adm-drop">
                    <input type="file" accept="image/*" multiple className="hidden"
                      onChange={e => { uploadPhotos(e.target.files); e.target.value = '' }} />
                    {uploading > 0
                      ? <><Spinner /> Завантаження…</>
                      : <><ImagePlus className="w-4 h-4" /> Додати фото</>}
                  </label>
                  <p className="adm-caption">Перше фото — обкладинка товару. Стрілками можна змінити порядок. До 5 МБ кожне.</p>
                </div>

                {/* Variants (optional) */}
                <div className="adm-section">
                  <div>
                    <h4 className="text-base font-bold text-adm-heading">Варіанти <span className="text-sm font-normal text-adm-faint">необовʼязково</span></h4>
                    <p className="adm-caption mt-1">Один товар у різних обʼємах чи вагах. Варіанти однієї групи показуються в магазині однією карткою, а на сторінці товару — кнопками.</p>
                  </div>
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
                  {errors.variant && <p className="adm-error">{errors.variant}</p>}
                </div>

                {/* Taste profile (optional) */}
                <div className="adm-section">
                  <div>
                    <h4 className="text-base font-bold text-adm-heading">Смак <span className="text-sm font-normal text-adm-faint">необовʼязково</span></h4>
                    <p className="adm-caption mt-1">Натисніть на значок, щоб задати рівень від 1 до 5. Повторне натискання — прибрати. Порожні шкали покупці не бачать.</p>
                  </div>
                  <TasteProfile taste={editor.form.taste}
                    onChange={(key, value) => patchForm({ taste: { ...editor.form.taste, [key]: value } })} />
                </div>

                {/* Flags */}
                <div className="adm-section">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={editor.form.in_stock}
                      onChange={e => patchForm({ in_stock: e.target.checked })}
                      className="w-4 h-4" />
                    <span className="text-sm">Є в наявності</span>
                  </label>
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={editor.form.is_published}
                      onChange={e => patchForm({ is_published: e.target.checked })}
                      className="w-4 h-4" />
                    <span className="text-sm">Опублікувати (покупці бачать товар у магазині)</span>
                  </label>
                </div>
              </div>

              <div className="shrink-0 flex flex-wrap justify-end gap-2 px-6 py-4 border-t border-adm-line bg-adm-surface">
                <button type="button" onClick={closeEditor} disabled={saving} className="adm-btn adm-btn-quiet">
                  Скасувати
                </button>
                <button type="submit" disabled={saving || uploading > 0} className="adm-btn adm-btn-primary">
                  {saving && <Spinner />}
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
