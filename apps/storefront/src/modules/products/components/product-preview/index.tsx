"use client"

import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import {
  getChannelLocale,
  getDisplayPrice,
  isSoldOut,
  toMedia,
} from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import { Tile4 } from "@xsite/ui-tile4"
import { useParams } from "next/navigation"

/** Product card: maps a Medusa product onto the xsite Sports tile. */
export default function ProductPreview({
  product,
}: {
  product: HttpTypes.StoreProduct
}) {
  const { countryCode } = useParams()
  const toPath = useLocalizedPath()
  const path = toPath(`/products/${product.handle}`)
  const image = product.thumbnail || product.images?.[0]?.url
  const price = getDisplayPrice(product)
  const soldOut = isSoldOut(product)

  return (
    <div className="h-full [&>article]:h-full" data-testid="product-wrapper">
      <Tile4
        locale={getChannelLocale(countryCode)}
        title={product.title}
        image={image ? toMedia(image, product.title) : null}
        buttons={[
          { label: product.title, path },
          {
            label: (product.variants?.length ?? 0) > 1 ? "Choose size" : "View",
            path,
          },
        ]}
        extra={{
          currency: price?.currency,
          price: price?.price,
          compareAt: price?.compareAt,
          badge: soldOut ? "Sold out" : price?.discount,
          soldOut,
        }}
      />
    </div>
  )
}
