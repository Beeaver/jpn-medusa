"use client"

import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { HttpTypes } from "@medusajs/types"
import ProductPreview from "@modules/products/components/product-preview"
import { Showcase5Client } from "@xsite/ui-showcase5/client"

/** Horizontal product rail with paging, from the xsite Sports showcase. */
export default function ProductRail({
  id,
  title,
  products,
  viewAllPath,
}: {
  id: string
  title: string
  products: HttpTypes.StoreProduct[]
  viewAllPath?: string
}) {
  const toPath = useLocalizedPath()

  return (
    <Showcase5Client
      sectionId={id}
      title={title}
      itemCount={products.length}
      button={
        viewAllPath ? [{ label: "View all", path: toPath(viewAllPath) }] : null
      }
    >
      {products.map((product) => (
        <ProductPreview key={product.id} product={product} />
      ))}
    </Showcase5Client>
  )
}
