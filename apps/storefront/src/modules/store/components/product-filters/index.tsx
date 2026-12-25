"use client"

import {
  Facet,
  FacetKey,
  FACETS,
  IN_STOCK_KEY,
  parseFilters,
  PRICE_KEY,
} from "@lib/catalogue/filters"
import { convertToLocale } from "@lib/util/money"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@xsite/common/client"
import { FilterCheckbox } from "@xsite/atom-filter-checkbox"
import { ReactNode, useState } from "react"
import { useListingParams } from "../use-listing-params"

export type FilterData = {
  facets: Facet[]
  currency: string
  inStockCount: number
}

type ListingParams = ReturnType<typeof useListingParams>

const VISIBLE_OPTIONS = 7
/** Named in the active filters, as "M" alone says little. */
const SIZE_FACETS: FacetKey[] = ["size", "shoe", "kids"]
const OPEN_FACETS: string[] = ["category", "club", "size"]

const toFilters = (params: URLSearchParams) =>
  parseFilters(
    Object.fromEntries(
      Array.from(params.keys()).map((key) => [key, params.getAll(key)])
    )
  )

const toggle = (key: string, value: string) => (params: URLSearchParams) => {
  const values = params.getAll(key)
  params.delete(key)
  const next = values.includes(value)
    ? values.filter((v) => v !== value)
    : [...values, value]
  next.forEach((v) => params.append(key, v))
}

const clearAll = (params: URLSearchParams) => {
  FACETS.forEach(({ key }) => params.delete(key))
  params.delete(PRICE_KEY)
  params.delete(IN_STOCK_KEY)
}

const Section = ({
  id,
  title,
  selected = 0,
  children,
}: {
  id: string
  title: string
  selected?: number
  children: ReactNode
}) => (
  <AccordionItem value={id} data-testid={`filter-${id}`}>
    <AccordionTrigger className="py-3.5 text-sm font-semibold text-foreground hover:no-underline">
      <span>
        {title}
        {selected > 0 && (
          <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center bg-primary px-1 text-[11px] text-primary-foreground">
            {selected}
          </span>
        )}
      </span>
    </AccordionTrigger>
    <AccordionContent className="px-0.5 pb-5 pt-1">{children}</AccordionContent>
  </AccordionItem>
)

const Options = ({
  facet: { options },
  selected,
  onToggle,
}: {
  facet: Facet
  selected: string[]
  onToggle: (value: string) => void
}) => {
  const [showAll, setShowAll] = useState(false)

  // Selected values stay in view, wherever they are in the list.
  const visible = showAll
    ? options
    : options.filter(
        ({ value }, index) =>
          index < VISIBLE_OPTIONS || selected.includes(value)
      )

  return (
    <div className="flex flex-col gap-2.5">
      {visible.map(({ value, label: name, count }) => (
        <FilterCheckbox
          key={value}
          label={name}
          count={count}
          checked={selected.includes(value)}
          onChange={() => onToggle(value)}
        />
      ))}
      {options.length > VISIBLE_OPTIONS && (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll(!showAll)}
          className="mt-1 self-start text-[13px] font-medium text-foreground underline underline-offset-4 hover:text-primary"
        >
          {showAll ? "Show fewer" : `Show all ${options.length}`}
        </button>
      )}
    </div>
  )
}

/** The filters themselves, for the sidebar and for the panel on phones. */
export function ProductFilters({
  facets,
  inStockCount,
  listing: { params, update },
}: FilterData & { listing: ListingParams }) {
  const { selected, inStock } = toFilters(params)
  const [open, setOpen] = useState(() => [
    ...OPEN_FACETS,
    ...Object.keys(selected),
  ])

  return (
    <div>
      <div className="border-b border-border pb-4">
        <FilterCheckbox
          label="In stock only"
          count={inStockCount}
          checked={inStock}
          onChange={() => update(toggle(IN_STOCK_KEY, "in"))}
        />
      </div>
      <Accordion type="multiple" value={open} onValueChange={setOpen}>
        {facets.map((facet) => (
          <Section
            key={facet.key}
            id={facet.key}
            title={facet.label}
            selected={selected[facet.key]?.length}
          >
            <Options
              facet={facet}
              selected={selected[facet.key] ?? []}
              onToggle={(value) => update(toggle(facet.key, value))}
            />
          </Section>
        ))}
      </Accordion>
    </div>
  )
}

/** One entry for each active filter, to show and remove them above the list. */
export function getActiveFilters(
  params: URLSearchParams,
  { facets, currency }: Pick<FilterData, "facets" | "currency">
) {
  const { selected, minPrice, maxPrice, inStock } = toFilters(params)
  const format = (amount: number) =>
    convertToLocale({ amount, currency_code: currency })
  const active: { id: string; label: string; remove: typeof clearAll }[] = []

  if (inStock) {
    active.push({
      id: IN_STOCK_KEY,
      label: "In stock",
      remove: (next) => next.delete(IN_STOCK_KEY),
    })
  }
  if (minPrice !== undefined || maxPrice !== undefined) {
    active.push({
      id: PRICE_KEY,
      label:
        minPrice === undefined
          ? `Up to ${format(maxPrice!)}`
          : maxPrice === undefined
          ? `From ${format(minPrice)}`
          : `${format(minPrice)} to ${format(maxPrice)}`,
      remove: (next) => next.delete(PRICE_KEY),
    })
  }
  for (const { key, label } of FACETS) {
    for (const value of selected[key] ?? []) {
      const option = facets
        .find((facet) => facet.key === key)
        ?.options.find((o) => o.value === value)
      const name = option?.label ?? value
      active.push({
        id: `${key}-${value}`,
        label: SIZE_FACETS.includes(key) ? `${label} ${name}` : name,
        remove: toggle(key, value),
      })
    }
  }

  return { active, clearAll }
}
