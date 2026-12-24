import { Modules } from "@medusajs/framework/utils"
import {
  createCollectionsWorkflow,
  createProductCategoriesWorkflow,
  updateCollectionsWorkflow,
  updateProductCategoriesWorkflow,
} from "@medusajs/medusa/core-flows"
import { StepContext } from "../context"
import { SaleorCollection } from "../source"
import { fingerprint, handleFromSlug, isListed, richTextToPlain } from "../transform"
import { MigrationError } from "../types"

export async function importCategories(ctx: StepContext): Promise<void> {
  const { container, report, source, store } = ctx
  const categories = await source.categories()
  const entries = await store.load("category")
  report.total(categories.length)

  const productModule = container.resolve(Modules.PRODUCT)
  const existing = await productModule.listProductCategories(
    {},
    { select: ["id", "handle", "external_id"], take: null as any }
  )

  // Parents come first, so a parent's Medusa id is known by its children's turn.
  for (const category of categories) {
    report.checkpoint()
    const ref = `Category ${category.slug}`
    try {
      const parent = category.parentId ? entries.get(category.parentId) : undefined
      if (category.parentId && !parent) {
        throw new MigrationError("Its parent category wasn't imported.")
      }
      const data = {
        name: category.name,
        handle: handleFromSlug(category.slug),
        description: richTextToPlain(category.description),
        is_active: true,
        external_id: category.id,
        parent_category_id: parent?.medusa_id ?? null,
        metadata: {
          saleor_id: category.id,
          seo_title: category.seoTitle || null,
          seo_description: category.seoDescription || null,
        },
      }
      const hash = fingerprint(data)
      const entry = entries.get(category.id)
      if (entry?.hash === hash) {
        report.add("unchanged")
        continue
      }
      const medusaId =
        entry?.medusa_id ??
        existing.find((c) => (c as any).external_id === category.id)?.id ??
        existing.find((c) => c.handle === data.handle)?.id

      if (medusaId) {
        await updateProductCategoriesWorkflow(container).run({
          input: { selector: { id: medusaId }, update: data as any },
        })
        await store.save("category", [{ saleor_id: category.id, medusa_id: medusaId, hash }])
        report.add("updated")
      } else {
        const { result } = await createProductCategoriesWorkflow(container).run({
          input: { product_categories: [data as any] },
        })
        await store.save("category", [
          { saleor_id: category.id, medusa_id: result[0].id, hash },
        ])
        report.add("created")
      }
    } catch (error) {
      report.fail(error, ref)
    }
  }
}

/** Medusa collections have no channel, so only collections live in one come over. */
export const isCollectionListed = (collection: SaleorCollection, channels: string[]) =>
  collection.listings.some((l) => channels.includes(l.channel) && isListed(l))

export async function importCollections(ctx: StepContext): Promise<void> {
  const { container, report, settings, source, store } = ctx
  const all = await source.collections()
  const collections = all.filter((c) => isCollectionListed(c, settings.channels))
  const entries = await store.load("collection")
  report.total(collections.length)
  if (collections.length < all.length) {
    report.warn(
      `Left out, because they aren't published in Saleor: ${all
        .filter((c) => !collections.includes(c))
        .map((c) => c.slug)
        .join(", ")}.`
    )
  }

  const productModule = container.resolve(Modules.PRODUCT)
  const existing = await productModule.listProductCollections(
    {},
    { select: ["id", "handle"], take: null as any }
  )

  for (const collection of collections) {
    report.checkpoint()
    try {
      const data = {
        title: collection.name,
        handle: handleFromSlug(collection.slug),
        metadata: {
          saleor_id: collection.id,
          seo_title: collection.seoTitle || null,
          seo_description: collection.seoDescription || null,
        },
      }
      const hash = fingerprint(data)
      const entry = entries.get(collection.id)
      if (entry?.hash === hash) {
        report.add("unchanged")
        continue
      }
      const medusaId =
        entry?.medusa_id ?? existing.find((c) => c.handle === data.handle)?.id
      if (medusaId) {
        await updateCollectionsWorkflow(container).run({
          input: { selector: { id: medusaId }, update: data },
        })
        await store.save("collection", [{ saleor_id: collection.id, medusa_id: medusaId, hash }])
        report.add("updated")
      } else {
        const { result } = await createCollectionsWorkflow(container).run({
          input: { collections: [data] },
        })
        await store.save("collection", [
          { saleor_id: collection.id, medusa_id: result[0].id, hash },
        ])
        report.add("created")
      }
    } catch (error) {
      report.fail(error, `Collection ${collection.slug}`)
    }
  }
}
