import { listCollectionCards } from "@lib/data/catalogue"
import { HttpTypes } from "@medusajs/types"
import Reveal from "@modules/common/components/motion/reveal"
import ProductRail from "@modules/products/components/product-rail"

const RAIL_LIMIT = 15

/** One rail per collection, skipping collections with nothing to sell here. */
export default async function FeaturedProducts({
  collections,
  countryCode,
}: {
  collections: HttpTypes.StoreCollection[]
  countryCode: string
}) {
  const rails = await Promise.all(
    collections.map(async (collection) => ({
      collection,
      products: await listCollectionCards(countryCode, collection, RAIL_LIMIT),
    }))
  )

  return rails
    .filter(({ products }) => products.length > 0)
    .map(({ collection, products }) => (
      <Reveal key={collection.id}>
        <ProductRail
          id={`collection-${collection.handle}`}
          title={collection.title}
          products={products}
          viewAllPath={`/collections/${collection.handle}`}
        />
      </Reveal>
    ))
}
