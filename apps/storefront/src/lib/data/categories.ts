import { sdk } from "@lib/config"
import { HttpTypes } from "@medusajs/types"
import { cache } from "react"
import { getCacheOptions } from "./cookies"

const fetchCategories = async (query: Record<string, unknown>) => {
  const next = {
    ...(await getCacheOptions("categories")),
  }

  return sdk.client.fetch<HttpTypes.StoreProductCategoryListResponse>(
    "/store/product-categories",
    { query, next, cache: "force-cache" }
  )
}

export const getCategoryByHandle = async (categoryHandle: string[]) => {
  const { product_categories } = await fetchCategories({
    fields: "*category_children,*parent_category",
    handle: categoryHandle.join("/"),
  })

  return product_categories[0]
}

/** The whole tree, by handle. A product also belongs to the categories above its own. */
export const listCategoryTree = cache(async () => {
  const { product_categories: categories } = await fetchCategories({
    fields: "id,name,handle,rank,parent_category_id",
    limit: 1000,
  })
  const byId = new Map(categories.map((c) => [c.id, c]))

  return {
    withParents: (ids: string[]) => {
      const handles = new Set<string>()
      for (const id of ids) {
        let category = byId.get(id)
        while (category && !handles.has(category.handle)) {
          handles.add(category.handle)
          category = byId.get(category.parent_category_id ?? "")
        }
      }
      return Array.from(handles)
    },
    childrenOf: (handle: string | null) =>
      categories
        .filter(
          ({ parent_category_id: parent }) =>
            (parent ? byId.get(parent)?.handle : null) === handle
        )
        .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)),
  }
})
