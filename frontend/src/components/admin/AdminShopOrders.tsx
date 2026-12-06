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
  pending: 'bg-amber-100 text-amber-800 border-amber-200',
  shipping: 'bg-card-blue text-navy border-sky-200',
  done: 'bg-card-green text-forest border-green-200',
  cancelled: 'bg-gray-100 text-gray-500 border-gray-200',
}

const STATUS_ICON: Record<OrderStatus, string> = {
  pending: '⏳',
  shipping: '🚚',
  done: '✅',
  cancelled: '✕',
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
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <h2 className="font-black text-sm uppercase tracking-wide text-gray-700">Замовлення</h2>
        <button onClick={() => { setLoading(true); reloadAll() }}
          className="px-4 py-2.5 rounded-xl bg-gray-100 text-gray-600 text-sm font-bold hover:bg-gray-200 transition-colors">
          ⟳ Оновити
        </button>
      </div>

      {/* Status pills */}
      <div className="flex flex-wrap gap-2 mb-4">
        {FILTERS.map(f => {
          const n = countFor(f.key)
          const active = filter === f.key
          return (
            <button key={f.key} onClick={() => setFilter(f.key)}
              className={`px-4 py-2.5 rounded-xl text-sm font-bold border-2 transition-colors
                ${active ? 'bg-forest text-white border-forest' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'}`}>
              {f.label}
              {n !== null && (
                <span className={`ml-2 px-2 py-0.5 rounded-full text-xs ${active ? 'bg-white/20' : 'bg-gray-100'}`}>{n}</span>
              )}
            </button>
          )
        })}
      </div>

      {/* Search + toggles */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-6">
        <input type="search" value={q} onChange={e => setQ(e.target.value)}
          placeholder="🔍 Номер, імʼя, телефон або email"
          className="flex-1 px-4 py-2.5 border-2 border-gray-200 rounded-xl text-base focus:outline-none focus:border-forest transition-colors bg-white" />
        <label className={`flex items-center gap-2 text-sm font-semibold select-none ${filter === 'all' ? 'text-gray-700 cursor-pointer' : 'text-gray-300'}`}
          title={filter === 'all' ? undefined : 'Діє лише для «Усі»'}>
          <input type="checkbox" checked={hideDone} disabled={filter !== 'all'}
            onChange={e => setHideDone(e.target.checked)} className="w-5 h-5 accent-forest" />
          Сховати виконані
        </label>
        <label className="flex items-center gap-2 text-xs font-semibold text-gray-500 cursor-pointer select-none">
          <input type="checkbox" checked={showUnpaid} onChange={e => setShowUnpaid(e.target.checked)}
            className="w-4 h-4 accent-forest" />
          Показати неоплачені
        </label>
      </div>

      {/* List */}
      {loading ? (
        <div className="space-y-4">
          {[0, 1].map(i => <div key={i} className="bg-white rounded-2xl border border-gray-200 h-48 animate-pulse" />)}
        </div>
      ) : orders.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <div className="text-5xl mb-3">{hasSearch ? '🔍' : '📦'}</div>
          <p className="text-base">{hasSearch ? 'За цим запитом нічого не знайдено' : EMPTY_TEXT[filter]}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map(o => {
            const busy = busyId === o.id
            const ttn = ttnOf(o)
            const note = noteOf(o)
            const isPaid = o.payment_status === 'paid'
            const branchLabel = o.delivery_method === 'ukrposhta' ? 'Індекс' : 'Відділення'
            return (
              <div key={o.id}
                className={`bg-white border rounded-2xl p-5 ${isPaid ? 'border-gray-200' : 'border-dashed border-red-200'}`}>

                {/* Header */}
                <div className="flex flex-wrap items-center gap-2 mb-4">
                  <span className="text-lg font-black text-gray-800">№{o.number}</span>
                  <span className="text-sm text-gray-400">{formatDateTime(o.created_at)}</span>
                  <span className="flex-1" />
                  <span className={`px-3 py-1 rounded-full border text-sm font-bold ${STATUS_BADGE[o.status]}`}>
                    {STATUS_ICON[o.status]} {ORDER_STATUS_LABEL[o.status]}
                  </span>
                  <span className={`px-3 py-1 rounded-full text-sm font-bold
                    ${isPaid ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
                    {isPaid ? '💳' : '⚠️'} {PAYMENT_STATUS_LABEL[o.payment_status]}
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  {/* Buyer + delivery */}
                  <div className="space-y-3 text-[15px] text-gray-700">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-gray-400 mb-1">Покупець</p>
                      <p className="font-bold text-gray-800">{o.buyer_name}</p>
                      <p>📞 <a href={`tel:${o.buyer_phone.replace(/[^\d+]/g, '')}`} className="text-forest font-semibold hover:underline">{o.buyer_phone}</a></p>
                      <p className="break-all">✉️ <a href={`mailto:${o.buyer_email}`} className="text-forest hover:underline">{o.buyer_email}</a></p>
                    </div>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-gray-400 mb-1">Доставка</p>
                      <p className="font-semibold">{DELIVERY_LABEL[o.delivery_method] ?? o.delivery_method}</p>
                      <p>{o.city}{o.branch && <>, {branchLabel}: {o.branch}</>}</p>
                      {o.address && <p>{o.address}</p>}
                    </div>
                    {o.comment && (
                      <div className="bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
                        <p className="text-xs font-bold uppercase tracking-wide text-amber-700 mb-0.5">Коментар покупця</p>
                        <p className="whitespace-pre-line">{o.comment}</p>
                      </div>
                    )}
                  </div>

                  {/* Items */}
                  <div className="bg-cream rounded-xl p-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-gray-400 mb-2">Товари</p>
                    <ul className="space-y-1.5 text-[15px]">
                      {o.items.map(it => (
                        <li key={it.id} className="flex justify-between gap-3">
                          <span className="text-gray-700">
                            {it.title} <span className="text-gray-400 whitespace-nowrap">× {it.quantity} ({it.unit})</span>
                          </span>
                          <span className="font-semibold text-gray-800 whitespace-nowrap">{formatUAH(it.price * it.quantity)}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="flex justify-between mt-3 pt-3 border-t border-gray-200 text-base font-black text-forest">
                      <span>Разом</span>
                      <span>{formatUAH(o.total)}</span>
                    </div>
                  </div>
                </div>

                {/* ── Actions ── */}
                <div className="mt-5 pt-4 border-t border-gray-100 space-y-4">

                  {/* Ship panel (asks for ТТН) */}
                  {shipId === o.id ? (
                    <div className="bg-card-blue/40 border-2 border-sky-200 rounded-xl p-4">
                      <label htmlFor={`ttn-ship-${o.id}`} className="block text-sm font-bold text-navy mb-1.5">
                        Номер ТТН (накладної)
                      </label>
                      <input id={`ttn-ship-${o.id}`} type="text" value={ttn} autoFocus inputMode="numeric"
                        onChange={e => setTtnDrafts(d => ({ ...d, [o.id]: e.target.value }))}
                        placeholder="Наприклад: 20450012345678"
                        className="w-full px-4 py-2.5 border-2 border-gray-200 rounded-xl text-base bg-white focus:outline-none focus:border-forest transition-colors" />
                      <p className="text-sm text-navy/80 mt-2">
                        ✉️ Покупець отримає лист, що замовлення відправлено{ttn.trim() ? ', з цим номером ТТН' : ''}.
                        {!ttn.trim() && ' Краще вказати ТТН — тоді покупець зможе відстежити посилку.'}
                      </p>
                      <div className="flex flex-wrap gap-2 mt-3">
                        <button onClick={() => confirmShip(o)} disabled={busy}
                          className="px-5 py-3 rounded-xl bg-forest text-white text-sm font-bold hover:bg-forest-dark transition-colors disabled:opacity-40 flex items-center gap-2">
                          {busy && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                          🚚 Підтвердити відправку
                        </button>
                        <button onClick={() => setShipId(null)} disabled={busy}
                          className="px-5 py-3 rounded-xl bg-gray-100 text-gray-600 text-sm font-bold hover:bg-gray-200 transition-colors disabled:opacity-40">
                          Назад
                        </button>
                      </div>
                    </div>
                  ) : cancelId === o.id ? (
                    <div className="bg-red-50 border-2 border-red-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
                      <span className="text-base font-bold text-red-700">Ви впевнені? Скасувати замовлення №{o.number}?</span>
                      <button onClick={() => cancelOrder(o)} disabled={busy}
                        className="px-5 py-2.5 rounded-xl bg-red-500 text-white text-sm font-bold hover:bg-red-600 transition-colors disabled:opacity-40">
                        Так, скасувати
                      </button>
                      <button onClick={() => setCancelId(null)} disabled={busy}
                        className="px-5 py-2.5 rounded-xl bg-white text-gray-600 text-sm font-bold border-2 border-gray-200 hover:bg-gray-50 transition-colors disabled:opacity-40">
                        Ні
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {o.status === 'pending' && (
                        <button onClick={() => { setCancelId(null); setShipId(o.id) }} disabled={busy}
                          className="px-5 py-3 rounded-xl bg-[#6E9150] text-white text-sm font-bold hover:bg-[#5e7d42] transition-colors disabled:opacity-40">
                          🚚 Відправлено
                        </button>
                      )}
                      {o.status === 'shipping' && (
                        <button onClick={() => markDone(o)} disabled={busy}
                          className="px-5 py-3 rounded-xl bg-[#6E9150] text-white text-sm font-bold hover:bg-[#5e7d42] transition-colors disabled:opacity-40 flex items-center gap-2">
                          {busy && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                          ✅ Доставлено
                        </button>
                      )}
                      {(o.status === 'pending' || o.status === 'shipping') && (
                        <button onClick={() => { setShipId(null); setCancelId(o.id) }} disabled={busy}
                          className="px-5 py-3 rounded-xl border-2 border-red-200 text-red-500 text-sm font-bold hover:bg-red-50 transition-colors disabled:opacity-40">
                          ✕ Скасувати
                        </button>
                      )}
                      <label className="flex items-center gap-2 ml-auto text-sm text-gray-500">
                        Змінити статус:
                        <select value={o.status} disabled={busy}
                          onChange={e => setStatusManually(o, e.target.value as OrderStatus)}
                          className="px-3 py-2 border-2 border-gray-200 rounded-xl text-sm bg-white focus:outline-none focus:border-forest transition-colors">
                          {ORDER_STATUSES.map(s => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
                        </select>
                      </label>
                    </div>
                  )}

                  {/* ТТН (outside the ship flow) */}
                  {shipId !== o.id && o.status !== 'pending' && o.status !== 'cancelled' && (
                    <div>
                      <label htmlFor={`ttn-${o.id}`} className="block text-sm font-semibold text-gray-600 mb-1.5">Номер ТТН</label>
                      <div className="flex gap-2">
                        <input id={`ttn-${o.id}`} type="text" value={ttn} inputMode="numeric"
                          onChange={e => setTtnDrafts(d => ({ ...d, [o.id]: e.target.value }))}
                          placeholder="Ще не вказано"
                          className="flex-1 min-w-0 px-4 py-2.5 border-2 border-gray-200 rounded-xl text-base bg-white focus:outline-none focus:border-forest transition-colors" />
                        {ttn.trim() !== o.ttn && (
                          <button onClick={() => saveTtn(o)} disabled={busy}
                            className="px-4 rounded-xl bg-forest text-white text-sm font-bold hover:bg-forest-dark transition-colors disabled:opacity-40 shrink-0">
                            Зберегти ТТН
                          </button>
                        )}
                      </div>
                      <p className="text-sm text-gray-400 mt-1">Зміна ТТН тут не надсилає покупцю новий лист.</p>
                    </div>
                  )}

                  {/* Admin note */}
                  <div>
                    <label htmlFor={`note-${o.id}`} className="block text-sm font-semibold text-gray-600 mb-1.5">
                      Нотатка для себе <span className="font-normal text-gray-400">(покупець її не бачить)</span>
                    </label>
                    <textarea id={`note-${o.id}`} value={note} rows={2}
                      onChange={e => setNoteDrafts(d => ({ ...d, [o.id]: e.target.value }))}
                      onBlur={() => saveNote(o)}
                      placeholder="Наприклад: подзвонити перед відправкою"
                      className="w-full px-4 py-2.5 border-2 border-gray-200 rounded-xl text-base bg-white resize-y focus:outline-none focus:border-forest transition-colors" />
                    {note.trim() !== o.admin_note.trim() && (
                      <button onMouseDown={e => e.preventDefault()} onClick={() => saveNote(o)} disabled={busy}
                        className="mt-2 px-4 py-2 rounded-xl bg-forest text-white text-sm font-bold hover:bg-forest-dark transition-colors disabled:opacity-40">
                        Зберегти нотатку
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}
