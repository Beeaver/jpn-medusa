import { ContainerRegistrationKeys, generateEntityId } from "@medusajs/framework/utils"
import { resolveTargets, StepContext } from "../context"
import { chunk, sameItems } from "../transform"
import { locationPicker } from "./order-history"

type OpenLine = {
  line_item_id: string
  saleor_line_id: string
  sales_channel_id: string
  inventory_item_id: string
  quantity: number
}

type Reservation = {
  line_item_id: string
  inventory_item_id: string
  location_id: string
  quantity: number
}

export const levelKey = (item: string, location: string) => `${item}|${location}`

/** What the imported orders still have to hand over, as Medusa has it now. */
export async function openLines(pg: any): Promise<OpenLine[]> {
  const rows = await pg("order as o")
    .join("order_item as i", (on: any) =>
      on.on("i.order_id", "o.id").andOn("i.version", "o.version")
    )
    .join("order_line_item as l", "l.id", "i.item_id")
    .join("product_variant as v", "v.id", "l.variant_id")
    .join("product_variant_inventory_item as vi", "vi.variant_id", "v.id")
    .where("o.status", "pending")
    .where("v.manage_inventory", true)
    .whereRaw("o.metadata->>'saleor_id' IS NOT NULL")
    .whereRaw("l.metadata->>'saleor_id' IS NOT NULL")
    .whereRaw("i.quantity > i.fulfilled_quantity")
    .whereNull("o.deleted_at")
    .whereNull("i.deleted_at")
    .whereNull("v.deleted_at")
    .whereNull("vi.deleted_at")
    .select(
      "l.id as line_item_id",
      pg.raw("l.metadata->>'saleor_id' AS saleor_line_id"),
      "o.sales_channel_id",
      "vi.inventory_item_id",
      pg.raw("(i.quantity - i.fulfilled_quantity)::float AS quantity")
    )
  return rows
}

/**
 * What is set aside for imported orders, replaced copies included. Some of it
 * is Medusa's own work: canceling a fulfillment sets the item aside again.
 */
const savedReservations = (trx: any): Promise<(Reservation & { id: string })[]> =>
  trx("reservation_item as r")
    .join("order_line_item as l", "l.id", "r.line_item_id")
    .whereRaw("l.metadata->>'saleor_id' IS NOT NULL")
    .whereNull("r.deleted_at")
    .select(
      "r.id",
      "r.line_item_id",
      "r.inventory_item_id",
      "r.location_id",
      trx.raw("r.quantity::float AS quantity")
    )

/** How much of each stock level is set aside for imported orders. */
export async function reservedForOrders(pg: any): Promise<Map<string, number>> {
  const reserved = new Map<string, number>()
  for (const r of await savedReservations(pg)) {
    const key = levelKey(r.inventory_item_id, r.location_id)
    reserved.set(key, (reserved.get(key) ?? 0) + r.quantity)
  }
  return reserved
}

/**
 * Sets stock aside for imported orders that are still open. Medusa refuses to
 * fulfill an item without a reservation.
 *
 * The import counts stock without what Saleor had promised to orders, so a
 * reservation also adds its quantity to the stock: what the shop can still sell
 * stays the same, and fulfilling the order takes out both.
 */
export async function reserveOpenOrders(ctx: StepContext): Promise<void> {
  const pg: any = ctx.container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const [lines, warehouses, targets, locationFor] = await Promise.all([
    openLines(pg),
    ctx.source.allocations(),
    resolveTargets(ctx),
    locationPicker(ctx),
  ])
  const channelOf = new Map(targets.map((t) => [t.salesChannelId, t.slug]))
  const wanted: Reservation[] = lines.map((line) => ({
    line_item_id: line.line_item_id,
    inventory_item_id: line.inventory_item_id,
    location_id: locationFor(channelOf.get(line.sales_channel_id) ?? "")(
      warehouses.get(line.saleor_line_id) ?? null
    ),
    quantity: line.quantity,
  }))

  await pg.transaction(async (trx: any) => {
    const saved = await savedReservations(trx)
    const { added, removed } = sameItems(wanted, saved, (r) =>
      [r.line_item_id, r.inventory_item_id, r.location_id, r.quantity].join("|")
    )
    const now = new Date()
    for (const batch of chunk(removed, 500)) {
      await trx("reservation_item")
        .whereIn("id", batch.map((r) => r.id))
        .update({ deleted_at: now, updated_at: now })
    }
    for (const batch of chunk(added, 500)) {
      await trx("reservation_item").insert(
        batch.map((r) => ({
          ...r,
          id: generateEntityId(undefined, "resitem"),
          raw_quantity: JSON.stringify({ value: String(r.quantity), precision: 20 }),
          description: "Open order from Saleor",
          created_by: "saleor-migration",
        }))
      )
    }

    const change = new Map<string, Reservation>()
    const count = (r: Reservation, sign: 1 | -1) => {
      const key = levelKey(r.inventory_item_id, r.location_id)
      const total = change.get(key) ?? { ...r, quantity: 0 }
      total.quantity += sign * r.quantity
      change.set(key, total)
    }
    added.forEach((r) => count(r, 1))
    removed.forEach((r) => count(r, -1))
    const raw = (column: string) =>
      `raw_${column} = jsonb_build_object('value', (inventory_level.${column} + excluded.${column})::text, 'precision', 20)`
    for (const { inventory_item_id, location_id, quantity } of change.values()) {
      if (!quantity) {
        continue
      }
      const value = JSON.stringify({ value: String(quantity), precision: 20 })
      await trx.raw(
        `INSERT INTO inventory_level
           (id, inventory_item_id, location_id, stocked_quantity, raw_stocked_quantity,
            reserved_quantity, raw_reserved_quantity, incoming_quantity, raw_incoming_quantity)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, '{"value": "0", "precision": 20}')
         ON CONFLICT (inventory_item_id, location_id) WHERE deleted_at IS NULL DO UPDATE
         SET stocked_quantity = inventory_level.stocked_quantity + excluded.stocked_quantity,
             ${raw("stocked_quantity")},
             reserved_quantity = inventory_level.reserved_quantity + excluded.reserved_quantity,
             ${raw("reserved_quantity")},
             updated_at = now()`,
        [
          generateEntityId(undefined, "ilev"),
          inventory_item_id,
          location_id,
          quantity,
          value,
          quantity,
          value,
        ]
      )
    }
  })
}
