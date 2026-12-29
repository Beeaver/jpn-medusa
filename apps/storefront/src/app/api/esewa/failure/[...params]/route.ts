import { returnFromEsewa } from "@lib/data/esewa-return"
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

  return returnFromEsewa(cartId, channel, "esewa_cancelled")
}
