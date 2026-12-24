import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { resolveTargets, StepContext } from "../context"
import { fingerprint, handleFromSlug, isListed } from "../transform"
import { Check, EntryKind } from "../types"
import { resolveLocations } from "./channels"
import { isCollectionListed } from "./catalog"
import { ordersSince } from "./orders"

const SAMPLE = 20

function sample<T>(items: T[], size: number): T[] {
  const pool = [...items]
  const picked: T[] = []
  while (pool.length && picked.length < size) {
    picked.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0])
  }
  return picked
}

/** Compares Saleor and Medusa: counts, then random products field by field. */
export async function verify(ctx: StepContext): Promise<void> {
  const { container, report, settings, source, store } = ctx
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const targets = await resolveTargets(ctx)
  const products = await source.products()
  const checks: Check[] = []
  const compare = (label: string, expected: unknown, actual: unknown) =>
    checks.push({
      label,
      expected: String(expected),
      actual: String(actual),
      ok: String(expected) === String(actual),
    })

  const expected: [EntryKind, string, string[]][] = [
    ["category", "Categories", (await source.categories()).map((c) => c.id)],
    [
      "collection",
      "Collections",
      (await source.collections())
        .filter((c) => isCollectionListed(c, settings.channels))
        .map((c) => c.id),
    ],
    ["product", "Products", products.map((p) => p.id)],
    ["variant", "Sizes", products.flatMap((p) => p.variants.map((v) => v.id))],
    [
      "order",
      "Orders",
      await source.orderIds(ordersSince(settings.orderMonths), settings.channels),
    ],
  ]
  for (const [kind, label, ids] of expected) {
    const entries = await store.load(kind)
    compare(`${label} in Medusa`, ids.length, ids.filter((id) => entries.has(id)).length)
  }
  compare(
    "Customers in Medusa",
    await source.customerCount(),
    (await store.load("customer")).size
  )

  // Stock per variant, from the warehouses that were mapped.
  const locations = await resolveLocations(ctx)
  const stock = new Map<string, number>()
  for (const row of await source.stock()) {
    if (locations.has(row.warehouseId)) {
      stock.set(row.variantId, (stock.get(row.variantId) ?? 0) + row.available)
    }
  }
  const locationIds = new Set(locations.values())

  const entries = await store.load("product")
  const picked = sample(products.filter((p) => entries.has(p.id)), SAMPLE)
  report.total(picked.length)
  const { data: found } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "handle",
      "status",
      "thumbnail",
      "images.url",
      "sales_channels.id",
      "variants.metadata",
      "variants.manage_inventory",
      "variants.prices.amount",
      "variants.prices.currency_code",
      "variants.prices.price_rules.attribute",
      "variants.inventory_items.inventory.location_levels.location_id",
      "variants.inventory_items.inventory.location_levels.stocked_quantity",
    ],
    filters: { id: picked.map((p) => entries.get(p.id)!.medusa_id) },
  })

  const urls = new Set<string>()
  for (const p of picked) {
    report.checkpoint()
    const medusa = found.find((f) => f.id === entries.get(p.id)!.medusa_id) as any
    const listed = targets.filter((t) =>
      p.listings.some((l) => l.channel === t.slug && isListed(l))
    )
    const price = (v: (typeof p.variants)[number]) =>
      targets
        .map((t) => v.listings.find((l) => l.channel === t.slug)?.amount)
        .find((amount) => amount !== null && amount !== undefined) ?? null
    const byVariant = new Map<string, any>(
      (medusa?.variants ?? []).map((v: any) => [v.metadata?.saleor_id, v])
    )
    const differences = [
      medusa?.title !== p.name && "name",
      medusa?.handle !== handleFromSlug(p.slug) && "address",
      (medusa?.status === "published") !== listed.length > 0 && "published status",
      fingerprint((medusa?.sales_channels ?? []).map((c: any) => c.id).sort()) !==
        fingerprint(listed.map((t) => t.salesChannelId).sort()) && "channels",
      (medusa?.images ?? []).length !== p.media.length && "number of images",
      p.variants.some((v) => {
        const base = byVariant
          .get(v.id)
          ?.prices?.find((x: any) => x.currency_code === targets[0].currency && !x.price_rules?.length)
        return (base ? Number(base.amount) : null) !== price(v)
      }) && "price",
      p.variants.some((v) => {
        const variant = byVariant.get(v.id)
        if (!v.trackInventory) {
          return false
        }
        const levels = (variant?.inventory_items ?? []).flatMap(
          (i: any) => i.inventory?.location_levels ?? []
        )
        const quantity = levels
          .filter((l: any) => locationIds.has(l.location_id))
          .reduce((sum: number, l: any) => sum + Number(l.stocked_quantity), 0)
        return quantity !== (stock.get(v.id) ?? 0)
      }) && "stock",
    ].filter(Boolean)
    if (differences.length) {
      report.warn(`Differs from Saleor in: ${differences.join(", ")}.`, `Product ${p.slug}`)
    }
    report.add(differences.length ? "failed" : "unchanged")
    if (medusa?.thumbnail) {
      urls.add(medusa.thumbnail)
    }
  }
  compare(
    `Random products that match Saleor (${picked.length} checked)`,
    picked.length,
    report.state.unchanged
  )

  const answers = await Promise.all(
    [...urls].map((url) =>
      fetch(url, { method: "HEAD", signal: AbortSignal.timeout(15_000) }).then(
        (r) => r.ok,
        () => false
      )
    )
  )
  compare("Their main images that load", urls.size, answers.filter(Boolean).length)
  report.checks(checks)
}
