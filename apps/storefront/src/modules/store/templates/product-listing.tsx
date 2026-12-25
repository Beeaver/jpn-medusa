import { parsePage, parseSort, SearchParams } from "@lib/catalogue/filters"
import {
  CatalogueScope,
  getListing,
  PRODUCTS_PER_PAGE,
} from "@lib/data/catalogue"
import ListingView from "@modules/store/components/listing-view"
import ProductGrid from "@modules/store/components/product-grid"
import { ReactNode } from "react"

/** Address of the next products of this list, without the page number. */
function getSource(scope: CatalogueScope, params: SearchParams) {
  const source = new URLSearchParams()

  Object.entries(params).forEach(([key, value]) => {
    if (key === "page" || value === undefined) return
    ;(Array.isArray(value) ? value : [value]).forEach((v) =>
      source.append(key, v)
    )
  })
  source.set("channel", scope.countryCode)
  if (scope.category) source.set("in_category", scope.category)
  if (scope.collection) source.set("in_collection", scope.collection.handle)

  return `/api/products?${source}`
}

/** Products with filters, for the store, a category, a collection or a search. */
export default async function ProductListing({
  heading,
  scope,
  searchParams,
}: {
  heading: ReactNode
  scope: CatalogueScope
  searchParams: SearchParams
}) {
  const listing = await getListing(scope, searchParams)
  const source = getSource(scope, searchParams)

  return (
    <ListingView
      heading={heading}
      sortBy={parseSort(searchParams)}
      count={listing.count}
      filters={{
        facets: listing.facets,
        currency: listing.currency,
        inStockCount: listing.inStockCount,
      }}
    >
      {listing.cards.length ? (
        <ProductGrid
          // Other filters or sorting start a new list.
          key={source}
          cards={listing.cards}
          page={parsePage(searchParams)}
          pageSize={PRODUCTS_PER_PAGE}
          count={listing.count}
          source={source}
        />
      ) : (
        <p className="border border-border p-8 text-sm text-muted-foreground">
          {listing.total
            ? "No products match these filters. Remove one to see more."
            : scope.query
            ? "No products match your search. Try a team, brand or shorter term."
            : "No products here yet."}
        </p>
      )}
    </ListingView>
  )
}
