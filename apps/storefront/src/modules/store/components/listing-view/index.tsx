"use client"

import {
  clearFilters,
  FilterData,
  getActiveFilters,
  getSections,
  setFilter,
} from "@lib/catalogue/filter-controls"
import { convertToLocale } from "@lib/util/money"
import SortProducts, {
  SortOptions,
} from "@modules/store/components/sort-products"
import { ActiveFilters, CatalogueFilters } from "@xsite/atom-catalogue-filters"
import { ReactNode, useState } from "react"
import { useListingParams } from "../use-listing-params"

/** Filters, sorting and active filters around a list of products. */
export default function ListingView({
  heading,
  sortBy,
  count,
  filters,
  children,
}: {
  heading: ReactNode
  sortBy: SortOptions
  count: number
  filters: FilterData
  children: ReactNode
}) {
  const { params, update, isPending } = useListingParams()
  const [isOpen, setIsOpen] = useState(false)
  const formatPrice = (amount: number) =>
    convertToLocale({ amount, currency_code: filters.currency })
  const active = getActiveFilters(params, filters, formatPrice)
  const products = `${count} ${count === 1 ? "product" : "products"}`

  return (
    <div
      className="content-container py-6 md:grid md:grid-cols-[15rem_minmax(0,1fr)] md:grid-rows-[auto_1fr] md:gap-x-10"
      data-testid="category-container"
    >
      <div className="md:col-start-2">{heading}</div>
      <CatalogueFilters
        // Stays below the sticky header.
        className="mb-4 md:row-span-2 md:row-start-1 md:mb-0 md:top-24! md:max-h-[calc(100dvh-7rem)]! lg:top-36! lg:max-h-[calc(100dvh-10rem)]!"
        sections={getSections(params, filters)}
        onChange={(id, value) => update(setFilter(id, value, filters))}
        onClearAll={() => update(clearFilters)}
        resultCount={count}
        pending={isPending}
        formatPrice={formatPrice}
        mobile={{ open: isOpen, onOpenChange: setIsOpen }}
        labels={{
          showResults:
            count === 1 ? "Show {count} product" : "Show {count} products",
          resultCount: products,
        }}
      />
      <div className="min-w-0 md:col-start-2">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p
            className="text-sm text-muted-foreground"
            data-testid="listing-count"
          >
            {products}
          </p>
          <SortProducts
            sortBy={(params.get("sortBy") as SortOptions) ?? sortBy}
            onChange={(value) => update((next) => next.set("sortBy", value))}
            data-testid="sort-by-container"
          />
        </div>
        {active.length > 0 && (
          <div className="mb-5 text-sm" data-testid="active-filters">
            <ActiveFilters
              active={active.map(({ id, label, remove }) => ({
                id,
                label,
                onRemove: () => update(remove),
              }))}
              onClearAll={() => update(clearFilters)}
            />
          </div>
        )}
        <div
          aria-busy={isPending}
          className={`transition-opacity duration-300 ${
            isPending ? "opacity-50" : ""
          }`}
        >
          {children}
        </div>
      </div>
    </div>
  )
}
