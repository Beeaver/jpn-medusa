import { listProductsWithSort } from "@lib/data/products"
import { HttpTypes } from "@medusajs/types"
import { OptionValueIds } from "@lib/util/product-option-filters"
import ProductPreview from "@modules/products/components/product-preview"
import { Pagination } from "@modules/store/components/pagination"
import { SortOptions } from "@modules/store/components/refinement-list/sort-products"

const PRODUCT_LIMIT = 12

export default async function PaginatedProducts({
  sortBy,
  page,
  filters,
  countryCode,
  optionValueIds,
  query,
}: {
  sortBy?: SortOptions
  page: number
  /** Lists products that match any of these. Without it, all products. */
  filters?: HttpTypes.StoreProductListParams[]
  countryCode: string
  optionValueIds?: OptionValueIds
  query?: string
}) {
  const { products, count } = await listProductsWithSort({
    page,
    limit: PRODUCT_LIMIT,
    filters,
    queryParams: query ? { q: query } : undefined,
    sortBy,
    countryCode,
    optionValueIds,
  })

  const totalPages = Math.ceil(count / PRODUCT_LIMIT)

  if (!products.length) {
    return (
      <p className="border border-border p-8 text-sm text-muted-foreground">
        {query
          ? "No products match your search. Try a team, brand or shorter term."
          : "No products here yet."}
      </p>
    )
  }

  return (
    <>
      <ul
        className="grid grid-cols-2 w-full small:grid-cols-3 medium:grid-cols-4 gap-3 small:gap-3.5"
        data-testid="products-list"
      >
        {products.map((p) => {
          return (
            <li key={p.id}>
              <ProductPreview product={p} />
            </li>
          )
        })}
      </ul>
      {totalPages > 1 && (
        <Pagination
          data-testid="product-pagination"
          page={page}
          totalPages={totalPages}
        />
      )}
    </>
  )
}
