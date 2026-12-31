"use server"

import { channelHeaders } from "@lib/channels"
import { sdk } from "@lib/config"
import { findBagProblem } from "@lib/util/bag"
import { getTrackedStock } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import { deleteLineItem, retrieveCart, updateLineItem } from "./cart"
import { prefillCheckout } from "./checkout"
import { getAuthHeaders } from "./cookies"
import { removeTeamOrder } from "./team"

/**
 * Bag actions for the xsite cart. They return the message for the customer
 * instead of throwing, because Next.js hides the text of errors thrown by
 * server actions in production.
 */
export type ActionResult = {
  error?: string
  /** The bag after the change, as Medusa calculated it. */
  cart?: HttpTypes.StoreCart | null
}

const GENERIC_ERROR = "We couldn't update your bag. Please try again."

function toResult(error: unknown): ActionResult {
  console.error(error)
  const message = error instanceof Error ? error.message : ""

  return {
    error: /inventory/i.test(message)
      ? "There isn't enough stock for that quantity."
      : GENERIC_ERROR,
  }
}

export async function changeBagQuantity(
  lineId: string,
  quantity: number
): Promise<ActionResult> {
  try {
    await updateLineItem({ lineId, quantity })
    return { cart: await retrieveCart() }
  } catch (error) {
    return toResult(error)
  }
}

export async function removeFromBag(lineId: string): Promise<ActionResult> {
  try {
    await deleteLineItem(lineId)
    return { cart: await retrieveCart() }
  } catch (error) {
    return toResult(error)
  }
}

/** A team order's lines belong together, so they go together. */
export async function removeTeamFromBag(
  teamOrderId: string
): Promise<ActionResult> {
  try {
    await removeTeamOrder(teamOrderId)
    return { cart: await retrieveCart() }
  } catch (error) {
    return toResult(error)
  }
}

/**
 * Units on sale now for each variant in the bag, read without the cache.
 * Variants that are no longer sold in the channel get 0; variants without
 * tracked stock are left out.
 */
export async function getBagLimits(
  cart: HttpTypes.StoreCart
): Promise<Record<string, number>> {
  const items = cart.items ?? []
  const productIds = Array.from(
    new Set(items.flatMap((item) => item.product_id ?? []))
  )

  if (!productIds.length) {
    return {}
  }

  const { products } =
    await sdk.client.fetch<HttpTypes.StoreProductListResponse>(
      "/store/products",
      {
        query: {
          id: productIds,
          limit: productIds.length,
          fields: "id,*variants,+variants.inventory_quantity",
        },
        headers: {
          ...(await getAuthHeaders()),
          ...channelHeaders(cart.metadata?.channel as string | undefined),
        },
        cache: "no-store",
      }
    )

  const variants = new Map(
    products.flatMap((product) =>
      (product.variants ?? []).map((variant) => [variant.id, variant] as const)
    )
  )

  return Object.fromEntries(
    items.flatMap(({ variant_id }) => {
      if (!variant_id) return []
      const variant = variants.get(variant_id)
      const stock = variant ? getTrackedStock(variant) : 0
      return stock === undefined ? [] : [[variant_id, stock]]
    })
  )
}

/** Gets the bag ready for checkout, after checking it against current stock. */
export async function checkBag(): Promise<ActionResult> {
  try {
    const cart = await retrieveCart()

    if (!cart?.items?.length) {
      return { error: "Your bag is empty." }
    }

    const error = findBagProblem(cart, await getBagLimits(cart))
    if (!error) {
      await prefillCheckout()
    }
    return { error }
  } catch (error) {
    console.error(error)
    return { error: "We couldn't check your bag. Please try again." }
  }
}
