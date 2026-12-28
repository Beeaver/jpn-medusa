import { SearchParams } from "@lib/catalogue/filters"
import SkeletonListing from "@modules/skeletons/templates/skeleton-listing"
import ProductListing from "@modules/store/templates/product-listing"
import { Metadata } from "next"
import { Suspense } from "react"

export async function generateMetadata(props: {
  params: Promise<{ countryCode: string }>
}): Promise<Metadata> {
  const { countryCode } = await props.params

  return {
    title: "All products | Jersey Pasal Nepal",
    description:
      "Club and country jerseys, boots and sports accessories at Jersey Pasal Nepal.",
    // Searches and filters are the same list.
    alternates: { canonical: `/${countryCode}/products` },
  }
}

export default async function ProductsPage(props: {
  params: Promise<{ countryCode: string }>
  searchParams: Promise<SearchParams>
}) {
  const { countryCode } = await props.params
  const searchParams = await props.searchParams
  const { q } = searchParams
  const query = (Array.isArray(q) ? q[0] : q)?.trim() || undefined

  return (
    <Suspense fallback={<SkeletonListing />}>
      <ProductListing
        heading={
          <h1
            className="mb-5 text-2xl font-semibold tracking-tight text-foreground"
            data-testid="store-page-title"
          >
            {query ? `Results for “${query}”` : "All products"}
          </h1>
        }
        scope={{ countryCode, query }}
        searchParams={searchParams}
      />
    </Suspense>
  )
}
