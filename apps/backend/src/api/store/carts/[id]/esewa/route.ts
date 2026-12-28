import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { settleCart } from "../../../../../lib/esewa/settle"

/** The customer is waiting for this one. */
const TIMEOUT_MS = 6_000

/**
 * Whether the cart was paid on eSewa. If it was, its order is placed first, and
 * completing the cart then returns that order. Clients call this when the
 * customer comes back from eSewa, and before they start another payment.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.json({ status: await settleCart(req.scope, req.params.id, TIMEOUT_MS) })
}
