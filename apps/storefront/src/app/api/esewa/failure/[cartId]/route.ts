import { setCartId } from "@lib/data/cookies"
import { NextRequest, NextResponse } from "next/server"

/** eSewa sends the customer here when they cancel or the payment fails. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ cartId: string }> }
) {
  const { cartId } = await params
  await setCartId(cartId)

  return NextResponse.redirect(
    `${req.nextUrl.origin}/checkout?step=review&payment_error=esewa_cancelled`
  )
}
