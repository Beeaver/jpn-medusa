import { listRelatedCards } from "@lib/data/catalogue"
import ProductRail from "@modules/products/components/product-rail"

const RAIL_LIMIT = 12

export default async function RelatedProducts({
  productId,
  countryCode,
}: {
  productId: string
  countryCode: string
}) {
  const products = await listRelatedCards(countryCode, productId, RAIL_LIMIT)

  if (!products.length) {
    return null
  }

  return (
    <ProductRail
      id="related-products"
      title="You might also like"
      products={products}
    />
  )
}
