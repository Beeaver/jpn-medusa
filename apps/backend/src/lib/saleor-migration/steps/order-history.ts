import { ContainerRegistrationKeys, generateEntityId } from "@medusajs/framework/utils"
import { providerIdOf } from "../../../modules/saleor-payments/methods"
import { StepContext } from "../context"
import {
  FulfillmentsPlan,
  PaymentPlan,
  methodOf,
  planFulfillments,
  planPayments,
  readableDetails,
} from "../order-history"
import type { SaleorOrder } from "../source"
import { chunk, fingerprint } from "../transform"
import { resolveLocations } from "./channels"

const REFUND_NOTE = "Refunded in Saleor"
const FULFILLMENT_PROVIDER = "manual_manual"
/** Raise it when the rows below change, so the next run writes them again. */
const VERSION = 2

type Line = { id: string; saleorId: string }
type Job = {
  order: SaleorOrder
  medusaId: string
  hash: string
  payments: PaymentPlan | undefined
  fulfillments: FulfillmentsPlan
  details: Record<string, unknown> | null
}
type Rows = Record<string, Record<string, any>[]>

const TABLES = [
  "payment_collection",
  "payment_session",
  "payment",
  "capture",
  "refund",
  "order_payment_collection",
  "fulfillment",
  "fulfillment_item",
  "fulfillment_label",
  "order_fulfillment",
]

/** A number and the exact copy Medusa keeps next to it. */
const money = (column: string, value: number) => ({
  [column]: value,
  [`raw_${column}`]: JSON.stringify({ value: String(value), precision: 20 }),
})

const dated = (at: Date) => ({ created_at: at, updated_at: at })

function paymentRows(rows: Rows, { order, medusaId, details }: Job, plan: PaymentPlan): void {
  const currency_code = order.currency
  const collection = generateEntityId(undefined, "pay_col")
  const first = plan.payments[0].createdAt
  rows.payment_collection.push({
    id: collection,
    currency_code,
    status: plan.status,
    completed_at: plan.status === "completed" ? first : null,
    metadata: JSON.stringify({ saleor_id: order.id }),
    ...money("amount", plan.amount),
    ...money("authorized_amount", plan.captured),
    ...money("captured_amount", plan.captured),
    ...money("refunded_amount", plan.refunded),
    ...dated(first),
  })
  rows.order_payment_collection.push({
    id: generateEntityId(undefined, "ordpay"),
    order_id: medusaId,
    payment_collection_id: collection,
  })
  for (const p of plan.payments) {
    const session = generateEntityId(undefined, "payses")
    const payment = generateEntityId(undefined, "pay")
    const { method, label } = methodOf(p, details)
    const common = {
      currency_code,
      provider_id: providerIdOf(method),
      payment_collection_id: collection,
      ...money("amount", p.captured),
      ...dated(p.createdAt),
    }
    rows.payment_session.push({
      ...common,
      id: session,
      status: "captured",
      authorized_at: p.createdAt,
      data: "{}",
    })
    rows.payment.push({
      ...common,
      id: payment,
      payment_session_id: session,
      captured_at: p.createdAt,
      data: "{}",
      metadata: JSON.stringify({
        saleor_id: p.id,
        saleor_method: label,
        saleor_gateway: p.gateway || null,
        saleor_reference: p.reference,
        saleor_status: p.status,
        saleor_details: readableDetails(p.details),
      }),
    })
    rows.capture.push({
      id: generateEntityId(undefined, "capt"),
      payment_id: payment,
      ...money("amount", p.captured),
      ...dated(p.createdAt),
    })
    for (const refund of p.refunds) {
      rows.refund.push({
        id: generateEntityId(undefined, "ref"),
        payment_id: payment,
        status: "succeeded",
        note: REFUND_NOTE,
        ...money("amount", refund.amount),
        ...dated(refund.createdAt),
      })
    }
  }
}

function fulfillmentRows(
  rows: Rows,
  { order, medusaId, fulfillments: plan }: Job,
  lines: Line[],
  location: (warehouseId: string | null) => string,
  provider: string | null
): void {
  const lineOf = new Map(lines.map((l) => [l.saleorId, l.id]))
  const sourceLine = new Map(order.lines.map((l) => [l.id, l]))
  for (const { source, canceled, delivered } of plan.fulfillments) {
    const id = generateEntityId(undefined, "ful")
    const at = source.createdAt
    rows.fulfillment.push({
      id,
      location_id: location(source.lines.find((l) => l.warehouseId)?.warehouseId ?? null),
      provider_id: provider,
      requires_shipping: !plan.collected,
      packed_at: at,
      shipped_at: canceled || plan.collected ? null : at,
      delivered_at: delivered ? at : null,
      canceled_at: canceled ? at : null,
      metadata: JSON.stringify({
        saleor_id: source.id,
        saleor_number: `${order.number}-${source.number}`,
        saleor_status: source.status,
      }),
      ...dated(at),
    })
    rows.order_fulfillment.push({
      id: generateEntityId(undefined, "ordful"),
      order_id: medusaId,
      fulfillment_id: id,
    })
    for (const line of source.lines) {
      const ordered = sourceLine.get(line.orderLineId)
      rows.fulfillment_item.push({
        id: generateEntityId(undefined, "fulit"),
        fulfillment_id: id,
        title: [ordered?.productName, ordered?.variantName].filter(Boolean).join(" · ") || "Item",
        sku: ordered?.sku ?? "",
        barcode: "",
        line_item_id: lineOf.get(line.orderLineId) ?? null,
        // No inventory item: Medusa must not touch stock for these.
        inventory_item_id: null,
        ...money("quantity", line.quantity),
        ...dated(at),
      })
    }
    if (source.tracking) {
      rows.fulfillment_label.push({
        id: generateEntityId(undefined, "fulla"),
        fulfillment_id: id,
        tracking_number: source.tracking,
        tracking_url: /^https?:\/\//i.test(source.tracking) ? source.tracking : "",
        label_url: "",
        ...dated(at),
      })
    }
  }
}

/** What the order itself says about its payment. */
function orderNotes({ details, payments }: Job): Record<string, unknown> {
  const readable = readableDetails(details)
  const methods = new Set(payments?.payments.map((p) => methodOf(p, details).label))
  return {
    ...(Object.keys(readable).length ? { saleor_details: readable } : {}),
    ...(methods.size ? { saleor_payment_method: [...methods].join(", ") } : {}),
  }
}

/** Deletes what this import wrote before for these orders, and only that. */
export async function removeOrderHistory(trx: any, orderIds: string[]): Promise<void> {
  const linked = (link: string, table: string, key: string): Promise<string[]> =>
    trx(link)
      .join(table, `${table}.id`, `${link}.${key}`)
      .whereIn(`${link}.order_id`, orderIds)
      .whereRaw(`${table}.metadata->>'saleor_id' IS NOT NULL`)
      .pluck(`${table}.id`)
  const collections = await linked("order_payment_collection", "payment_collection", "payment_collection_id")
  if (collections.length) {
    const payments = trx("payment").select("id").whereIn("payment_collection_id", collections)
    await trx("refund").whereIn("payment_id", payments).delete()
    await trx("capture").whereIn("payment_id", payments).delete()
    await trx("payment").whereIn("payment_collection_id", collections).delete()
    await trx("payment_session").whereIn("payment_collection_id", collections).delete()
    await trx("order_payment_collection").whereIn("payment_collection_id", collections).delete()
    await trx("payment_collection").whereIn("id", collections).delete()
  }
  const fulfillments = await linked("order_fulfillment", "fulfillment", "fulfillment_id")
  if (fulfillments.length) {
    await trx("fulfillment_item").whereIn("fulfillment_id", fulfillments).delete()
    await trx("fulfillment_label").whereIn("fulfillment_id", fulfillments).delete()
    await trx("order_fulfillment").whereIn("fulfillment_id", fulfillments).delete()
    await trx("fulfillment").whereIn("id", fulfillments).delete()
  }
}

/** Orders that got a payment, refund or fulfillment in Medusa itself. */
async function changedInMedusa(pg: any, orderIds: string[]): Promise<Set<string>> {
  const own = (link: string, table: string, key: string): Promise<string[]> =>
    pg(link)
      .join(table, `${table}.id`, `${link}.${key}`)
      .whereIn(`${link}.order_id`, orderIds)
      .whereNull(`${link}.deleted_at`)
      .whereNull(`${table}.deleted_at`)
      .whereRaw(`${table}.metadata->>'saleor_id' IS NULL`)
      .pluck(`${link}.order_id`)
  const refunded: string[] = await pg("order_payment_collection as l")
    .join("payment as p", "p.payment_collection_id", "l.payment_collection_id")
    .join("refund as r", "r.payment_id", "p.id")
    .whereIn("l.order_id", orderIds)
    .whereNull("l.deleted_at")
    .whereNull("r.deleted_at")
    .whereRaw("r.note IS DISTINCT FROM ?", [REFUND_NOTE])
    .pluck("l.order_id")
  return new Set([
    ...refunded,
    ...(await own("order_payment_collection", "payment_collection", "payment_collection_id")),
    ...(await own("order_fulfillment", "fulfillment", "fulfillment_id")),
  ])
}

/** The Medusa location for a Saleor warehouse, or else one the channel sells from. */
export async function locationPicker(ctx: StepContext) {
  const pg: any = ctx.container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const [locations, warehouses] = await Promise.all([
    resolveLocations(ctx),
    ctx.source.warehouses(),
  ])
  const fallback =
    [...locations.values()][0] ??
    (await pg("stock_location").whereNull("deleted_at").orderBy("created_at").first("id"))?.id
  return (channel: string) =>
    (warehouseId: string | null): string =>
      locations.get(warehouseId ?? "") ??
      warehouses
        .filter((w) => w.channels.includes(channel))
        .flatMap((w) => locations.get(w.id) ?? [])[0] ??
      fallback
}

/**
 * Adds payments and fulfillments to imported orders. The rows are written
 * straight to the database: Medusa's own workflows would contact the payment
 * provider, send events and take the items out of stock a second time.
 *
 * Returns a writer that takes a batch of orders and answers which it changed.
 */
export async function orderHistoryWriter(ctx: StepContext) {
  const { container, report, source, store } = ctx
  const pg: any = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const [entries, locationFor] = await Promise.all([store.load("order"), locationPicker(ctx)])
  const provider =
    (await pg("fulfillment_provider").where({ id: FULFILLMENT_PROVIDER }).first("id"))?.id ?? null

  const write = async (jobs: Job[]) => {
    const ids = jobs.map((j) => j.medusaId)
    await pg.transaction(async (trx: any) => {
      await removeOrderHistory(trx, ids)
      const lines: { order_id: string; id: string; saleor_id: string | null }[] = await trx(
        "order_item as i"
      )
        .join("order_line_item as l", "l.id", "i.item_id")
        .join("order as o", (on: any) =>
          on.on("o.id", "i.order_id").andOn("o.version", "i.version")
        )
        .whereIn("i.order_id", ids)
        .whereNull("i.deleted_at")
        .select("i.order_id", "l.id", trx.raw("l.metadata->>'saleor_id' AS saleor_id"))

      const rows: Rows = Object.fromEntries(TABLES.map((t) => [t, []]))
      const quantities: [string, string, number, number, number][] = []
      for (const job of jobs) {
        const own = lines.flatMap((l) =>
          l.order_id === job.medusaId && l.saleor_id ? [{ id: l.id, saleorId: l.saleor_id }] : []
        )
        if (job.payments) {
          paymentRows(rows, job, job.payments)
        }
        fulfillmentRows(rows, job, own, locationFor(job.order.channel), provider)
        for (const line of own) {
          const quantity = job.fulfillments.quantities.get(line.saleorId) ?? 0
          const { collected } = job.fulfillments
          quantities.push([
            job.medusaId,
            line.id,
            quantity,
            collected ? 0 : quantity,
            collected ? quantity : 0,
          ])
        }
      }
      for (const table of TABLES) {
        for (const batch of chunk(rows[table], 500)) {
          await trx(table).insert(batch)
        }
      }
      const raw = (column: string) =>
        `raw_${column}_quantity = jsonb_build_object('value', v.${column}::text, 'precision', 20)`
      for (const batch of chunk(quantities, 500)) {
        await trx.raw(
          `UPDATE order_item i
           SET fulfilled_quantity = v.fulfilled, ${raw("fulfilled")},
               shipped_quantity = v.shipped, ${raw("shipped")},
               delivered_quantity = v.delivered, ${raw("delivered")}
           FROM (VALUES ${batch.map(() => "(?, ?, ?::numeric, ?::numeric, ?::numeric)").join(", ")})
                  AS v (order_id, item_id, fulfilled, shipped, delivered),
                "order" o
           WHERE i.order_id = v.order_id AND i.item_id = v.item_id
             AND o.id = i.order_id AND o.version = i.version AND i.deleted_at IS NULL`,
          batch.flat()
        )
      }
      for (const job of jobs) {
        await trx("order")
          .where({ id: job.medusaId })
          .update({
            metadata: trx.raw("(metadata - 'saleor_details' - 'saleor_payment_method') || ?::jsonb", [
              JSON.stringify(orderNotes(job)),
            ]),
          })
      }
    })
    await store.save(
      "order",
      jobs.map((j) => ({
        saleor_id: j.order.id,
        medusa_id: j.medusaId,
        data: { history: j.hash },
      }))
    )
  }

  return async (orders: SaleorOrder[]): Promise<{ changed: Set<string>; failed: Set<string> }> => {
    const history = await source.orderHistory(orders.map((o) => o.id))
    const jobs: Job[] = []
    for (const order of orders) {
      const entry = entries.get(order.id)
      const found = history.get(order.id)
      if (!entry || !found) {
        continue
      }
      const payments = planPayments(order, found)
      const fulfillments = planFulfillments(order, found)
      const hash = fingerprint([
        VERSION,
        payments ?? null,
        fulfillments.fulfillments.map((f) => [
          f,
          f.source.lines.map((l) => locationFor(order.channel)(l.warehouseId)),
        ]),
        fulfillments.collected,
        found.details,
      ])
      if (entry.data?.history !== hash) {
        jobs.push({
          order,
          medusaId: entry.medusa_id,
          hash,
          payments,
          fulfillments,
          details: found.details,
        })
      }
    }

    const changed = new Set<string>()
    const failed = new Set<string>()
    const touched = jobs.length
      ? await changedInMedusa(pg, jobs.map((j) => j.medusaId))
      : new Set<string>()
    const ready = jobs.filter((job) => {
      if (touched.has(job.medusaId)) {
        report.warn(
          "It got a payment, refund or fulfillment in Medusa, so the ones from Saleor were not updated.",
          `Order ${job.order.number}`
        )
        return false
      }
      return true
    })
    const attempt = async (batch: Job[]) => {
      await write(batch)
      for (const { order, payments } of batch) {
        changed.add(order.id)
        if (payments?.difference) {
          report.warn(
            `Its payments less refunds add up to ${order.paid + payments.difference}, but Saleor's total for the order is ${order.paid}.`,
            `Order ${order.number}`
          )
        }
      }
    }
    if (ready.length) {
      try {
        await attempt(ready)
      } catch {
        // One bad order fails its batch, so find it by going one at a time.
        for (const job of ready) {
          try {
            await attempt([job])
          } catch (error) {
            failed.add(job.order.id)
            report.fail(error, `Order ${job.order.number}`)
          }
        }
      }
    }
    return { changed, failed }
  }
}
