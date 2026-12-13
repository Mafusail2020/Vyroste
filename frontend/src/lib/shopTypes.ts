/**
 * Shop contract — shared by the public shop (lib/shop.ts, pages/Shop*) and the
 * admin shop (lib/shopAdmin.ts, components/admin/AdminShop*). Mirrors
 * backend/migrations/020_shop.sql + backend/app/shop_common.py.
 * Change only together with the backend.
 */

export const SHOP_UNITS = ['шт', 'кг', 'л', 'банка 0.5 л', 'банка 1 л', 'упаковка'] as const
export type ShopUnit = (typeof SHOP_UNITS)[number]

/** Suggested tags (free text is still allowed). */
export const SHOP_TAG_SUGGESTIONS = ['домашнє', 'без цукру', 'органічне', 'гостре', 'новинка', 'сезонне'] as const

/** Optional taste profile (migration 021): each 1..5, missing = not set. */
export const TASTES = [
  { key: 'sweet',  label: 'Солодкість', emoji: '🍬' },
  { key: 'salty',  label: 'Солоність',  emoji: '🧂' },
  { key: 'sour',   label: 'Кислість',   emoji: '🍋' },
  { key: 'spicy',  label: 'Гострість',  emoji: '🌶️' },
  { key: 'bitter', label: 'Гіркість',   emoji: '☕' },
] as const
export type TasteKey = (typeof TASTES)[number]['key']
export type Taste = Partial<Record<TasteKey, number>>

export const ORDER_STATUSES = ['pending', 'shipping', 'done', 'cancelled'] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'Очікує відправки',
  shipping: 'Доставляється',
  done: 'Виконано',
  cancelled: 'Скасовано',
}

export type PaymentStatus = 'unpaid' | 'paid'
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  unpaid: 'Не оплачено',
  paid: 'Оплачено',
}

export const DELIVERY_METHODS = ['nova_poshta', 'ukrposhta'] as const
export type DeliveryMethod = (typeof DELIVERY_METHODS)[number]
export const DELIVERY_LABEL: Record<DeliveryMethod, string> = {
  nova_poshta: 'Нова Пошта',
  ukrposhta: 'Укрпошта',
}

export interface ShopCategory {
  id: string
  slug: string
  name: string
  emoji: string
  sort_order: number
  /** Published products in category — present on GET /api/shop/categories. */
  product_count?: number
  /** Text above the grid (migration 024; absent before it). */
  description?: string
}

/** Title + text of the «Усі товари» start view. */
export interface ShopIntro {
  title: string
  description: string
}

export interface ShopProduct {
  id: string
  category_id: string | null
  title: string
  description: string
  price: number
  unit: ShopUnit
  photos: string[]
  tags: string[]
  /** «Вид» properties for the category filter, e.g. «Чорниця» (migration 025; absent before it). */
  properties?: string[]
  in_stock: boolean
  is_published: boolean
  /** Empty object when the admin set no taste. */
  taste: Taste
  /** Variant group (migration 022) — products in one group show as one catalog tile. */
  variant_group: string | null
  /** e.g. «1 л»; empty when not a variant. */
  variant_label: string
  views: number
  created_at: string
  updated_at: string
}

/** Catalog tile: a product, or the representative of a variant group. */
export interface ShopTile extends ShopProduct {
  price_min: number
  price_max: number
  variant_count: number
}

/** «Мед липовий (1 л)» — title with the variant, for cart/order lines and headings. */
export function displayTitle(p: Pick<ShopProduct, 'title'> & { variant_label?: string }): string {
  return p.variant_label ? `${p.title} (${p.variant_label})` : p.title
}

export interface ShopOrderItem {
  id: string
  order_id: string
  product_id: string | null
  /** Snapshot at purchase time. */
  title: string
  unit: string
  price: number
  quantity: number
}

export interface ShopOrder {
  id: string
  /** Human-readable order number (starts at 1001). */
  number: number
  user_id: string | null
  buyer_name: string
  buyer_phone: string
  buyer_email: string
  delivery_method: DeliveryMethod
  city: string
  /** № відділення НП / поштовий індекс (may be empty). */
  branch: string
  /** Вулиця, будинок, квартира. */
  address: string
  comment: string
  total: number
  payment_status: PaymentStatus
  status: OrderStatus
  /** Tracking number (ТТН), empty until shipped. */
  ttn: string
  admin_note: string
  paid_at: string | null
  created_at: string
  updated_at: string
  items: ShopOrderItem[]
}

export function formatUAH(n: number): string {
  return `${n.toLocaleString('uk-UA', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ₴`
}
