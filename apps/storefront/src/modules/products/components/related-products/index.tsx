import { COLLECTION_TAG_PREFIX } from "@lib/constants"
import { listProducts } from "@lib/data/products"
import { HttpTypes } from "@medusajs/types"
import ProductRail from "@modules/products/components/product-rail"

type RelatedProductsProps = {
  product: HttpTypes.StoreProduct
  countryCode: string
}

export default async function RelatedProducts({
  product,
  countryCode,
}: RelatedProductsProps) {
  const queryParams: HttpTypes.StoreProductListParams = { is_giftcard: false }

  if (product.collection_id) {
    queryParams.collection_id = [product.collection_id]
  }
  // Collections are matched above. Their tags say nothing about the product.
  const tags = product.tags?.filter(
    (tag) => !tag.value.startsWith(COLLECTION_TAG_PREFIX)
  )
  if (tags?.length) {
    queryParams.tag_id = tags.map((tag) => tag.id)
  }

  const products = await listProducts({ queryParams, countryCode }).then(
    ({ response }) => response.products.filter((p) => p.id !== product.id)
  )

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
