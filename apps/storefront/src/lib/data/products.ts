"use server"

import { channelHeaders } from "@lib/channels"
import { sdk } from "@lib/config"
import { OptionValueIds } from "@lib/util/product-option-filters"
import { SortableProduct, sortProducts } from "@lib/util/sort-products"
import { HttpTypes } from "@medusajs/types"
import { SortOptions } from "@modules/store/components/refinement-list/sort-products"
import { getAuthHeaders, getCacheOptions } from "./cookies"
import { getRegion, retrieveRegion } from "./regions"

type ProductListQueryParams = (HttpTypes.FindParams &
  HttpTypes.StoreProductListParams) & {
  options?: string[]
  option_value_id?: string | string[]
}

export const listProducts = async ({
  pageParam = 1,
  queryParams,
  countryCode,
  regionId,
}: {
  pageParam?: number
  queryParams?: ProductListQueryParams
  countryCode?: string
  regionId?: string
}): Promise<{
  response: { products: HttpTypes.StoreProduct[]; count: number }
  nextPage: number | null
  queryParams?: ProductListQueryParams
}> => {
  if (!countryCode && !regionId) {
    throw new Error("Country code or region ID is required")
  }

  const limit = queryParams?.limit || 12
  const _pageParam = Math.max(pageParam, 1)
  const offset = _pageParam === 1 ? 0 : (_pageParam - 1) * limit

  let region: HttpTypes.StoreRegion | undefined | null

  if (countryCode) {
    region = await getRegion(countryCode)
  } else {
    region = await retrieveRegion(regionId!)
  }

  if (!region) {
    return {
      response: { products: [], count: 0 },
      nextPage: null,
    }
  }

  // The channel's publishable key limits results to products listed in it.
  const headers = {
    ...(await getAuthHeaders()),
    ...(countryCode ? channelHeaders(countryCode) : {}),
  }

  // Prices and stock change in the backend without telling the storefront.
  const next = {
    ...(await getCacheOptions("products")),
    revalidate: 60,
  }

  return sdk.client
    .fetch<{ products: HttpTypes.StoreProduct[]; count: number }>(
      `/store/products`,
      {
        method: "GET",
        query: {
          limit,
          offset,
          region_id: region?.id,
          fields:
            "*variants.calculated_price,+variants.inventory_quantity,*variants.images,*variants.options,+metadata,+tags,",
          ...queryParams,
        },
        headers,
        next,
        cache: "force-cache",
      }
    )
    .then(({ products, count }) => {
      const nextPage = count > offset + limit ? pageParam + 1 : null

      return {
        response: {
          products,
          count,
        },
        nextPage: nextPage,
        queryParams,
      }
    })
}

const LISTING_PAGE_SIZE = 200

/** Every product that matches, with only the fields needed to sort it. */
async function listForSorting(
  countryCode: string,
  query: ProductListQueryParams
): Promise<SortableProduct[]> {
  const fetchPage = (pageParam: number) =>
    listProducts({
      pageParam,
      countryCode,
      queryParams: {
        ...query,
        limit: LISTING_PAGE_SIZE,
        order: "id",
        fields: "id,created_at,variants.id,variants.calculated_price",
      },
    }).then(({ response }) => response)

  const first = await fetchPage(1)
  const pageCount = Math.ceil(first.count / LISTING_PAGE_SIZE)
  const rest = await Promise.all(
    Array.from({ length: Math.max(pageCount - 1, 0) }, (_, i) =>
      fetchPage(i + 2)
    )
  )

  return [first, ...rest].flatMap(({ products }) => products)
}

/**
 * One page of products, sorted over the whole catalogue. The Store API can't
 * sort by price, so this sorts a light list of all matches and then loads the
 * products of the requested page.
 */
export const listProductsWithSort = async ({
  page = 1,
  limit = 12,
  filters = [{}],
  queryParams,
  sortBy = "created_at",
  countryCode,
  optionValueIds,
}: {
  page?: number
  limit?: number
  /** A product is listed when it matches any of these. */
  filters?: ProductListQueryParams[]
  /** Conditions that every product has to match. */
  queryParams?: ProductListQueryParams
  sortBy?: SortOptions
  countryCode: string
  optionValueIds?: OptionValueIds
}): Promise<{ products: HttpTypes.StoreProduct[]; count: number }> => {
  const optionFilters = Array.from(
    new Set((optionValueIds || []).filter(Boolean))
  )
  const matches = await Promise.all(
    filters.map((filter) =>
      listForSorting(countryCode, {
        ...queryParams,
        ...filter,
        ...(optionFilters.length ? { option_value_id: optionFilters } : {}),
      })
    )
  )
  const unique = Array.from(
    new Map(matches.flat().map((p) => [p.id, p])).values()
  )
  const start = (Math.max(page, 1) - 1) * limit
  const ids = sortProducts(unique, sortBy)
    .slice(start, start + limit)
    .map(({ id }) => id)

  if (!ids.length) {
    return { products: [], count: unique.length }
  }

  const { response } = await listProducts({
    countryCode,
    queryParams: { id: ids, limit },
  })

  return {
    products: ids.flatMap(
      (id) => response.products.find((p) => p.id === id) ?? []
    ),
    count: unique.length,
  }
}
