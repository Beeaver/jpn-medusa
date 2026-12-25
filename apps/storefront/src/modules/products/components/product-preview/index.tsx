"use client"

import type { ProductCard } from "@lib/catalogue/filters"
import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { getChannelLocale, toMedia } from "@lib/util/xsite"
import { Tile4 } from "@xsite/ui-tile4"
import { useParams } from "next/navigation"

/** Product card: maps a product onto the xsite Sports tile. */
export default function ProductPreview({ card }: { card: ProductCard }) {
  const { countryCode } = useParams()
  const path = useLocalizedPath()(`/products/${card.handle}`)

  return (
    <div className="h-full [&>article]:h-full" data-testid="product-wrapper">
      <Tile4
        locale={getChannelLocale(countryCode)}
        title={card.title}
        imageSizes="(min-width: 1024px) 22vw, (min-width: 768px) 30vw, 46vw"
        image={card.image ? toMedia(card.image, card.title) : null}
        buttons={[
          { label: card.title, path },
          { label: card.hasOptions ? "Choose size" : "View", path },
        ]}
        extra={{
          currency: card.currency,
          price: card.price,
          compareAt: card.compareAt,
          badge: card.soldOut ? "Sold out" : card.discount,
          soldOut: card.soldOut,
        }}
      />
    </div>
  )
}
