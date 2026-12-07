/* Admin «🏷 Вітрина» — curated rows shown above the shop search.
 * Sections: add, rename (saves on blur/Enter), show/hide, reorder, delete.
 * Items per section: add by searching products, reorder, remove. Every change
 * is saved immediately. */
import { useEffect, useState } from 'react'
import { toast } from 'react-hot-toast'
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Search, Trash2, X } from 'lucide-react'
import {
  apiErrorMessage,
  createShowcaseSection,
  deleteShowcaseSection,
  listProducts,
  listShowcase,
  reorderShowcaseSections,
  setShowcaseItems,
  updateShowcaseSection,
  type AdminShowcaseSection,
  type ShowcaseItem,
} from '../../lib/shopAdmin'
import { displayTitle, formatUAH, type ShopProduct } from '../../lib/shopTypes'

function move<T>(arr: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir
  if (j < 0 || j >= arr.length) return arr
  const next = [...arr]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

export default function AdminShowcase() {
  const [sections, setSections] = useState<AdminShowcaseSection[] | null>(null)
  const [error, setError] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  function load() {
    listShowcase()
      .then(s => { setSections(s); setError(false) })
      .catch(() => setError(true))
  }
  useEffect(load, [])

  async function guard(fn: () => Promise<unknown>, fallback: string) {
    try {
      await fn()
    } catch (err) {
      toast.error(apiErrorMessage(err, fallback))
      load()   // resync after a failed optimistic change
    }
  }

  function patchLocal(id: string, patch: Partial<AdminShowcaseSection>) {
    setSections(ss => ss && ss.map(s => (s.id === id ? { ...s, ...patch } : s)))
  }

  async function addSection(e: React.FormEvent) {
    e.preventDefault()
    const title = newTitle.trim()
    if (!title) return
    try {
      const s = await createShowcaseSection(title)
      setSections(ss => [...(ss ?? []), s])
      setNewTitle('')
      toast.success(`Розділ «${title}» додано`)
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Не вдалось додати розділ'))
    }
  }

  function moveSection(i: number, dir: -1 | 1) {
    if (!sections) return
    const next = move(sections, i, dir)
    setSections(next)
    guard(() => reorderShowcaseSections(next.map(s => s.id)), 'Не вдалось змінити порядок')
  }

  function saveItems(section: AdminShowcaseSection, items: ShowcaseItem[]) {
    patchLocal(section.id, { items })
    guard(() => setShowcaseItems(section.id, items.map(i => i.id)), 'Не вдалось зберегти товари розділу')
  }

  if (error) {
    return (
      <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center text-gray-500">
        <p className="font-bold text-gray-700">Не вдалось завантажити вітрину.</p>
        <p className="text-sm mt-1">Якщо це перший запуск — виконайте міграцію <code>023_shop_showcase.sql</code> у Supabase.</p>
      </div>
    )
  }
  if (!sections) return <div className="h-40 bg-white rounded-2xl border border-gray-100 animate-pulse" />

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-black text-sm uppercase tracking-wide text-gray-700">Вітрина магазину</h2>
        <p className="text-sm text-gray-500 mt-1">
          Ряди товарів над пошуком у магазині — те, що покупці бачать першим. Порожні та приховані розділи покупцям не показуються.
        </p>
      </div>

      <form onSubmit={addSection} className="flex flex-col sm:flex-row gap-3">
        <input value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="Назва нового розділу, напр. «Новорічні набори»"
          className="flex-1 px-4 py-2.5 border-2 border-gray-200 rounded-xl text-base focus:outline-none focus:border-forest bg-white" />
        <button type="submit" disabled={!newTitle.trim()}
          className="px-5 py-3 rounded-xl bg-[#6E9150] text-white text-sm font-bold uppercase tracking-wide hover:bg-[#5e7d42] transition-colors disabled:opacity-40 inline-flex items-center justify-center gap-2">
          <Plus className="w-4 h-4" /> Додати розділ
        </button>
      </form>

      {sections.length === 0 && (
        <p className="text-center text-gray-400 py-10">Розділів ще немає — додайте перший вище.</p>
      )}

      {sections.map((s, i) => (
        <section key={s.id}
          className={`bg-white border rounded-2xl p-4 sm:p-5 ${s.is_visible ? 'border-gray-200' : 'border-dashed border-gray-300 bg-gray-50/60'}`}>
          {/* Section header */}
          <div className="flex flex-wrap items-center gap-2">
            <input defaultValue={s.title} key={s.title} aria-label="Назва розділу"
              onBlur={e => {
                const title = e.target.value.trim()
                if (title && title !== s.title) {
                  patchLocal(s.id, { title })
                  guard(() => updateShowcaseSection(s.id, { title }), 'Не вдалось перейменувати')
                } else e.target.value = s.title
              }}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
              className="flex-1 min-w-48 px-3 py-2 rounded-xl border-2 border-transparent hover:border-gray-200 focus:border-forest focus:outline-none text-lg font-black text-gray-800" />
            <span className="text-sm text-gray-400">{s.items.length} тов.</span>
            <button onClick={() => { patchLocal(s.id, { is_visible: !s.is_visible }); guard(() => updateShowcaseSection(s.id, { is_visible: !s.is_visible }), 'Не вдалось змінити видимість') }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold ${s.is_visible ? 'bg-card-green text-forest-dark' : 'bg-gray-100 text-gray-500'}`}>
              {s.is_visible ? <><Eye className="w-4 h-4" /> Показано</> : <><EyeOff className="w-4 h-4" /> Приховано</>}
            </button>
            <button onClick={() => moveSection(i, -1)} disabled={i === 0} aria-label="Вище"
              className="p-2 rounded-xl bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
            <button onClick={() => moveSection(i, 1)} disabled={i === sections.length - 1} aria-label="Нижче"
              className="p-2 rounded-xl bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-30"><ArrowDown className="w-4 h-4" /></button>
            {confirmDelete === s.id ? (
              <span className="flex items-center gap-2">
                <span className="text-sm font-semibold text-red-600">Видалити розділ?</span>
                <button onClick={() => { setConfirmDelete(null); setSections(ss => ss && ss.filter(x => x.id !== s.id)); guard(() => deleteShowcaseSection(s.id), 'Не вдалось видалити') }}
                  className="px-3 py-2 rounded-xl bg-red-500 text-white text-sm font-bold">Так</button>
                <button onClick={() => setConfirmDelete(null)} className="px-3 py-2 rounded-xl bg-gray-100 text-gray-600 text-sm font-bold">Ні</button>
              </span>
            ) : (
              <button onClick={() => setConfirmDelete(s.id)} aria-label="Видалити розділ"
                className="p-2 rounded-xl bg-red-50 text-red-500 hover:bg-red-100"><Trash2 className="w-4 h-4" /></button>
            )}
          </div>

          {/* Items */}
          <div className="mt-4 space-y-2">
            {s.items.length === 0 && <p className="text-sm text-gray-400 px-1">Порожній розділ — покупці його не побачать. Додайте товари нижче.</p>}
            {s.items.map((it, j) => (
              <div key={it.id} className="flex items-center gap-3 rounded-xl border border-gray-100 p-2">
                <div className="w-12 h-12 rounded-lg overflow-hidden bg-cream flex items-center justify-center shrink-0">
                  {it.photos?.[0] ? <img src={it.photos[0]} alt="" className="w-full h-full object-cover" /> : '🫙'}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-gray-800 truncate">{displayTitle(it)}</p>
                  <p className="text-xs text-gray-500">
                    {formatUAH(it.price)}
                    {!it.is_published && <span className="ml-2 text-amber-600 font-bold">прихований — покупці не бачать</span>}
                    {it.is_published && !it.in_stock && <span className="ml-2 text-gray-400">немає в наявності</span>}
                  </p>
                </div>
                <button onClick={() => saveItems(s, move(s.items, j, -1))} disabled={j === 0} aria-label="Лівіше"
                  className="p-2 rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
                <button onClick={() => saveItems(s, move(s.items, j, 1))} disabled={j === s.items.length - 1} aria-label="Правіше"
                  className="p-2 rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-30"><ArrowDown className="w-4 h-4" /></button>
                <button onClick={() => saveItems(s, s.items.filter(x => x.id !== it.id))} aria-label="Прибрати з розділу"
                  className="p-2 rounded-lg bg-red-50 text-red-500 hover:bg-red-100"><X className="w-4 h-4" /></button>
              </div>
            ))}
          </div>

          <ProductPicker exclude={s.items.map(i => i.id)}
            onPick={p => saveItems(s, [...s.items, {
              id: p.id, title: p.title, variant_label: p.variant_label, photos: p.photos,
              price: p.price, is_published: p.is_published, in_stock: p.in_stock,
            }])} />
        </section>
      ))}
    </div>
  )
}

/** Search box listing matching products (published or not) to add to a section. */
function ProductPicker({ exclude, onPick }: { exclude: string[]; onPick: (p: ShopProduct) => void }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<ShopProduct[]>([])
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => {
      listProducts({ q: q.trim() }).then(rows => setResults(rows.slice(0, 30))).catch(() => setResults([]))
    }, 250)
    return () => clearTimeout(t)
  }, [q, open])

  const shown = results.filter(p => !exclude.includes(p.id))

  return (
    <div className="mt-3 relative">
      <label className="relative block">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input value={q} onChange={e => setQ(e.target.value)} onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="+ Додати товар: почніть вводити назву…"
          className="w-full pl-9 pr-3 py-2.5 border-2 border-dashed border-gray-200 rounded-xl text-sm focus:outline-none focus:border-forest focus:border-solid bg-white" />
      </label>
      {open && (
        <div className="absolute z-30 left-0 right-0 mt-1 max-h-72 overflow-y-auto bg-white border border-gray-200 rounded-xl shadow-lg">
          {shown.length === 0 ? (
            <p className="p-3 text-sm text-gray-400">Нічого не знайдено</p>
          ) : shown.map(p => (
            <button key={p.id} type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => { onPick(p); setQ('') }}
              className="w-full flex items-center gap-3 p-2 text-left hover:bg-gray-50">
              <span className="w-9 h-9 rounded-lg overflow-hidden bg-cream flex items-center justify-center shrink-0">
                {p.photos[0] ? <img src={p.photos[0]} alt="" className="w-full h-full object-cover" /> : '🫙'}
              </span>
              <span className="flex-1 min-w-0 text-sm text-gray-800 truncate">{displayTitle(p)}</span>
              <span className="text-xs text-gray-500">{formatUAH(p.price)}</span>
              {!p.is_published && <span className="text-xs text-amber-600 font-bold">прихований</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
