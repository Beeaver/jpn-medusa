import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { listOrderPayments } from "../../../../../lib/esewa/admin"

/** What the customer paid on eSewa for this order. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json({ payments: await listOrderPayments(req.scope, req.params.id) })
}
