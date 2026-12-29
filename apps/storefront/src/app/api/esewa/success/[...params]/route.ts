import { returnFromEsewa } from "@lib/data/esewa-return"
import { NextRequest } from "next/server"

/**
 * eSewa redirects here after payment: /api/esewa/success/<cartId>/<channel>
 * with ?data=<base64 JSON>. That payload is not used: anyone could send one, so
 * the backend asks eSewa itself.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ params: string[] }> }
) {
  const [cartId, channel] = (await params).params

  return returnFromEsewa(cartId, channel, "esewa_none")
}
