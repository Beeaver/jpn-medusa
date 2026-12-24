import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  createProductsWorkflow,
  createProductVariantsWorkflow,
  deleteProductVariantsWorkflow,
  setProductProductOptionsWorkflow,
  updateProductOptionsWorkflow,
  updateProductsWorkflow,
  updateProductVariantsWorkflow,
} from "@medusajs/medusa/core-flows"
import { MedusaTarget, resolveTargets, StepContext } from "../context"
import { SaleorProduct, SaleorVariant } from "../source"
import { Entry } from "../store"
import {
  assignSkus,
  buildPrices,
  chunk,
  fingerprint,
  handleFromSlug,
  isListed,
  mediaUrl,
  PriceInput,
  richTextToPlain,
  sizeValues,
} from "../transform"
import { MigrationError } from "../types"
import { isCollectionListed } from "./catalog"

const SIZE = "Size"
const CREATE_BATCH = 10

/** Products carry one tag per Saleor collection; Medusa allows one collection each. */
export const collectionTag = (handle: string) => `collection:${handle}`

type VariantPayload = {
  title: string
  sku: string | null
  manage_inventory: boolean
  allow_backorder: boolean
  weight: number | null
  variant_rank: number
  options: Record<string, string>
  prices: PriceInput[]
  metadata: Record<string, unknown>
}

type ProductPayload = {
  product: Record<string, unknown> & { handle: string; external_id: string }
  sizes: string[]
  variants: VariantPayload[]
}

/** Everything a product refers to, looked up once per run. */
export type ProductBuilder = {
  products: SaleorProduct[]
  build: (product: SaleorProduct) => ProductPayload
  /** Saleor image id -> address of the copy in Medusa's own storage. */
  images: Map<string, Entry>
}

/** Where copied images go now. A copy made for another storage is made again. */
export const storageKey = () => process.env.S3_BUCKET || "local"

export const imageHash = (path: string) => `${storageKey()}:${path}`

export async function prepareProducts(
  ctx: StepContext,
  { report: withWarnings }: { report: boolean }
): Promise<ProductBuilder> {
  const { container, report, settings, source, store } = ctx
  const targets = await resolveTargets(ctx)
  const products = await source.products()
  const collections = (await source.collections()).filter((c) =>
    isCollectionListed(c, settings.channels)
  )
  const [categoryIds, collectionIds, images] = await Promise.all([
    store.load("category"),
    store.load("collection"),
    store.load("image"),
  ])

  const { skus, duplicates } = assignSkus(
    products
      .flatMap((p) => p.variants)
      .sort((a, b) => Number(a.id) - Number(b.id))
  )
  if (withWarnings && duplicates) {
    report.warn(
      `${duplicates} SKUs were used more than once in Saleor. They got a number at the end; the old SKU is kept in the variant's metadata.`
    )
  }

  // A product in several collections belongs, in Medusa, to the smallest one.
  const collectionSize = new Map<string, number>()
  products.forEach((p) =>
    p.collectionIds.forEach((id) =>
      collectionSize.set(id, (collectionSize.get(id) ?? 0) + 1)
    )
  )
  const collectionById = new Map(
    collections
      .filter((c) => collectionIds.has(c.id))
      .map((c) => [c.id, { ...c, handle: handleFromSlug(c.slug) }])
  )
  const tagIds = await ensureTags(
    container,
    [...collectionById.values()].map((c) => collectionTag(c.handle))
  )

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: profiles } = await query.graph({
    entity: "shipping_profile",
    fields: ["id"],
  })

  const imageUrl = (id: string, path: string) => {
    const copy = images.get(id)
    if (copy?.hash === imageHash(path)) {
      return copy.data!.url as string
    }
    return /^https?:\/\//.test(path) ? path : mediaUrl(settings.mediaBaseUrl, path)
  }

  const build = (p: SaleorProduct): ProductPayload => {
    const ref = `Product ${p.slug}`
    const listed = targets.filter((t) =>
      p.listings.some((l) => l.channel === t.slug && isListed(l))
    )
    const inCollections = p.collectionIds
      .flatMap((id) => collectionById.get(id) ?? [])
      .sort((a, b) => collectionSize.get(a.id)! - collectionSize.get(b.id)!)
    const urls = p.media.map((m) => imageUrl(m.id, m.path))
    const { sizes, renamed } = sizeValues(p.variants)
    const variants = p.variants.map((v, index) =>
      buildVariant(v, index, sizes.get(v.id)!, skus.get(v.id), targets)
    )

    if (withWarnings) {
      if (!p.variants.length) {
        report.warn("It has no variants in Saleor, so it can't be bought.", ref)
      }
      if (renamed) {
        report.warn(`${renamed} sizes had the same name and got a number.`, ref)
      }
      const unpriced = variants.filter((v) => !v.payload.prices.length).length
      if (unpriced && listed.length) {
        report.warn(`${unpriced} sizes have no price in the chosen channels.`, ref)
      }
      const conflicts = new Set(variants.flatMap((v) => v.conflicts))
      if (conflicts.size) {
        report.warn(
          `Its price differs in ${[...conflicts].join(", ")}. Channels in the same region share one price in Medusa, so the price from ${targets[0].slug} is used.`,
          ref
        )
      }
      if (p.categoryId && !categoryIds.has(p.categoryId)) {
        report.warn("Its category wasn't imported.", ref)
      }
    }

    return {
      product: {
        title: p.name,
        handle: handleFromSlug(p.slug),
        description: richTextToPlain(p.description),
        status: listed.length ? ProductStatus.PUBLISHED : ProductStatus.DRAFT,
        external_id: p.id,
        weight: p.weight === null ? null : Math.round(p.weight),
        collection_id: inCollections.length
          ? collectionIds.get(inCollections[0].id)!.medusa_id
          : null,
        category_ids: [categoryIds.get(p.categoryId ?? "")?.medusa_id].filter(Boolean),
        tag_ids: inCollections.map((c) => tagIds.get(collectionTag(c.handle))!),
        images: urls.map((url) => ({ url })),
        thumbnail: urls[0] ?? null,
        sales_channels: listed.map((t) => ({ id: t.salesChannelId })),
        shipping_profile_id: profiles[0].id,
        metadata: {
          saleor_id: p.id,
          saleor_type: p.type,
          seo_title: p.seoTitle || null,
          seo_description: p.seoDescription || null,
        },
      },
      sizes: variants.length ? variants.map((v) => v.payload.title) : ["One size"],
      variants: variants.map((v) => v.payload),
    }
  }

  return { products, build, images }
}

function buildVariant(
  v: SaleorVariant,
  index: number,
  size: string,
  sku: string | undefined,
  targets: MedusaTarget[]
): { payload: VariantPayload; conflicts: string[] } {
  const { prices, conflicts } = buildPrices(v.listings, targets)
  return {
    conflicts,
    payload: {
      title: size,
      sku: sku ?? null,
      manage_inventory: v.trackInventory,
      allow_backorder: false,
      weight: v.weight === null ? null : Math.round(v.weight),
      variant_rank: index,
      options: { [SIZE]: size },
      prices,
      metadata: { saleor_id: v.id, saleor_sku: v.sku },
    },
  }
}

async function ensureTags(
  container: MedusaContainer,
  values: string[]
): Promise<Map<string, string>> {
  const productModule = container.resolve(Modules.PRODUCT)
  if (!values.length) {
    return new Map()
  }
  const found = await productModule.listProductTags({ value: values }, { take: null as any })
  const missing = values.filter((v) => !found.some((t) => t.value === v))
  const created = missing.length
    ? await productModule.createProductTags(missing.map((value) => ({ value })))
    : []
  return new Map([...found, ...created].map((t) => [t.value, t.id]))
}

export async function importProducts(ctx: StepContext): Promise<void> {
  const { container, report, store } = ctx
  if (!ctx.settings.mediaBaseUrl) {
    throw new MigrationError("Enter the image address in the settings first.")
  }
  const { products, build } = await prepareProducts(ctx, { report: true })
  const entries = await store.load("product")
  await store.load("variant")
  report.total(products.length)

  // Products Medusa already has, from an interrupted run or added by hand.
  const productModule = container.resolve(Modules.PRODUCT)
  const unknown = products.filter((p) => !entries.has(p.id))
  const adopt = new Map<string, string>()
  for (const batch of chunk(unknown, 200)) {
    const [byId, byHandle] = await Promise.all([
      productModule.listProducts(
        { external_id: batch.map((p) => p.id) } as any,
        { select: ["id", "external_id"], take: null as any }
      ),
      productModule.listProducts(
        { handle: batch.map((p) => handleFromSlug(p.slug)) },
        { select: ["id", "handle"], take: null as any }
      ),
    ])
    for (const p of batch) {
      const match =
        byId.find((m) => m.external_id === p.id) ??
        byHandle.find((m) => m.handle === handleFromSlug(p.slug))
      if (match) {
        adopt.set(p.id, match.id)
      }
    }
  }

  const create: { source: SaleorProduct; payload: ProductPayload; hash: string }[] = []
  for (const p of products) {
    report.checkpoint()
    const payload = build(p)
    const hash = fingerprint(payload)
    const entry = entries.get(p.id)
    if (entry?.hash === hash) {
      report.add("unchanged")
      continue
    }
    const medusaId = entry?.medusa_id ?? adopt.get(p.id)
    if (!medusaId) {
      create.push({ source: p, payload, hash })
      continue
    }
    try {
      await updateProduct(ctx, medusaId, payload)
      await store.save("product", [{ saleor_id: p.id, medusa_id: medusaId, hash }])
      report.add("updated")
    } catch (error) {
      report.fail(error, `Product ${p.slug}`)
    }
  }

  for (const batch of chunk(create, CREATE_BATCH)) {
    report.checkpoint()
    try {
      await createProducts(ctx, batch)
      report.add("created", batch.length)
    } catch {
      // Something in the batch is wrong; the workflow undid all of it. One at
      // a time, only the faulty product fails.
      for (const item of batch) {
        report.checkpoint()
        try {
          await createProducts(ctx, [item])
          report.add("created")
        } catch (error) {
          report.fail(error, `Product ${item.source.slug}`)
        }
      }
    }
  }

  await retireMissing(ctx, new Set(products.map((p) => p.id)))
}

async function createProducts(
  ctx: StepContext,
  items: { source: SaleorProduct; payload: ProductPayload; hash: string }[]
): Promise<void> {
  const { result } = await createProductsWorkflow(ctx.container).run({
    input: {
      products: items.map(({ payload }) => ({
        ...payload.product,
        options: [{ title: SIZE, values: payload.sizes }],
        variants: payload.variants,
      })) as any,
    },
  })
  await ctx.store.save(
    "variant",
    result.flatMap((p) =>
      p.variants.map((v) => ({
        saleor_id: v.metadata!.saleor_id as string,
        medusa_id: v.id,
      }))
    )
  )
  await ctx.store.save(
    "product",
    items.map(({ source, hash }) => ({
      saleor_id: source.id,
      medusa_id: result.find((p) => p.external_id === source.id)!.id,
      hash,
    }))
  )
}

/** Brings an existing product in line with Saleor, keeping ids so carts and orders hold. */
export async function updateProduct(
  ctx: StepContext,
  id: string,
  payload: ProductPayload
): Promise<void> {
  const { container, store } = ctx
  const productModule = container.resolve(Modules.PRODUCT)
  const current = await productModule.retrieveProduct(id, {
    relations: ["options", "options.values", "variants", "variants.options"],
  })
  const option = current.options.find((o) => o.title === SIZE)
  if (!option || current.options.length !== 1) {
    throw new MigrationError(
      "Medusa already has a different product at this address, with other options than Size. Rename or delete it in Medusa, then retry."
    )
  }

  // Match each size to a variant Medusa has: by Saleor id, then SKU, then name.
  const entries = await store.load("variant")
  const left = new Map(current.variants.map((v) => [v.id, v]))
  const take = (test: (v: (typeof current.variants)[number]) => boolean) => {
    const found = [...left.values()].find(test)
    if (found) {
      left.delete(found.id)
    }
    return found
  }
  const matches = new Map<VariantPayload, string>()
  const rules = [
    (p: VariantPayload) => (v: any) =>
      v.id === entries.get(p.metadata.saleor_id as string)?.medusa_id ||
      v.metadata?.saleor_id === p.metadata.saleor_id,
    (p: VariantPayload) => (v: any) =>
      !v.metadata?.saleor_id && !!p.sku && v.sku === p.sku,
    (p: VariantPayload) => (v: any) =>
      !v.metadata?.saleor_id && v.title === p.title,
  ]
  for (const rule of rules) {
    for (const variant of payload.variants) {
      if (!matches.has(variant)) {
        const found = take(rule(variant))
        if (found) {
          matches.set(variant, found.id)
        }
      }
    }
  }
  // Gone from Saleor. Variants added by hand in Medusa stay.
  const removed = [...left.values()].filter((v) => v.metadata?.saleor_id)

  await updateProductsWorkflow(container).run({
    input: { products: [{ id, ...payload.product }] as any },
  })
  if (removed.length) {
    await deleteProductVariantsWorkflow(container).run({
      input: { ids: removed.map((v) => v.id) },
    })
    await store.remove("variant", removed.map((v) => v.metadata!.saleor_id as string))
  }

  // New sizes first, so the variants below can use them.
  const added = new Set(payload.sizes)
  option.values.forEach((v) => added.delete(v.value))
  if (added.size) {
    await setProductProductOptionsWorkflow(container).run({
      input: {
        product_id: id,
        update: [
          { product_option_id: option.id, add: [...added].map((value) => ({ value })) },
        ],
      },
    })
  }

  const existing = payload.variants.filter((v) => matches.has(v))
  if (existing.length) {
    await updateProductVariantsWorkflow(container).run({
      input: {
        product_variants: existing.map((v) => ({ id: matches.get(v)!, ...v })) as any,
      },
    })
  }
  const create = payload.variants.filter((v) => !matches.has(v))
  if (create.length) {
    const { result } = await createProductVariantsWorkflow(container).run({
      input: { product_variants: create.map((v) => ({ product_id: id, ...v })) as any },
    })
    result.forEach((v: any) => {
      const payloadVariant = create.find(
        (a) => a.metadata.saleor_id === v.metadata?.saleor_id
      )!
      matches.set(payloadVariant, v.id)
    })
  }
  // Then drop sizes nothing uses any more, and put the rest in Saleor's order.
  const kept = [...left.values()]
    .filter((v) => !v.metadata?.saleor_id)
    .flatMap((v) => v.options.map((o) => o.value))
  const values = [...new Set([...payload.sizes, ...kept])]
  const unused = option.values.filter((v) => !values.includes(v.value))
  if (unused.length) {
    await setProductProductOptionsWorkflow(container).run({
      input: {
        product_id: id,
        update: [{ product_option_id: option.id, remove: unused.map((v) => v.id) }],
      },
    })
  }
  if (option.values.map((v) => v.value).join("\n") !== values.join("\n")) {
    await updateProductOptionsWorkflow(container).run({
      input: {
        selector: { id: option.id },
        update: { values, ranks: Object.fromEntries(values.map((v, i) => [v, i])) },
      },
    })
  }

  await store.save(
    "variant",
    payload.variants.map((v) => ({
      saleor_id: v.metadata.saleor_id as string,
      medusa_id: matches.get(v)!,
    }))
  )
}

/** Products deleted in Saleor since an earlier run are hidden, not deleted. */
async function retireMissing(ctx: StepContext, present: Set<string>): Promise<void> {
  const entries = await ctx.store.load("product")
  const gone = [...entries.values()].filter((e) => !present.has(e.saleor_id))
  const productModule = ctx.container.resolve(Modules.PRODUCT)
  for (const batch of chunk(gone, 50)) {
    const published = await productModule.listProducts(
      { id: batch.map((e) => e.medusa_id), status: ProductStatus.PUBLISHED },
      { select: ["id", "handle"], take: null as any }
    )
    if (!published.length) {
      continue
    }
    await updateProductsWorkflow(ctx.container).run({
      input: {
        products: published.map((p) => ({ id: p.id, status: ProductStatus.DRAFT })),
      },
    })
    ctx.report.add("updated", published.length)
    published.forEach((p) =>
      ctx.report.warn("Deleted in Saleor, so it is now a draft in Medusa.", `Product ${p.handle}`)
    )
  }
}
