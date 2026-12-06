/* /cart — cart + checkout on one page: items, contacts, delivery, then «Оплатити»
 * (WayForPay). Guests can order. Buyer details are remembered in localStorage so
 * the next order is one click. The cart is cleared only after payment succeeds. */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Lock, Trash2 } from 'lucide-react'
import { toast } from 'react-hot-toast'
import Seo from '../components/Seo'
import QtyStepper from '../components/shop/QtyStepper'
import { CART_PATH } from '../components/shop/ShopCartButton'
import { useAuth } from '../contexts/AuthContext'
import { useCart } from '../contexts/CartContext'
import { apiErrorMessage, checkout, getProductsByIds, submitPaymentForm } from '../lib/shop'
import { DELIVERY_LABEL, DELIVERY_METHODS, formatUAH, type DeliveryMethod } from '../lib/shopTypes'

const BUYER_KEY = 'vyroste.buyer.v1'

interface BuyerForm {
  buyer_name: string
  buyer_phone: string
  buyer_email: string
  delivery_method: DeliveryMethod
  city: string
  branch: string
  address: string
  comment: string
}

const EMPTY: BuyerForm = {
  buyer_name: '', buyer_phone: '', buyer_email: '', delivery_method: 'nova_poshta',
  city: '', branch: '', address: '', comment: '',
}

function loadBuyer(): BuyerForm {
  try {
    const saved = JSON.parse(localStorage.getItem(BUYER_KEY) ?? 'null') as Partial<BuyerForm> | null
    return { ...EMPTY, ...(saved ?? {}), comment: '' }
  } catch {
    return EMPTY
  }
}

const BRANCH_LABEL: Record<DeliveryMethod, { label: string; placeholder: string }> = {
  nova_poshta: { label: 'Номер відділення або поштомату', placeholder: 'Наприклад: Відділення №12' },
  ukrposhta:   { label: 'Поштовий індекс',               placeholder: 'Наприклад: 01001' },
}

function validate(f: BuyerForm): Partial<Record<keyof BuyerForm, string>> {
  const e: Partial<Record<keyof BuyerForm, string>> = {}
  if (f.buyer_name.trim().length < 2) e.buyer_name = 'Вкажіть ім’я та прізвище'
  if (f.buyer_phone.replace(/\D/g, '').length < 10) e.buyer_phone = 'Вкажіть номер телефону, наприклад 067 123 45 67'
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.buyer_email.trim())) e.buyer_email = 'Вкажіть правильний email'
  if (f.city.trim().length < 2) e.city = 'Вкажіть місто або село'
  if (f.address.trim().length < 3) e.address = 'Вкажіть адресу доставки'
  return e
}

export default function CartPage() {
  const cart = useCart()
  const { user } = useAuth()
  const [form, setForm] = useState<BuyerForm>(loadBuyer)
  const [errors, setErrors] = useState<Partial<Record<keyof BuyerForm, string>>>({})
  const [soldOut, setSoldOut] = useState<Set<string>>(new Set())
  const [paying, setPaying] = useState(false)

  // Prefill email for logged-in users (auth may resolve after first render).
  const [prefilledFor, setPrefilledFor] = useState<string | null>(null)
  if (user?.email && prefilledFor !== user.email) {
    setPrefilledFor(user.email)
    if (!form.buyer_email) setForm(f => ({ ...f, buyer_email: user.email ?? '' }))
  }

  // Revalidate cart against the server: fresh prices, drop unpublished, flag sold-out.
  const idsKey = cart.lines.map(l => l.product_id).sort().join(',')
  useEffect(() => {
    if (!idsKey) return
    let cancelled = false
    getProductsByIds(idsKey.split(','))
      .then(fresh => {
        if (cancelled) return
        cart.sync(fresh)
        setSoldOut(new Set(fresh.filter(p => !p.in_stock).map(p => p.id)))
      })
      .catch(() => {})
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey])

  function set<K extends keyof BuyerForm>(key: K, value: BuyerForm[K]) {
    setForm(f => ({ ...f, [key]: value }))
    if (errors[key]) setErrors(e => ({ ...e, [key]: undefined }))
  }

  async function pay(e: React.FormEvent) {
    e.preventDefault()
    const errs = validate(form)
    setErrors(errs)
    if (Object.keys(errs).length) {
      toast.error('Перевірте, будь ласка, виділені поля')
      document.getElementById(`f-${Object.keys(errs)[0]}`)?.focus()
      return
    }
    if (cart.lines.some(l => soldOut.has(l.product_id))) {
      toast.error('Приберіть з кошика товари, яких немає в наявності')
      return
    }
    setPaying(true)
    try {
      localStorage.setItem(BUYER_KEY, JSON.stringify({ ...form, comment: '' }))
      const res = await checkout({
        ...form,
        items: cart.lines.map(l => ({ product_id: l.product_id, quantity: l.quantity })),
      })
      submitPaymentForm(res)   // leaves the page
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Не вдалося оформити замовлення. Спробуйте ще раз.'))
      setPaying(false)
    }
  }

  if (cart.lines.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-6 py-24 text-center">
        <Seo title="Кошик" path={CART_PATH} />
        <div className="text-7xl" aria-hidden="true">🧺</div>
        <h1 className="mt-4 text-3xl font-black text-gray-900">Кошик порожній</h1>
        <p className="mt-2 text-base text-gray-600">Загляньте в магазин — там багато смачного.</p>
        <Link to="/shop" className="mt-6 inline-flex h-14 items-center px-8 rounded-2xl bg-forest text-lg text-white font-bold hover:bg-forest-dark">
          До магазину
        </Link>
      </div>
    )
  }

  const field = (key: keyof BuyerForm) =>
    `w-full h-14 rounded-xl border-2 px-4 text-base outline-none transition-colors ${
      errors[key] ? 'border-red-400 bg-red-50' : 'border-gray-200 focus:border-forest'
    }`

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-6 py-8">
      <Seo title="Кошик" path={CART_PATH} />
      <nav className="text-sm text-gray-500 mb-2" aria-label="Навігація">
        <Link to="/shop" className="hover:text-forest">Магазин</Link>
        <span className="mx-2">›</span>
        <span className="text-gray-700">Кошик</span>
      </nav>
      <h1 className="text-3xl md:text-4xl font-black text-forest">Кошик</h1>

      <form onSubmit={pay} noValidate className="mt-6 grid lg:grid-cols-[1fr_360px] gap-8 items-start">
        <div className="space-y-6">
          {/* 1. Items */}
          <Step n={1} title="Ваше замовлення">
            <ul className="divide-y divide-gray-100">
              {cart.lines.map(l => {
                const out = soldOut.has(l.product_id)
                return (
                  <li key={l.product_id} className="py-4 flex flex-wrap sm:flex-nowrap items-center gap-4">
                    <Link to={`/shop/${l.product_id}`} className="shrink-0 w-20 h-20 rounded-xl overflow-hidden bg-[#F1E7D2] flex items-center justify-center text-3xl">
                      {l.photo ? <img src={l.photo} alt="" className="w-full h-full object-cover" /> : '🫙'}
                    </Link>
                    <div className="flex-1 min-w-[10rem]">
                      <Link to={`/shop/${l.product_id}`} className="text-[17px] font-bold text-gray-900 hover:text-forest">{l.title}</Link>
                      <p className="text-sm text-gray-500">{formatUAH(l.price)} / {l.unit}</p>
                      {out && <p className="mt-1 text-sm font-bold text-red-600">Немає в наявності — приберіть з кошика</p>}
                    </div>
                    <QtyStepper value={l.quantity} onChange={n => cart.setQuantity(l.product_id, n)} />
                    <p className="w-24 text-right text-lg font-black text-gray-900">{formatUAH(l.price * l.quantity)}</p>
                    <button type="button" onClick={() => cart.remove(l.product_id)} aria-label={`Прибрати «${l.title}»`}
                      className="p-2.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50">
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </Step>

          {/* 2. Contacts */}
          <Step n={2} title="Контактні дані">
            {!user && (
              <p className="mb-4 text-sm text-gray-500">
                Можна без реєстрації. <Link to="/login" state={{ from: CART_PATH }} className="text-forest font-semibold underline">Увійти</Link>, щоб бачити замовлення в кабінеті.
              </p>
            )}
            <div className="grid sm:grid-cols-2 gap-4">
              <Field id="buyer_name" label="Ім’я та прізвище" error={errors.buyer_name} className="sm:col-span-2">
                <input id="f-buyer_name" autoComplete="name" value={form.buyer_name}
                  onChange={e => set('buyer_name', e.target.value)} className={field('buyer_name')} placeholder="Олена Петренко" />
              </Field>
              <Field id="buyer_phone" label="Телефон" error={errors.buyer_phone}>
                <input id="f-buyer_phone" type="tel" autoComplete="tel" inputMode="tel" value={form.buyer_phone}
                  onChange={e => set('buyer_phone', e.target.value)} className={field('buyer_phone')} placeholder="+380 67 123 45 67" />
              </Field>
              <Field id="buyer_email" label="Email (надішлемо підтвердження)" error={errors.buyer_email}>
                <input id="f-buyer_email" type="email" autoComplete="email" value={form.buyer_email}
                  onChange={e => set('buyer_email', e.target.value)} className={field('buyer_email')} placeholder="olena@gmail.com" />
              </Field>
            </div>
          </Step>

          {/* 3. Delivery */}
          <Step n={3} title="Доставка">
            <div className="grid sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Спосіб доставки">
              {DELIVERY_METHODS.map(m => (
                <label key={m}
                  className={`flex items-center gap-3 rounded-xl border-2 p-4 cursor-pointer transition-colors ${
                    form.delivery_method === m ? 'border-forest bg-card-green/30' : 'border-gray-200 hover:border-gray-300'
                  }`}>
                  <input type="radio" name="delivery" value={m} checked={form.delivery_method === m}
                    onChange={() => set('delivery_method', m)} className="w-5 h-5 accent-forest" />
                  <span className="text-lg font-bold text-gray-900">{DELIVERY_LABEL[m]}</span>
                </label>
              ))}
            </div>
            <div className="mt-4 grid sm:grid-cols-2 gap-4">
              <Field id="city" label="Місто або село" error={errors.city}>
                <input id="f-city" autoComplete="address-level2" value={form.city}
                  onChange={e => set('city', e.target.value)} className={field('city')} placeholder="Київ" />
              </Field>
              <Field id="branch" label={BRANCH_LABEL[form.delivery_method].label} hint="необов’язково">
                <input id="f-branch" value={form.branch} onChange={e => set('branch', e.target.value)}
                  className={field('branch')} placeholder={BRANCH_LABEL[form.delivery_method].placeholder} />
              </Field>
              <Field id="address" label="Адреса доставки (вулиця, будинок, квартира)" error={errors.address} className="sm:col-span-2">
                <input id="f-address" autoComplete="street-address" value={form.address}
                  onChange={e => set('address', e.target.value)} className={field('address')} placeholder="вул. Садова, 5, кв. 12" />
              </Field>
              <Field id="comment" label="Коментар до замовлення" hint="необов’язково" className="sm:col-span-2">
                <textarea id="f-comment" rows={3} value={form.comment} onChange={e => set('comment', e.target.value)}
                  className="w-full rounded-xl border-2 border-gray-200 px-4 py-3 text-base outline-none focus:border-forest"
                  placeholder="Наприклад: зателефонуйте перед відправкою" />
              </Field>
            </div>
            <p className="mt-3 text-sm text-gray-500">Вартість доставки — за тарифами перевізника, сплачується при отриманні.</p>
          </Step>
        </div>

        {/* Summary */}
        <aside className="lg:sticky lg:top-28 rounded-2xl bg-white border-2 border-[#E6DCC6] p-6">
          <h2 className="text-xl font-black text-gray-900">Разом</h2>
          <dl className="mt-4 space-y-2 text-base">
            <div className="flex justify-between text-gray-600">
              <dt>Товари ({cart.count} шт.)</dt><dd>{formatUAH(cart.total)}</dd>
            </div>
            <div className="flex justify-between text-gray-600">
              <dt>Доставка</dt><dd className="text-right">за тарифом<br />перевізника</dd>
            </div>
            <div className="flex justify-between pt-3 border-t border-gray-100 text-2xl font-black text-gray-900">
              <dt>До сплати</dt><dd className="text-forest">{formatUAH(cart.total)}</dd>
            </div>
          </dl>
          <button type="submit" disabled={paying}
            className="mt-6 w-full h-16 flex items-center justify-center gap-2 rounded-2xl bg-forest text-xl font-black text-white hover:bg-forest-dark disabled:opacity-60 transition-colors">
            <Lock className="w-5 h-5" /> {paying ? 'Переходимо до оплати…' : 'Оплатити карткою'}
          </button>
          <p className="mt-3 text-center text-sm text-gray-500">Безпечна оплата через WayForPay</p>
          <Link to="/shop" className="mt-4 block text-center text-base font-semibold text-forest underline">
            ← Продовжити покупки
          </Link>
        </aside>
      </form>
    </div>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white border border-gray-200 p-5 md:p-6">
      <h2 className="flex items-center gap-3 text-xl font-black text-gray-900 mb-4">
        <span className="w-9 h-9 rounded-full bg-forest text-white text-base flex items-center justify-center">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  )
}

function Field({ id, label, hint, error, className = '', children }: {
  id: string; label: string; hint?: string; error?: string; className?: string; children: React.ReactNode
}) {
  return (
    <div className={className}>
      <label htmlFor={`f-${id}`} className="block mb-1.5 text-base font-semibold text-gray-800">
        {label} {hint && <span className="font-normal text-gray-400">({hint})</span>}
      </label>
      {children}
      {error && <p className="mt-1 text-sm font-semibold text-red-600">{error}</p>}
    </div>
  )
}
