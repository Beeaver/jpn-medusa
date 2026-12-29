import { MedusaResponse } from "@medusajs/framework/http"
import { undoSale } from "../../../../../lib/in-store-sales/sales"
import { StaffRequest } from "../../../../../lib/staff-access/guard"

export async function POST(req: StaffRequest, res: MedusaResponse) {
  await undoSale(req.scope, req.params.id, {
    id: req.auth_context.actor_id,
    scope: req.staffScope,
  })
  res.json({ order_id: req.params.id })
}
