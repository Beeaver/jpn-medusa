"use client"

import SortProducts, {
  SortOptions,
} from "@modules/store/components/sort-products"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@xsite/common/client"
import { SlidersHorizontal, X } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"
import { ReactNode, useState } from "react"
import {
  FilterData,
  getActiveFilters,
  ProductFilters,
} from "../product-filters"
import { useListingParams } from "../use-listing-params"

/** Sidebar, sorting and active filters around a list of products. */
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
  const listing = useListingParams()
  const { params, update, isPending } = listing
  const [isOpen, setIsOpen] = useState(false)
  const { active, clearAll } = getActiveFilters(params, filters)
  const products = `${count} ${count === 1 ? "product" : "products"}`

  return (
    <div
      className="content-container flex items-start gap-10 py-6"
      data-testid="category-container"
    >
      <aside
        aria-label="Filters"
        className="hidden w-60 shrink-0 small:block"
        data-testid="filter-sidebar"
      >
        <ProductFilters {...filters} listing={listing} />
      </aside>
      <div className="min-w-0 flex-1">
        {heading}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Sheet open={isOpen} onOpenChange={setIsOpen}>
            <SheetTrigger className="flex h-10 items-center gap-2 border border-border px-4 text-sm font-medium text-foreground small:hidden">
              <SlidersHorizontal className="size-4" aria-hidden />
              Filters
              {active.length > 0 && ` (${active.length})`}
            </SheetTrigger>
            <SheetContent
              side="left"
              aria-describedby={undefined}
              className="flex w-[88vw] max-w-sm flex-col gap-0 bg-background p-0"
            >
              <SheetHeader className="border-b border-border p-4">
                <SheetTitle>Filters</SheetTitle>
              </SheetHeader>
              <div className="flex-1 overflow-y-auto overscroll-contain p-4">
                <ProductFilters {...filters} listing={listing} />
              </div>
              <div className="flex gap-3 border-t border-border p-4">
                {active.length > 0 && (
                  <button
                    type="button"
                    onClick={() => update(clearAll)}
                    className="h-11 flex-1 border border-border text-sm font-medium text-foreground"
                  >
                    Clear all
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="h-11 flex-1 bg-foreground text-sm font-medium text-background"
                >
                  {isPending ? "Updating…" : `Show ${products}`}
                </button>
              </div>
            </SheetContent>
          </Sheet>
          <p
            className="hidden text-sm text-muted-foreground small:block"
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
          <ul
            aria-label="Active filters"
            className="mb-5 flex flex-wrap items-center gap-2"
          >
            <AnimatePresence initial={false} mode="popLayout">
              {active.map(({ id, label, remove }) => (
                <motion.li
                  key={id}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.2 }}
                >
                  <button
                    type="button"
                    aria-label={`Remove filter ${label}`}
                    onClick={() => update(remove)}
                    className="flex h-8 items-center gap-1.5 bg-muted px-3 text-[13px] text-foreground transition-colors hover:bg-border"
                  >
                    {label}
                    <X className="size-3.5" aria-hidden />
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
            <li>
              <button
                type="button"
                onClick={() => update(clearAll)}
                className="h-8 px-1 text-[13px] font-medium text-foreground underline underline-offset-4 hover:text-primary"
              >
                Clear all
              </button>
            </li>
          </ul>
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
