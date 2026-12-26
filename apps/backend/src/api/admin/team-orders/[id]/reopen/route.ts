import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  getConversation,
  getStaff,
  reopenDesign,
} from "../../../../../lib/team-orders/designs"

export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) {
  const { id } = req.params
  const staff = await getStaff(req.scope, req.auth_context.actor_id)
  await reopenDesign(req.scope, id, staff)
  res.json({
    conversation: await getConversation(req.scope, id, { withStaff: true }),
  })
}
