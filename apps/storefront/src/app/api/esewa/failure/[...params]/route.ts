import { setCartId } from "@lib/data/cookies"
import { localizedPath } from "@lib/util/localized-path"
import { redirect } from "next/navigation"
import { NextRequest } from "next/server"

/**
 * eSewa sends the customer here when they cancel or the payment fails:
 * /api/esewa/failure/<cartId>/<channel>
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ params: string[] }> }
) {
  const [cartId, channel] = (await params).params

  if (cartId) {
    await setCartId(cartId)
  }

  // Relative, because the server only knows its container address, not the shop's.
  redirect(
    localizedPath(channel, "/checkout?payment_error=esewa_cancelled")
  )
}
