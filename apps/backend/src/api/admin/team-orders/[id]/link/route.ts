import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  createTeamLink,
  getTeamOrder,
  removeTeamLink,
} from "../../../../../lib/team-orders/orders"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  await createTeamLink(req.scope, req.params.id)
  res.json({ team_order: await getTeamOrder(req.scope, req.params.id) })
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  await removeTeamLink(req.scope, req.params.id)
  res.json({ team_order: await getTeamOrder(req.scope, req.params.id) })
}
