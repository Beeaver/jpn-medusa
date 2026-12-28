import { localizedPath } from "@lib/util/localized-path"
import { redirect, unstable_rethrow } from "next/navigation"
import { placeOrder } from "./cart"
import { settleEsewa } from "./checkout"
import { setCartId } from "./cookies"

/**
 * Takes a customer who comes back from eSewa to their order, or to checkout with
 * the reason there is none. `unpaid` is the reason when eSewa has no payment.
 */
export async function returnFromEsewa(
  cartId: string | undefined,
  channel: string | undefined,
  unpaid: "esewa_none" | "esewa_cancelled"
): Promise<never> {
  if (!cartId) {
    redirect(localizedPath(channel, "/cart"))
  }

  await setCartId(cartId)
  const status = await settleEsewa(cartId)

  if (status === "ordered") {
    try {
      // Redirects to the order's confirmation page.
      await placeOrder(cartId)
    } catch (error) {
      unstable_rethrow(error)
      console.error(error)
    }
  }

  // Relative, because the server only knows its container address, not the shop's.
  redirect(
    localizedPath(
      channel,
      `/checkout?payment_error=${
        status === "none"
          ? unpaid
          : `esewa_${status === "ordered" ? "unknown" : status}`
      }`
    )
  )
}
