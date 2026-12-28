import { createHash } from "crypto"
import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  OrderStatus,
} from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import {
  recordInStoreSaleWorkflow,
  SaleRecord,
  StockNeed,
  undoInStoreSaleWorkflow,
} from "../../workflows/in-store-sale"
import { isPhone } from "../phone/phone"
import type { StaffScope } from "../staff-access/access"
import { loadPrices } from "./products"
import {
  dayInNepal,
  methodOf,
  Payment,
  PAYMENT_METHODS,
  PaymentMethod,
  RecordedSale,
  SALE_KEY,
  SaleInput,
  SaleResult,
  SalesOfDay,
  Shortage,
  toPaisa,
} from "./shared"
import { getShop } from "./shops"

const invalid = (message: string) =>
  new MedusaError(MedusaError.Types.INVALID_DATA, message)
/** Medusa replaces the message of a CONFLICT with its own. */
const refused = (message: string) =>
  new MedusaError(MedusaError.Types.NOT_ALLOWED, message)

const Amount = z
  .number()
  .min(0)
  .max(10_000_000)
  .refine((n) => Math.abs(n * 100 - toPaisa(n)) < 1e-6, "has more than 2 decimals")

export const SaleBody = z
  .object({
    id: z.uuid(),
    shop_id: z.string().min(1),
    items: z
      .array(
        z
          .object({
            variant_id: z.string().min(1),
            quantity: z.number().int().min(1).max(999),
            unit_price: Amount.optional(),
          })
          .strict()
      )
      .min(1)
      .max(100)
      .refine(
        (items) => new Set(items.map((i) => i.variant_id)).size === items.length,
        "each size can be listed once"
      ),
    payments: z
      .array(
        z
          .object({
            method: z.enum(
              Object.keys(PAYMENT_METHODS) as [PaymentMethod, ...PaymentMethod[]]
            ),
            amount: Amount.refine((n) => n > 0, "must be more than 0"),
          })
          .strict()
      )
      .min(1)
      .refine(
        (payments) =>
          new Set(payments.map((p) => p.method)).size === payments.length,
        "each method can be listed once"
      ),
    customer: z
      .object({
        name: z.string().trim().max(100).optional(),
        phone: z.string().trim().max(30).optional(),
      })
      .strict()
      .optional(),
    allow_short: z.boolean().optional(),
  })
  .strict()

export type Seller = { id: string; scope?: StaffScope }

const orderIdOf = (saleId: string) =>
  `order_${saleId.replace(/-/g, "").toLowerCase()}`

/** Whether stock may run short is about the attempt, not about the sale. */
const fingerprint = ({ allow_short: _, ...sale }: SaleInput) =>
  createHash("sha256").update(JSON.stringify(sale)).digest("hex")

const recordOf = (fulfillment: { metadata?: unknown } | null | undefined) =>
  (fulfillment?.metadata as Record<string, SaleRecord> | null)?.[SALE_KEY]

async function sellerName(container: MedusaContainer, id: string) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [user],
  } = await query.graph({
    entity: "user",
    fields: ["first_name", "last_name", "email"],
    filters: { id },
  })
  return (
    [user?.first_name, user?.last_name].filter(Boolean).join(" ") ||
    user?.email ||
    "API"
  )
}

/** The same bag sent twice, by a double tap or a retry on a slow network. */
async function findRecorded(
  container: MedusaContainer,
  orderId: string,
  request: string
): Promise<RecordedSale | undefined> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [order],
  } = await query.graph({
    entity: "order",
    fields: ["id", "display_id", "total", "fulfillments.metadata"],
    filters: { id: orderId },
  })
  if (!order) {
    return undefined
  }
  if (!order.fulfillments?.some((f) => recordOf(f)?.request === request)) {
    throw refused(
      `This sale was already recorded as order #${order.display_id}, before the last change to it. Undo that one if it is wrong.`
    )
  }
  return {
    order_id: order.id,
    display_id: Number(order.display_id),
    total: Number(order.total),
  }
}

const VARIANT_FIELDS = [
  "id",
  "title",
  "sku",
  "barcode",
  "thumbnail",
  "manage_inventory",
  "inventory_items.inventory_item_id",
  "inventory_items.required_quantity",
  "product.id",
  "product.title",
  "product.description",
  "product.subtitle",
  "product.handle",
  "product.thumbnail",
  "product.discountable",
  "product.type.id",
  "product.type.value",
  "product.collection.title",
]

export async function recordSale(
  container: MedusaContainer,
  input: SaleInput,
  seller: Seller
): Promise<SaleResult> {
  const shop = await getShop(container, input.shop_id, seller.scope)
  const phone = input.customer?.phone || undefined
  if (phone && !isPhone(phone)) {
    throw invalid("This phone number doesn't look right")
  }
  const orderId = orderIdOf(input.id)
  const request = fingerprint(input)

  return container.resolve(Modules.LOCKING).execute(
    `in-store-sale:${orderId}`,
    async (): Promise<SaleResult> => {
      const recorded = await findRecorded(container, orderId, request)
      if (recorded) {
        return { sale: recorded }
      }

      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const ids = input.items.map((i) => i.variant_id)
      const [{ data: variants }, { regionId, currency, prices }, sold_by] =
        await Promise.all([
          query.graph({
            entity: "product_variant",
            fields: VARIANT_FIELDS,
            filters: { id: ids },
          }),
          loadPrices(container, ids),
          sellerName(container, seller.id),
        ])
      const byId = new Map<string, any>(variants.map((v) => [v.id, v]))

      const needs: StockNeed[] = []
      const items = input.items.map(({ variant_id, quantity, unit_price }) => {
        const variant = byId.get(variant_id)
        if (!variant?.product) {
          throw invalid("A product in this sale no longer exists. Remove it.")
        }
        const { product } = variant
        const listed = prices.get(variant_id)
        const price = unit_price ?? listed?.price
        if (price === undefined) {
          throw invalid(
            `${product.title}, ${variant.title} has no price. Type the price you sold it for.`
          )
        }
        needs.push({
          variant_id,
          quantity,
          inventory: variant.manage_inventory
            ? (variant.inventory_items ?? []).map((i: any) => ({
                id: i.inventory_item_id,
                required: Number(i.required_quantity),
              }))
            : [],
        })
        const usual = unit_price === undefined ? listed!.original : listed?.price
        return {
          title: product.title,
          subtitle: variant.title,
          thumbnail: variant.thumbnail ?? product.thumbnail,
          quantity,
          product_id: product.id,
          product_title: product.title,
          product_description: product.description,
          product_subtitle: product.subtitle,
          product_type: product.type?.value ?? null,
          product_type_id: product.type?.id ?? null,
          product_collection: product.collection?.title ?? null,
          product_handle: product.handle,
          variant_id,
          variant_sku: variant.sku,
          variant_barcode: variant.barcode,
          variant_title: variant.title,
          is_discountable: product.discountable,
          requires_shipping: false,
          is_tax_inclusive: true,
          unit_price: price,
          is_custom_price: unit_price !== undefined,
          ...(usual !== undefined && usual > price
            ? { compare_at_unit_price: usual }
            : {}),
        }
      })

      const total = items.reduce(
        (sum, i) => sum + toPaisa(i.unit_price) * i.quantity,
        0
      )
      const paid = input.payments.reduce((sum, p) => sum + toPaisa(p.amount), 0)
      if (total !== paid) {
        throw refused(
          `The items cost ${total / 100} and the payment is ${paid / 100}. A price may have changed: check the bag and try again.`
        )
      }

      if (!input.allow_short) {
        const short = await findShortages(container, shop.id, needs)
        if (short.length) {
          return { sale: null, short }
        }
      }

      const { result: order } = await recordInStoreSaleWorkflow(container).run({
        input: {
          shop_id: shop.id,
          needs,
          allow_short: !!input.allow_short,
          payments: input.payments,
          request,
          sold_by,
          sold_by_id: seller.id,
          order: {
            id: orderId,
            status: OrderStatus.COMPLETED,
            region_id: regionId,
            currency_code: currency,
            sales_channel_id: shop.channel.id,
            shipping_address: {
              first_name: input.customer?.name || undefined,
              phone,
              address_1: `Sold in the shop: ${shop.name}`,
              country_code: "np",
            },
            items,
            metadata: { [SALE_KEY]: shop.name },
          },
        },
      })
      return {
        sale: {
          order_id: order.id,
          display_id: Number(order.display_id),
          total: total / 100,
        },
      }
    },
    { timeout: 30 }
  )
}

async function findShortages(
  container: MedusaContainer,
  shopId: string,
  needs: StockNeed[]
): Promise<Shortage[]> {
  const ids = needs.flatMap((n) => n.inventory.map((i) => i.id))
  if (!ids.length) {
    return []
  }
  const levels = await container
    .resolve(Modules.INVENTORY)
    .listInventoryLevels(
      { inventory_item_id: ids, location_id: shopId },
      { take: ids.length }
    )
  const free = new Map(
    levels.map((l) => [
      l.inventory_item_id,
      Math.max(0, Number(l.stocked_quantity) - Number(l.reserved_quantity)),
    ])
  )
  return needs.flatMap(({ variant_id, quantity, inventory }) => {
    const available = Math.min(
      ...inventory.map((i) => Math.floor((free.get(i.id) ?? 0) / i.required))
    )
    return available < quantity ? [{ variant_id, available }] : []
  })
}

/** Sales of one shop on one day in Nepal, the latest first. */
const OF_DAY = `
  select o.id from "order" o
  join order_fulfillment x on x.order_id = o.id and x.deleted_at is null
  join fulfillment f on f.id = x.fulfillment_id and f.deleted_at is null
  where o.deleted_at is null
    and jsonb_exists(f.metadata, '${SALE_KEY}') and f.location_id = :shop
    and o.sales_channel_id = :channel
    and o.created_at >= cast(:date as date)::timestamp at time zone 'Asia/Kathmandu'
    and o.created_at < (cast(:date as date) + 1)::timestamp at time zone 'Asia/Kathmandu'`

export async function listSales(
  container: MedusaContainer,
  { shop_id, date = dayInNepal(new Date()) }: { shop_id: string; date?: string },
  scope?: StaffScope
): Promise<SalesOfDay> {
  const shop = await getShop(container, shop_id, scope)
  const { rows } = await container
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw(OF_DAY, { shop: shop.id, channel: shop.channel.id, date })
  const day: SalesOfDay = { date, sales: [], total: 0, by_method: [] }
  if (!rows.length) {
    return day
  }

  const { data: orders } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order",
      fields: [
        "id",
        "display_id",
        "created_at",
        "canceled_at",
        "items.*",
        "payment_collections.payments.provider_id",
        "payment_collections.payments.captures.amount",
        "payment_collections.payments.refunds.amount",
        "fulfillments.metadata",
      ],
      filters: { id: rows.map((r: { id: string }) => r.id) },
      pagination: { order: { created_at: "DESC" } },
    })

  const totals = new Map<PaymentMethod, number>()
  const sumOf = (list?: ({ amount?: unknown } | null)[] | null) =>
    (list ?? []).reduce((sum, entry) => sum + toPaisa(Number(entry?.amount)), 0)
  for (const order of orders) {
    const canceled = !!order.canceled_at
    const payments = (order.payment_collections ?? [])
      .flatMap((collection) => collection?.payments ?? [])
      .flatMap((payment): Payment[] => {
        const method = payment && methodOf(payment.provider_id)
        if (!method) {
          return []
        }
        // An undone sale shows what it was; the day's total leaves it out.
        const paid =
          sumOf(payment.captures) - (canceled ? 0 : sumOf(payment.refunds))
        if (!canceled) {
          totals.set(method, (totals.get(method) ?? 0) + paid)
        }
        return [{ method, amount: paid / 100 }]
      })
    day.sales.push({
      order_id: order.id,
      display_id: Number(order.display_id),
      created_at: new Date(order.created_at as string).toISOString(),
      canceled,
      total: payments.reduce((sum, p) => sum + toPaisa(p.amount), 0) / 100,
      items: (order.items ?? []).flatMap((item) =>
        item ? [`${item.quantity} × ${item.product_title}, ${item.variant_title}`] : []
      ),
      payments,
      sold_by:
        order.fulfillments?.map(recordOf).find(Boolean)?.sold_by ?? "",
    })
  }
  day.by_method = (Object.keys(PAYMENT_METHODS) as PaymentMethod[]).flatMap(
    (method) => {
      const amount = totals.get(method)
      return amount ? [{ method, amount: amount / 100 }] : []
    }
  )
  day.total =
    day.by_method.reduce((sum, p) => sum + toPaisa(p.amount), 0) / 100
  return day
}

/** For a sale recorded by mistake. Safe to repeat. */
export async function undoSale(
  container: MedusaContainer,
  orderId: string,
  seller: Seller
): Promise<void> {
  await container.resolve(Modules.LOCKING).execute(
    `in-store-sale:${orderId}`,
    async () => {
      const {
        data: [order],
      } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "order",
        fields: [
          "id",
          "canceled_at",
          "items.*",
          "fulfillments.id",
          "fulfillments.location_id",
          "fulfillments.metadata",
          "payment_collections.payments.refunds.id",
        ],
        filters: { id: orderId },
      })
      const fulfillment = order?.fulfillments?.find((f) => recordOf(f))
      if (!order || !fulfillment) {
        throw new MedusaError(
          MedusaError.Types.NOT_FOUND,
          "This is not a sale recorded in the shop"
        )
      }
      if (order.canceled_at) {
        return
      }

      const changes = await container
        .resolve(Modules.ORDER)
        .listOrderChanges(
          { order_id: orderId },
          { select: ["id", "change_type", "status"], take: null }
        )
      // Handing over the goods is a change too, one without a type.
      const changed = changes.some(
        (c) => c.change_type && !["canceled", "declined"].includes(c.status)
      )
      const refunded = order.payment_collections?.some((c) =>
        c?.payments?.some((p) => p?.refunds?.length)
      )
      if (changed || refunded) {
        throw refused(
          "This order was already changed or refunded, so it can't be undone here. Open the order to handle it."
        )
      }

      await undoInStoreSaleWorkflow(container).run({
        input: {
          order_id: orderId,
          fulfillment_id: fulfillment.id,
          shop_id: fulfillment.location_id!,
          taken: recordOf(fulfillment)!.taken,
          canceled_by: seller.id,
          items: (order.items ?? []).flatMap((item) =>
            item ? [{ id: item.id, quantity: Number(item.quantity) }] : []
          ),
        },
      })
    },
    { timeout: 30 }
  )
}
