/**
 * Admin shop API — typed wrappers over /api/shop/admin/* (backend/app/shop_admin.py).
 * Every call requires an admin bearer token (attached by the axios instance).
 */
import api from './api'
import type { OrderStatus, ShopCategory, ShopIntro, ShopOrder, ShopProduct, ShopUnit, Taste } from './shopTypes'

export interface VariantGroup {
  id: string
  attribute: string
  products: { id: string; title: string; variant_label: string }[]
}

const BASE = '/api/shop/admin'

/** Drop empty / undefined params so the query string stays clean (axios URL-encodes the rest). */
function cleanParams(params: Record<string, string | boolean | undefined>) {
  const out: Record<string, string | boolean> = {}
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === '') continue
    out[k] = v
  }
  return out
}

/* ── Categories (public endpoint, owned by the public shop) ─────────────── */

/** GET /api/shop/categories — falls back to [] if unavailable. */
export async function fetchShopCategories(): Promise<ShopCategory[]> {
  try {
    const r = await api.get<ShopCategory[]>('/api/shop/categories')
    return Array.isArray(r.data) ? r.data : []
  } catch {
    return []
  }
}

/* ── Products ───────────────────────────────────────────────────────────── */

export interface ProductInput {
  title: string
  description: string
  price: number
  unit: ShopUnit
  category_id: string | null
  photos: string[]
  tags: string[]
  in_stock: boolean
  is_published: boolean
  taste: Taste
  variant_group: string | null
  variant_label: string
}

export type ProductPatch = Partial<ProductInput>

export interface ProductListParams {
  q?: string
  /** Category id, or `'none'` for products without a category. */
  category_id?: string
}

export async function listProducts(params: ProductListParams = {}): Promise<ShopProduct[]> {
  const r = await api.get<ShopProduct[]>(`${BASE}/products`, { params: cleanParams({ ...params }) })
  return r.data
}

export async function createProduct(body: ProductInput): Promise<ShopProduct> {
  const r = await api.post<ShopProduct>(`${BASE}/products`, body)
  return r.data
}

export async function updateProduct(id: string, patch: ProductPatch): Promise<ShopProduct> {
  const r = await api.patch<ShopProduct>(`${BASE}/products/${encodeURIComponent(id)}`, patch)
  return r.data
}

export async function deleteProduct(id: string): Promise<void> {
  await api.delete(`${BASE}/products/${encodeURIComponent(id)}`)
}

/** Upload one photo → public URL (Supabase Storage `shop-images/<folder>/`). */
export async function uploadProductPhoto(file: File, folder: 'products' | 'banners' = 'products'): Promise<string> {
  const fd = new FormData()
  fd.append('file', file)
  const r = await api.post<{ url: string }>(`${BASE}/upload`, fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
    params: { folder },
  })
  return r.data.url
}

/* ── Categories + start-view intro (banner, text) ── */

export interface AdminCategory extends ShopCategory {
  banner_image: string | null
  description: string
  /** All products in it, published or not. */
  product_count: number
}

export interface CategoryMetaPatch {
  name?: string
  title?: string
  description?: string
  banner_image?: string | null
}

/** `intro` is null until migration 024 is applied. */
export async function getAdminCategories(): Promise<{ categories: AdminCategory[]; intro: ShopIntro | null }> {
  return (await api.get<{ categories: AdminCategory[]; intro: ShopIntro | null }>(`${BASE}/categories`)).data
}

export async function updateCategory(id: string, patch: CategoryMetaPatch): Promise<AdminCategory> {
  return (await api.patch<AdminCategory>(`${BASE}/categories/${encodeURIComponent(id)}`, patch)).data
}

export async function updateIntro(patch: CategoryMetaPatch): Promise<ShopIntro> {
  return (await api.put<ShopIntro>(`${BASE}/intro`, patch)).data
}

/* ── Orders ─────────────────────────────────────────────────────────────── */

export async function listVariantGroups(): Promise<VariantGroup[]> {
  try {
    return (await api.get<VariantGroup[]>('/api/shop/admin/variant-groups')).data
  } catch {
    return []   // before migration 022
  }
}

export async function createVariantGroup(attribute: string): Promise<{ id: string; attribute: string }> {
  return (await api.post('/api/shop/admin/variant-groups', { attribute })).data
}

export async function renameVariantGroup(id: string, attribute: string): Promise<void> {
  await api.patch(`/api/shop/admin/variant-groups/${encodeURIComponent(id)}`, { attribute })
}

/** «Створити варіант»: hidden copy of the product in the same group (group created if needed). */
export async function createVariantCopy(productId: string, attribute = 'Варіант'): Promise<ShopProduct> {
  return (await api.post<ShopProduct>(`/api/shop/admin/products/${encodeURIComponent(productId)}/variant`, { attribute })).data
}

/* ── Showcase («Вітрина») ── */

export interface ShowcaseItem {
  id: string
  title: string
  variant_label: string
  photos: string[]
  price: number
  is_published: boolean
  in_stock: boolean
}

export interface AdminShowcaseSection {
  id: string
  title: string
  sort_order: number
  is_visible: boolean
  items: ShowcaseItem[]
}

export async function listShowcase(): Promise<AdminShowcaseSection[]> {
  return (await api.get<AdminShowcaseSection[]>('/api/shop/admin/showcase')).data
}

export async function createShowcaseSection(title: string): Promise<AdminShowcaseSection> {
  return (await api.post<AdminShowcaseSection>('/api/shop/admin/showcase', { title })).data
}

export async function updateShowcaseSection(id: string, patch: { title?: string; is_visible?: boolean }): Promise<void> {
  await api.patch(`/api/shop/admin/showcase/${encodeURIComponent(id)}`, patch)
}

export async function deleteShowcaseSection(id: string): Promise<void> {
  await api.delete(`/api/shop/admin/showcase/${encodeURIComponent(id)}`)
}

export async function reorderShowcaseSections(ids: string[]): Promise<void> {
  await api.put('/api/shop/admin/showcase/order', { ids })
}

export async function setShowcaseItems(id: string, productIds: string[]): Promise<void> {
  await api.put(`/api/shop/admin/showcase/${encodeURIComponent(id)}/items`, { ids: productIds })
}

export interface OrderListParams {
  status?: OrderStatus
  include_done?: boolean
  include_unpaid?: boolean
  /** Order number, buyer name, phone or email. */
  q?: string
}

export type OrderCounts = Record<OrderStatus, number>

export interface OrderPatch {
  status?: OrderStatus
  ttn?: string
  admin_note?: string
}

export async function listOrders(params: OrderListParams = {}): Promise<ShopOrder[]> {
  const r = await api.get<ShopOrder[]>(`${BASE}/orders`, { params: cleanParams({ ...params }) })
  return r.data
}

export async function fetchOrderCounts(): Promise<OrderCounts> {
  const r = await api.get<OrderCounts>(`${BASE}/orders/counts`)
  return r.data
}

export async function updateOrder(id: string, patch: OrderPatch): Promise<ShopOrder> {
  const r = await api.patch<ShopOrder>(`${BASE}/orders/${encodeURIComponent(id)}`, patch)
  return r.data
}

/** Pull a readable message out of an axios error (FastAPI `detail`). */
export function apiErrorMessage(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  if (typeof detail === 'string' && detail) return detail
  if (Array.isArray(detail) && detail.length > 0) {
    const msg = (detail[0] as { msg?: unknown })?.msg
    if (typeof msg === 'string') return msg.replace(/^Value error, /, '')
  }
  return fallback
}
