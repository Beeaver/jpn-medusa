import { setCartId } from "@lib/data/cookies"
import { localizedPath } from "@lib/util/localized-path"
import { NextRequest, NextResponse } from "next/server"

/**
 * eSewa sends the customer here when they cancel or the payment fails:
 * /api/esewa/failure/<cartId>/<channel>
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ params: string[] }> }
) {
  const [cartId, channel] = (await params).params

  if (cartId) {
    await setCartId(cartId)
  }

  return NextResponse.redirect(
    `${req.nextUrl.origin}${localizedPath(
      channel,
      "/checkout?step=review&payment_error=esewa_cancelled"
    )}`
  )
}
