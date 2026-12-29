import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { resolveTargets, StepContext } from "../context"
import { SaleorAddress, SaleorOrder } from "../source"
import { chunk, fingerprint, orderStatus } from "../transform"
import { addressFields } from "./customers"
import { orderHistoryWriter, removeOrderHistory } from "./order-history"
import { reserveOpenOrders } from "./reservations"

const BATCH = 100
const CENT = 0.005

const round = (value: number) => Math.round(value * 1000) / 1000

export function ordersSince(months: number, now = new Date()): Date {
  const since = new Date(now)
  since.setMonth(since.getMonth() - months)
  return since
}

/**
 * Lines, shipping and discounts that add up to the Saleor total. Saleor's
 * total wins: a lower one becomes a discount, a higher one an extra line.
 */
export function orderAmounts(order: SaleorOrder) {
  const items = order.lines.map((l) => ({
    line: l,
    total: round(l.unitPrice * l.quantity),
    discount: 0,
  }))
  let shippingDiscount = 0
  const sum = items.reduce((s, i) => s + i.total, 0) + order.shippingPrice
  const difference = round(order.total - sum)
  let discount = difference < -CENT ? -difference : 0
  for (const item of items) {
    item.discount = round(Math.min(discount, item.total))
    discount = round(discount - item.discount)
  }
  shippingDiscount = round(Math.min(discount, order.shippingPrice))
  return { items, shippingDiscount, extra: difference > CENT ? difference : 0 }
}

/**
 * Order history. Written straight to the order module: no emails, and what the
 * shop can sell stays the same. Payments and fulfillments follow, see
 * ./order-history, then the stock for open orders, see ./reservations.
 */
export async function importOrders(ctx: StepContext): Promise<void> {
  const { container, report, settings, source, store } = ctx
  const orders = container.resolve(Modules.ORDER)
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const targets = new Map((await resolveTargets(ctx)).map((t) => [t.slug, t]))
  const [entries, customers, variants, products] = await Promise.all([
    store.load("order"),
    store.load("customer"),
    store.load("variant"),
    source.products(),
  ])
  const productEntries = await store.load("product")
  const productOf = new Map(
    products.flatMap((p) =>
      p.variants.map((v) => [v.id, productEntries.get(p.id)?.medusa_id] as const)
    )
  )

  const writeHistory = await orderHistoryWriter(ctx)

  const ids = await source.orderIds(ordersSince(settings.orderMonths), settings.channels)
  report.total(ids.length)

  const build = (
    o: SaleorOrder,
    addresses: Map<string, SaleorAddress>
  ): Record<string, any> => {
    const target = targets.get(o.channel)!
    const { items, shippingDiscount, extra } = orderAmounts(o)
    const address = (id: string | null) => {
      const found = id ? addresses.get(id) : undefined
      return found ? addressFields(found) : undefined
    }
    return {
      region_id: target.regionId,
      sales_channel_id: target.salesChannelId,
      customer_id: o.userId ? customers.get(o.userId)?.medusa_id : undefined,
      email: o.email || null,
      currency_code: o.currency,
      status: orderStatus(o.status),
      no_notification: true,
      shipping_address: address(o.shippingAddressId),
      billing_address: address(o.billingAddressId),
      items: [
        ...items.map(({ line, discount }) => ({
          title: line.productName,
          subtitle: line.variantName || undefined,
          product_title: line.productName,
          variant_title: line.variantName || undefined,
          variant_sku: line.sku || undefined,
          variant_id: variants.get(line.variantId ?? "")?.medusa_id,
          product_id: productOf.get(line.variantId ?? ""),
          quantity: line.quantity,
          unit_price: line.unitPrice,
          is_tax_inclusive: true,
          is_custom_price: true,
          metadata: { saleor_id: line.id, saleor_fulfilled: line.fulfilled },
          adjustments: discount
            ? [{ amount: discount, code: "SALEOR", is_tax_inclusive: true }]
            : [],
        })),
        ...(extra
          ? [
              {
                title: "Other charges",
                quantity: 1,
                unit_price: extra,
                is_tax_inclusive: true,
                is_custom_price: true,
                requires_shipping: false,
              },
            ]
          : []),
      ],
      shipping_methods:
        o.shippingName || o.shippingPrice
          ? [
              {
                name: o.shippingName || "Delivery",
                amount: o.shippingPrice,
                is_tax_inclusive: true,
                adjustments: shippingDiscount
                  ? [{ amount: shippingDiscount, code: "SALEOR", is_tax_inclusive: true }]
                  : [],
              },
            ]
          : [],
      transactions:
        o.paid > 0
          ? [{ amount: o.paid, currency_code: o.currency, reference: "saleor" }]
          : [],
      metadata: {
        saleor_id: o.id,
        saleor_number: o.number,
        saleor_status: o.status,
        saleor_payment_status: o.chargeStatus,
        ...(o.customerNote ? { customer_note: o.customerNote } : {}),
      },
    }
  }

  const create = async (batch: { source: SaleorOrder; payload: any; hash: string }[]) => {
    const created = await orders.createOrders(batch.map((b) => b.payload))
    const pairs = batch.map((b) => ({
      ...b,
      medusa: created.find((c) => c.metadata?.saleor_id === b.source.id)!,
    }))
    for (const { source: o, medusa } of pairs) {
      // The order keeps its Saleor number and date, which the module sets itself.
      const number = /^\d{1,9}$/.test(o.number) ? Number(o.number) : undefined
      await pg("order")
        .where({ id: medusa.id })
        .update({
          created_at: o.createdAt,
          ...(number ? { display_id: number } : {}),
        })
      if (Math.abs(Number(medusa.total) - o.total) > 0.01) {
        report.warn(
          `Its total is ${Number(medusa.total)} in Medusa and ${o.total} in Saleor.`,
          `Order ${o.number}`
        )
      }
    }
    await store.save(
      "order",
      pairs.map((p) => ({
        saleor_id: p.source.id,
        medusa_id: p.medusa.id,
        hash: p.hash,
        data: null,
      }))
    )
  }

  // Orders that exist in Medusa but were not recorded, after an interruption.
  const recover = async (saleorIds: string[]) => {
    const unknown = saleorIds.filter((id) => !entries.has(id))
    if (!unknown.length) {
      return
    }
    const found: { id: string; saleor_id: string }[] = await pg("order")
      .select("id", pg.raw("metadata->>'saleor_id' as saleor_id"))
      .whereRaw("metadata->>'saleor_id' = ANY(?)", [unknown])
      .whereNull("deleted_at")
    await store.save(
      "order",
      found.map((f) => ({ saleor_id: f.saleor_id, medusa_id: f.id, hash: null }))
    )
  }

  for (const batchIds of chunk(ids, BATCH)) {
    report.checkpoint()
    const batch = await source.orders(batchIds)
    const addresses = await source.addresses(
      batch.flatMap((o) => [o.shippingAddressId, o.billingAddressId].filter((id) => id !== null))
    )

    await recover(batch.map((o) => o.id))

    const outcome = new Map<string, "created" | "updated" | "unchanged">()
    const fresh: { source: SaleorOrder; payload: any; hash: string }[] = []
    for (const o of batch) {
      const payload = build(o, addresses)
      const hash = fingerprint(payload)
      const entry = entries.get(o.id)
      if (entry?.hash === hash) {
        outcome.set(o.id, "unchanged")
      } else if (entry) {
        try {
          // Changed in Saleor since: replace the copy, so it exists once.
          await orders.softDeleteOrders([entry.medusa_id])
          const replaced = entry.medusa_id
          await create([{ source: o, payload, hash }])
          // Leftovers of a deleted order do no harm; failing here would bring it back.
          await removeOrderHistory(pg, [replaced]).catch(() => {})
          outcome.set(o.id, "updated")
        } catch (error) {
          await orders.restoreOrders([entry.medusa_id]).catch(() => {})
          report.fail(error, `Order ${o.number}`)
        }
      } else {
        fresh.push({ source: o, payload, hash })
      }
    }
    if (fresh.length) {
      try {
        await create(fresh)
        fresh.forEach((f) => outcome.set(f.source.id, "created"))
      } catch {
        await recover(fresh.map((f) => f.source.id))
        for (const item of fresh) {
          if (entries.has(item.source.id)) {
            outcome.set(item.source.id, "created")
            continue
          }
          try {
            await create([item])
            outcome.set(item.source.id, "created")
          } catch (error) {
            report.fail(error, `Order ${item.source.number}`)
          }
        }
      }
    }

    const { changed, failed } = await writeHistory(batch.filter((o) => outcome.has(o.id)))
    for (const [id, result] of outcome) {
      if (!failed.has(id)) {
        report.add(result === "unchanged" && changed.has(id) ? "updated" : result)
      }
    }
  }

  // Photos for the order pages. Not part of the payload above: a new photo would
  // change its fingerprint and replace the order.
  await pg.raw(
    `UPDATE order_line_item AS line SET thumbnail = product.thumbnail
     FROM product
     WHERE product.id = line.product_id
       AND line.metadata->>'saleor_id' IS NOT NULL
       AND line.thumbnail IS DISTINCT FROM product.thumbnail`
  )

  await reserveOpenOrders(ctx)

  // New Medusa orders continue well after Saleor's numbers, so none repeat.
  await pg.raw(
    `SELECT setval(pg_get_serial_sequence('"order"', 'display_id'),
       greatest((SELECT max(display_id) FROM "order" WHERE metadata->>'saleor_id' IS NOT NULL) + 1000,
                nextval(pg_get_serial_sequence('"order"', 'display_id'))))
     WHERE EXISTS (SELECT 1 FROM "order" WHERE metadata->>'saleor_id' IS NOT NULL)`
  )
}
