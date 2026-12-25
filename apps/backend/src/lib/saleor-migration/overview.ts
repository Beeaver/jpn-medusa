import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { SaleorSource } from "./source"
import { isCollectionListed } from "./steps/catalog"
import { downloadImage } from "./steps/images"
import { paymentMethodName } from "./order-history"
import { ordersSince } from "./steps/orders"
import { MigrationStore } from "./store"
import { assignSkus, isListed, mediaUrl } from "./transform"
import { MigrationSettings, Overview, SaleorWarehouse } from "./types"

/** Where Saleor's images were seen on the live site. The first that works is used. */
const MEDIA_CANDIDATES = [
  "https://jpn-production.s3.ap-south-1.amazonaws.com",
  "https://api.jerseypasalnepal.com/media",
]

/** Looks at Saleor without importing anything. */
export async function buildOverview(
  source: SaleorSource,
  store: MigrationStore,
  settings: MigrationSettings
): Promise<Overview> {
  const { db } = source
  const [channels, warehouses, categories, allCollections, products, staffGroups] = [
    await source.channels(),
    await source.warehouses(),
    await source.categories(),
    await source.collections(),
    await source.products(),
    await source.staffGroups(),
  ]
  const collections = allCollections.filter((c) => isCollectionListed(c, settings.channels))
  const orderIds = await source.orderIds(
    ordersSince(settings.orderMonths),
    settings.channels
  )
  const customers = await source.customerCount()

  const created = db.column("o", "order_order", ["created_at", "created"])
  const changed = db.column("p", "product_product", ["updated_at"])
  const [latest] = await db.query(
    `SELECT (SELECT max(${created}) FROM order_order o) AS order_at,
            (SELECT max(${changed}) FROM product_product p) AS product_at`
  )
  const ordersByChannel = await db.query(
    `SELECT c.slug, count(*)::int AS n FROM order_order o
     JOIN channel_channel c ON c.id = o.channel_id
     WHERE o.status NOT IN ('draft', 'expired') GROUP BY c.slug`
  )
  const stock = await source.stock()

  const variants = products.flatMap((p) => p.variants)
  const media = products.flatMap((p) => p.media)
  const chosen = new Set(settings.channels)
  const prices = (v: (typeof variants)[number]) => v.listings.filter((l) => chosen.has(l.channel))

  const kinds = [
    ["category", "Categories", categories.map((c) => c.id)],
    ["collection", "Collections", collections.map((c) => c.id)],
    ["product", "Products", products.map((p) => p.id)],
    ["variant", "Sizes", variants.map((v) => v.id)],
    ["image", "Images copied to Medusa", media.map((m) => m.id)],
    ["order", "Orders", orderIds],
  ] as const
  const counts: Overview["counts"] = []
  for (const [kind, label, ids] of kinds) {
    const entries = await store.load(kind)
    counts.push({
      kind,
      label,
      total: ids.length,
      migrated: (ids as readonly string[]).filter((id) => entries.has(id)).length,
    })
  }
  counts.splice(-1, 0, {
    kind: "customer",
    label: "Customers",
    total: customers,
    migrated: Math.min(customers, (await store.load("customer")).size),
  })

  const publishedCollections = new Set(collections.map((c) => c.id))
  const inSeveral = products.filter(
    (p) => p.collectionIds.filter((id) => publishedCollections.has(id)).length > 1
  ).length
  const hidden = products.filter(
    (p) => !p.listings.some((l) => chosen.has(l.channel) && isListed(l))
  ).length
  const notForSale = products.filter((p) =>
    p.listings.some((l) => chosen.has(l.channel) && isListed(l) && !l.isAvailable)
  ).length
  const onSale = variants.filter((v) =>
    prices(v).some((l) => l.discounted !== null && l.amount !== null && l.discounted < l.amount)
  ).length
  const { duplicates } = assignSkus(variants)
  const vouchers = db.has("discount_voucher")
    ? await source.count(
        `SELECT count(*) AS n FROM discount_voucher WHERE start_date <= now() AND (end_date IS NULL OR end_date > now())`
      )
    : 0
  const giftCards = db.has("giftcard_giftcard")
    ? await source.count(
        `SELECT count(*) AS n FROM giftcard_giftcard WHERE is_active AND current_balance_amount > 0`
      )
    : 0

  const gateways = await source.paymentGateways()
  const methods = new Map<string, number>()
  for (const { gateway, payments } of gateways) {
    const name = paymentMethodName(gateway)
    methods.set(name, (methods.get(name) ?? 0) + payments)
  }

  const plugins = await source.paymentPlugins()

  const notes = [
    plugins.length > 0 && `Payment plugins switched on in Saleor: ${plugins.join(", ")}.`,
    methods.size > 0 &&
      `Payments in Saleor, by gateway: ${[...methods].map(([name, n]) => `${name} (${n})`).join(", ")}.`,
    hidden && `${hidden} products aren't published in the chosen channels. They come over as drafts.`,
    notForSale &&
      `${notForSale} published products aren't available for purchase in Saleor. Medusa has no such setting, so customers could buy them if they have stock.`,
    inSeveral &&
      `${inSeveral} products are in more than one collection. Medusa allows one, so each product also gets a tag for every collection.`,
    onSale &&
      `${onSale} sizes have a sale price in Saleor. Only the regular price is imported.`,
    duplicates && `${duplicates} SKUs are used more than once. They get a number at the end.`,
    vouchers && `${vouchers} vouchers are active in Saleor. They are only kept in the archive.`,
    giftCards && `${giftCards} gift cards still have money on them. They are only kept in the archive.`,
  ].filter((n): n is string => !!n)

  return {
    checkedAt: new Date().toISOString(),
    latestOrderAt: latest.order_at?.toISOString() ?? null,
    latestProductChangeAt: latest.product_at?.toISOString() ?? null,
    channels: channels.map((c) => ({
      ...c,
      products: products.filter((p) =>
        p.listings.some((l) => l.channel === c.slug && isListed(l))
      ).length,
      orders: ordersByChannel.find((o) => o.slug === c.slug)?.n ?? 0,
    })),
    warehouses: warehouses.map((w) => ({
      ...w,
      variants: stock.filter((s) => s.warehouseId === w.id && s.available > 0).length,
    })),
    counts,
    staffGroups,
    notes,
  }
}

/** Sensible first settings: active channels, and warehouses matched by place. */
export async function defaultSettings(
  container: MedusaContainer,
  source: SaleorSource
): Promise<MigrationSettings> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: locations } = await query.graph({
    entity: "stock_location",
    fields: ["id", "name", "address.city"],
  })
  const words = (...texts: (string | null | undefined)[]) =>
    new Set(texts.join(" ").toLowerCase().match(/[a-z]{4,}/g) ?? [])
  const guess = (w: SaleorWarehouse) => {
    const place = words(w.name, w.city, w.street)
    const scored = locations
      .map((l) => ({
        id: l.id,
        score: [...words(l.name, l.address?.city)].filter((word) => place.has(word)).length,
      }))
      .sort((a, b) => b.score - a.score)
    return scored[0]?.score && scored[0].score !== scored[1]?.score ? scored[0].id : "new"
  }
  const warehouses = await source.warehouses()
  return {
    channels: (await source.channels()).filter((c) => c.isActive).map((c) => c.slug),
    warehouses: Object.fromEntries(warehouses.map((w) => [w.id, guess(w)])),
    mediaBaseUrl: await findMediaBase(source),
    orderMonths: 240,
  }
}

async function samplePaths(source: SaleorSource): Promise<string[]> {
  const rows = await source.db.query(
    `SELECT m.image AS path FROM product_productmedia m
     WHERE m.type = 'IMAGE' AND coalesce(m.image, '') <> '' ORDER BY m.id DESC LIMIT 3`
  )
  return rows.map((r) => r.path)
}

/** How many of three recent product images load from this address. */
export async function testMediaBase(
  source: SaleorSource,
  base: string
): Promise<{ loaded: number; tried: number }> {
  const paths = await samplePaths(source)
  const results = await Promise.all(
    paths.map((path) =>
      downloadImage(mediaUrl(base, path)).then(
        () => true,
        () => false
      )
    )
  )
  return { loaded: results.filter(Boolean).length, tried: paths.length }
}

async function findMediaBase(source: SaleorSource): Promise<string> {
  for (const base of MEDIA_CANDIDATES) {
    const { loaded, tried } = await testMediaBase(source, base)
    if (tried && loaded === tried) {
      return base
    }
  }
  return ""
}
