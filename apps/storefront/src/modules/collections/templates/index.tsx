import { SearchParams } from "@lib/catalogue/filters"
import { HttpTypes } from "@medusajs/types"
import SkeletonListing from "@modules/skeletons/templates/skeleton-listing"
import ProductListing from "@modules/store/templates/product-listing"
import { Suspense } from "react"

export default function CollectionTemplate({
  collection,
  countryCode,
  searchParams,
}: {
  collection: HttpTypes.StoreCollection
  countryCode: string
  searchParams: SearchParams
}) {
  return (
    <Suspense fallback={<SkeletonListing />}>
      <ProductListing
        heading={
          <h1 className="mb-5 text-2xl font-semibold tracking-tight text-foreground">
            {collection.title}
          </h1>
        }
        scope={{ countryCode, collection }}
        searchParams={searchParams}
      />
    </Suspense>
  )
}
