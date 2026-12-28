/** Reads from the Saleor database, across the schema changes of Saleor 3.x. */
import { droppedColumns, isArchivedTable } from "../saleor-archive/clean"
import { SaleorDatabase } from "./connection"
import { fingerprint } from "./transform"
import { SaleorChannel, SaleorWarehouse } from "./types"

export type SaleorCategory = {
  id: string
  name: string
  slug: string
  description: unknown
  parentId: string | null
  seoTitle: string | null
  seoDescription: string | null
}

export type SaleorCollection = {
  id: string
  name: string
  slug: string
  seoTitle: string | null
  seoDescription: string | null
  listings: { channel: string; isPublished: boolean; publishedAt: Date | null }[]
}

export type SaleorVariant = {
  id: string
  productId: string
  name: string | null
  sku: string | null
  trackInventory: boolean
  weight: number | null
  listings: { channel: string; amount: number | null; discounted: number | null }[]
}

export type SaleorMedia = { id: string; productId: string; path: string }

export type SaleorProduct = {
  id: string
  name: string
  slug: string
  description: unknown
  type: string
  categoryId: string | null
  seoTitle: string | null
  seoDescription: string | null
  weight: number | null
  listings: {
    channel: string
    isPublished: boolean
    publishedAt: Date | null
    isAvailable: boolean
  }[]
  collectionIds: string[]
  variants: SaleorVariant[]
  media: SaleorMedia[]
}

export type SaleorAddress = {
  id: string
  first_name: string
  last_name: string
  company: string
  address_1: string
  address_2: string
  city: string
  province: string
  postal_code: string
  country_code: string
  phone: string
}

export type SaleorCustomer = {
  id: string
  email: string
  firstName: string
  lastName: string
  password: string
  isActive: boolean
  isConfirmed: boolean
  joinedAt: Date | null
  defaultShippingId: string | null
  defaultBillingId: string | null
  addresses: SaleorAddress[]
}

export type SaleorOrder = {
  id: string
  number: string
  status: string
  chargeStatus: string | null
  createdAt: Date
  channel: string
  userId: string | null
  email: string
  currency: string
  total: number
  paid: number
  shippingPrice: number
  shippingName: string | null
  customerNote: string
  shippingAddressId: string | null
  billingAddressId: string | null
  lines: {
    id: string
    variantId: string | null
    productName: string
    variantName: string
    sku: string | null
    quantity: number
    fulfilled: number
    unitPrice: number
  }[]
}

export type SaleorPayment = {
  /** Unique across Saleor's two payment tables. */
  id: string
  /** Gateway or app that took the money, as Saleor names it. */
  gateway: string
  methodType: string | null
  reference: string | null
  status: string | null
  createdAt: Date
  /** What was taken, before refunds. */
  captured: number
  refunds: { amount: number; createdAt: Date }[]
  details: Record<string, unknown> | null
}

export type SaleorFulfillment = {
  id: string
  number: number
  status: string
  tracking: string
  createdAt: Date
  lines: { orderLineId: string; quantity: number; warehouseId: string | null }[]
}

export type SaleorOrderHistory = {
  payments: SaleorPayment[]
  fulfillments: SaleorFulfillment[]
  /** Collected at a store instead of delivered. */
  collectionPoint: boolean
  /** Notes that apps and the storefront left on the order. */
  details: Record<string, unknown> | null
}

export type ArchiveTable = {
  name: string
  rows: number
  bytes: number
  /** Primary key columns with their Postgres types. */
  key: { column: string; type: string }[]
  /** Columns that stay behind, such as passwords. */
  dropped: string[]
}

const number = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value)

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const k = key(row)
    const group = groups.get(k)
    group ? group.push(row) : groups.set(k, [row])
  }
  return groups
}

export class SaleorSource {
  constructor(readonly db: SaleorDatabase) {}

  async channels(): Promise<SaleorChannel[]> {
    const country = this.db.column("c", "channel_channel", ["default_country"], "'NP'")
    const rows = await this.db.query(
      `SELECT c.id::text AS id, c.name, c.slug, lower(c.currency_code) AS currency,
              lower(${country}::text) AS country, c.is_active
       FROM channel_channel c ORDER BY c.id`
    )
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      currency: r.currency,
      country: r.country || "np",
      isActive: r.is_active,
    }))
  }

  async warehouses(): Promise<SaleorWarehouse[]> {
    const { db } = this
    const rows = await db.query(
      `SELECT w.id::text AS id, w.name, w.slug, a.street_address_1 AS street,
              a.city, lower(a.country::text) AS country
       FROM warehouse_warehouse w LEFT JOIN account_address a ON a.id = w.address_id
       ORDER BY w.name`
    )
    // Saleor 3.5 links warehouses to channels directly; before that the link
    // went through shipping zones.
    const links = db.has("warehouse_channelwarehouse")
      ? await db.query(
          `SELECT DISTINCT cw.warehouse_id::text AS warehouse_id, c.slug
           FROM warehouse_channelwarehouse cw JOIN channel_channel c ON c.id = cw.channel_id`
        )
      : db.has("warehouse_warehouse_shipping_zones") &&
          db.has("shipping_shippingzone_channels")
        ? await db.query(
            `SELECT DISTINCT wz.warehouse_id::text AS warehouse_id, c.slug
             FROM warehouse_warehouse_shipping_zones wz
             JOIN shipping_shippingzone_channels zc ON zc.shippingzone_id = wz.shippingzone_id
             JOIN channel_channel c ON c.id = zc.channel_id`
          )
        : []
    const byWarehouse = groupBy(links, (l) => l.warehouse_id)
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      street: r.street ?? "",
      city: r.city ?? "",
      country: r.country || "np",
      channels: (byWarehouse.get(r.id) ?? []).map((l) => l.slug).sort(),
    }))
  }

  /** Parents come before their children. */
  async categories(): Promise<SaleorCategory[]> {
    const rows = await this.db.query(
      `SELECT c.id::text AS id, c.name, c.slug, c.description, c.parent_id::text AS parent_id,
              c.seo_title, c.seo_description
       FROM product_category c ORDER BY c.level, c.tree_id, c.lft`
    )
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      description: r.description,
      parentId: r.parent_id,
      seoTitle: r.seo_title,
      seoDescription: r.seo_description,
    }))
  }

  async collections(): Promise<SaleorCollection[]> {
    const { db } = this
    const published = db.column("l", "product_collectionchannellisting", [
      "published_at",
      "publication_date",
    ])
    const [rows, listings] = await Promise.all([
      db.query(
        `SELECT c.id::text AS id, c.name, c.slug, c.seo_title, c.seo_description
         FROM product_collection c ORDER BY c.id`
      ),
      db.query(
        `SELECT l.collection_id::text AS collection_id, c.slug AS channel, l.is_published,
                ${published} AS published_at
         FROM product_collectionchannellisting l JOIN channel_channel c ON c.id = l.channel_id`
      ),
    ])
    const byCollection = groupBy(listings, (l) => l.collection_id)
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      seoTitle: r.seo_title,
      seoDescription: r.seo_description,
      listings: (byCollection.get(r.id) ?? []).map((l) => ({
        channel: l.channel,
        isPublished: l.is_published,
        publishedAt: l.published_at,
      })),
    }))
  }

  /** The whole catalogue; a few hundred products fit in memory easily. */
  async products(): Promise<SaleorProduct[]> {
    const { db } = this
    const published = db.column("l", "product_productchannellisting", [
      "published_at",
      "publication_date",
    ])
    const available = db.column("l", "product_productchannellisting", [
      "available_for_purchase_at",
      "available_for_purchase",
    ])
    const discounted = db.column("l", "product_productvariantchannellisting", [
      "discounted_price_amount",
    ])
    const notRemoved = db.has("product_productmedia", "to_remove")
      ? "AND m.to_remove = false"
      : ""

    const products = await db.query(
      `SELECT p.id::text AS id, p.name, p.slug, p.description, t.name AS type,
              p.category_id::text AS category_id, p.seo_title, p.seo_description, p.weight
       FROM product_product p JOIN product_producttype t ON t.id = p.product_type_id
       ORDER BY p.id`
    )
    const listings = await db.query(
      `SELECT l.product_id::text AS product_id, c.slug AS channel, l.is_published,
              ${published} AS published_at,
              (${available} IS NOT NULL AND ${available} <= now()) AS is_available
       FROM product_productchannellisting l JOIN channel_channel c ON c.id = l.channel_id`
    )
    const variants = await db.query(
      `SELECT v.id::text AS id, v.product_id::text AS product_id, v.name, v.sku,
              v.track_inventory, v.weight
       FROM product_productvariant v ORDER BY v.sort_order NULLS LAST, v.id`
    )
    const prices = await db.query(
      `SELECT l.variant_id::text AS variant_id, c.slug AS channel, l.price_amount AS amount,
              ${discounted} AS discounted
       FROM product_productvariantchannellisting l JOIN channel_channel c ON c.id = l.channel_id`
    )
    const collections = await db.query(
      `SELECT cp.product_id::text AS product_id, cp.collection_id::text AS collection_id
       FROM product_collectionproduct cp ORDER BY cp.collection_id`
    )
    const media = await db.query(
      `SELECT m.id::text AS id, m.product_id::text AS product_id, m.image AS path
       FROM product_productmedia m
       WHERE m.product_id IS NOT NULL AND m.type = 'IMAGE' AND coalesce(m.image, '') <> '' ${notRemoved}
       ORDER BY m.sort_order NULLS LAST, m.id`
    )

    const listingsOf = groupBy(listings, (l) => l.product_id)
    const variantsOf = groupBy(variants, (v) => v.product_id)
    const pricesOf = groupBy(prices, (p) => p.variant_id)
    const collectionsOf = groupBy(collections, (c) => c.product_id)
    const mediaOf = groupBy(media, (m) => m.product_id)

    return products.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      description: p.description,
      type: p.type,
      categoryId: p.category_id,
      seoTitle: p.seo_title,
      seoDescription: p.seo_description,
      weight: number(p.weight),
      listings: (listingsOf.get(p.id) ?? []).map((l) => ({
        channel: l.channel,
        isPublished: l.is_published,
        publishedAt: l.published_at,
        isAvailable: l.is_available,
      })),
      collectionIds: (collectionsOf.get(p.id) ?? []).map((c) => c.collection_id),
      variants: (variantsOf.get(p.id) ?? []).map((v) => ({
        id: v.id,
        productId: v.product_id,
        name: v.name,
        sku: v.sku,
        trackInventory: v.track_inventory,
        weight: number(v.weight),
        listings: (pricesOf.get(v.id) ?? []).map((l) => ({
          channel: l.channel,
          amount: number(l.amount),
          discounted: number(l.discounted),
        })),
      })),
      media: (mediaOf.get(p.id) ?? []).map((m) => ({
        id: m.id,
        productId: m.product_id,
        path: m.path,
      })),
    }))
  }

  /** Stock that can still be sold: on hand, less what open orders hold. */
  async stock(): Promise<{ variantId: string; warehouseId: string; available: number }[]> {
    const { db } = this
    const query = db.has("warehouse_stock", "quantity_allocated")
      ? `SELECT s.product_variant_id::text AS variant_id, s.warehouse_id::text AS warehouse_id,
                greatest(s.quantity - s.quantity_allocated, 0) AS available
         FROM warehouse_stock s`
      : `SELECT s.product_variant_id::text AS variant_id, s.warehouse_id::text AS warehouse_id,
                greatest(s.quantity - coalesce(a.allocated, 0), 0) AS available
         FROM warehouse_stock s
         LEFT JOIN (SELECT stock_id, sum(quantity_allocated) AS allocated
                    FROM warehouse_allocation GROUP BY stock_id) a ON a.stock_id = s.id`
    const rows = await db.query(query)
    return rows.map((r) => ({
      variantId: r.variant_id,
      warehouseId: r.warehouse_id,
      available: Number(r.available),
    }))
  }

  /** The warehouse Saleor set stock aside in, per open order line. */
  async allocations(): Promise<Map<string, string>> {
    if (!this.db.has("warehouse_allocation", "order_line_id")) {
      return new Map()
    }
    // Medusa needs one location per line, so the one with most of it wins.
    const rows = await this.db.query(
      `SELECT DISTINCT ON (a.order_line_id)
              a.order_line_id::text AS line_id, s.warehouse_id::text AS warehouse_id
       FROM warehouse_allocation a JOIN warehouse_stock s ON s.id = a.stock_id
       WHERE a.quantity_allocated > 0
       ORDER BY a.order_line_id, a.quantity_allocated DESC, a.id`
    )
    return new Map(rows.map((r) => [r.line_id, r.warehouse_id]))
  }

  async customerCount(): Promise<number> {
    const [row] = await this.db.query(
      `SELECT count(*)::int AS n FROM account_user WHERE is_staff = false`
    )
    return row.n
  }

  /** Customers after `afterId`, in id order. Staff accounts are left out. */
  async customers(afterId: string | null, limit: number): Promise<SaleorCustomer[]> {
    const { db } = this
    const confirmed = db.column("u", "account_user", ["is_confirmed"], "true")
    const users = await db.query(
      `SELECT u.id::text AS id, lower(u.email) AS email, u.first_name, u.last_name, u.password,
              u.is_active, ${confirmed} AS is_confirmed, u.date_joined,
              u.default_shipping_address_id::text AS shipping_id,
              u.default_billing_address_id::text AS billing_id
       FROM account_user u
       WHERE u.is_staff = false AND ($1::int IS NULL OR u.id > $1::int)
       ORDER BY u.id LIMIT $2`,
      [afterId, limit]
    )
    const links = await db.query(
      `SELECT ua.user_id::text AS user_id, ua.address_id::text AS address_id
       FROM account_user_addresses ua WHERE ua.user_id = ANY($1::int[]) ORDER BY ua.address_id`,
      [users.map((u) => u.id)]
    )
    const addresses = await this.addresses(links.map((l) => l.address_id))
    const linksOf = groupBy(links, (l) => l.user_id)
    return users.map((u) => ({
      id: u.id,
      email: u.email,
      firstName: u.first_name,
      lastName: u.last_name,
      password: u.password,
      isActive: u.is_active,
      isConfirmed: u.is_confirmed,
      joinedAt: u.date_joined,
      defaultShippingId: u.shipping_id,
      defaultBillingId: u.billing_id,
      addresses: (linksOf.get(u.id) ?? []).flatMap((l) => {
        const address = addresses.get(l.address_id)
        return address ? [address] : []
      }),
    }))
  }

  async addresses(ids: string[]): Promise<Map<string, SaleorAddress>> {
    if (!ids.length) {
      return new Map()
    }
    const rows = await this.db.query(
      `SELECT a.id::text AS id, a.first_name, a.last_name, a.company_name AS company,
              a.street_address_1 AS address_1, a.street_address_2 AS address_2, a.city,
              coalesce(nullif(a.country_area, ''), a.city_area) AS province, a.postal_code,
              lower(a.country::text) AS country_code, a.phone::text AS phone
       FROM account_address a WHERE a.id = ANY($1::int[])`,
      [[...new Set(ids)]]
    )
    return new Map(rows.map((r) => [r.id, r as SaleorAddress]))
  }

  /** Ids of placed orders since a date, oldest first. Drafts and expired ones are left out. */
  async orderIds(since: Date, channels: string[]): Promise<string[]> {
    const created = this.db.column("o", "order_order", ["created_at", "created"])
    const rows = await this.db.query(
      `SELECT o.id::text AS id FROM order_order o JOIN channel_channel c ON c.id = o.channel_id
       WHERE ${created} >= $1 AND o.status NOT IN ('draft', 'expired') AND c.slug = ANY($2::text[])
       ORDER BY ${created}, o.id`,
      [since, channels]
    )
    return rows.map((r) => r.id)
  }

  async orders(ids: string[]): Promise<SaleorOrder[]> {
    const { db } = this
    const col = (names: string[], fallback?: string) =>
      db.column("o", "order_order", names, fallback)
    const created = col(["created_at", "created"])
    const rows = await db.query(
      `SELECT o.id::text AS id, ${col(["number", "id"])}::text AS number, o.status,
              ${col(["charge_status"])}::text AS charge_status, ${created} AS created_at,
              c.slug AS channel, o.user_id::text AS user_id, lower(o.user_email) AS email,
              lower(o.currency) AS currency, o.total_gross_amount AS total,
              ${col(["total_charged_amount", "total_paid_amount"], "0")} AS paid,
              o.shipping_price_gross_amount AS shipping_price,
              coalesce(${col(["shipping_method_name"])}, ${col(["collection_point_name"])}) AS shipping_name,
              o.customer_note, o.shipping_address_id::text AS shipping_id,
              o.billing_address_id::text AS billing_id
       FROM order_order o JOIN channel_channel c ON c.id = o.channel_id
       WHERE o.id::text = ANY($1::text[]) ORDER BY ${created}, o.id`,
      [ids]
    )
    const lineOrder = db.column("l", "order_orderline", ["created_at"], "l.id")
    const lines = await db.query(
      `SELECT l.id::text AS id, l.order_id::text AS order_id, l.variant_id::text AS variant_id,
              l.product_name, l.variant_name, l.product_sku AS sku, l.quantity,
              l.quantity_fulfilled AS fulfilled, l.unit_price_gross_amount AS unit_price
       FROM order_orderline l WHERE l.order_id::text = ANY($1::text[]) ORDER BY ${lineOrder}, l.id`,
      [ids]
    )
    const linesOf = groupBy(lines, (l) => l.order_id)
    return rows.map((o) => ({
      id: o.id,
      number: o.number,
      status: o.status,
      chargeStatus: o.charge_status,
      createdAt: o.created_at,
      channel: o.channel,
      userId: o.user_id,
      email: o.email,
      currency: o.currency,
      total: Number(o.total),
      paid: Number(o.paid),
      shippingPrice: Number(o.shipping_price),
      shippingName: o.shipping_name,
      customerNote: o.customer_note,
      shippingAddressId: o.shipping_id,
      billingAddressId: o.billing_id,
      lines: (linesOf.get(o.id) ?? []).map((l) => ({
        id: l.id,
        variantId: l.variant_id,
        productName: l.product_name,
        variantName: l.variant_name,
        sku: l.sku,
        quantity: l.quantity,
        fulfilled: l.fulfilled,
        unitPrice: Number(l.unit_price),
      })),
    }))
  }

  /** Payments and fulfillments of these orders, by order id. */
  async orderHistory(ids: string[]): Promise<Map<string, SaleorOrderHistory>> {
    const { db } = this
    const point = db.column("o", "order_order", ["collection_point_name"])
    const pointId = db.column("o", "order_order", ["collection_point_id"])
    const rows = await db.query(
      `SELECT o.id::text AS id, (${pointId} IS NOT NULL OR ${point} IS NOT NULL) AS collected,
              ${db.column("o", "order_order", ["metadata"])} AS details
       FROM order_order o WHERE o.id::text = ANY($1::text[])`,
      [ids]
    )
    const payments = groupBy(
      [...(await this.gatewayPayments(ids)), ...(await this.appPayments(ids))],
      (p) => p.orderId
    )
    const fulfillments = groupBy(await this.fulfillments(ids), (f) => f.orderId)
    return new Map(
      rows.map((o) => [
        o.id,
        {
          payments: (payments.get(o.id) ?? []).map(({ orderId, ...p }) => p),
          fulfillments: (fulfillments.get(o.id) ?? []).map(({ orderId, ...f }) => f),
          collectionPoint: o.collected,
          details: o.details,
        },
      ])
    )
  }

  /** Payments made through a Saleor gateway, or recorded by hand. */
  private async gatewayPayments(ids: string[]): Promise<(SaleorPayment & { orderId: string })[]> {
    const { db } = this
    if (!db.has("payment_payment", "order_id")) {
      return []
    }
    const col = (names: string[]) => db.column("p", "payment_payment", names)
    const created = col(["created_at", "created"])
    const payments = await db.query(
      `SELECT p.id::text AS id, p.order_id::text AS order_id, p.gateway, p.charge_status AS status,
              p.is_active, p.captured_amount, ${created} AS created_at,
              ${col(["psp_reference"])} AS reference, ${col(["payment_method_type"])} AS method_type,
              ${col(["metadata"])} AS details
       FROM payment_payment p WHERE p.order_id::text = ANY($1::text[]) ORDER BY ${created}, p.id`,
      [ids]
    )
    const at = db.column("t", "payment_transaction", ["created_at", "created"])
    const transactions = await db.query(
      `SELECT t.payment_id::text AS payment_id, t.kind, t.amount, t.token, ${at} AS created_at
       FROM payment_transaction t
       WHERE t.is_success AND t.kind IN ('capture', 'external', 'refund')
         AND t.payment_id::text = ANY($1::text[]) ORDER BY t.id`,
      [payments.map((p) => p.id)]
    )
    const transactionsOf = groupBy(transactions, (t) => t.payment_id)
    return payments.flatMap((p) => {
      const own = transactionsOf.get(p.id) ?? []
      const refunds = own
        .filter((t) => t.kind === "refund")
        .map((t) => ({ amount: Number(t.amount), createdAt: t.created_at as Date }))
      // Saleor ignores what an inactive payment took, unless it was refunded.
      if (!p.is_active && !refunds.length) {
        return []
      }
      const taken = own.find((t) => t.kind !== "refund")
      return {
        id: `payment-${p.id}`,
        orderId: p.order_id,
        gateway: p.gateway,
        methodType: p.method_type || null,
        reference: p.reference || taken?.token || null,
        status: p.status,
        createdAt: taken?.created_at ?? p.created_at,
        // Saleor lowers the captured amount with every refund.
        captured: Number(p.captured_amount) + refunds.reduce((sum, r) => sum + r.amount, 0),
        refunds,
        details: p.details,
      }
    })
  }

  /** Payments reported by an app, the way newer Saleor versions keep them. */
  private async appPayments(ids: string[]): Promise<(SaleorPayment & { orderId: string })[]> {
    const { db } = this
    if (!db.has("payment_transactionitem", "order_id")) {
      return []
    }
    const col = (names: string[], fallback?: string) =>
      db.column("t", "payment_transactionitem", names, fallback)
    const rows = await db.query(
      `SELECT t.id::text AS id, t.order_id::text AS order_id, t.created_at,
              ${col(["modified_at"], "t.created_at")} AS modified_at,
              ${col(["name", "type"], "''")} AS name, ${col(["app_identifier"])} AS app,
              ${col(["psp_reference", "reference"])} AS reference, t.charged_value,
              ${col(["refunded_value"], "0")} AS refunded_value, ${col(["metadata"])} AS details
       FROM payment_transactionitem t WHERE t.order_id::text = ANY($1::text[])
       ORDER BY t.created_at, t.id`,
      [ids]
    )
    return rows.map((t) => {
      const refunded = Number(t.refunded_value)
      return {
        id: `transaction-${t.id}`,
        orderId: t.order_id,
        gateway: t.name || t.app || "",
        methodType: null,
        reference: t.reference || null,
        status: null,
        createdAt: t.created_at,
        captured: Number(t.charged_value) + refunded,
        refunds: refunded > 0 ? [{ amount: refunded, createdAt: t.modified_at }] : [],
        details: t.details,
      }
    })
  }

  /** How many payments that took money each gateway or app has. */
  async paymentGateways(): Promise<{ gateway: string; payments: number }[]> {
    const { db } = this
    const queries: string[] = []
    if (db.has("payment_payment", "order_id")) {
      queries.push(
        `SELECT p.gateway::text AS gateway FROM payment_payment p
         WHERE p.order_id IS NOT NULL AND p.is_active AND p.captured_amount > 0`
      )
    }
    if (db.has("payment_transactionitem", "order_id")) {
      const name = db.column("t", "payment_transactionitem", ["name", "type"])
      const app = db.column("t", "payment_transactionitem", ["app_identifier"])
      queries.push(
        `SELECT coalesce(nullif(${name}::text, ''), ${app}::text, '') AS gateway
         FROM payment_transactionitem t WHERE t.order_id IS NOT NULL AND t.charged_value > 0`
      )
    }
    if (!queries.length) {
      return []
    }
    const rows = await db.query(
      `SELECT gateway, count(*)::int AS n FROM (${queries.join(" UNION ALL ")}) g
       GROUP BY gateway ORDER BY n DESC LIMIT 12`
    )
    return rows.map((r) => ({ gateway: r.gateway, payments: r.n }))
  }

  /** Payment plugins switched on in Saleor, with the channel each works in. */
  async paymentPlugins(): Promise<string[]> {
    const { db } = this
    if (!db.has("plugins_pluginconfiguration", "identifier")) {
      return []
    }
    const byChannel = db.has("plugins_pluginconfiguration", "channel_id")
    const rows = await db.query(
      `SELECT p.name, p.identifier, ${byChannel ? "c.name" : "NULL"} AS channel
       FROM plugins_pluginconfiguration p
       ${byChannel ? "LEFT JOIN channel_channel c ON c.id = p.channel_id" : ""}
       WHERE p.active AND p.identifier ~* 'payment|esewa|khalti|fonepay|phonepay'
       ORDER BY 1, 3`
    )
    return rows.map((r) => `${r.name || r.identifier}${r.channel ? ` (${r.channel})` : ""}`)
  }

  /** The attributes shown to customers, by product id. */
  async productAttributes(): Promise<Map<string, Record<string, string>>> {
    const { db } = this
    const values = "attribute_assignedproductattributevalue"
    if (!db.has(values, "value_id") || !db.has("attribute_attributevalue", "attribute_id")) {
      return new Map()
    }
    // Saleor moved the product from the assignment to the value in 3.x.
    const direct = db.has(values, "product_id")
    const assigned =
      db.has(values, "assignment_id") && db.has("attribute_assignedproductattribute", "product_id")
    if (!direct && !assigned) {
      return new Map()
    }
    const product = [direct && "av.product_id", assigned && "a.product_id"].filter(Boolean)
    const rows = await db.query(
      `SELECT DISTINCT ON (product_id, attribute, sort, value) * FROM (
         SELECT coalesce(${product.join(", ")})::text AS product_id, t.name AS attribute,
                v.name AS value, av.sort_order AS sort
         FROM ${values} av
         JOIN attribute_attributevalue v ON v.id = av.value_id
         JOIN attribute_attribute t ON t.id = v.attribute_id
         ${assigned ? "LEFT JOIN attribute_assignedproductattribute a ON a.id = av.assignment_id" : ""}
         WHERE ${db.column("t", "attribute_attribute", ["visible_in_storefront"], "true")}
           AND coalesce(v.name, '') <> ''
       ) x WHERE product_id IS NOT NULL ORDER BY product_id, attribute, sort NULLS LAST, value`
    )
    const result = new Map<string, Record<string, string>>()
    for (const { product_id, attribute, value } of rows) {
      const own = result.get(product_id) ?? {}
      own[attribute] = own[attribute] ? `${own[attribute]}, ${value}` : value
      result.set(product_id, own)
    }
    return result
  }

  /** Tables for the archive, with their size. */
  async archiveTables(): Promise<ArchiveTable[]> {
    const readable = new Map(this.db.tables().filter(([table]) => isArchivedTable(table)))
    const rows = await this.db.query(
      `SELECT c.relname AS name, pg_table_size(c.oid)::float8 AS bytes,
              coalesce((SELECT json_agg(json_build_object(
                          'column', a.attname, 'type', format_type(a.atttypid, a.atttypmod))
                        ORDER BY a.attnum)
                        FROM pg_index i JOIN pg_attribute a
                          ON a.attrelid = c.oid AND a.attnum = ANY(i.indkey)
                        WHERE i.indrelid = c.oid AND i.indisprimary), '[]') AS key
       FROM pg_class c
       WHERE c.relnamespace = current_schema()::regnamespace AND c.relkind IN ('r', 'p')
         AND NOT c.relispartition AND c.relname = ANY($1::text[]) ORDER BY 1`,
      [[...readable.keys()]]
    )
    const tables: ArchiveTable[] = []
    for (const { name, bytes, key } of rows) {
      const count = await this.count(`SELECT count(*) AS n FROM "${name}"`)
      if (count) {
        tables.push({
          name,
          bytes,
          key,
          rows: count,
          dropped: droppedColumns(name, readable.get(name)!),
        })
      }
    }
    return tables
  }

  /** All rows of a table in batches, without its dropped columns. */
  async *archiveRows(
    { name, key, dropped }: ArchiveTable,
    size: number
  ): AsyncGenerator<{ id: string; data: Record<string, unknown> }[]> {
    if (!key.length) {
      const rows = await this.db.query(
        `SELECT to_jsonb(t) - $1::text[] AS data FROM "${name}" t`,
        [dropped]
      )
      yield rows.map(({ data }) => ({ id: fingerprint(data), data }))
      return
    }
    const columns = key.map((k) => `t."${k.column}"`).join(", ")
    const after = key.map((k, i) => `$${i + 3}::${k.type}`).join(", ")
    let last: string[] | undefined
    for (;;) {
      const rows = await this.db.query(
        `SELECT to_jsonb(t) - $1::text[] AS data,
                ARRAY[${key.map((k) => `t."${k.column}"::text`).join(", ")}] AS key
         FROM "${name}" t ${last ? `WHERE (${columns}) > (${after})` : ""}
         ORDER BY ${columns} LIMIT $2`,
        [dropped, size, ...(last ?? [])]
      )
      if (rows.length) {
        yield rows.map((r) => ({ id: r.key.join(":"), data: r.data }))
      }
      if (rows.length < size) {
        return
      }
      last = rows[rows.length - 1].key
    }
  }

  private async fulfillments(ids: string[]): Promise<(SaleorFulfillment & { orderId: string })[]> {
    const { db } = this
    if (!db.has("order_fulfillment")) {
      return []
    }
    const created = db.column("f", "order_fulfillment", ["created_at", "created"])
    const rows = await db.query(
      `SELECT f.id::text AS id, f.order_id::text AS order_id, f.fulfillment_order AS number,
              f.status, f.tracking_number AS tracking, ${created} AS created_at
       FROM order_fulfillment f WHERE f.order_id::text = ANY($1::text[])
       ORDER BY f.fulfillment_order, f.id`,
      [ids]
    )
    const lines = await db.query(
      `SELECT l.fulfillment_id::text AS fulfillment_id, l.order_line_id::text AS line_id,
              l.quantity, s.warehouse_id::text AS warehouse_id
       FROM order_fulfillmentline l LEFT JOIN warehouse_stock s ON s.id = l.stock_id
       WHERE l.fulfillment_id::text = ANY($1::text[]) ORDER BY l.id`,
      [rows.map((f) => f.id)]
    )
    const linesOf = groupBy(lines, (l) => l.fulfillment_id)
    return rows.map((f) => ({
      id: f.id,
      orderId: f.order_id,
      number: f.number,
      status: f.status,
      tracking: (f.tracking ?? "").trim(),
      createdAt: f.created_at,
      lines: (linesOf.get(f.id) ?? []).map((l) => ({
        orderLineId: l.line_id,
        quantity: Number(l.quantity),
        warehouseId: l.warehouse_id,
      })),
    }))
  }

  async count(sql: string, params: unknown[] = []): Promise<number> {
    const [row] = await this.db.query(sql, params)
    return Number(row?.n ?? 0)
  }

  /** Staff groups that Saleor limits to some channels. */
  async staffGroups(): Promise<{ name: string; channels: string[]; members: number }[]> {
    const { db } = this
    if (
      !db.has("account_group", "restricted_access_to_channels") ||
      !db.has("account_group_channels") ||
      !db.has("account_user_groups")
    ) {
      return []
    }
    const rows = await db.query(
      `SELECT g.name,
              coalesce(array_agg(DISTINCT c.slug::text) FILTER (WHERE c.slug IS NOT NULL), '{}') AS channels,
              (SELECT count(*)::int FROM account_user_groups ug WHERE ug.group_id = g.id) AS members
       FROM account_group g
       LEFT JOIN account_group_channels gc ON gc.group_id = g.id
       LEFT JOIN channel_channel c ON c.id = gc.channel_id
       WHERE g.restricted_access_to_channels = true
       GROUP BY g.id, g.name ORDER BY g.name`
    )
    return rows.map((r) => ({ name: r.name, channels: r.channels, members: r.members }))
  }
}
