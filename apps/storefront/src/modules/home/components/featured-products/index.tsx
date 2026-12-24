import { getCollectionFilters } from "@lib/data/collections"
import { listProductsWithSort } from "@lib/data/products"
import { HttpTypes } from "@medusajs/types"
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
    collections.map(async (collection) => {
      const { products } = await listProductsWithSort({
        countryCode,
        filters: await getCollectionFilters(collection),
        limit: RAIL_LIMIT,
      })
      return { collection, products }
    })
  )

  return rails
    .filter(({ products }) => products.length > 0)
    .map(({ collection, products }) => (
      <ProductRail
        key={collection.id}
        id={`collection-${collection.handle}`}
        title={collection.title}
        products={products}
        viewAllPath={`/collections/${collection.handle}`}
      />
    ))
}
