import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getTeamOrder } from "../../../../lib/team-orders/orders"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json({ team_order: await getTeamOrder(req.scope, req.params.id) })
}
