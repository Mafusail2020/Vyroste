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
import { Confirm, Empty, PageHead, SkeletonRows } from './ui'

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

  const head = (
    <PageHead title="Вітрина"
      caption="Ряди товарів над пошуком у магазині — те, що покупці бачать першим. Порожні та приховані розділи покупцям не показуються." />
  )

  if (error) {
    return (
      <>
        {head}
        <div className="adm-alert">
          <p className="text-base font-bold">Не вдалось завантажити вітрину.</p>
          <p className="text-sm text-adm-muted mt-1">Якщо це перший запуск — виконайте міграцію <code>023_shop_showcase.sql</code> у Supabase.</p>
        </div>
      </>
    )
  }
  if (!sections) return <>{head}<SkeletonRows n={2} h="h-32" /></>

  return (
    <>
      {head}

      <form onSubmit={addSection} className="flex flex-col sm:flex-row gap-2 pb-8">
        <label className="flex-1">
          <span className="sr-only">Назва нового розділу</span>
          <input value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="Назва нового розділу, напр. «Новорічні набори»"
            className="adm-input" />
        </label>
        <button type="submit" disabled={!newTitle.trim()} className="adm-btn adm-btn-primary">
          <Plus className="w-4 h-4" /> Додати розділ
        </button>
      </form>

      {sections.length === 0 && <Empty title="Розділів ще немає" hint="Додайте перший вище." />}

      <div className="space-y-10">
        {sections.map((s, i) => (
          <section key={s.id} className="adm-section">
            {/* Section header */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="tnum text-sm font-semibold text-adm-faint w-6">{String(i + 1).padStart(2, '0')}</span>
              <input defaultValue={s.title} key={s.title} aria-label="Назва розділу"
                onBlur={e => {
                  const title = e.target.value.trim()
                  if (title && title !== s.title) {
                    patchLocal(s.id, { title })
                    guard(() => updateShowcaseSection(s.id, { title }), 'Не вдалось перейменувати')
                  } else e.target.value = s.title
                }}
                onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                className="flex-1 min-w-48 h-10 px-2 -ml-2 border border-transparent bg-transparent hover:border-adm-line focus:border-adm-ink focus:bg-adm-surface focus:outline-none text-lg font-bold text-adm-heading" />
              <span className="adm-caption tnum">{s.items.length} тов.</span>
              <button onClick={() => { patchLocal(s.id, { is_visible: !s.is_visible }); guard(() => updateShowcaseSection(s.id, { is_visible: !s.is_visible }), 'Не вдалось змінити видимість') }}
                role="switch" aria-checked={s.is_visible}
                className={`adm-btn adm-btn-sm ${s.is_visible ? 'adm-btn-ghost' : 'adm-btn-quiet text-adm-muted'}`}>
                {s.is_visible ? <><Eye className="w-4 h-4" /> Показано</> : <><EyeOff className="w-4 h-4" /> Приховано</>}
              </button>
              <button onClick={() => moveSection(i, -1)} disabled={i === 0} aria-label="Вище" className="adm-icon"><ArrowUp className="w-4 h-4" /></button>
              <button onClick={() => moveSection(i, 1)} disabled={i === sections.length - 1} aria-label="Нижче" className="adm-icon"><ArrowDown className="w-4 h-4" /></button>
              {confirmDelete === s.id ? (
                <Confirm question="Видалити розділ?"
                  onYes={() => { setConfirmDelete(null); setSections(ss => ss && ss.filter(x => x.id !== s.id)); guard(() => deleteShowcaseSection(s.id), 'Не вдалось видалити') }}
                  onNo={() => setConfirmDelete(null)} />
              ) : (
                <button onClick={() => setConfirmDelete(s.id)} aria-label="Видалити розділ" className="adm-icon adm-icon-danger"><Trash2 className="w-4 h-4" /></button>
              )}
            </div>

            {/* Items */}
            <div className={s.is_visible ? '' : 'adm-hatch'}>
              {s.items.length === 0 ? (
                <p className="adm-note adm-hatch text-sm text-adm-muted">Порожній розділ — покупці його не побачать. Додайте товари нижче.</p>
              ) : (
                <div className="adm-list">
                  {s.items.map((it, j) => (
                    <div key={it.id} className="flex items-center gap-3 py-2">
                      <span className="tnum text-xs text-adm-faint w-5 text-right">{j + 1}</span>
                      <div className="adm-thumb w-11 h-11">
                        {it.photos?.[0] ? <img src={it.photos[0]} alt="" className="w-full h-full object-cover" /> : '🫙'}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-adm-heading truncate">{displayTitle(it)}</p>
                        <p className="adm-caption flex flex-wrap items-center gap-2">
                          <span className="tnum">{formatUAH(it.price)}</span>
                          {!it.is_published && <span className="adm-badge adm-badge-hatch py-0">прихований — покупці не бачать</span>}
                          {it.is_published && !it.in_stock && <span className="adm-badge py-0">немає в наявності</span>}
                        </p>
                      </div>
                      <button onClick={() => saveItems(s, move(s.items, j, -1))} disabled={j === 0} aria-label="Лівіше"
                        className="adm-icon w-8 h-8"><ArrowUp className="w-3.5 h-3.5" /></button>
                      <button onClick={() => saveItems(s, move(s.items, j, 1))} disabled={j === s.items.length - 1} aria-label="Правіше"
                        className="adm-icon w-8 h-8"><ArrowDown className="w-3.5 h-3.5" /></button>
                      <button onClick={() => saveItems(s, s.items.filter(x => x.id !== it.id))} aria-label="Прибрати з розділу"
                        className="adm-icon adm-icon-danger w-8 h-8"><X className="w-3.5 h-3.5" /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <ProductPicker exclude={s.items.map(i => i.id)}
              onPick={p => saveItems(s, [...s.items, {
                id: p.id, title: p.title, variant_label: p.variant_label, photos: p.photos,
                price: p.price, is_published: p.is_published, in_stock: p.in_stock,
              }])} />
          </section>
        ))}
      </div>
    </>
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
    <div className="relative">
      <label className="relative block">
        <span className="sr-only">Додати товар</span>
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-adm-faint pointer-events-none" />
        <input value={q} onChange={e => setQ(e.target.value)} onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="+ Додати товар: почніть вводити назву…"
          className="adm-input pl-9 text-sm border-dashed focus:border-solid" />
      </label>
      {open && (
        <div className="absolute z-30 left-0 right-0 mt-px max-h-72 overflow-y-auto bg-adm-surface border border-adm-ink shadow-[0_12px_32px_rgba(11,22,38,0.15)]">
          {shown.length === 0 ? (
            <p className="p-3 text-sm text-adm-muted">Нічого не знайдено</p>
          ) : shown.map(p => (
            <button key={p.id} type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => { onPick(p); setQ('') }}
              className="w-full flex items-center gap-3 px-3 py-2 text-left border-b border-adm-line last:border-b-0 hover:bg-adm-tint">
              <span className="adm-thumb w-9 h-9">
                {p.photos[0] ? <img src={p.photos[0]} alt="" className="w-full h-full object-cover" /> : '🫙'}
              </span>
              <span className="flex-1 min-w-0 text-sm truncate">{displayTitle(p)}</span>
              <span className="tnum text-xs text-adm-muted">{formatUAH(p.price)}</span>
              {!p.is_published && <span className="adm-badge adm-badge-hatch py-0">прихований</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
