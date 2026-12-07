import { useEffect, useRef, useState } from 'react'
import { toast } from 'react-hot-toast'
import {
  apiErrorMessage,
  fetchOrderCounts,
  listOrders,
  updateOrder,
  type OrderCounts,
  type OrderPatch,
} from '../../lib/shopAdmin'
import {
  DELIVERY_LABEL,
  ORDER_STATUSES,
  ORDER_STATUS_LABEL,
  PAYMENT_STATUS_LABEL,
  formatUAH,
  type OrderStatus,
  type ShopOrder,
} from '../../lib/shopTypes'
import { Ban, PackageCheck, RefreshCw, Search, Truck } from 'lucide-react'
import { Confirm, Empty, PageHead, SkeletonRows, Spinner } from './ui'

/* ─── Constants ──────────────────────────────────────────────────────────── */

type Filter = 'all' | OrderStatus

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Усі' },
  { key: 'pending', label: 'Очікують відправки' },
  { key: 'shipping', label: 'Доставляються' },
  { key: 'done', label: 'Виконані' },
  { key: 'cancelled', label: 'Скасовані' },
]

const STATUS_BADGE: Record<OrderStatus, string> = {
  pending: 'adm-badge-ink',
  shipping: 'adm-badge-blue',
  done: '',
  cancelled: 'adm-badge-hatch',
}

/** Filled dot = needs the admin; hollow = finished. */
const STATUS_DOT: Record<OrderStatus, string> = {
  pending: '',
  shipping: '',
  done: 'adm-dot-hollow',
  cancelled: 'adm-dot-hollow',
}

const EMPTY_TEXT: Record<Filter, string> = {
  all: 'Поки що немає замовлень',
  pending: 'Немає замовлень, що чекають відправки',
  shipping: 'Зараз нічого не доставляється',
  done: 'Виконаних замовлень ще немає',
  cancelled: 'Скасованих замовлень немає',
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('uk-UA', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

/* ─── Component ──────────────────────────────────────────────────────────── */

export default function AdminShopOrders() {
  const [orders, setOrders] = useState<ShopOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [counts, setCounts] = useState<OrderCounts | null>(null)

  const [filter, setFilter] = useState<Filter>('all')
  const [hideDone, setHideDone] = useState(true)
  const [showUnpaid, setShowUnpaid] = useState(false)
  const [q, setQ] = useState('')

  /** Order id currently being saved. */
  const [busyId, setBusyId] = useState<string | null>(null)
  /** Order id with the «відправити» (ТТН) panel open. */
  const [shipId, setShipId] = useState<string | null>(null)
  /** Order id with the «скасувати» confirm open. */
  const [cancelId, setCancelId] = useState<string | null>(null)
  const [ttnDrafts, setTtnDrafts] = useState<Record<string, string>>({})
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({})

  const requestSeq = useRef(0)
  const savingNotes = useRef(new Set<string>())

  /* ── Data ── */
  function loadOrders() {
    const seq = ++requestSeq.current
    listOrders({
      status: filter === 'all' ? undefined : filter,
      include_done: !hideDone,
      include_unpaid: showUnpaid,
      q: q.trim(),
    })
      .then(rows => { if (seq === requestSeq.current) setOrders(rows) })
      .catch(() => { if (seq === requestSeq.current) toast.error('Не вдалось завантажити замовлення') })
      .finally(() => { if (seq === requestSeq.current) setLoading(false) })
  }

  function loadCounts() {
    fetchOrderCounts().then(setCounts).catch(() => { /* badges are optional */ })
  }

  function reloadAll() {
    loadOrders()
    loadCounts()
  }

  useEffect(() => {
    loadCounts()
  }, [])

  // Debounced reload when any filter changes.
  useEffect(() => {
    const t = setTimeout(loadOrders, q ? 300 : 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, hideDone, showUnpaid, q])

  function replaceOrder(o: ShopOrder) {
    setOrders(os => os.map(x => (x.id === o.id ? o : x)))
  }

  /* ── Actions ── */
  async function patch(o: ShopOrder, body: OrderPatch, success: string): Promise<boolean> {
    setBusyId(o.id)
    try {
      const updated = await updateOrder(o.id, body)
      replaceOrder(updated)
      toast.success(success)
      if (body.status) reloadAll()
      return true
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Не вдалось зберегти зміни'))
      return false
    } finally {
      setBusyId(null)
    }
  }

  function ttnOf(o: ShopOrder) {
    return ttnDrafts[o.id] ?? o.ttn
  }

  function noteOf(o: ShopOrder) {
    return noteDrafts[o.id] ?? o.admin_note
  }

  function clearDraft(setter: typeof setTtnDrafts, id: string) {
    setter(d => { const n = { ...d }; delete n[id]; return n })
  }

  async function confirmShip(o: ShopOrder) {
    const ttn = ttnOf(o).trim()
    const ok = await patch(o, { status: 'shipping', ttn },
      ttn ? `Замовлення №${o.number} відправлено. Покупцю надіслано лист з ТТН` : `Замовлення №${o.number} відправлено. Покупцю надіслано лист`)
    if (ok) { setShipId(null); clearDraft(setTtnDrafts, o.id) }
  }

  async function markDone(o: ShopOrder) {
    await patch(o, { status: 'done' }, `Замовлення №${o.number} виконано`)
  }

  async function cancelOrder(o: ShopOrder) {
    const ok = await patch(o, { status: 'cancelled' }, `Замовлення №${o.number} скасовано`)
    if (ok) setCancelId(null)
  }

  async function setStatusManually(o: ShopOrder, status: OrderStatus) {
    if (status === o.status) return
    if (status === 'shipping') { setCancelId(null); setShipId(o.id); return }
    if (status === 'cancelled') { setShipId(null); setCancelId(o.id); return }
    await patch(o, { status }, `Статус змінено: ${ORDER_STATUS_LABEL[status]}`)
  }

  async function saveTtn(o: ShopOrder) {
    const ttn = ttnOf(o).trim()
    if (ttn === o.ttn) return
    const ok = await patch(o, { ttn }, 'ТТН збережено')
    if (ok) clearDraft(setTtnDrafts, o.id)
  }

  async function saveNote(o: ShopOrder) {
    const note = noteOf(o).trim()
    if (note === o.admin_note.trim() || savingNotes.current.has(o.id)) return
    savingNotes.current.add(o.id)
    try {
      const ok = await patch(o, { admin_note: note }, 'Нотатку збережено')
      if (ok) clearDraft(setNoteDrafts, o.id)
    } finally {
      savingNotes.current.delete(o.id)
    }
  }

  /* ── Render helpers ── */
  function countFor(f: Filter): number | null {
    if (!counts) return null
    if (f !== 'all') return counts[f]
    return counts.pending + counts.shipping + counts.cancelled + (hideDone ? 0 : counts.done)
  }

  const hasSearch = q.trim() !== ''

  return (
    <>
      <PageHead title="Замовлення"
        caption="Оплачені замовлення магазину: відправка, ТТН, нотатки."
        actions={
          <button onClick={() => { setLoading(true); reloadAll() }} className="adm-btn adm-btn-quiet">
            <RefreshCw className="w-4 h-4" /> Оновити
          </button>
        } />

      {/* Status tabs */}
      <div role="tablist" aria-label="Статус замовлення" className="flex overflow-x-auto border-b border-adm-line mb-4">
        {FILTERS.map(f => {
          const n = countFor(f.key)
          const active = filter === f.key
          return (
            <button key={f.key} role="tab" aria-selected={active} onClick={() => setFilter(f.key)}
              className={`shrink-0 h-11 px-4 -mb-px flex items-center gap-2 text-sm font-semibold border-b-2 transition-colors
                ${active ? 'border-adm-ink text-adm-heading' : 'border-transparent text-adm-muted hover:text-adm-ink'}`}>
              {f.label}
              {n !== null && <span className={`tnum text-xs ${active ? 'text-adm-ink' : 'text-adm-faint'}`}>{n}</span>}
            </button>
          )
        })}
      </div>

      {/* Search + toggles */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-x-5 gap-y-3 pb-5">
        <label className="relative flex-1">
          <span className="sr-only">Пошук замовлень</span>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-adm-faint pointer-events-none" />
          <input type="search" value={q} onChange={e => setQ(e.target.value)}
            placeholder="Номер, імʼя, телефон або email" className="adm-input pl-9" />
        </label>
        <label className={`flex items-center gap-2 text-sm select-none ${filter === 'all' ? 'cursor-pointer' : 'text-adm-faint'}`}
          title={filter === 'all' ? undefined : 'Діє лише для «Усі»'}>
          <input type="checkbox" checked={hideDone} disabled={filter !== 'all'}
            onChange={e => setHideDone(e.target.checked)} className="w-4 h-4" />
          Сховати виконані
        </label>
        <label className="flex items-center gap-2 text-sm text-adm-muted cursor-pointer select-none">
          <input type="checkbox" checked={showUnpaid} onChange={e => setShowUnpaid(e.target.checked)}
            className="w-4 h-4" />
          Показати неоплачені
        </label>
      </div>

      {/* List */}
      {loading ? (
        <SkeletonRows n={2} h="h-44" />
      ) : orders.length === 0 ? (
        <Empty title={hasSearch ? 'За цим запитом нічого не знайдено' : EMPTY_TEXT[filter]} />
      ) : (
        <div className="adm-list">
          {orders.map(o => {
            const busy = busyId === o.id
            const ttn = ttnOf(o)
            const note = noteOf(o)
            const isPaid = o.payment_status === 'paid'
            const branchLabel = o.delivery_method === 'ukrposhta' ? 'Індекс' : 'Відділення'
            return (
              <article key={o.id}
                className={`py-6 ${isPaid ? '' : 'adm-hatch pl-4 shadow-[inset_3px_0_0_var(--color-adm-red)]'}`}>

                {/* Header */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-5">
                  <span className="tnum text-lg font-bold text-adm-heading">№{o.number}</span>
                  <span className="adm-caption tnum">{formatDateTime(o.created_at)}</span>
                  <span className="flex-1" />
                  <span className={`adm-badge ${STATUS_BADGE[o.status]}`}>
                    <span className={`adm-dot ${STATUS_DOT[o.status]}`} /> {ORDER_STATUS_LABEL[o.status]}
                  </span>
                  <span className={`adm-badge ${isPaid ? '' : 'adm-badge-red'}`}>
                    {PAYMENT_STATUS_LABEL[o.payment_status]}
                  </span>
                </div>

                <div className="grid md:grid-cols-2 gap-6">
                  {/* Buyer + delivery */}
                  <div className="space-y-4 text-sm">
                    <div>
                      <p className="adm-eyebrow mb-1">Покупець</p>
                      <p className="font-semibold text-adm-heading">{o.buyer_name}</p>
                      <p><a href={`tel:${o.buyer_phone.replace(/[^\d+]/g, '')}`} className="tnum underline decoration-adm-line underline-offset-2 hover:decoration-adm-ink">{o.buyer_phone}</a></p>
                      <p className="break-all"><a href={`mailto:${o.buyer_email}`} className="underline decoration-adm-line underline-offset-2 hover:decoration-adm-ink">{o.buyer_email}</a></p>
                    </div>
                    <div>
                      <p className="adm-eyebrow mb-1">Доставка</p>
                      <p className="font-semibold text-adm-heading">{DELIVERY_LABEL[o.delivery_method] ?? o.delivery_method}</p>
                      <p>{o.city}{o.branch && <>, {branchLabel}: <span className="tnum">{o.branch}</span></>}</p>
                      {o.address && <p>{o.address}</p>}
                    </div>
                    {o.comment && (
                      <div className="border-l-2 border-adm-ink pl-3">
                        <p className="adm-eyebrow mb-1">Коментар покупця</p>
                        <p className="whitespace-pre-line">{o.comment}</p>
                      </div>
                    )}
                  </div>

                  {/* Items */}
                  <div className="adm-note">
                    <p className="adm-eyebrow mb-2">Товари</p>
                    <ul className="space-y-1.5 text-sm">
                      {o.items.map(it => (
                        <li key={it.id} className="flex justify-between gap-3">
                          <span>
                            {it.title} <span className="tnum text-adm-faint whitespace-nowrap">× {it.quantity} ({it.unit})</span>
                          </span>
                          <span className="tnum font-semibold whitespace-nowrap">{formatUAH(it.price * it.quantity)}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="flex justify-between items-baseline mt-3 pt-3 border-t border-adm-line">
                      <span className="text-sm font-semibold">Разом</span>
                      <span className="tnum text-lg font-bold text-adm-heading">{formatUAH(o.total)}</span>
                    </div>
                  </div>
                </div>

                {/* ── Actions ── */}
                <div className="mt-6 pt-5 border-t border-dashed border-adm-line space-y-5">

                  {/* Ship panel (asks for ТТН) */}
                  {shipId === o.id ? (
                    <div className="adm-note border-adm-blue">
                      <label htmlFor={`ttn-ship-${o.id}`} className="adm-label text-adm-ink font-semibold">
                        Номер ТТН (накладної)
                      </label>
                      <input id={`ttn-ship-${o.id}`} type="text" value={ttn} autoFocus inputMode="numeric"
                        onChange={e => setTtnDrafts(d => ({ ...d, [o.id]: e.target.value }))}
                        placeholder="Наприклад: 20450012345678"
                        className="adm-input tnum" />
                      <p className="adm-caption mt-2">
                        Покупець отримає лист, що замовлення відправлено{ttn.trim() ? ', з цим номером ТТН' : ''}.
                        {!ttn.trim() && ' Краще вказати ТТН — тоді покупець зможе відстежити посилку.'}
                      </p>
                      <div className="flex flex-wrap gap-2 mt-3">
                        <button onClick={() => confirmShip(o)} disabled={busy} className="adm-btn adm-btn-primary">
                          {busy ? <Spinner /> : <Truck className="w-4 h-4" />} Підтвердити відправку
                        </button>
                        <button onClick={() => setShipId(null)} disabled={busy} className="adm-btn adm-btn-quiet">
                          Назад
                        </button>
                      </div>
                    </div>
                  ) : cancelId === o.id ? (
                    <div className="adm-alert">
                      <Confirm question={`Ви впевнені? Скасувати замовлення №${o.number}?`} yes="Так, скасувати"
                        busy={busy} onYes={() => cancelOrder(o)} onNo={() => setCancelId(null)} />
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {o.status === 'pending' && (
                        <button onClick={() => { setCancelId(null); setShipId(o.id) }} disabled={busy}
                          className="adm-btn adm-btn-primary">
                          <Truck className="w-4 h-4" /> Відправлено
                        </button>
                      )}
                      {o.status === 'shipping' && (
                        <button onClick={() => markDone(o)} disabled={busy} className="adm-btn adm-btn-primary">
                          {busy ? <Spinner /> : <PackageCheck className="w-4 h-4" />} Доставлено
                        </button>
                      )}
                      {(o.status === 'pending' || o.status === 'shipping') && (
                        <button onClick={() => { setShipId(null); setCancelId(o.id) }} disabled={busy}
                          className="adm-btn adm-btn-danger">
                          <Ban className="w-4 h-4" /> Скасувати
                        </button>
                      )}
                      <label className="flex items-center gap-2 ml-auto text-sm text-adm-muted">
                        Змінити статус:
                        <select value={o.status} disabled={busy}
                          onChange={e => setStatusManually(o, e.target.value as OrderStatus)}
                          className="adm-input w-auto min-h-9 text-sm">
                          {ORDER_STATUSES.map(s => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
                        </select>
                      </label>
                    </div>
                  )}

                  <div className="grid md:grid-cols-2 gap-5">
                    {/* ТТН (outside the ship flow) */}
                    {shipId !== o.id && o.status !== 'pending' && o.status !== 'cancelled' && (
                      <div>
                        <label htmlFor={`ttn-${o.id}`} className="adm-label">Номер ТТН</label>
                        <div className="flex gap-2">
                          <input id={`ttn-${o.id}`} type="text" value={ttn} inputMode="numeric"
                            onChange={e => setTtnDrafts(d => ({ ...d, [o.id]: e.target.value }))}
                            placeholder="Ще не вказано"
                            className="adm-input tnum flex-1 min-w-0" />
                          {ttn.trim() !== o.ttn && (
                            <button onClick={() => saveTtn(o)} disabled={busy} className="adm-btn adm-btn-primary">
                              Зберегти ТТН
                            </button>
                          )}
                        </div>
                        <p className="adm-caption mt-1">Зміна ТТН тут не надсилає покупцю новий лист.</p>
                      </div>
                    )}

                    {/* Admin note */}
                    <div className={shipId !== o.id && o.status !== 'pending' && o.status !== 'cancelled' ? '' : 'md:col-span-2'}>
                      <label htmlFor={`note-${o.id}`} className="adm-label">
                        Нотатка для себе <span className="text-adm-faint">(покупець її не бачить)</span>
                      </label>
                      <textarea id={`note-${o.id}`} value={note} rows={2}
                        onChange={e => setNoteDrafts(d => ({ ...d, [o.id]: e.target.value }))}
                        onBlur={() => saveNote(o)}
                        placeholder="Наприклад: подзвонити перед відправкою"
                        className="adm-input resize-y" />
                      {note.trim() !== o.admin_note.trim() && (
                        <button onMouseDown={e => e.preventDefault()} onClick={() => saveNote(o)} disabled={busy}
                          className="adm-btn adm-btn-sm adm-btn-primary mt-2">
                          Зберегти нотатку
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}
