import { CHANNELS } from "@lib/channels"
import { CategoryLink, listFilledCategories, listProductHandles } from "@lib/data/catalogue"
import { listCollections } from "@lib/data/collections"
import { getBaseURL } from "@lib/util/env"
import type { MetadataRoute } from "next"

// Products change in the backend, and the build may not reach it.
export const dynamic = "force-dynamic"

const handles = (categories: CategoryLink[]): string[] =>
  categories.flatMap(({ handle, children }) => [handle, ...handles(children)])

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { collections } = await listCollections({ fields: "id, handle, title" })
  const channels = await Promise.all(
    CHANNELS.map(async ({ slug }) => {
      const [products, categories] = await Promise.all([
        listProductHandles(slug),
        listFilledCategories(slug),
      ])

      return [
        "",
        "/products",
        "/categories",
        "/contact",
        ...collections.map(({ handle }) => `/collections/${handle}`),
        ...handles(categories).map((handle) => `/categories/${handle}`),
        ...products.map((handle) => `/products/${handle}`),
      ].map((path) => ({
        url: `${getBaseURL()}/${slug}${path.split("/").map(encodeURIComponent).join("/")}`,
      }))
    })
  )

  return channels.flat()
}
