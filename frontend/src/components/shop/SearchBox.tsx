/* Shop search with live suggestions (as on francis-miot.com): from 2 typed
 * characters a dropdown lists up to 8 matching products — photo, name (match
 * highlighted), price — plus «Показати всі результати (N)». ↑/↓ move, Enter opens
 * the highlighted product (or runs the full search), Esc closes. */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { suggest, type SuggestResult } from '../../lib/shop'
import { formatUAH } from '../../lib/shopTypes'

const DEBOUNCE_MS = 220
const MIN_CHARS = 2

interface Props {
  value: string
  onChange: (v: string) => void
  /** Run the full catalog search for this text. */
  onSearch: (q: string) => void
}

export default function SearchBox({ value, onChange, onSearch }: Props) {
  const navigate = useNavigate()
  const [res, setRes] = useState<{ q: string; data: SuggestResult } | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const boxRef = useRef<HTMLFormElement>(null)

  const q = value.trim()
  const ready = q.length >= MIN_CHARS

  // Debounced fetch; older requests are aborted so results never arrive out of order.
  useEffect(() => {
    if (!ready) return
    const ctrl = new AbortController()
    const t = setTimeout(() => {
      suggest(q, ctrl.signal).then(data => { setRes({ q, data }); setActive(-1) }).catch(() => {})
    }, DEBOUNCE_MS)
    return () => { clearTimeout(t); ctrl.abort() }
  }, [q, ready])

  // Close on outside click.
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [])

  const items = ready && res ? res.data.items : []
  const total = ready && res ? res.data.total : 0
  const showDrop = open && ready && !!res
  const rows = items.length + (total > 0 ? 1 : 0)   // + «Показати всі»

  function runSearch() {
    setOpen(false)
    onSearch(q)
  }

  function pick(i: number) {
    if (i >= 0 && i < items.length) {
      setOpen(false)
      navigate(`/shop/${items[i].id}`)
    } else {
      runSearch()
    }
  }

  function onKey(e: React.KeyboardEvent) {
    if (!showDrop) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => (a + 1) % rows) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => (a <= 0 ? rows - 1 : a - 1)) }
    else if (e.key === 'Escape') { setOpen(false) }
  }

  return (
    <form ref={boxRef} role="search"
      onSubmit={e => { e.preventDefault(); if (showDrop && active >= 0) pick(active); else runSearch() }}
      className="relative flex-1">
      <div className={`flex h-12 rounded-lg border bg-white overflow-hidden transition-colors ${showDrop ? 'border-shop-green rounded-b-none' : 'border-shop-line focus-within:border-shop-green'}`}>
        <label className="relative flex-1 min-w-0">
          <span className="sr-only">Пошук товарів</span>
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-shop-muted pointer-events-none" />
          <input
            type="search" value={value} autoComplete="off" placeholder="Я шукаю…"
            role="combobox" aria-expanded={showDrop} aria-controls="shop-suggest" aria-autocomplete="list"
            aria-activedescendant={showDrop && active >= 0 ? `sg-${active}` : undefined}
            onChange={e => { onChange(e.target.value); setOpen(true) }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKey}
            className="w-full h-full pl-11 sm:pl-12 pr-3 sm:pr-4 bg-transparent text-base outline-none"
          />
        </label>
        <button type="submit" aria-label="Знайти" className="shrink-0 px-4 sm:px-7 bg-shop-green text-white text-base hover:bg-shop-green-dark transition-colors">
          <span className="hidden sm:inline">Знайти</span>
          <Search className="sm:hidden w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {showDrop && (
        <ul id="shop-suggest" role="listbox"
          className="absolute z-40 left-0 right-0 top-full bg-white border border-t-0 border-shop-green rounded-b-lg shadow-lg overflow-hidden">
          {items.length === 0 ? (
            <li className="px-4 py-4 text-base text-shop-muted">Нічого не знайшли за «{q}»</li>
          ) : items.map((t, i) => (
            <li key={t.id} id={`sg-${i}`} role="option" aria-selected={active === i}>
              <button type="button" onMouseEnter={() => setActive(i)} onClick={() => pick(i)}
                className={`w-full flex items-center gap-4 px-4 py-2 text-left ${active === i ? 'bg-gray-50' : ''}`}>
                <span className="w-12 h-12 shrink-0 rounded-md overflow-hidden border border-shop-line flex items-center justify-center text-2xl bg-white">
                  {t.photos[0] ? <img src={t.photos[0]} alt="" className="w-full h-full object-cover" /> : '🫙'}
                </span>
                <span className="flex-1 min-w-0 text-base truncate">
                  <Highlight text={t.title} query={q} />
                  {!t.in_stock && <span className="ml-2 text-sm text-shop-muted">· немає в наявності</span>}
                </span>
                <span className="shrink-0 text-base font-bold">
                  {t.price_min < t.price_max && <span className="text-sm font-normal">від </span>}
                  {formatUAH(t.price_min)}
                </span>
              </button>
            </li>
          ))}
          {total > 0 && (
            <li id={`sg-${items.length}`} role="option" aria-selected={active === items.length}>
              <button type="button" onMouseEnter={() => setActive(items.length)} onClick={runSearch}
                className={`w-full px-4 py-3 text-left text-base text-shop-green border-t border-shop-line ${active === items.length ? 'bg-gray-50' : ''}`}>
                Показати всі результати ({total}) →
              </button>
            </li>
          )}
        </ul>
      )}
    </form>
  )
}

/** Bold every occurrence of the typed words inside the title. */
function Highlight({ text, query }: { text: string; query: string }) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return <>{text}</>
  const re = new RegExp(`(${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return <>{text.split(re).map((part, i) => (words.includes(part.toLowerCase())
    ? <strong key={i} className="font-bold">{part}</strong>
    : <span key={i}>{part}</span>))}</>
}
