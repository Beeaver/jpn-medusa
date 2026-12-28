import {
  applyFilters,
  CatalogueItem,
  FacetKey,
  getFacets,
  getPriceRange,
  parseFilters,
  parsePage,
  parseSort,
  ProductCard,
  SearchParams,
  sortItems,
} from "@lib/catalogue/filters"
import { readSizes, readTitle, tidyName } from "@lib/catalogue/attributes"
import { channelHeaders } from "@lib/channels"
import { sdk } from "@lib/config"
import { COLLECTION_TAG_PREFIX } from "@lib/constants"
import { toProductCard } from "@lib/util/product-card"
import { shared } from "@lib/util/shared-cache"
import { isVariantInStock } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import { cache } from "react"
import { listCategoryTree } from "./categories"
import { getRegion } from "./regions"

export const PRODUCTS_PER_PAGE = 12

const FETCH_SIZE = 200
const FIELDS = [
  "id",
  "title",
  "handle",
  "thumbnail",
  "created_at",
  "collection_id",
  "*categories",
  "*tags",
  "variants.id",
  "variants.title",
  "variants.manage_inventory",
  "variants.allow_backorder",
  "variants.calculated_price",
  "+variants.inventory_quantity",
].join(",")

/** The part of the catalogue a page is about. */
export type CatalogueScope = {
  countryCode: string
  query?: string
  category?: string
  collection?: { id: string; handle: string }
}

const getSizes = (variants: HttpTypes.StoreProductVariant[]) => {
  const available = variants.filter(isVariantInStock)
  const sizes = (available.length ? available : variants).map(({ title }) =>
    readSizes(title)
  )
  const unique = (key: "size" | "shoe" | "kids") =>
    Array.from(new Set(sizes.flatMap((s) => s[key])))

  return { size: unique("size"), shoe: unique("shoe"), kids: unique("kids") }
}

/** With the prices everyone sees: a card has no price of a signed-in customer. */
const fetchProducts = (
  countryCode: string,
  query: Record<string, unknown>
): Promise<HttpTypes.StoreProductListResponse> =>
  sdk.client.fetch("/store/products", {
    query: { ...query, limit: FETCH_SIZE, order: "id", fields: FIELDS },
    headers: channelHeaders(countryCode),
    cache: "no-store",
  })

const loadCatalogue = async (
  countryCode: string,
  regionId: string,
  categories: Awaited<ReturnType<typeof listCategoryTree>>,
  query?: string
): Promise<CatalogueItem[]> => {
  const fetchPage = (page: number) =>
    fetchProducts(countryCode, {
      region_id: regionId,
      offset: page * FETCH_SIZE,
      ...(query ? { q: query } : {}),
    })

  const first = await fetchPage(0)
  const rest = await Promise.all(
    Array.from(
      { length: Math.max(Math.ceil(first.count / FETCH_SIZE) - 1, 0) },
      (_, i) => fetchPage(i + 1)
    )
  )
  const products = [first, ...rest].flatMap((page) => page.products)

  // A product added while the pages load could be on two of them.
  return Array.from(new Map(products.map((p) => [p.id, p])).values()).flatMap(
    (product) => {
      const card = toProductCard(product)

      // Without a price here, it is not sold in this store.
      return card
        ? {
            card,
            createdAt: new Date(product.created_at ?? 0).getTime(),
            collectionId: product.collection_id ?? null,
            tags: product.tags?.map(({ value }) => value) ?? [],
            facets: {
              category: categories.withParents(
                product.categories?.map(({ id }) => id) ?? []
              ),
              ...readTitle(product.title),
              ...getSizes(product.variants ?? []),
            },
          }
        : []
    }
  )
}

/**
 * Every product sold in a channel, with only what listings and filters need.
 * The Store API can't sort by price or filter by stock, price or club.
 */
const listCatalogue = cache(
  async (countryCode: string, query?: string): Promise<CatalogueItem[]> => {
    const [region, categories] = await Promise.all([
      getRegion(countryCode),
      listCategoryTree(),
    ])
    if (!region) return []

    return shared(
      `catalogue ${JSON.stringify([countryCode, query?.toLowerCase()])}`,
      { seconds: 60, max: 100 },
      () => loadCatalogue(countryCode, region.id, categories, query)
    )
  }
)

const listScope = async ({
  countryCode,
  query,
  category,
  collection,
}: CatalogueScope) => {
  const items = await listCatalogue(countryCode, query)

  // A Medusa product has one collection, but in Saleor it could be in several.
  // The import keeps all of them as tags such as "collection:sale".
  return items.filter(
    ({ collectionId, tags, facets }) =>
      (!category || facets.category.includes(category)) &&
      (!collection ||
        collectionId === collection.id ||
        tags.includes(`${COLLECTION_TAG_PREFIX}${collection.handle}`))
  )
}

/** Addresses of the products sold in a channel, for the sitemap. */
export const listProductHandles = async (countryCode: string) =>
  (await listCatalogue(countryCode)).map(({ card }) => card.handle)

/** One page of cards, for loading more while scrolling. */
export async function listCards(scope: CatalogueScope, params: SearchParams) {
  const matches = applyFilters(await listScope(scope), parseFilters(params))
  const start = (parsePage(params) - 1) * PRODUCTS_PER_PAGE

  return sortItems(matches, parseSort(params))
    .slice(start, start + PRODUCTS_PER_PAGE)
    .map(({ card }) => card)
}

/** A listing page: filters, and the products up to the page in the address. */
export async function getListing(scope: CatalogueScope, params: SearchParams) {
  const [items, categories] = await Promise.all([
    listScope(scope),
    listCategoryTree(),
  ])
  const filters = parseFilters(params)
  const matches = applyFilters(items, filters)
  const labels: Partial<Record<FacetKey, Map<string, string>>> = {
    // One level at a time: main categories, or those inside the current one.
    category: new Map(
      categories
        .childrenOf(scope.category ?? null)
        .map(({ handle, name }) => [handle, tidyName(name)])
    ),
  }

  return {
    cards: sortItems(matches, parseSort(params))
      .slice(0, parsePage(params) * PRODUCTS_PER_PAGE)
      .map(({ card }) => card),
    count: matches.length,
    total: items.length,
    currency: items[0]?.card.currency ?? "",
    priceRange: getPriceRange(items),
    facets: getFacets(items, filters, labels),
  }
}

/** The newest products of a collection, those in stock first. */
export async function listCollectionCards(
  countryCode: string,
  collection: { id: string; handle: string },
  limit: number
): Promise<ProductCard[]> {
  const items = await listScope({ countryCode, collection })

  return sortItems(items, "created_at")
    .slice(0, limit)
    .map(({ card }) => card)
}

/** Products like this one: same club or country first, then same category. */
export async function listRelatedCards(
  countryCode: string,
  productId: string,
  limit: number
): Promise<ProductCard[]> {
  const items = await listCatalogue(countryCode)
  const product = items.find(({ card }) => card.id === productId)

  if (!product) {
    return []
  }

  const shares = (item: CatalogueItem, key: FacetKey) =>
    item.facets[key].some((value) => product.facets[key].includes(value))
  const score = (item: CatalogueItem) =>
    (shares(item, "club") ? 4 : 0) +
    (shares(item, "country") ? 4 : 0) +
    (shares(item, "category") ? 2 : 0) +
    (shares(item, "brand") ? 1 : 0)

  return sortItems(items, "created_at")
    .filter((item) => item !== product && !item.card.soldOut)
    .map((item) => ({ item, score: score(item) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ item }) => item.card)
}

export type CategoryLink = {
  id: string
  name: string
  handle: string
  children: CategoryLink[]
}

/** The categories that have something to show in this channel, as a tree. */
export async function listFilledCategories(
  countryCode: string
): Promise<CategoryLink[]> {
  const [items, tree] = await Promise.all([
    listCatalogue(countryCode),
    listCategoryTree(),
  ])
  const filled = new Set(items.flatMap(({ facets }) => facets.category))

  const under = (parent: string | null): CategoryLink[] =>
    tree
      .childrenOf(parent)
      .filter(({ handle }) => filled.has(handle))
      .map(({ id, name, handle }) => ({
        id,
        name: tidyName(name),
        handle,
        children: under(handle),
      }))

  return under(null)
}
