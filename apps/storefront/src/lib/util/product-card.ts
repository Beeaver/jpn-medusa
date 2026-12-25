import type { ProductCard } from "@lib/catalogue/filters"
import { HttpTypes } from "@medusajs/types"
import { getDisplayPrice, isSoldOut } from "./xsite"

/** The card of a product, or null when it has no price in this channel. */
export function toProductCard(
  product: HttpTypes.StoreProduct
): ProductCard | null {
  const price = getDisplayPrice(product)

  return (
    price && {
      id: product.id,
      handle: product.handle,
      title: product.title.trim(),
      image: product.thumbnail || product.images?.[0]?.url || null,
      ...price,
      soldOut: isSoldOut(product),
      hasOptions: (product.variants?.length ?? 0) > 1,
    }
  )
}
