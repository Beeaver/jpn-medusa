import React, { Suspense } from "react"

import { getDisplayPrice } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import ProductDetail from "@modules/products/components/product-detail"
import RelatedProducts from "@modules/products/components/related-products"
import SkeletonRelatedProducts from "@modules/skeletons/templates/skeleton-related-products"
import { notFound } from "next/navigation"

type ProductTemplateProps = {
  product: HttpTypes.StoreProduct
  countryCode: string
  images: HttpTypes.StoreProductImage[]
  selectedVariantId?: string
}

const ProductTemplate: React.FC<ProductTemplateProps> = ({
  product,
  countryCode,
  images,
  selectedVariantId,
}) => {
  // A product without a price here is not sold in this store.
  if (!product?.id || !getDisplayPrice(product)) {
    return notFound()
  }

  return (
    <>
      <ProductDetail
        product={product}
        images={images}
        initialVariantId={selectedVariantId}
      />
      <Suspense fallback={<SkeletonRelatedProducts />}>
        <RelatedProducts productId={product.id} countryCode={countryCode} />
      </Suspense>
    </>
  )
}

export default ProductTemplate
