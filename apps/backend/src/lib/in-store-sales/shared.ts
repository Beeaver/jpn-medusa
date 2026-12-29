/**
 * What the server and the admin page both use. Keep it free of imports: the
 * admin is a browser bundle, and server packages in it break every page.
 */

export const PAYMENT_METHODS = {
  cash: "Cash",
  phonepay: "PhonePay",
  esewa: "eSewa",
  bank: "Bank",
} as const

export type PaymentMethod = keyof typeof PAYMENT_METHODS

export type Payment = { method: PaymentMethod; amount: number }

/** `pp_cash_shop`, which the admin shows as "Cash (SHOP)". */
export const SHOP_PROVIDER = "shop"
export const providerIdOf = (method: PaymentMethod) =>
  `pp_${method}_${SHOP_PROVIDER}`
export const methodOf = (providerId: string): PaymentMethod | undefined =>
  (Object.keys(PAYMENT_METHODS) as PaymentMethod[]).find(
    (method) => providerIdOf(method) === providerId
  )

/** Where the order's metadata names the shop. */
export const SALE_KEY = "in_store_sale"

export type Shop = {
  /** Stock location id. */
  id: string
  name: string
  channel: { id: string; name: string }
}

export type SaleVariant = {
  id: string
  title: string
  /** SKU and barcodes, for a scanner. */
  codes: string[]
  /** Null when the size has no price yet. */
  price: number | null
  /** Free stock at the shop. Null when stock is not counted. */
  available: number | null
}

export type SaleProduct = {
  id: string
  title: string
  thumbnail: string | null
  variants: SaleVariant[]
}

export type SaleInput = {
  /** Made once per bag, so that sending it again never sells twice. */
  id: string
  shop_id: string
  items: {
    variant_id: string
    quantity: number
    /** Only when staff changed the price. */
    unit_price?: number
  }[]
  payments: Payment[]
  customer?: { name?: string; phone?: string }
  /** Record it although the shop's stock count is too low. */
  allow_short?: boolean
}

export type Shortage = { variant_id: string; available: number }

export type RecordedSale = {
  order_id: string
  display_id: number
  total: number
}

export type SaleResult =
  | { sale: RecordedSale }
  /** Nothing was recorded: ask, then send it again with `allow_short`. */
  | { sale: null; short: Shortage[] }

export type SaleRow = RecordedSale & {
  created_at: string
  canceled: boolean
  items: string[]
  payments: Payment[]
  sold_by: string
}

export type SalesOfDay = {
  date: string
  sales: SaleRow[]
  /** Money taken less money given back, without undone sales. */
  total: number
  by_method: Payment[]
}

/** Paisa, so that sums compare exactly. */
export const toPaisa = (amount: number) => Math.round(amount * 100)

/** The calendar day in Nepal, as 2026-12-28. */
export const dayInNepal = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(date)
