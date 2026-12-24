import { sdk } from "@lib/config"
import {
  getAuthHeaders,
  getCacheTag,
  getCartId,
  removeCartId,
} from "@lib/data/cookies"
import { retrieveCheckoutCart } from "@lib/data/checkout"
import { localizedPath } from "@lib/util/localized-path"
import { revalidateTag } from "next/cache"
import { NextResponse } from "next/server"

/**
 * Turns the visitor's cart into an order and returns its page. Completing a
 * cart twice returns the same order, so a repeated request is safe. This is a
 * route rather than a server action, because an action would also refresh the
 * checkout page, which has no cart left to show.
 */
async function complete(): Promise<string | undefined> {
  const id = await getCartId()
  if (!id) return

  const channel = (await retrieveCheckoutCart())?.metadata?.channel as
    | string
    | undefined
  const result = await sdk.store.cart.complete(id, {}, await getAuthHeaders())

  if (result.type !== "order") {
    console.error("Cart was not completed:", result.error)
    return
  }

  await removeCartId()
  for (const tag of ["carts", "orders"]) {
    const cacheTag = await getCacheTag(tag)
    if (cacheTag) revalidateTag(cacheTag)
  }

  return localizedPath(channel, `/order/${result.order.id}/confirmed`)
}

export async function POST() {
  const path = await complete().catch((error) => {
    console.error(error)
    return undefined
  })

  return path
    ? NextResponse.json({ path })
    : NextResponse.json(
        { error: "We couldn't place your order. Please try again." },
        { status: 409 }
      )
}

/** Opens the order of a cart that was completed while the customer was away. */
export async function GET() {
  const cart = await retrieveCheckoutCart()
  const isCompleted = !!(cart as { completed_at?: string } | null)?.completed_at
  const path = isCompleted ? await complete().catch(() => undefined) : undefined

  // A relative address, so it also works behind the proxy.
  return new Response(null, {
    status: 303,
    headers: {
      Location:
        path ?? localizedPath(cart?.metadata?.channel as string, "/cart"),
    },
  })
}
