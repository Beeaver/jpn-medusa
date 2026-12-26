import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getConversation } from "../../../../../lib/team-orders/designs"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json({
    conversation: await getConversation(req.scope, req.params.id, {
      withStaff: true,
    }),
  })
}
