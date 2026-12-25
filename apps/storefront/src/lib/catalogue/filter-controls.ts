import type {
  CatalogueFiltersProps,
  FilterSection,
} from "@xsite/atom-catalogue-filters"
import {
  Facet,
  FacetKey,
  FACETS,
  IN_STOCK_KEY,
  parseFilters,
  PRICE_KEY,
} from "./filters"

export type FilterData = {
  facets: Facet[]
  currency: string
  priceRange: [number, number]
}

type FilterValue = Parameters<CatalogueFiltersProps["onChange"]>[1]
type Change = (params: URLSearchParams) => void

const VISIBLE_OPTIONS = 7
const SEARCHABLE_FROM = 15
const PRICE_STEP = 50
/** Shown as buttons, and named in the active filters: "M" alone says little. */
const SIZE_FACETS: FacetKey[] = ["size", "shoe", "kids"]
const OPEN_FACETS: FacetKey[] = ["category", "club", "size"]

const readFilters = (params: URLSearchParams) =>
  parseFilters(
    Object.fromEntries(
      Array.from(params.keys()).map((key) => [key, params.getAll(key)])
    )
  )

/** The filters of the address, for the xsite filter component. */
export function getSections(
  params: URLSearchParams,
  { facets, priceRange: [min, max] }: FilterData
): FilterSection[] {
  const { selected, minPrice, maxPrice, inStock } = readFilters(params)

  const facetSections = facets.map(({ key, label, options }): FilterSection => {
    const values = selected[key] ?? []
    const section = {
      id: key,
      title: label,
      selected: values,
      defaultOpen: OPEN_FACETS.includes(key) || values.length > 0,
      options: options.map((option) => ({
        ...option,
        disabled: option.count === 0 && !values.includes(option.value),
      })),
    }

    return SIZE_FACETS.includes(key)
      ? { ...section, type: "buttons" }
      : {
          ...section,
          type: "checkbox",
          visibleCount: VISIBLE_OPTIONS,
          searchable: options.length > SEARCHABLE_FROM,
        }
  })

  return [
    {
      id: IN_STOCK_KEY,
      title: "In stock only",
      type: "switch",
      checked: inStock,
    },
    ...(max > min
      ? [
          {
            id: PRICE_KEY,
            title: "Price",
            type: "range" as const,
            min,
            max,
            step: PRICE_STEP,
            value: [minPrice ?? min, maxPrice ?? max] as [number, number],
          },
        ]
      : []),
    ...facetSections,
  ]
}

/** Writes a changed filter to the address. */
export const setFilter =
  (
    id: string,
    value: FilterValue,
    { priceRange: [min, max] }: FilterData
  ): Change =>
  (params) => {
    params.delete(id)

    if (id === IN_STOCK_KEY) {
      if (value) params.set(id, "in")
    } else if (id === PRICE_KEY) {
      const [from, to] = value as [number, number]
      // A handle at its end doesn't limit anything.
      const range = `${from > min ? from : ""}-${to < max ? to : ""}`
      if (range !== "-") params.set(id, range)
    } else {
      ;(value as string[]).forEach((entry) => params.append(id, entry))
    }
  }

export const clearFilters: Change = (params) => {
  FACETS.forEach(({ key }) => params.delete(key))
  params.delete(PRICE_KEY)
  params.delete(IN_STOCK_KEY)
}

/** One entry for each active filter, to show and remove them above the list. */
export function getActiveFilters(
  params: URLSearchParams,
  { facets }: FilterData,
  formatPrice: (amount: number) => string
) {
  const { selected, minPrice, maxPrice, inStock } = readFilters(params)
  const active: { id: string; label: string; remove: Change }[] = []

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
          ? `Up to ${formatPrice(maxPrice!)}`
          : maxPrice === undefined
          ? `From ${formatPrice(minPrice)}`
          : `${formatPrice(minPrice)} to ${formatPrice(maxPrice)}`,
      remove: (next) => next.delete(PRICE_KEY),
    })
  }
  for (const { key, label } of FACETS) {
    const options = facets.find((facet) => facet.key === key)?.options

    for (const value of selected[key] ?? []) {
      const name = options?.find((o) => o.value === value)?.label ?? value
      active.push({
        id: `${key}-${value}`,
        label: SIZE_FACETS.includes(key) ? `${label} ${name}` : name,
        remove: (next) => {
          const others = next.getAll(key).filter((v) => v !== value)
          next.delete(key)
          others.forEach((v) => next.append(key, v))
        },
      })
    }
  }

  return active
}
