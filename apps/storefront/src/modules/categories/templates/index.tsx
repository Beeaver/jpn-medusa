import { tidyName } from "@lib/catalogue/attributes"
import { SearchParams } from "@lib/catalogue/filters"
import { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import SkeletonListing from "@modules/skeletons/templates/skeleton-listing"
import ProductListing from "@modules/store/templates/product-listing"
import { Suspense } from "react"

export default function CategoryTemplate({
  category,
  countryCode,
  searchParams,
}: {
  category: HttpTypes.StoreProductCategory
  countryCode: string
  searchParams: SearchParams
}) {
  const parents: HttpTypes.StoreProductCategory[] = []
  for (
    let parent = category.parent_category;
    parent;
    parent = parent.parent_category
  ) {
    parents.unshift(parent)
  }

  return (
    <Suspense fallback={<SkeletonListing />}>
      <ProductListing
        heading={
          <>
            {parents.length > 0 && (
              <nav
                aria-label="Breadcrumb"
                className="mb-1 flex flex-wrap gap-2 text-sm text-muted-foreground"
              >
                {parents.map((parent) => (
                  <span key={parent.id}>
                    <LocalizedClientLink
                      className="mr-2 hover:text-foreground"
                      href={`/categories/${parent.handle}`}
                    >
                      {tidyName(parent.name)}
                    </LocalizedClientLink>
                    /
                  </span>
                ))}
              </nav>
            )}
            <h1
              className="mb-5 text-2xl font-semibold tracking-tight text-foreground"
              data-testid="category-page-title"
            >
              {tidyName(category.name)}
            </h1>
            {category.description && (
              <p className="mb-6 max-w-prose text-sm text-muted-foreground">
                {category.description}
              </p>
            )}
          </>
        }
        scope={{ countryCode, category: category.handle }}
        searchParams={searchParams}
      />
    </Suspense>
  )
}
