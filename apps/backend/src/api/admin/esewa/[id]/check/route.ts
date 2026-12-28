import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { checkPayment } from "../../../../../lib/esewa/admin"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  await checkPayment(req.scope, req.params.id)
  res.json({ success: true })
}
