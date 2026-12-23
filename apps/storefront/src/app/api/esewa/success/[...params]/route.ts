import { placeOrder } from "@lib/data/cart"
import { setCartId } from "@lib/data/cookies"
import { localizedPath } from "@lib/util/localized-path"
import { unstable_rethrow } from "next/navigation"
import { NextRequest, NextResponse } from "next/server"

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
  const { origin, searchParams } = req.nextUrl
  const failed = (reason: string) =>
    NextResponse.redirect(
      `${origin}${localizedPath(channel, `/checkout?step=review&payment_error=${reason}`)}`
    )

  if (!cartId) {
    return NextResponse.redirect(`${origin}${localizedPath(channel, "/cart")}`)
  }

  const data = searchParams.get("data")
  if (data) {
    try {
      const payload = JSON.parse(Buffer.from(data, "base64").toString("utf8"))
      if (payload?.status && payload.status !== "COMPLETE") {
        return failed("esewa_not_complete")
      }
    } catch {
      return failed("esewa_bad_response")
    }
  }

  await setCartId(cartId)

  try {
    // Redirects to the order confirmation page when the order is created.
    await placeOrder(cartId)
  } catch (error) {
    unstable_rethrow(error)
    return failed("esewa_not_verified")
  }

  return failed("esewa_not_verified")
}
