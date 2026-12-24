import { placeOrder } from "@lib/data/cart"
import { setCartId } from "@lib/data/cookies"
import { localizedPath } from "@lib/util/localized-path"
import { redirect, unstable_rethrow } from "next/navigation"
import { NextRequest } from "next/server"

/**
 * eSewa redirects here after payment: /api/esewa/success/<cartId>/<channel>
 * with ?data=<base64 JSON>. The storefront does not trust that payload:
 * completing the cart makes the backend ask eSewa's status API before an
 * order is created.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ params: string[] }> }
) {
  const [cartId, channel] = (await params).params
  // Relative, because the server only knows its container address, not the shop's.
  const failed = (reason: string): never =>
    redirect(localizedPath(channel, `/checkout?payment_error=${reason}`))

  if (!cartId) {
    redirect(localizedPath(channel, "/cart"))
  }

  const data = req.nextUrl.searchParams.get("data")
  if (data) {
    let status: string | undefined
    try {
      status = JSON.parse(Buffer.from(data, "base64").toString("utf8"))?.status
    } catch {
      failed("esewa_bad_response")
    }
    if (status && status !== "COMPLETE") {
      failed("esewa_not_complete")
    }
  }

  await setCartId(cartId)

  try {
    // Redirects to the order confirmation page when the order is created.
    await placeOrder(cartId)
  } catch (error) {
    unstable_rethrow(error)
  }

  failed("esewa_not_verified")
}
