import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { StepContext } from "../context"
import { chunk } from "../transform"
import { MigrationError } from "../types"
import { resolveLocations } from "./channels"
import { levelKey as key, reservedForOrders } from "./reservations"

const BATCH = 200

/**
 * Sets each size's stock to what Saleor can still sell, plus what is set aside
 * for its open orders. Safe to repeat until Medusa sells: it overwrites stock.
 */
export async function importStock(ctx: StepContext): Promise<void> {
  const { container, report, source, store } = ctx
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const inventory = container.resolve(Modules.INVENTORY)

  const variants = await store.load("variant")
  if (!variants.size) {
    throw new MigrationError("Import the products first.")
  }
  const locations = await resolveLocations(ctx)
  if (!locations.size) {
    throw new MigrationError("Choose a Medusa stock location for at least one warehouse.")
  }

  const links: { variant_id: string; inventory_item_id: string }[] = await pg(
    "product_variant_inventory_item"
  )
    .select("variant_id", "inventory_item_id")
    .whereNull("deleted_at")
  const itemOf = new Map(links.map((l) => [l.variant_id, l.inventory_item_id]))

  const reserved = await reservedForOrders(pg)
  // Several Saleor warehouses may share one Medusa location.
  const wanted = new Map<string, { item: string; location: string; quantity: number }>()
  for (const variant of variants.values()) {
    const item = itemOf.get(variant.medusa_id)
    if (item) {
      for (const location of new Set(locations.values())) {
        const quantity = reserved.get(key(item, location)) ?? 0
        wanted.set(key(item, location), { item, location, quantity })
      }
    }
  }
  let notImported = 0
  for (const row of await source.stock()) {
    const location = locations.get(row.warehouseId)
    if (!location) {
      continue
    }
    const variant = variants.get(row.variantId)
    if (!variant) {
      notImported++
      continue
    }
    const item = itemOf.get(variant.medusa_id)
    const target = item && wanted.get(key(item, location))
    if (target) {
      target.quantity += row.available
    }
  }
  if (notImported) {
    report.warn(`${notImported} stock records belong to products that were not imported.`)
  }

  report.total(wanted.size)
  for (const batch of chunk([...wanted.values()], BATCH)) {
    report.checkpoint()
    try {
      const levels = await inventory.listInventoryLevels(
        {
          inventory_item_id: [...new Set(batch.map((b) => b.item))],
          location_id: [...new Set(batch.map((b) => b.location))],
        },
        { take: null as any }
      )
      const byKey = new Map(
        levels.map((l) => [key(l.inventory_item_id, l.location_id), l])
      )
      const create = batch.filter((b) => !byKey.has(key(b.item, b.location)))
      const update = batch.filter((b) => {
        const level = byKey.get(key(b.item, b.location))
        return level && Number(level.stocked_quantity) !== b.quantity
      })
      const input = (b: (typeof batch)[number]) => ({
        inventory_item_id: b.item,
        location_id: b.location,
        stocked_quantity: b.quantity,
      })
      if (create.length) {
        await inventory.createInventoryLevels(create.map(input))
        report.add("created", create.length)
      }
      if (update.length) {
        await inventory.updateInventoryLevels(update.map(input))
        report.add("updated", update.length)
      }
      report.add("unchanged", batch.length - create.length - update.length)
    } catch (error) {
      report.fail(error, `${batch.length} stock records`)
      report.add("failed", batch.length - 1)
    }
  }
}
