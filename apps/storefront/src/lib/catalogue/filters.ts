import type { SortOptions } from "@modules/store/components/sort-products"
import { LETTER_SIZE_ORDER } from "./attributes"

/** What a product card shows. Small, as listings send many of them. */
export type ProductCard = {
  id: string
  handle: string
  title: string
  image: string | null
  currency: string
  price: number
  compareAt?: number
  discount?: string
  soldOut: boolean
  hasOptions: boolean
}

export const FACETS = [
  { key: "category", label: "Category" },
  { key: "club", label: "Club" },
  { key: "country", label: "Country" },
  { key: "size", label: "Size" },
  { key: "shoe", label: "Shoe size" },
  { key: "kids", label: "Kids size" },
  { key: "brand", label: "Brand" },
  { key: "kit", label: "Kit" },
  { key: "version", label: "Version" },
  { key: "season", label: "Season" },
] as const

export type FacetKey = (typeof FACETS)[number]["key"]

export type CatalogueItem = {
  card: ProductCard
  createdAt: number
  collectionId: string | null
  tags: string[]
  facets: Record<FacetKey, string[]>
}

export type Filters = {
  selected: Partial<Record<FacetKey, string[]>>
  minPrice?: number
  maxPrice?: number
  inStock: boolean
}

export type FacetOption = { value: string; label: string; count: number }
export type Facet = { key: FacetKey; label: string; options: FacetOption[] }

export type SearchParams = Record<string, string | string[] | undefined>

export const PRICE_KEY = "price"
export const IN_STOCK_KEY = "stock"

const toList = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value : value ? [value] : []).filter(Boolean)

const toNumber = (value: string | undefined) => {
  const number = value ? Number(value) : NaN
  return Number.isFinite(number) && number >= 0 ? number : undefined
}

/** Reads filters from an address such as ?club=Arsenal&size=M&price=1000-2500. */
export function parseFilters(params: SearchParams): Filters {
  const [min, max] = (toList(params[PRICE_KEY])[0] ?? "").split("-")

  return {
    selected: Object.fromEntries(
      FACETS.flatMap(({ key }) => {
        const values = toList(params[key])
        return values.length ? [[key, values]] : []
      })
    ),
    minPrice: toNumber(min),
    maxPrice: toNumber(max),
    inStock: toList(params[IN_STOCK_KEY])[0] === "in",
  }
}

export function parseSort(params: SearchParams): SortOptions {
  const [value] = toList(params.sortBy)
  return value === "price_asc" || value === "price_desc" ? value : "created_at"
}

export function parsePage(params: SearchParams) {
  const page = Number(toList(params.page)[0])
  return Number.isInteger(page) && page > 0 ? page : 1
}

/**
 * Within one filter any value may match (Arsenal or Chelsea). Different filters
 * all have to match (Arsenal, and size M).
 */
export function applyFilters(
  items: CatalogueItem[],
  { selected, minPrice, maxPrice, inStock }: Filters,
  /** Leaves out one filter, to count what its other values would give. */
  except?: FacetKey | typeof PRICE_KEY | typeof IN_STOCK_KEY
) {
  const active = FACETS.filter(
    ({ key }) => key !== except && selected[key]?.length
  ).map(({ key }) => ({ key, values: new Set(selected[key]) }))

  return items.filter(
    ({ card, facets }) =>
      (except === IN_STOCK_KEY || !inStock || !card.soldOut) &&
      (except === PRICE_KEY ||
        ((minPrice === undefined || card.price >= minPrice) &&
          (maxPrice === undefined || card.price <= maxPrice))) &&
      active.every(({ key, values }) => facets[key].some((v) => values.has(v)))
  )
}

const compareOptions = (key: FacetKey) => (a: FacetOption, b: FacetOption) => {
  switch (key) {
    case "size":
      return (
        LETTER_SIZE_ORDER.indexOf(a.value) - LETTER_SIZE_ORDER.indexOf(b.value)
      )
    case "shoe":
    case "kids":
      return Number(a.value) - Number(b.value)
    case "season":
      return b.value.localeCompare(a.value)
    default:
      return b.count - a.count || a.label.localeCompare(b.label)
  }
}

/** The filters that make sense for these products, with counts. */
export function getFacets(
  items: CatalogueItem[],
  filters: Filters,
  labels: Partial<Record<FacetKey, Map<string, string>>> = {}
): Facet[] {
  return FACETS.flatMap(({ key, label }) => {
    const names = labels[key]
    const counts = new Map<string, number>()

    // Lists every value found here, also those the other filters rule out, so
    // that the list doesn't jump around while filtering.
    for (const { facets } of items) {
      for (const value of facets[key]) {
        if (!names || names.has(value)) counts.set(value, 0)
      }
    }
    for (const { facets } of applyFilters(items, filters, key)) {
      for (const value of facets[key]) {
        const count = counts.get(value)
        if (count !== undefined) counts.set(value, count + 1)
      }
    }

    if (counts.size < 2 && !filters.selected[key]?.length) {
      return []
    }

    return [
      {
        key,
        label,
        options: Array.from(counts, ([value, count]) => ({
          value,
          label: names?.get(value) ?? value,
          count,
        })).sort(compareOptions(key)),
      },
    ]
  })
}

const PRICE_STEP = 100

/** The lowest and highest price, rounded outwards for the slider. */
export function getPriceRange(items: CatalogueItem[]): [number, number] {
  const prices = items.map(({ card }) => card.price)

  return prices.length
    ? [
        Math.floor(Math.min(...prices) / PRICE_STEP) * PRICE_STEP,
        Math.ceil(Math.max(...prices) / PRICE_STEP) * PRICE_STEP,
      ]
    : [0, 0]
}

/**
 * By price, or newest first with sold out products at the end. Equal products
 * keep a fixed order, so that none shows twice while scrolling.
 */
export function sortItems(items: CatalogueItem[], sortBy: SortOptions) {
  const direction = sortBy === "price_desc" ? -1 : 1

  return [...items].sort(
    (a, b) =>
      (sortBy === "created_at"
        ? Number(a.card.soldOut) - Number(b.card.soldOut)
        : (a.card.price - b.card.price) * direction) ||
      b.createdAt - a.createdAt ||
      a.card.id.localeCompare(b.card.id)
  )
}
