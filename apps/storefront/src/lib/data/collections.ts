"use server"

import { sdk } from "@lib/config"
import { COLLECTION_TAG_PREFIX } from "@lib/constants"
import { HttpTypes } from "@medusajs/types"
import { getCacheOptions } from "./cookies"

export const retrieveCollection = async (id: string) => {
  const next = {
    ...(await getCacheOptions("collections")),
  }

  return await sdk.client
    .fetch<{ collection: HttpTypes.StoreCollection }>(
      `/store/collections/${id}`,
      {
        next,
        cache: "force-cache",
      }
    )
    .then(({ collection }) => collection)
}

export const listCollections = async (
  queryParams: Record<string, string> = {}
): Promise<{ collections: HttpTypes.StoreCollection[]; count: number }> => {
  const next = {
    ...(await getCacheOptions("collections")),
  }

  queryParams.limit = queryParams.limit || "100"
  queryParams.offset = queryParams.offset || "0"

  return await sdk.client
    .fetch<{ collections: HttpTypes.StoreCollection[]; count: number }>(
      "/store/collections",
      {
        query: queryParams,
        next,
        cache: "force-cache",
      }
    )
    .then(({ collections }) => ({ collections, count: collections.length }))
}

export const getCollectionByHandle = async (
  handle: string
): Promise<HttpTypes.StoreCollection | null> => {
  const next = {
    ...(await getCacheOptions("collections")),
  }

  return await sdk.client
    .fetch<HttpTypes.StoreCollectionListResponse>(`/store/collections`, {
      query: { handle },
      next,
      cache: "force-cache",
    })
    .then(({ collections }) => collections[0] || null)
}

/**
 * Filters for the products of a collection, to combine with "or". A Medusa
 * product has one collection, but in Saleor it could be in several. The import
 * keeps all of them as tags such as "collection:sale".
 */
export const getCollectionFilters = async (
  collection: Pick<HttpTypes.StoreCollection, "id" | "handle">
): Promise<HttpTypes.StoreProductListParams[]> => {
  const next = {
    ...(await getCacheOptions("collections")),
  }

  const tagId = await sdk.client
    .fetch<HttpTypes.StoreProductTagListResponse>("/store/product-tags", {
      query: { value: `${COLLECTION_TAG_PREFIX}${collection.handle}` },
      next,
      cache: "force-cache",
    })
    .then(({ product_tags }) => product_tags[0]?.id)
    .catch(() => undefined)

  return [
    { collection_id: [collection.id] },
    ...(tagId ? [{ tag_id: [tagId] }] : []),
  ]
}
