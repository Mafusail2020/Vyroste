/** Public shop API (catalog, checkout, buyer orders). Types live in shopTypes.ts. */
import api from './api'
import type { DeliveryMethod, OrderStatus, PaymentStatus, ShopCategory, ShopIntro, ShopOrder, ShopProduct, ShopTile } from './shopTypes'

export const SHOP_SORTS = {
  new: 'Новинки',
  cheap: 'Від дешевих',
  expensive: 'Від дорогих',
  popular: 'Популярні',
} as const
export type ShopSort = keyof typeof SHOP_SORTS

export interface ProductQuery {
  q?: string
  category?: string
  price_min?: number
  price_max?: number
  tags?: string[]
  /** «Фасування» — product matches ANY of these units. */
  units?: string[]
  /** «Вид» — product matches ANY of these properties (category pages). */
  props?: string[]
  /** «Смак» — product matches ANY of these tastes at level ≥ 3. */
  tastes?: string[]
  in_stock?: boolean
  sort?: ShopSort
  page?: number
  per_page?: number
}

/** Live facet counts: tiles the shopper would get by picking each option,
 *  given their other filters. Keys: category id / tag / unit. */
export interface LiveFacets {
  categories: Record<string, number>
  tags: Record<string, number>
  units: Record<string, number>
  /** The selected category's properties / tastes (empty without a category). */
  properties?: Record<string, number>
  tastes?: Record<string, number>
}

export interface ProductPage {
  items: ShopTile[]
  total: number
  page: number
  per_page: number
  facets?: LiveFacets
}

export interface SuggestResult {
  items: ShopTile[]
  total: number
}

export interface ShopFacets {
  tags: { tag: string; count: number }[]
  price_min: number
  price_max: number
}

export interface ProductVariant {
  id: string
  variant_label: string
  price: number
  in_stock: boolean
}

export interface ProductDetail extends ShopProduct {
  category: ShopCategory | null
  /** Sibling variants incl. this one (empty when not in a group). */
  variants: ProductVariant[]
  /** e.g. «Об'єм». */
  variant_attribute: string
  related: ShopTile[]
}

export interface CheckoutInput {
  items: { product_id: string; quantity: number }[]
  buyer_name: string
  buyer_phone: string
  buyer_email: string
  delivery_method: DeliveryMethod
  city: string
  branch: string
  comment: string
}

export interface CheckoutResult {
  form_url: string
  /** Ordered [name, value] pairs — keys may repeat (productName[]). */
  fields: [string, string][]
  order_id: string
  number: number
}

export interface OrderStatusInfo {
  number: number
  payment_status: PaymentStatus
  status: OrderStatus
  total: number
}

// The shop header and the page both need categories: share one request per minute.
const CATEGORIES_TTL_MS = 60_000
let categoriesCache: { at: number; promise: Promise<ShopCategory[]> } | null = null

export function getCategories(): Promise<ShopCategory[]> {
  if (categoriesCache && Date.now() - categoriesCache.at < CATEGORIES_TTL_MS) return categoriesCache.promise
  const promise = api.get<ShopCategory[]>('/api/shop/categories').then(r => r.data)
  categoriesCache = { at: Date.now(), promise }
  promise.catch(() => { categoriesCache = null })
  return promise
}

export async function getIntro(): Promise<ShopIntro> {
  return (await api.get<ShopIntro>('/api/shop/intro')).data
}

export async function getFacets(): Promise<ShopFacets> {
  return (await api.get<ShopFacets>('/api/shop/facets')).data
}

export async function getProducts(query: ProductQuery): Promise<ProductPage> {
  const params: Record<string, string | number | boolean> = {}
  if (query.q) params.q = query.q
  if (query.category) params.category = query.category
  if (query.price_min != null) params.price_min = query.price_min
  if (query.price_max != null) params.price_max = query.price_max
  if (query.tags?.length) params.tags = query.tags.join(',')
  if (query.units?.length) params.units = query.units.join(',')
  if (query.props?.length) params.props = query.props.join(',')
  if (query.tastes?.length) params.taste = query.tastes.join(',')
  if (query.in_stock) params.in_stock = true
  if (query.sort) params.sort = query.sort
  if (query.page) params.page = query.page
  if (query.per_page) params.per_page = query.per_page
  return (await api.get<ProductPage>('/api/shop/products', { params })).data
}

/** Live search suggestions (title/description/tags), best matches first. */
export async function suggest(q: string, signal?: AbortSignal): Promise<SuggestResult> {
  return (await api.get<SuggestResult>('/api/shop/suggest', { params: { q, limit: 8 }, signal })).data
}

export async function getProductsByIds(ids: string[]): Promise<ShopProduct[]> {
  if (!ids.length) return []
  const { data } = await api.get<ProductPage>('/api/shop/products', {
    params: { ids: ids.join(','), per_page: 60 },
  })
  return data.items
}

export async function getProduct(id: string): Promise<ProductDetail> {
  return (await api.get<ProductDetail>(`/api/shop/products/${encodeURIComponent(id)}`)).data
}

export async function subscribeBackInStock(id: string, email: string): Promise<void> {
  await api.post(`/api/shop/products/${encodeURIComponent(id)}/notify`, { email })
}

export async function checkout(input: CheckoutInput): Promise<CheckoutResult> {
  return (await api.post<CheckoutResult>('/api/shop/checkout', input)).data
}

export async function getMyOrders(): Promise<ShopOrder[]> {
  return (await api.get<ShopOrder[]>('/api/shop/orders/me')).data
}

export async function getOrderStatus(id: string): Promise<OrderStatusInfo> {
  return (await api.get<OrderStatusInfo>(`/api/shop/orders/${encodeURIComponent(id)}/status`)).data
}

/** Redirects the browser to WayForPay by POSTing a hidden form. */
export function submitPaymentForm(res: CheckoutResult): void {
  const form = document.createElement('form')
  form.method = 'POST'
  form.action = res.form_url
  form.acceptCharset = 'utf-8'
  for (const [name, value] of res.fields) {
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = name
    input.value = value
    form.appendChild(input)
  }
  document.body.appendChild(form)
  form.submit()
}

/** Human-readable API error (FastAPI `detail` string or 422 list). */
export function apiErrorMessage(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail[0]?.msg) {
    return String(detail[0].msg).replace(/^Value error, /, '')
  }
  return fallback
}

/** «Вітрина» row: a named section of curated product tiles. */
export interface ShowcaseSection {
  id: string
  title: string
  items: ShopTile[]
}

export async function getShowcase(): Promise<ShowcaseSection[]> {
  try {
    return (await api.get<ShowcaseSection[]>('/api/shop/showcase')).data
  } catch {
    return []
  }
}
