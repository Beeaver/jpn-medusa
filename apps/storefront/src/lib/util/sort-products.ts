import { HttpTypes } from "@medusajs/types"
import { SortOptions } from "@modules/store/components/refinement-list/sort-products"

export type SortableProduct = Pick<
  HttpTypes.StoreProduct,
  "id" | "created_at" | "variants"
>

/** The lowest price of a product, or undefined when it has none here. */
function getLowestPrice({ variants }: SortableProduct) {
  const prices = (variants ?? []).flatMap(
    (variant) => variant.calculated_price?.calculated_amount ?? []
  )
  return prices.length ? Math.min(...prices) : undefined
}

/**
 * Sorts by price or by newest first. Products without a price come last, and
 * equal ones keep a fixed order, so that no product shows on two pages.
 */
export function sortProducts(
  products: SortableProduct[],
  sortBy: SortOptions
): SortableProduct[] {
  const direction = sortBy === "price_desc" ? -1 : 1
  const entries = products.map((product) => ({
    product,
    price: getLowestPrice(product),
    created: new Date(product.created_at ?? 0).getTime(),
  }))

  return entries
    .sort((a, b) => {
      if (sortBy !== "created_at" && a.price !== b.price) {
        if (a.price === undefined) return 1
        if (b.price === undefined) return -1
        return (a.price - b.price) * direction
      }
      return b.created - a.created || a.product.id.localeCompare(b.product.id)
    })
    .map(({ product }) => product)
}
