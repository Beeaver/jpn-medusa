import { sdk } from "@lib/config"
import { HttpTypes } from "@medusajs/types"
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

/** Main categories with their direct children, in the order set in the admin. */
export const listTopCategories = async () => {
  const { product_categories } = await fetchCategories({
    fields: "id,name,handle,rank,*category_children",
    parent_category_id: "null",
    limit: 100,
  })

  return product_categories.sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
}

export const getCategoryByHandle = async (categoryHandle: string[]) => {
  const { product_categories } = await fetchCategories({
    fields: "*category_children,*parent_category",
    handle: categoryHandle.join("/"),
  })

  return product_categories[0]
}

/**
 * A category and everything below it. Products are often only in the lowest
 * category, and a main category should list them too.
 */
export const listCategoryTreeIds = async (rootId: string) => {
  const { product_categories } = await fetchCategories({
    fields: "id,parent_category_id",
    limit: 1000,
  })
  const ids = [rootId]

  // Grows while it is read, so it reaches every level.
  for (const id of ids) {
    for (const category of product_categories) {
      if (category.parent_category_id === id && !ids.includes(category.id)) {
        ids.push(category.id)
      }
    }
  }

  return ids
}
